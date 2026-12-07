import './controller-test.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController} from '@bjs-cc/litecc';
import {addToScene,createEngine,createSceneContext,createBankedFreeCamera,createGround,createBox,createCylinder,createSphere,createMeshFromData,
  createPbrMaterial,enableMaterialPlugins,createDirectionalLight,createHemisphericLight,createCsmDirectionalShadowGenerator,
  createHavokWorld,createPhysicsAggregate,createPhysicsShape,createPhysicsBody,setPhysicsBodyShape,setPhysicsBodyPrestepType,PhysicsMotionType,PhysicsPrestepType,
  shapeCast,releasePhysicsShape,PhysicsShapeType,onPhysicsAfterStep,onBeforeRender,
  registerSceneWithShadowSupport,setShadowTaskCasterMeshes,startEngine,stopEngine,resizeEngine,
  disposePhysics,disposeScene,disposeEngine,decodeError,type Mesh} from '@babylonjs/lite';
import {StepCameraSmoothing} from './step-camera';
import {Headbob} from './headbob';
import {CHARACTER_PHYSICS} from './character-physics';
import {JUMP_RAMP,JUMP_LIP,jumpRampGeometry,jumpRampAngle,jumpRampPoint} from './jump-ramp';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const motionDefaults={leanEnabled:true,leanDistance:.35,leanAngle:12,leanTime:.18,headbob:50};
const motion={...motionDefaults};
document.querySelector<HTMLDivElement>('#app')!.innerHTML=`
  <header><strong>CABIN<small>CHARACTER CONTROLLER LAB</small></strong>
    <span id="status" role="status">Preparing physics</span>
    <a href="./installations.html">Installation test</a><a href="./">Main world</a>
    <a href="./looting.html">Looting test</a>
    <a href="./footsteps.html">Footsteps test</a>
    <button id="motion-toggle" aria-expanded="true" aria-controls="motion-settings">Camera settings</button>
    <button id="reset" disabled>Reset · R</button><button id="walk" disabled>Loading…</button></header>
  <div id="crosshair"></div><p id="message">Click Walk to capture the mouse. Esc releases it.</p>
  <aside id="motion-settings" aria-label="Camera motion settings"><h1>Camera motion</h1>
    <p>Press Esc to release the mouse and tune.</p>
    <label class="motion-check"><input id="lean-enabled" type="checkbox" checked> Enable lean · hold Q / E</label>
    <label class="motion-control" for="lean-distance">Lean distance <output id="lean-distance-value"></output>
      <input id="lean-distance" type="range" min="0" max="0.5" step="0.01" value=".35"></label>
    <label class="motion-control" for="lean-angle">Lean angle <output id="lean-angle-value"></output>
      <input id="lean-angle" type="range" min="0" max="20" step="1" value="12"></label>
    <label class="motion-control" for="lean-time">Lean transition <output id="lean-time-value"></output>
      <input id="lean-time" type="range" min="0.05" max="0.5" step="0.01" value=".18"></label>
    <label class="motion-control" for="headbob">Headbob intensity <output id="headbob-value"></output>
      <input id="headbob" type="range" min="0" max="100" step="1" value="50"></label>
    <p>0% off · 50% moderate · 100% strong.<br>Grounded steps, longer sprint strides, soft landing; reduced while crouched.</p>
    <button id="motion-reset">Reset camera settings</button></aside>
  <aside><h1>40 × 40 m</h1><p>1 m grid · bold lines every 5 m<br>All obstacles use Havok collision.</p>
    <ul><li>Blue boxes: 0.5 m and 1 m high</li><li>Cylinder: 1.8 m high · Ø 1 m</li><li>Sphere: Ø 2 m</li><li>Orange ramp: 20°</li><li>Red slide: 60° · curved 20° jump lip</li><li>Four steps: 0.2 m rise · 0.5 m tread<br>Continuous ramp collider</li><li>Frame: 1.5 m clear height</li></ul>
    <button id="slide-start" disabled>Go to sliding ramp</button>
    <button id="lift-start" disabled>Go to lift</button><p id="lift-state">Lift: waiting at ground level</p>
    <dl><div><dt>Capsule height / radius</dt><dd id="capsule"></dd></div>
      <div><dt>Grounded / sliding</dt><dd id="contact">—</dd></div>
      <div><dt>Horizontal speed</dt><dd id="speed">0 m/s</dd></div>
      <div><dt>Vertical speed</dt><dd id="vertical">0 m/s</dd></div>
      <div><dt>Last event</dt><dd id="event">—</dd></div></dl></aside>
  <footer><span id="position">X 0 · Y 0 · Z 0</span><span id="stance">STANDING</span>
    <span>WASD move · Mouse look · Shift run · Space jump · C crouch · Z crawl · Hold Q / E lean · R reset</span></footer>`;
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),options={signal:events.signal},keys=new Set<string>();
let active=false,ready=false,jump=false,crouch=false,crawl=false,yaw=Math.PI,pitch=-.16,dragging=false,lastX=0,lastY=0;
let reset:(()=>void)|undefined,dispose:(()=>void)|undefined;
function pause(){active=false;keys.clear();jump=false;dragging=false;
  if(ready)el('walk').textContent='Walk';
  if(document.pointerLockElement===canvas)document.exitPointerLock();
}
async function walk(){if(!ready)return;active=true;canvas.focus();el('walk').textContent='Pause';
  try{await canvas.requestPointerLock();el('message').hidden=true;}
  catch{el('message').hidden=false;el('message').textContent='Mouse capture unavailable: hold left mouse to look, WASD to move.';}
}
el('walk').addEventListener('click',()=>active?pause():void walk(),options);
canvas.addEventListener('click',()=>{if(!active)void walk();},options);
el('reset').addEventListener('click',()=>{reset?.();canvas.focus();},options);
el('motion-toggle').addEventListener('click',()=>{
  pause();const panel=el('motion-settings');panel.hidden=!panel.hidden;
  el('motion-toggle').setAttribute('aria-expanded',String(!panel.hidden));
},options);
el('motion-settings').addEventListener('focusin',()=>{if(active)pause();},options);
const motionControls=[
  {id:'lean-distance',key:'leanDistance',format:(v:number)=>`${v.toFixed(2)} m`},
  {id:'lean-angle',key:'leanAngle',format:(v:number)=>`${v.toFixed(0)}°`},
  {id:'lean-time',key:'leanTime',format:(v:number)=>`${v.toFixed(2)} s`},
  {id:'headbob',key:'headbob',format:(v:number)=>`${v.toFixed(0)}%`},
] as const;
function syncMotion(){
  (el('lean-enabled') as HTMLInputElement).checked=motion.leanEnabled;
  for(const c of motionControls){(el(c.id) as HTMLInputElement).value=String(motion[c.key]);el(`${c.id}-value`).textContent=c.format(motion[c.key]);}
}
for(const c of motionControls)el(c.id).addEventListener('input',()=>{
  const input=el(c.id) as HTMLInputElement,value=input.valueAsNumber;
  if(Number.isFinite(value))motion[c.key]=Math.max(Number(input.min),Math.min(Number(input.max),value));
  syncMotion();
},options);
el('lean-enabled').addEventListener('change',()=>{motion.leanEnabled=(el('lean-enabled') as HTMLInputElement).checked;},options);
el('motion-reset').addEventListener('click',()=>{Object.assign(motion,motionDefaults);syncMotion();},options);
syncMotion();
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},options);
window.addEventListener('blur',pause,options);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},options);
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){pause();return;}
  if(event.target instanceof Element&&event.target.closest('input,select,textarea,button,a'))return;
  if(event.code==='KeyR'&&!event.repeat){reset?.();return;}
  if(!active)return;
  if(event.code==='KeyC'){event.preventDefault();if(!event.repeat){crouch=crawl||!crouch;crawl=false;}return;}
  if(event.code==='KeyZ'){event.preventDefault();if(!event.repeat){crawl=!crawl;crouch=false;}return;}
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code))event.preventDefault();
  if(event.code==='Space'&&!event.repeat)jump=true;
  keys.add(event.code);
},options);
window.addEventListener('keyup',event=>keys.delete(event.code),options);
canvas.addEventListener('pointerdown',event=>{
  if(!active||event.button!==0||document.pointerLockElement===canvas)return;
  dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);
},options);
window.addEventListener('pointerup',()=>{dragging=false;},options);
window.addEventListener('mousemove',event=>{
  if(!active)return;const locked=document.pointerLockElement===canvas;if(!locked&&!dragging)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;
  pitch=Math.max(-1.45,Math.min(1.45,pitch-(locked?event.movementY:event.clientY-lastY)*.002));
  lastX=event.clientX;lastY=event.clientY;
},options);

