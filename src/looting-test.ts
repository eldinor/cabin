import './looting-test.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController} from '@bjs-cc/litecc';
import {addToScene,setMeshVisible,createEngine,createSceneContext,createFreeCamera,createBox,createCylinder,createPbrMaterial,
  createDirectionalLight,createHemisphericLight,createCsmDirectionalShadowGenerator,setShadowTaskCasterMeshes,
  createHavokWorld,createPhysicsAggregate,createPhysicsShape,PhysicsShapeType,PhysicsMotionType,setPhysicsBodyMotionType,
  setPhysicsBodyTransform,setPhysicsBodyLinearVelocity,setPhysicsBodyAngularVelocity,setPhysicsShapeFilterCollideMask,
  physicsRaycast,shapeCast,shapeProximity,releasePhysicsShape,onBeforeRender,onPhysicsAfterStep,registerSceneWithShadowSupport,
  startEngine,stopEngine,resizeEngine,disposePhysics,disposeScene,disposeEngine,decodeError,
  type Mesh,type PhysicsBody,type PhysicsShape,type Vec3,type Quat} from '@babylonjs/lite';
import {StepCameraSmoothing} from './step-camera';
import {LOOT_TYPES,addLoot,type LootGrid,type LootItem,type LootType} from './loot-inventory';
import {createLootPanel} from './loot-panel';
import {CHARACTER_PHYSICS} from './character-physics';
import {lootCameraRotation,lootRelativeRotation,multiplyLootRotation,levelLootRotation} from './loot-orientation';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const LOOT_REACH=3.5;
const GRAB_CONTACT_GRACE=1;
const LOOT_MASS_KG=.35;
document.querySelector<HTMLDivElement>('#app')!.innerHTML=`<header><strong>CABIN<small>LOOTING LAB</small></strong>
  <span id="status" role="status">Preparing looting test</span><a href="./controller.html">Controller test</a>
  <a href="./installations.html">Installation test</a><button id="inventory-button" disabled>Inventory · Tab</button>
  <button id="walk" disabled>Loading…</button></header><div id="crosshair"></div>
  <p id="loot-message" role="status">Click Walk to capture the mouse. Esc releases it.</p><div id="loot-prompt" hidden></div>
  <aside id="loot-info"><h1>Looting test</h1><p>Primitive items on the table and ground. Two searchable crates.</p>
    <ul><li><b>MMB</b> · take an item / open a crate</li><li><b>G</b> · grab / drop held item</li><li><b>Mouse wheel</b> · holding distance</li><li><b>Tab</b> · character inventory</li><li><b>Esc</b> · close / release mouse</li></ul>
    <p>Reach: ${LOOT_REACH} m<br>Hold distance: 0.7–3 m</p><dl><div><dt>Inventory items</dt><dd id="item-count">0</dd></div>
      <div><dt>Holding</dt><dd id="holding">Nothing</dd></div></dl></aside>
  <footer><span id="position"></span><span>WASD move · Shift run · Space jump · C crouch · R reset position</span></footer>`;
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),options={signal:events.signal},keys=new Set<string>();
let ready=false,active=false,jump=false,crouch=false,yaw=Math.PI,pitch=-.11,dragging=false,lastX=0,lastY=0;
let dispose:(()=>void)|undefined,reset:(()=>void)|undefined,interact:(()=>void)|undefined,grab:(()=>void)|undefined;
let openInventory:(()=>void)|undefined,closeInventory:((resume:boolean)=>void)|undefined;
let panel:ReturnType<typeof createLootPanel>|undefined,heldDistance=1.3;
function message(text:string){el('loot-message').textContent=text;}
function pause(){active=false;keys.clear();jump=false;dragging=false;if(ready)el('walk').textContent='Walk';
  if(document.pointerLockElement===canvas)document.exitPointerLock();}
async function walk(){if(!ready||panel?.opened)return;active=true;canvas.focus();el('walk').textContent='Pause';
  try{await canvas.requestPointerLock();}catch{message('Hold left mouse to look; WASD moves.');}}
