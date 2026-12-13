import './looting-test.css';
import './looting/panel.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController,LiteCameraLean} from '@bjs-cc/litecc';
import {addToScene,createEngine,createSceneContext,createBankedFreeCamera,createBox,createPbrMaterial,setPbrEmissive,markMaterialUboDirty,
  createDirectionalLight,createHemisphericLight,createCsmDirectionalShadowGenerator,setShadowTaskCasterMeshes,
  createHavokWorld,createPhysicsAggregate,PhysicsShapeType,setPhysicsShapeFilterMembershipMask,setPhysicsShapeFilterCollideMask,onBeforeRender,onPhysicsAfterStep,registerSceneWithShadowSupport,
  startEngine,stopEngine,resizeEngine,disposePhysics,disposeScene,disposeEngine,decodeError,
  type Mesh,type Vec3,type PhysicsBody,type PbrMaterialProps} from '@babylonjs/lite';
import {StepCameraSmoothing} from './step-camera';
import {createLootInventory,createLootWorld,formatLootWeight,type LootGrid,type LootItem} from './looting';
import {createLootPanel} from './looting/panel';
import {createBabylonLootAdapter,type BabylonLootHandle} from './looting/babylon';
import {LOOT_TYPES,type LootType} from './looting-test-items';
import {CHARACTER_PHYSICS} from './character-physics';
import {createLootTestTextures} from './looting-test-textures';

const inventory=createLootInventory(LOOT_TYPES);
const {addLoot}=inventory;

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const LOOT_REACH=3.5;
const LOOT_MASS_KG=.35;
const LOOT_GROUP=2,PLAYER_GROUP=4,LOOT_COLLIDES_WITH=~PLAYER_GROUP;
document.querySelector<HTMLDivElement>('#app')!.innerHTML=`<header><strong>CABIN<small>LOOTING LAB</small></strong>
  <span id="status" role="status">Preparing looting test</span><a href="./index.html">All demos</a><a href="./controller.html">Controller test</a>
  <a href="./inst_1k.html">Installation 1K</a><a href="./footsteps.html">Footsteps test</a><button id="inventory-button" disabled>Inventory · Tab</button>
  <a href="./newgrass.html">KTX grass</a><a href="./pg-plants.html">PG plants</a>
  <button id="walk" disabled>Loading…</button></header><div id="crosshair"></div>
  <p id="loot-message" role="status">Click Walk to capture the mouse. Esc releases it.</p><div id="loot-prompt" hidden></div>
  <aside id="loot-info"><h1>Looting test</h1><p>Primitive items on the table and ground. Two searchable crates.</p><p>Gold FRONT faces you when held. Long items use their broad side. Other sides have different colors; arrows point up.</p>
    <ul><li><b>F</b> · take an item / open a crate</li><li><b>G</b> · grab / drop held item</li><li><b>Q / E</b> · hold to lean</li><li><b>X</b> · rotate held item 90° X</li><li><b>Z</b> · rotate held item 90° Z</li><li><b>Mouse wheel</b> · holding distance</li><li><b>Tab</b> · character inventory</li><li><b>Esc</b> · close / release mouse</li></ul>
    <p>Reach: ${LOOT_REACH} m<br>Hold distance: 0.7–3 m<br>Mint: target · Amber: near contact</p><dl><div><dt>Inventory stacks</dt><dd id="item-count">0</dd></div>
      <div><dt>Holding</dt><dd id="holding">Nothing</dd></div></dl></aside>
  <footer><span id="position"></span><span>WASD move · Shift run · Space jump · C crouch</span></footer>`;
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),options={signal:events.signal},keys=new Set<string>();
let ready=false,active=false,jump=false,crouch=false,yaw=Math.PI,pitch=-.11,dragging=false,lastX=0,lastY=0;
let dispose:(()=>void)|undefined,interact:(()=>void)|undefined,grab:(()=>void)|undefined;
let openInventory:(()=>void)|undefined,closeInventory:((resume:boolean)=>void)|undefined;
let panel:ReturnType<typeof createLootPanel>|undefined;
let looting:Pick<ReturnType<typeof createLootWorld>,'adjustHeldDistance'|'rotateHeldX'|'rotateHeldZ'|'held'>|undefined;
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
  looting?.adjustHeldDistance(-event.deltaY*units*.0015);
},{...options,passive:false});
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},options);
window.addEventListener('blur',pause,options);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},options);
window.addEventListener('keydown',event=>{
  if(event.code==='Tab'){event.preventDefault();if(!event.repeat&&ready){if(panel?.opened)closeInventory?.(true);else openInventory?.();}return;}
  if(event.code==='Escape'){if(panel?.opened)closeInventory?.(false);pause();return;}
  if(event.target instanceof Element&&event.target.closest('input,textarea,select,button,a'))return;
  if(!active||panel?.opened)return;
  if(event.code==='KeyF'){event.preventDefault();if(!event.repeat)interact?.();return;}
  if(event.code==='KeyG'&&!event.repeat){grab?.();return;}
  if(looting?.held&&(event.code==='KeyX'||event.code==='KeyZ')){
    event.preventDefault();if(!event.repeat){if(event.code==='KeyX')looting.rotateHeldX();else looting.rotateHeldZ();}return;
  }
  if(event.code==='KeyC'){if(!event.repeat)crouch=!crouch;return;}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat)jump=true;}
  keys.add(event.code);
},options);
window.addEventListener('keyup',event=>keys.delete(event.code),options);