async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable. Open this page in a WebGPU-enabled browser on localhost.');
  const [engine,havok]=await Promise.all([createEngine(canvas,{msaaSamples:4,maxDevicePixelRatio:1.5}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine);
  scene.clearColor={r:.55,g:.65,b:.73,a:1};
  const world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  const leanShape=createPhysicsShape(world,{type:PhysicsShapeType.SPHERE,parameters:{radius:.1}});
  let character:LiteCharacterController|undefined;
  dispose=()=>{stopEngine(engine);character?.dispose();releasePhysicsShape(world,leanShape);disposePhysics(world);disposeScene(scene);disposeEngine(engine);};
  const ambient=createHemisphericLight([0,1,0],.75);addToScene(scene,ambient);
  const sun=createDirectionalLight([-.5,-.8,.35],1.3);addToScene(scene,sun);
  const shadow=createCsmDirectionalShadowGenerator(engine,sun,{mapSize:1024,numCascades:2,shadowMaxZ:55,stabilizeCascades:true,worldSpaceBias:.008});
  sun.shadowGenerator=shadow;
  const material=(rgb:[number,number,number])=>createPbrMaterial({baseColorFactor:[...rgb,1],metallicFactor:0,roughnessFactor:.85});
  const blue=material([.18,.42,.62]),orange=material([.72,.36,.13]),green=material([.23,.48,.38]);
  // UVs are measured in metres; derivatives keep the grid readable in the distance.
  const grid=createPbrMaterial({metallicFactor:0,roughnessFactor:1,plugins:[{
    name:'controller-metre-grid',getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
      let gridUV=input.uv;
      let gridWidth=max(fwidth(gridUV),vec2f(0.0001));
      let minorDistance=abs(fract(gridUV+0.5)-0.5)/gridWidth;
      let majorDistance=abs(fract(gridUV/5.0+0.5)-0.5)*5.0/gridWidth;
      let minorLine=1.0-clamp(min(minorDistance.x,minorDistance.y),0.0,1.0);
      let majorLine=1.0-clamp(min(majorDistance.x,majorDistance.y)/1.6,0.0,1.0);
      baseColor=mix(vec3f(0.36,0.42,0.46),vec3f(0.19,0.24,0.28),minorLine*0.65);
      baseColor=mix(baseColor,vec3f(0.09,0.14,0.18),majorLine*0.8);
    `}:null,
  }]});
  enableMaterialPlugins(scene);
  const ground=createGround(engine,{width:40,height:40,uvScale:[40,40]});
  ground.name='controller-grid-ground';ground.material=grid;ground.receiveShadows=true;addToScene(scene,ground);
  const groundShape=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:ground});
  createPhysicsAggregate(world,ground,PhysicsShapeType.MESH,{shape:groundShape,mass:0,friction:.8,restitution:0});
  const obstacles:Mesh[]=[];
  function solid(mesh:Mesh,name:string,x:number,y:number,z:number,type:PhysicsShapeType,mat=blue,collidable=true){
    mesh.name=name;mesh.position.set(x,y,z);mesh.material=mat;mesh.receiveShadows=true;addToScene(scene,mesh);
    if(collidable)createPhysicsAggregate(world,mesh,type,{mass:0,friction:.8,restitution:0});obstacles.push(mesh);return mesh;
  }
  function box(name:string,x:number,z:number,w:number,h:number,d:number,bottom=0,mat=blue,collidable=true){
    return solid(createBox(engine,{width:w,height:h,depth:d}),name,x,bottom+h/2,z,PhysicsShapeType.BOX,mat,collidable);
  }
  box('box-0.5m',-3,0,2,.5,2);box('box-1m',-6,-4,2,1,2);
  solid(createCylinder(engine,{diameter:1,height:1.8,tessellation:32}),'cylinder-1.8m',0,.9,-5,PhysicsShapeType.CYLINDER,green);
  solid(createSphere(engine,{diameter:2,segments:24}),'sphere-2m',4,1,-4,PhysicsShapeType.SPHERE,green);
  const angle=20*Math.PI/180,ramp=createBox(engine,{width:2.5,height:.3,depth:5});
  ramp.rotation.x=angle;
  solid(ramp,'ramp-20deg',7,2.5*Math.sin(angle)+.15*Math.cos(angle),3,PhysicsShapeType.BOX,orange);
  // Above the controller's 50° walkable slope limit: use the normal Havok
  // sliding response, without an artificial movement force.
  const slideAngle=Math.PI/3,slideHeight=8*Math.sin(slideAngle),red=material([.65,.2,.16]);
  const slideRamp=createBox(engine,{width:3,height:.3,depth:8});slideRamp.rotation.x=slideAngle;
  // Top face runs from (z=-10,y=slideHeight) to (z=-6,y=0).
  solid(slideRamp,'sliding-ramp-60deg',-12,slideHeight/2-.15*Math.cos(slideAngle),-8-.15*Math.sin(slideAngle),PhysicsShapeType.BOX,red);
  const jumpData=jumpRampGeometry();
  const jumpRamp=createMeshFromData(engine,'sliding-ramp-jump-lip',jumpData.positions,jumpData.normals,jumpData.indices);
  jumpRamp.material=red;jumpRamp.receiveShadows=true;addToScene(scene,jumpRamp);obstacles.push(jumpRamp);
  const jumpShape=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:jumpRamp});
  createPhysicsAggregate(world,jumpRamp,PhysicsShapeType.MESH,{shape:jumpShape,mass:0,friction:.8,restitution:0});
  box('sliding-ramp-platform',-12,-11.5,3,slideHeight,3,0,red);
  const lift=createBox(engine,{width:3,height:.4,depth:3});
  lift.name='sliding-ramp-lift';lift.position.set(-15,0,-11.5);
  lift.material=material([.78,.59,.16]);lift.receiveShadows=true;addToScene(scene,lift);obstacles.push(lift);
  const liftBody=createPhysicsBody(world,lift,PhysicsMotionType.ANIMATED);
  setPhysicsBodyShape(world,liftBody,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:3,y:.4,z:3}}}));
  setPhysicsBodyPrestepType(liftBody,PhysicsPrestepType.ACTION);
  // Adjacent edges meet at x=-13.5. At the upper stop both deck surfaces
  // are exactly slideHeight, so the player can walk straight onto the landing.
  const liftTravel=slideHeight-.2,waitTime=4,travelTime=6,cycleTime=2*(waitTime+travelTime);
  let liftTime=0;
  onBeforeRender(scene,delta=>{
    liftTime=(liftTime+Math.min(delta/1000,.1))%cycleTime;
    let fraction=0,state='Ground · board from the front';
    if(liftTime>=waitTime&&liftTime<waitTime+travelTime){
      const t=(liftTime-waitTime)/travelTime;fraction=.5-.5*Math.cos(Math.PI*t);state='Going up';
    }else if(liftTime>=waitTime+travelTime&&liftTime<2*waitTime+travelTime){fraction=1;state='Top · exit onto the red landing';}
    else if(liftTime>=2*waitTime+travelTime){
      const t=(liftTime-2*waitTime-travelTime)/travelTime;fraction=.5+.5*Math.cos(Math.PI*t);state='Going down';
    }
    lift.position.y=fraction*liftTravel;
    el('lift-state').textContent=`Lift: ${state}`;
  });
  // Visible treads have no separate bodies. A closed convex wedge supplies
  // one continuous support surface, with a buried toe and flat upper landing.
  for(let i=0;i<4;i++)box(`step-${i+1}`, -7,3-i*.5,2,(i+1)*.2,.5,0,orange,false);
  const stairPositions=new Float32Array(30);
  const stairRows=[ [3.75,-.15],[3.75,-.02],[1.75,.805],[1.25,-.15],[1.25,.805] ];
  stairRows.forEach(([z,y],row)=>{for(let side=0;side<2;side++)stairPositions.set([-8+side*2,y,z],row*6+side*3);});
  const stairIndices=new Uint32Array([2,3,4,3,5,4,4,5,8,5,9,8,0,6,1,1,6,7,
    0,1,2,1,3,2,6,8,7,7,8,9,0,2,4,0,4,8,0,8,6,1,7,9,1,9,5,1,5,3]);
  const stairCollider=createMeshFromData(engine,'stairs-ramp-collider',stairPositions,new Float32Array(30),stairIndices);
  stairCollider.visible=false;stairCollider.pickable=false;addToScene(scene,stairCollider);
  const stairShape=createPhysicsShape(world,{type:PhysicsShapeType.CONVEX_HULL,mesh:stairCollider});
  createPhysicsAggregate(world,stairCollider,PhysicsShapeType.CONVEX_HULL,{shape:stairShape,mass:0,friction:.8,restitution:0});
  // Crouched height is 1.15 m. Havok can retain 0.15 m contact clearance
  // (keepDistance + keepContactTolerance) on both floor and lintel.
  // A 1.5 m opening leaves room for those margins; standing cannot fit.
  box('frame-left',2,2,.25,1.75,.5,0,green);box('frame-right',4,2,.25,1.75,.5,0,green);
  box('frame-lintel',3,2,2.25,.25,.5,1.5,green);
  setShadowTaskCasterMeshes(shadow,obstacles);
  character=new LiteCharacterController(world,{x:0,y:1.1,z:9},{...CHARACTER_PHYSICS,standingHeight:1.65,crawlingHeight:.65,radius:.25,walkSpeed:3,sprintSpeed:5.5});
  const player=character;let snapshot=player.snapshot(),eye=.65,lean=0,slideMomentum=0;
  const headbob=new Headbob();
  const camera=createBankedFreeCamera({x:0,y:1.65,z:9},{x:0,y:1,z:0});camera.nearPlane=.05;camera.farPlane=100;camera.fov=1.18;scene.camera=camera;
  const smoothing=new StepCameraSmoothing(player.config.maxStepHeight+player.config.stepSkin+player.config.radius);
  const event=(name:string)=>{el('event').textContent=name;};
  player.events.on('stepped',({height})=>{smoothing.correct(height+player.config.stepSkin);event(`Step ${height.toFixed(2)} m`);});
  player.events.on('snappedDown',({distance})=>{smoothing.correct(-distance+player.config.stepSkin);event(`Snap ${distance.toFixed(2)} m`);});
  player.events.on('jumped',()=>{smoothing.reset();event('Jump');});
  player.events.on('landed',({velocity})=>{if(active)headbob.land(velocity);event('Landed');});
  reset=()=>{keys.clear();jump=false;crouch=false;crawl=false;yaw=Math.PI;pitch=-.16;eye=.65;lean=0;slideMomentum=0;headbob.reset();smoothing.reset();player.teleport({x:0,y:1.1,z:9});snapshot=player.snapshot();event('Reset');};
  el('slide-start').addEventListener('click',()=>{
    reset?.();yaw=0;pitch=-.45;player.teleport({x:-12,y:slideHeight+1.1,z:-11.5});snapshot=player.snapshot();
    event('Sliding ramp');canvas.focus();
  },options);
  el('lift-start').addEventListener('click',()=>{
    reset?.();yaw=Math.PI;pitch=-.12;player.teleport({x:-15,y:1.1,z:-8.8});snapshot=player.snapshot();
    event('Lift boarding');canvas.focus();
  },options);
  el('capsule').textContent=`${player.config.standingHeight} / ${player.config.radius} m`;
  onPhysicsAfterStep(world,dt=>{
    const previous=snapshot;smoothing.beginStep();
    const forward=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0;
    const strafe=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    const p=previous.position,onLane=Math.abs(p.x-JUMP_RAMP.x)<JUMP_RAMP.width/2-.1;
    if(!onLane||p.z<JUMP_RAMP.startZ-3||p.z>JUMP_LIP.z+.5)slideMomentum=0;
    if(onLane&&previous.sliding&&p.z<JUMP_LIP.z)slideMomentum=Math.max(slideMomentum,Math.min(8,Math.hypot(previous.velocity.y,previous.velocity.z)));
    const a=jumpRampAngle(p.z),surface=jumpRampPoint(a);
    const height=previous.stance==='crawling'?player.config.crawlingHeight:previous.stance==='crouching'?player.config.crouchingHeight:player.config.standingHeight;
    const onCurve=onLane&&p.z>=JUMP_RAMP.startZ-.15&&p.z<=JUMP_LIP.z+.1&&Math.abs(p.y-height/2-surface.y)<.65;
    // The ordinary controller brakes on walkable surfaces. Preserve only this
    // slide's acquired forward momentum while traversing the curved transition.
    const coast=onCurve&&slideMomentum>1;
    const move={x:Math.sin(yaw)*forward+Math.cos(yaw)*strafe,y:0,z:Math.cos(yaw)*forward-Math.sin(yaw)*strafe};
    if(coast){move.z=Math.max(1,move.z);}
    snapshot=player.step(dt,{move,speed:coast?slideMomentum*Math.cos(a):undefined,
      sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch,crawl,jumpPressed:active&&jump});
    if(coast&&snapshot.position.z>=JUMP_LIP.z-.1&&snapshot.velocity.z>0&&snapshot.stance!=='crawling'){
      const speed=Math.max(5,Math.min(8,slideMomentum)),v=snapshot.velocity;
      // Explicit takeoff intent preserves this upward impulse through LiteCC's
      // ordinary ledge handling. No teleport or repeated boost while airborne.
      player.addImpulse({x:0,y:Math.max(2.8,speed*Math.sin(JUMP_RAMP.endAngle))-v.y,
        z:speed*Math.cos(JUMP_RAMP.endAngle)-v.z});
      snapshot=player.snapshot();slideMomentum=0;smoothing.reset();event('Ramp takeoff');
    }
    jump=false;yaw+=snapshot.supportYawDelta;
    const travelled=Math.hypot(snapshot.position.x-previous.position.x,snapshot.position.z-previous.position.z);
    headbob.advance(dt,{distance:travelled<player.config.sprintSpeed*dt*2?travelled:0,
      grounded:snapshot.grounded,active,crouching:snapshot.stance!=='standing',
      sprinting:keys.has('ShiftLeft')||keys.has('ShiftRight')});
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    if(snapshot.position.y<-8)reset?.();
  });
  onBeforeRender(scene,delta=>{
    const dt=Math.min(delta/1000,.1);
    if(active){yaw+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*dt*1.5;
      pitch=Math.max(-1.45,Math.min(1.45,pitch+(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt));}
    const eyeOffset=snapshot.stance==='crawling'?.18:snapshot.stance==='crouching'?.35:.65;
    eye+=(eyeOffset-eye)*(1-Math.exp(-18*dt));
    const requestedLean=active&&motion.leanEnabled?Number(keys.has('KeyE'))-Number(keys.has('KeyQ')):0;
    lean+=(requestedLean-lean)*(1-Math.exp(-2.2/motion.leanTime*dt));
    const bob=headbob.sample(dt,motion.headbob);
    const right={x:Math.cos(yaw),z:-Math.sin(yaw)};
    const origin={x:snapshot.position.x,y:snapshot.position.y+eye+smoothing.update(dt),z:snapshot.position.z};
    const lateral=lean*motion.leanDistance+bob.x,vertical=bob.y-lean*lean*.04;
    const end={x:origin.x+right.x*lateral,y:origin.y+vertical,z:origin.z+right.z*lateral};
    const distance=Math.hypot(lateral,vertical);let clearance=1;
    if(distance>.0001){
      // Sweep a small head volume, ignoring our own capsule. Clamp after easing
      // so a newly encountered wall retracts the view immediately.
      const hit=shapeCast(world,{shape:leanShape,rotation:{x:0,y:0,z:0,w:1},startPosition:origin,endPosition:end,ignoreBody:player.physics.getBody()});
      if(hit.hasHit){clearance=Math.max(0,hit.fraction-.02/distance);lean*=clearance;}
    }
    camera.position.set(origin.x+right.x*lateral*clearance,origin.y+vertical*clearance,origin.z+right.z*lateral*clearance);
    camera.target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
    const roll=lean*motion.leanAngle*Math.PI/180+bob.roll*clearance,cosRoll=Math.cos(roll),sinRoll=Math.sin(roll);
    camera.upVector.set(-Math.sin(yaw)*Math.sin(pitch)*cosRoll+right.x*sinRoll,
      Math.cos(pitch)*cosRoll,-Math.cos(yaw)*Math.sin(pitch)*cosRoll+right.z*sinRoll);
    const p=snapshot.position;el('position').textContent=`X ${p.x.toFixed(2)} · Y ${p.y.toFixed(2)} · Z ${p.z.toFixed(2)} m`;
    el('stance').textContent=snapshot.stance.toUpperCase();el('contact').textContent=`${snapshot.grounded?'Yes':'No'} / ${snapshot.sliding?'Yes':'No'}`;
    el('speed').textContent=`${snapshot.horizontalSpeed.toFixed(2)} m/s`;el('vertical').textContent=`${snapshot.velocity.y.toFixed(2)} m/s`;
  });
  window.addEventListener('resize',()=>resizeEngine(engine),options);
  await registerSceneWithShadowSupport(scene);await startEngine(engine);
  ready=true;for(const id of ['walk','reset','slide-start','lift-start'])(el(id) as HTMLButtonElement).disabled=false;
  el('walk').textContent='Walk';el('status').textContent='Controller ready';
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';el('message').hidden=false;el('message').textContent=decodeError(error);});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