el('walk').addEventListener('click',()=>active?pause():void walk(),options);
el('inventory-button').addEventListener('click',()=>panel?.opened?closeInventory?.(false):openInventory?.(),options);
canvas.addEventListener('click',()=>{if(!active&&!panel?.opened)void walk();},options);
canvas.addEventListener('auxclick',event=>event.preventDefault(),options);
canvas.addEventListener('contextmenu',event=>event.preventDefault(),options);
canvas.addEventListener('pointerdown',event=>{
  if(event.button===1){event.preventDefault();if(active&&!panel?.opened)interact?.();return;}
  if(event.button!==0||!active||document.pointerLockElement===canvas)return;
  dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);
},options);
window.addEventListener('pointerup',()=>{dragging=false;},options);
window.addEventListener('mousemove',event=>{
  if(!active||panel?.opened)return;const locked=document.pointerLockElement===canvas;if(!locked&&!dragging)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;
  pitch=Math.max(-1.45,Math.min(1.45,pitch-(locked?event.movementY:event.clientY-lastY)*.002));lastX=event.clientX;lastY=event.clientY;
},options);
canvas.addEventListener('wheel',event=>{if(!active||panel?.opened)return;event.preventDefault();
  const units=event.deltaMode===1?16:event.deltaMode===2?window.innerHeight:1;
  heldDistance=Math.max(.7,Math.min(3,heldDistance-event.deltaY*units*.0015));
},{...options,passive:false});
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},options);
window.addEventListener('blur',pause,options);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},options);
window.addEventListener('keydown',event=>{
  if(event.code==='Tab'){event.preventDefault();if(!event.repeat&&ready){if(panel?.opened)closeInventory?.(true);else openInventory?.();}return;}
  if(event.code==='Escape'){if(panel?.opened)closeInventory?.(false);pause();return;}
  if(event.target instanceof Element&&event.target.closest('input,textarea,select,button,a'))return;
  if(!active||panel?.opened)return;
  if(event.code==='KeyR'&&!event.repeat){reset?.();return;}
  if(event.code==='KeyG'&&!event.repeat){grab?.();return;}
  if(event.code==='KeyC'){if(!event.repeat)crouch=!crouch;return;}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat)jump=true;}
  keys.add(event.code);
},options);
window.addEventListener('keyup',event=>keys.delete(event.code),options);

interface WorldItem extends LootItem {mesh:Mesh;body:PhysicsBody;shape:PhysicsShape;probe:PhysicsShape;radius:number;state:'world'|'inventory'|'held'}
interface LootContainer {grid:LootGrid;mesh:Mesh;body:PhysicsBody}