async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable. Use a WebGPU-enabled browser on localhost.');
  const [engine,havok]=await Promise.all([createEngine(canvas,{msaaSamples:4,maxDevicePixelRatio:1.5}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine),world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  const lootTextures=createLootTestTextures(engine);
  const longLootTextures=createLootTestTextures(engine,'x');
  scene.clearColor={r:.52,g:.63,b:.7,a:1};
  let character:LiteCharacterController|undefined,cameraLean:LiteCameraLean|undefined;
  const characterGrid:LootGrid={id:'character',name:'Character',width:8,height:6,items:[]};
  const casters:Mesh[]=[];
  const dimensions=new WeakMap<BabylonLootHandle,Vec3>();
  const highlightMaterials=new Map<Mesh,{material:PbrMaterialProps;color:[number,number,number]}>();
  const adapter=createBabylonLootAdapter(world,{ignoreBody:()=>character?.physics.getBody(),dimensions:handle=>dimensions.get(handle)!,worldCollideMask:LOOT_COLLIDES_WITH});
  const session:ReturnType<typeof createLootWorld<BabylonLootHandle,PhysicsBody>>=createLootWorld({inventory,character:characterGrid,adapter,createItemHandle,
    view:()=>({position:camera.position,forward:forward(),yaw}),settings:{reach:LOOT_REACH},
    onEvent(event){const name=inventory.definition(event.item.type).name;
      message(event.type==='grabbed'?`Holding ${name}. Wheel adjusts distance; G drops.`:event.type==='picked-up'?`${name} added to inventory.`:
        event.type==='inventory-dropped'?`${name} dropped from inventory.`:`${name} dropped${event.onContact?' on contact':''}.`);}
  });
  looting=session;const {items,containers}=session;
  dispose=()=>{stopEngine(engine);cameraLean?.dispose();panel?.dispose();session.dispose();character?.dispose();
    disposePhysics(world);disposeScene(scene);lootTextures.dispose();longLootTextures.dispose();disposeEngine(engine);};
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
  function createItemHandle(item:LootItem):BabylonLootHandle{
    const {id}=item,type=item.type as LootType;
    const def=LOOT_TYPES[type],[w,h,d]=def.size;
    const textures=def.orientation.front.x===1?longLootTextures:lootTextures;
    const mesh=textures.mesh(def.shape,def.size);
    mesh.name=`loot-${id}`;mesh.position.set(0,-100,0);mesh.receiveShadows=true;
    mesh.material=createPbrMaterial({baseColorTexture:textures.texture,baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:.85});
    const color:[number,number,number]=[0,0,0];setPbrEmissive(mesh.material,color);
    highlightMaterials.set(mesh,{material:mesh.material,color});
    addToScene(scene,mesh);casters.push(mesh);
    if(ready)setShadowTaskCasterMeshes(shadows,casters.filter(m=>m.name!=='loot-ground'));
    const aggregate=createPhysicsAggregate(world,mesh,def.shape==='cylinder'?PhysicsShapeType.CYLINDER:PhysicsShapeType.BOX,{mass:LOOT_MASS_KG,friction:.7,restitution:.03});
    setPhysicsShapeFilterMembershipMask(world,aggregate.shape,LOOT_GROUP);
    setPhysicsShapeFilterCollideMask(world,aggregate.shape,LOOT_COLLIDES_WITH);
    const handle={mesh,...aggregate};dimensions.set(handle,{x:w,y:h,z:d});
    return handle;
  }
  function makeItem(id:string,type:LootType,position:Vec3,inInventory=false,quantity=1){
    const item:LootItem={id,type};if(quantity>1)item.quantity=quantity;
    const handle=createItemHandle(item),entry=session.registerItem(item,handle,inInventory?'inventory':'world');
    if(!inInventory)session.moveWorldItem(id,position);
    return entry;
  }
  makeItem('table-ration','ration',{x:-.9,y:1.02,z:2});
  makeItem('table-water','water',{x:0,y:1.08,z:2.15});
  makeItem('table-bandage','bandage',{x:.85,y:.96,z:2.1});
  makeItem('ground-battery','battery',{x:1.7,y:.12,z:4});
  makeItem('ground-tool','tool',{x:-1.25,y:.08,z:4.3});
  makeItem('ground-parts','parts',{x:2.4,y:.1,z:3.4});
  makeItem('ground-ammo','ammo',{x:4.2,y:.2,z:2.6},false,60);
  makeItem('ground-matches','matches',{x:4.8,y:.15,z:2.6},false,80);
  for(const [id,name,x,z,types] of [
    ['supply','Supply crate',-3,1.8,['ration','water','bandage','battery','tool','parts','bandage']],
    ['storage','Storage crate',3,0,['parts','water','ration','battery','tool']],
  ] as const){
    const object=box(`container-${id}`,x,.5,z,1.2,1,1,[.36,.42,.27]);
    const grid:LootGrid={id,name,width:6,height:5,items:[]};
    session.registerContainer(grid,object);
    types.forEach((type,i)=>{const item=makeItem(`${id}-${i}`,type,{x:0,y:-100,z:0},true);if(!addLoot(grid,item))throw Error('Container seed does not fit');});
  }
  // Prepare emissive support before Lite builds the materials. Only the active
  // target changes its small material UBO; no outline post-process is needed.
  const storage=containers.find(c=>c.grid.id==='storage')!.grid;
  addLoot(storage,makeItem('storage-ammo','ammo',{x:0,y:-100,z:0},true,90));
  addLoot(storage,makeItem('storage-matches','matches',{x:0,y:-100,z:0},true,80));

  for(const mesh of [...items.values()].map(i=>i.mesh).concat(containers.map(c=>c.mesh))){
    const material=mesh.material as PbrMaterialProps,color:[number,number,number]=[0,0,0];
    setPbrEmissive(material,color);highlightMaterials.set(mesh,{material,color});
  }
  const highlightColors={target:[.1,.32,.23],near:[.45,.19,.025],grace:[.06,.15,.3],held:[0,0,0]} as const;
  let highlighted:Mesh|undefined,highlightTone='';
  function highlight(mesh:Mesh|undefined,tone:keyof typeof highlightColors='target'){
    if(mesh===highlighted&&tone===highlightTone)return;
    const old=highlighted&&highlightMaterials.get(highlighted);
    if(old){old.color.fill(0);markMaterialUboDirty(old.material);}
    highlighted=mesh;highlightTone=tone;
    const next=mesh&&highlightMaterials.get(mesh);
    if(next){next.color[0]=highlightColors[tone][0];next.color[1]=highlightColors[tone][1];next.color[2]=highlightColors[tone][2];markMaterialUboDirty(next.material);}
  }
  character=new LiteCharacterController(world,{x:0,y:1.1,z:6},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5,
    collisionMembershipMask:PLAYER_GROUP,collisionCollideMask:~LOOT_GROUP});
  const player=character;let snapshot=player.snapshot(),eye=.65;
  const camera=createBankedFreeCamera({x:0,y:1.65,z:6},{x:0,y:1.2,z:2});camera.nearPlane=.04;camera.farPlane=70;camera.fov=1.18;scene.camera=camera;
  const lean=cameraLean=new LiteCameraLean(world,camera,()=>player.physics.getBody());
  const smoothing=new StepCameraSmoothing(player.config.maxStepHeight+player.config.stepSkin+player.config.radius);
  player.events.on('stepped',({height})=>smoothing.correct(height+player.config.stepSkin));
  player.events.on('snappedDown',({distance})=>smoothing.correct(-distance+player.config.stepSkin));player.events.on('jumped',()=>smoothing.reset());
  const forward=()=>({x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)});
  const dropHeld=()=>session.dropHeld();
  panel=createLootPanel({inventory,character:characterGrid,parent:document.body,title:'Looting lab',
    onClose:resume=>closeInventory?.(resume),onDrop:id=>session.dropFromInventory(id),
    onUse:({item})=>message(`${inventory.definition(item.type).name} used.`),signal:events.signal});
  closeInventory=resume=>{panel!.close();canvas.focus();if(resume)void walk();};
  openInventory=()=>{if(!ready)return;dropHeld();pause();panel!.open();};
  interact=()=>{
    const result=session.interact();
    if(result.type==='holding')message('Press G to drop the held item first.');
    else if(result.type==='container'){pause();panel!.open(result.container.grid);}
    else if(result.type==='full')message('Inventory full. Make room with Tab.');
  };
  grab=()=>{session.grab();};
  function recoverFallenPlayer(){dropHeld();keys.clear();jump=false;crouch=false;yaw=Math.PI;pitch=-.11;smoothing.reset();lean.reset();eye=.65;
    player.teleport({x:0,y:1.1,z:6});snapshot=player.snapshot();}
  onPhysicsAfterStep(world,dt=>{
    const previous=snapshot;smoothing.beginStep();
    const f=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,s=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    snapshot=player.step(dt,{move:{x:Math.sin(yaw)*f+Math.cos(yaw)*s,y:0,z:Math.cos(yaw)*f-Math.sin(yaw)*s},
      sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch,jumpPressed:active&&jump});jump=false;yaw+=snapshot.supportYawDelta;
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    if(snapshot.position.y<-10)recoverFallenPlayer();
    for(const item of items.values())if(item.state==='world'){
      if(item.mesh.position.y<-10)session.moveWorldItem(item.id,{x:1,y:1,z:4});
    }
  });
  onBeforeRender(scene,delta=>{
    const dt=Math.min(.1,delta/1000);eye+=((snapshot.stance==='crouching'?.35:.65)-eye)*(1-Math.exp(-18*dt));
    lean.update(dt,{origin:{x:snapshot.position.x,y:snapshot.position.y+eye+smoothing.update(dt),z:snapshot.position.z},yaw,pitch,
      amount:active&&!panel!.opened?Number(keys.has('KeyE'))-Number(keys.has('KeyQ')):0});
    const enabled=active&&!panel!.opened;
    const {held,target,grace,nearSurface,graceRemaining,heldDistance,state:feedback}=session.update(dt,enabled),prompt=el('loot-prompt');
    prompt.hidden=feedback==='none';prompt.dataset.state=feedback;el('crosshair').dataset.state=feedback;
    highlight(enabled?(held?.mesh??target?.mesh):undefined,grace?'grace':nearSurface?'near':held?'held':'target');
    if(feedback==='dropped')prompt.textContent='Released on contact';
    else if(held){
      const status=grace?`Pickup grace · ${graceRemaining.toFixed(1)} s`:nearSurface?'Near surface — contact will drop item':'Contact will release item';
      prompt.textContent=`${inventory.definition(held.type).name} · ${status} · G drop · X rotate X · Z rotate Z · Wheel ${heldDistance.toFixed(1)} m`;
    }else if(target)prompt.textContent='grid' in target?`${target.grid.name} · F open`:`${inventory.definition(target.type).name} · ${formatLootWeight(inventory.itemWeightGrams(target))} · F take · G grab`;
    el('holding').textContent=held?inventory.definition(held.type).name:'Nothing';el('item-count').textContent=String(characterGrid.items.length);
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