async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable. Use a WebGPU-enabled browser on localhost.');
  const [engine,havok]=await Promise.all([createEngine(canvas,{msaaSamples:4,maxDevicePixelRatio:1.5}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine),world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  scene.clearColor={r:.52,g:.63,b:.7,a:1};
  let character:LiteCharacterController|undefined;
  const items=new Map<string,WorldItem>(),targets=new Map<PhysicsBody,WorldItem|LootContainer>(),containers:LootContainer[]=[],casters:Mesh[]=[];
  dispose=()=>{stopEngine(engine);panel?.dispose();character?.dispose();for(const item of items.values())releasePhysicsShape(world,item.probe);
    disposePhysics(world);disposeScene(scene);disposeEngine(engine);};
  const ambient=createHemisphericLight([0,1,0],.8);addToScene(scene,ambient);
  const sun=createDirectionalLight([-.5,-.85,.3],1.3);addToScene(scene,sun);
  const shadows=createCsmDirectionalShadowGenerator(engine,sun,{mapSize:1024,numCascades:2,shadowMaxZ:40,stabilizeCascades:true,worldSpaceBias:.006});sun.shadowGenerator=shadows;
  const material=(rgb:[number,number,number])=>createPbrMaterial({baseColorFactor:[...rgb,1],metallicFactor:0,roughnessFactor:.8});
  function box(name:string,x:number,y:number,z:number,w:number,h:number,d:number,rgb:[number,number,number]){
    const mesh=createBox(engine,{width:w,height:h,depth:d});mesh.name=name;mesh.position.set(x,y,z);mesh.material=material(rgb);mesh.receiveShadows=true;addToScene(scene,mesh);casters.push(mesh);
    return {mesh,...createPhysicsAggregate(world,mesh,PhysicsShapeType.BOX,{mass:0,friction:.8,restitution:0})};
  }
  box('loot-ground',0,-.2,0,24,.4,24,[.32,.4,.43]);
  for(const [x,z,w,d] of [[-12,0,.3,24],[12,0,.3,24],[0,-12,24,.3],[0,12,24,.3]])box('boundary',x,1,z,w,2,d,[.21,.29,.33]);
  box('loot-table',0,.45,2,3,.9,1.2,[.35,.28,.2]);
  const characterGrid:LootGrid={id:'character',name:'Character',width:8,height:6,items:[]};
  function makeItem(id:string,type:LootType,position:Vec3,inInventory=false){
    const def=LOOT_TYPES[type],[w,h,d]=def.size;
    const mesh=def.shape==='cylinder'?createCylinder(engine,{diameter:w,height:h,tessellation:20}):createBox(engine,{width:w,height:h,depth:d});
    mesh.name=`loot-${id}`;mesh.position.set(position.x,position.y,position.z);mesh.receiveShadows=true;
    const rgb=def.color.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255) as [number,number,number];mesh.material=material(rgb);
    addToScene(scene,mesh);casters.push(mesh);
    const aggregate=createPhysicsAggregate(world,mesh,def.shape==='cylinder'?PhysicsShapeType.CYLINDER:PhysicsShapeType.BOX,{mass:LOOT_MASS_KG,friction:.7,restitution:.03});
    const radius=Math.hypot(w,h,d)/2,probe=createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:w,y:h,z:d}}});
    const item:WorldItem={id,type,mesh,...aggregate,probe,radius,state:'world'};items.set(id,item);targets.set(item.body,item);
    if(inInventory)stash(item);return item;
  }
  function stash(item:WorldItem){
    item.state='inventory';setMeshVisible(item.mesh,false);setPhysicsShapeFilterCollideMask(world,item.shape,0);
    setPhysicsBodyMotionType(world,item.body,PhysicsMotionType.STATIC);
    setPhysicsBodyTransform(world,item.body,{x:0,y:-100,z:0},{x:0,y:0,z:0,w:1});
    setPhysicsBodyLinearVelocity(world,item.body,{x:0,y:0,z:0});setPhysicsBodyAngularVelocity(world,item.body,{x:0,y:0,z:0});
  }
  makeItem('table-ration','ration',{x:-.9,y:1.02,z:2});
  makeItem('table-water','water',{x:0,y:1.08,z:2.15});
  makeItem('table-bandage','bandage',{x:.85,y:.96,z:2.1});
  makeItem('ground-battery','battery',{x:1.7,y:.12,z:4});
  makeItem('ground-tool','tool',{x:-1.25,y:.08,z:4.3});
  makeItem('ground-parts','parts',{x:2.4,y:.1,z:3.4});
  for(const [id,name,x,z,types] of [
    ['supply','Supply crate',-3,1.8,['ration','water','bandage','battery','tool','parts','bandage']],
    ['storage','Storage crate',3,0,['parts','water','ration','battery','tool']],
  ] as const){
    const object=box(`container-${id}`,x,.5,z,1.2,1,1,[.36,.42,.27]);
    const grid:LootGrid={id,name,width:6,height:5,items:[]};
    const container:LootContainer={grid,mesh:object.mesh,body:object.body};containers.push(container);targets.set(object.body,container);
    types.forEach((type,i)=>{const item=makeItem(`${id}-${i}`,type,{x:0,y:-100,z:0},true);if(!addLoot(grid,item))throw Error('Container seed does not fit');});
  }
  character=new LiteCharacterController(world,{x:0,y:1.1,z:6},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5});
  const player=character;let snapshot=player.snapshot(),eye=.65,held:WorldItem|undefined;
  let heldRotation:Quat={x:0,y:0,z:0,w:1};
  let heldRelativeRotation:Quat={x:0,y:0,z:0,w:1};
  const camera=createFreeCamera({x:0,y:1.65,z:6},{x:0,y:1.2,z:2});camera.nearPlane=.04;camera.farPlane=70;camera.fov=1.18;scene.camera=camera;
  const smoothing=new StepCameraSmoothing(player.config.maxStepHeight+player.config.stepSkin+player.config.radius);
  player.events.on('stepped',({height})=>smoothing.correct(height+player.config.stepSkin));
  player.events.on('snappedDown',({distance})=>smoothing.correct(-distance+player.config.stepSkin));player.events.on('jumped',()=>smoothing.reset());
  const forward=()=>({x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)});
  function aim(){const f=forward(),p=camera.position,hit=physicsRaycast(world,p,{x:p.x+f.x*LOOT_REACH,y:p.y+f.y*LOOT_REACH,z:p.z+f.z*LOOT_REACH});
    if(!hit.hasHit||!hit.body)return;return targets.get(hit.body);}
  function heldPosition(item:WorldItem,distance:number){
    const f=forward(),origin={x:camera.position.x,y:camera.position.y,z:camera.position.z};
    const end={x:origin.x+f.x*distance,y:origin.y+f.y*distance,z:origin.z+f.z*distance};
    const cast=shapeCast(world,{shape:item.probe,rotation:item.state==='held'?heldRotation:{x:0,y:0,z:0,w:1},startPosition:origin,endPosition:end,ignoreBody:player.physics.getBody()});
    const fraction=cast.hasHit?Math.max(0,cast.fraction-.03/distance):1;
    return {position:{x:origin.x+(end.x-origin.x)*fraction,y:origin.y+(end.y-origin.y)*fraction,z:origin.z+(end.z-origin.z)*fraction},distance:distance*fraction,
      blocked:cast.hasHit&&cast.fraction<.995};
  }
  function release(item:WorldItem,position:Vec3,rotation:Quat){
    setMeshVisible(item.mesh,true);item.state='world';setPhysicsBodyTransform(world,item.body,position,rotation);
    setPhysicsBodyMotionType(world,item.body,PhysicsMotionType.DYNAMIC);setPhysicsShapeFilterCollideMask(world,item.shape,~0);
    setPhysicsBodyLinearVelocity(world,item.body,{x:0,y:0,z:0});setPhysicsBodyAngularVelocity(world,item.body,{x:0,y:0,z:0});
  }
  let heldClearedContact=false;
  let heldAge=0;
  function dropHeld(onContact=false){if(!held)return;const item=held;held=undefined;
    const q=item.mesh.rotationQuaternion;
    release(item,{x:item.mesh.position.x,y:item.mesh.position.y,z:item.mesh.position.z},{x:q.x,y:q.y,z:q.z,w:q.w});message(`${LOOT_TYPES[item.type].name} dropped${onContact?' on contact':''}.`);}
  panel=createLootPanel(characterGrid,resume=>closeInventory?.(resume),id=>{
    const entry=characterGrid.items.find(i=>i.id===id),item=items.get(id);if(!entry||!item)return false;
    const spot=heldPosition(item,1.2);if(spot.distance<.65)return false;
    release(item,spot.position,{x:0,y:0,z:0,w:1});characterGrid.items.splice(characterGrid.items.indexOf(entry),1);
    message(`${LOOT_TYPES[item.type].name} dropped from inventory.`);return true;
  },events.signal);
  closeInventory=resume=>{panel!.close();canvas.focus();if(resume)void walk();};
  openInventory=()=>{if(!ready)return;if(held)dropHeld();pause();panel!.open();};
  interact=()=>{
    if(held){message('Press G to drop the held item first.');return;}
    const target=aim();if(!target)return;
    if('grid' in target){pause();panel!.open(target.grid);return;}
    if(target.state!=='world')return;
    if(addLoot(characterGrid,target)){stash(target);message(`${LOOT_TYPES[target.type].name} added to inventory.`);}
    else message('Inventory full. Make room with Tab.');
  };
  grab=()=>{
    if(held){dropHeld();return;}
    const target=aim();if(!target||'grid' in target||target.state!=='world')return;
    held=target;held.state='held';const q=held.mesh.rotationQuaternion;heldRotation={x:q.x,y:q.y,z:q.z,w:q.w};
    heldClearedContact=false;
    heldAge=0;
    heldRelativeRotation=lootRelativeRotation(lootCameraRotation(yaw),levelLootRotation(heldRotation));
    heldDistance=Math.max(.7,Math.min(3,Math.hypot(held.mesh.position.x-camera.position.x,held.mesh.position.y-camera.position.y,held.mesh.position.z-camera.position.z)));
    setPhysicsBodyMotionType(world,held.body,PhysicsMotionType.ANIMATED);setPhysicsShapeFilterCollideMask(world,held.shape,0);
    setPhysicsBodyLinearVelocity(world,held.body,{x:0,y:0,z:0});setPhysicsBodyAngularVelocity(world,held.body,{x:0,y:0,z:0});
    message(`Holding ${LOOT_TYPES[held.type].name}. Wheel adjusts distance; G drops.`);
  };
  reset=()=>{if(held)dropHeld();keys.clear();jump=false;crouch=false;yaw=Math.PI;pitch=-.11;smoothing.reset();eye=.65;
    player.teleport({x:0,y:1.1,z:6});snapshot=player.snapshot();};
  onPhysicsAfterStep(world,dt=>{
    const previous=snapshot;smoothing.beginStep();
    const f=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,s=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    snapshot=player.step(dt,{move:{x:Math.sin(yaw)*f+Math.cos(yaw)*s,y:0,z:Math.cos(yaw)*f-Math.sin(yaw)*s},
      sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch,jumpPressed:active&&jump});jump=false;yaw+=snapshot.supportYawDelta;
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    if(snapshot.position.y<-10)reset?.();
    for(const item of items.values())if(item.state==='world'){
      if(item.mesh.position.y<-10)release(item,{x:1,y:1,z:4},{x:0,y:0,z:0,w:1});
    }
  });
  onBeforeRender(scene,delta=>{
    const dt=Math.min(.1,delta/1000);eye+=((snapshot.stance==='crouching'?.35:.65)-eye)*(1-Math.exp(-18*dt));
    camera.position.set(snapshot.position.x,snapshot.position.y+eye+smoothing.update(dt),snapshot.position.z);
    const f=forward();camera.target.set(camera.position.x+f.x,camera.position.y+f.y,camera.position.z+f.z);
    if(held){
      const item=held;
      heldAge+=dt;
      const canAutoDrop=heldAge>=GRAB_CONTACT_GRACE;
      heldRotation=multiplyLootRotation(lootCameraRotation(yaw),heldRelativeRotation);
      const spot=heldPosition(item,heldDistance);
      if(spot.distance>.4){
        // A second sweep prevents a rapid camera turn carrying the object through a corner.
        const start={x:item.mesh.position.x,y:item.mesh.position.y,z:item.mesh.position.z};
        const path=shapeCast(world,{shape:item.probe,rotation:heldRotation,startPosition:start,endPosition:spot.position,ignoreBody:player.physics.getBody()});
        const dx=spot.position.x-start.x,dy=spot.position.y-start.y,dz=spot.position.z-start.z,length=Math.hypot(dx,dy,dz);
        const t=path.hasHit?Math.max(0,path.fraction-.02/Math.max(.001,length)):1;
        const position={x:start.x+(spot.position.x-start.x)*t,y:start.y+(spot.position.y-start.y)*t,z:start.z+(spot.position.z-start.z)*t};
        // Sweeps hold orientation constant, so also check the final rotated
        // pose before applying it near a table, wall or corner.
        const overlap=shapeProximity(world,{shape:item.probe,rotation:heldRotation,position,maxDistance:.008});
        const penetrating=overlap.hasHit&&overlap.distance<-.001;
        const approaching=path.hasHit&&dx*path.hitNormal.x+dy*path.hitNormal.y+dz*path.hitNormal.z<-.00001;
        if(!penetrating)setPhysicsBodyTransform(world,item.body,position,heldRotation);
        // Give pickup movements time to clear their original support. Sweeps
        // still clamp movement throughout the grace period; nothing clips through.
        if(canAutoDrop&&(penetrating||approaching||spot.blocked&&heldClearedContact||overlap.hasHit&&heldClearedContact))dropHeld(true);
        else if(!overlap.hasHit)heldClearedContact=true;
      }else if(spot.blocked&&canAutoDrop)dropHeld(true);
    }
    const target=active&&!panel!.opened?aim():undefined,prompt=el('loot-prompt');prompt.hidden=!active||panel!.opened||!held&&!target;
    if(held)prompt.textContent=`${LOOT_TYPES[held.type].name} · G drop · Wheel ${heldDistance.toFixed(1)} m`;
    else if(target)prompt.textContent='grid' in target?`${target.grid.name} · MMB open`:`${LOOT_TYPES[target.type].name} · MMB take · G grab`;
    el('holding').textContent=held?LOOT_TYPES[held.type].name:'Nothing';el('item-count').textContent=String(characterGrid.items.length);
    const p=snapshot.position;el('position').textContent=`X ${p.x.toFixed(1)} · Y ${p.y.toFixed(1)} · Z ${p.z.toFixed(1)} m`;
  });
  window.addEventListener('resize',()=>resizeEngine(engine),options);
  setShadowTaskCasterMeshes(shadows,casters.filter(m=>m.name!=='loot-ground'));
  await registerSceneWithShadowSupport(scene);await startEngine(engine);
  ready=true;for(const id of ['walk','inventory-button'])(el(id) as HTMLButtonElement).disabled=false;
  el('status').textContent='Looting ready';el('walk').textContent='Walk';
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';message(decodeError(error));});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
