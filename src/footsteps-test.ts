import './footsteps-test.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController,LiteCameraLean} from '@bjs-cc/litecc';
import {addToScene,createEngine,createSceneContext,createBankedFreeCamera,createBox,createSphere,createMeshFromData,createPbrMaterial,
  createTexture2DFromPixels,releaseTexture,createDirectionalLight,createHemisphericLight,createCsmDirectionalShadowGenerator,setShadowTaskCasterMeshes,
  createHavokWorld,createPhysicsAggregate,PhysicsShapeType,setPhysicsShapeFilterMembershipMask,physicsRaycast,
  createAudioEngineAsync,unlockAudioEngineAsync,disposeAudioEngine,onPhysicsAfterStep,onBeforeRender,
  registerSceneWithShadowSupport,startEngine,stopEngine,resizeEngine,disposePhysics,disposeScene,disposeEngine,decodeError,
  type PhysicsBody,type Mesh,type Texture2D} from '@babylonjs/lite';
import {createFootsteps,createFoliageRustle,FOOTSTEP_DEFAULTS,type FootstepEvent} from './footsteps';
import {createFootstepAudio} from './footsteps/babylon-audio';
import {createDemoFootstepBanks,FOOTSTEP_DEMO_SURFACES} from './footsteps-demo-banks';
import {StepCameraSmoothing} from './step-camera';
import {CHARACTER_PHYSICS} from './character-physics';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const surfaces=FOOTSTEP_DEMO_SURFACES.map((surface,i)=>({...surface,x:(i%3-1)*11,z:(1-Math.floor(i/3))*14}));
document.querySelector<HTMLElement>('#app')!.innerHTML=`<header><strong>CABIN<small>FOOTSTEPS LAB</small></strong>
  <span id="status" role="status">Preparing surfaces and audio</span><a href="./index.html">All demos</a><a href="./inst_1k.html">Installation 1K</a><a href="./controller.html">Controller test</a><a href="./looting.html">Looting test</a>
  <a href="./newgrass.html">KTX grass</a><a href="./pg-plants.html">PG plants</a>
  <button id="settings-toggle" aria-expanded="true">Sound settings</button><button id="walk" disabled>Loading…</button></header>
  <div id="crosshair"></div><p id="message">Click Walk or a surface button to enable sound and capture the mouse. Esc releases it.</p>
  <aside id="footsteps-settings"><h1>Footsteps</h1><p>Choose a surface to start there. Walk between the colored lanes to compare.</p>
    <div class="surface-buttons">${surfaces.map(s=>`<button data-surface="${s.id}" disabled style="--surface-color:rgb(${s.color.map(v=>v*255).join(',')})">${s.label}</button>`).join('')}</div>
    <label class="motion-check"><input id="sound-enabled" type="checkbox" checked> Footsteps enabled</label>
    <label class="motion-check"><input id="landings-enabled" type="checkbox" checked> Landing sounds</label>
    <label class="motion-control">Volume <output id="volume-value"></output><input id="volume" type="range" min="0" max="2" step=".05" value="1"></label>
    <label class="motion-control">Walk step distance <output id="walk-distance-value"></output><input id="walk-distance" type="range" min=".6" max="2.5" step=".05" value="1.3"></label>
    <label class="motion-control">Run step distance <output id="run-distance-value"></output><input id="run-distance" type="range" min="1" max="3" step=".05" value="1.9"></label>
    <label class="motion-control">Pitch variation <output id="pitch-variation-value"></output><input id="pitch-variation" type="range" min="0" max=".08" step=".005" value=".025"></label>
    <label class="motion-check"><input id="foliage-enabled" type="checkbox" checked> Bush rustling</label>
    <label class="motion-control">Bush volume <output id="foliage-volume-value">65%</output><input id="foliage-volume" type="range" min="0" max="2" step=".05" value=".65"></label>
    <button id="bush-test" disabled>Try bushes · grass lane</button><p id="foliage-state">Walk through the green test bushes.</p>
    <button id="settings-reset">Reset sound settings</button><p id="audio-state" role="status">Loading the selected clips…</p></aside>
  <aside id="footstep-info"><h1 id="surface-name">Soil</h1><p id="surface-contact">Surface under your feet</p>
    <dl><div><dt>Movement</dt><dd id="movement">Standing</dd></div><div><dt>Speed</dt><dd id="speed">0 m/s</dd></div>
    <div><dt>Sounds played</dt><dd id="sound-count">0</dd></div><div><dt>Last impact</dt><dd id="last-kind">—</dd></div></dl>
    <p id="last-sound">Walk to hear the current surface.</p><p>The raised wooden pad in the rock lane tests standing on a prop above another surface.</p></aside>
  <footer><span id="position"></span><span>WASD move · Mouse look · Shift run · Space jump · C crouch · Z crawl · Hold Q / E lean · Esc pause</span></footer>`;
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),listener={signal:events.signal},keys=new Set<string>();
let ready=false,active=false,jump=false,crouch=false,crawl=false,landings=true,yaw=Math.PI,pitch=-.22,dragging=false,lastX=0,lastY=0;
let dispose:(()=>void)|undefined,goTo:((id:string)=>void)|undefined;
let audioEngine:Awaited<ReturnType<typeof createAudioEngineAsync>>|undefined;
let audio:ReturnType<typeof createFootstepAudio>|undefined,footsteps:ReturnType<typeof createFootsteps>|undefined;
let foliageAudio:ReturnType<typeof createFootstepAudio>|undefined,foliage:ReturnType<typeof createFoliageRustle>|undefined;
let goToBushes:(()=>void)|undefined,foliageCount=0;
let soundCount=0,lastSound:FootstepEvent|undefined,currentSurface='dirt';
function pause(){active=false;keys.clear();jump=false;dragging=false;audio?.stop();footsteps?.reset();
  foliageAudio?.stop();foliage?.reset();
  if(ready)el('walk').textContent='Walk';if(document.pointerLockElement===canvas)document.exitPointerLock();}
async function walk(){
  if(!ready||!audioEngine)return;
  // Call resume directly in this user gesture, before awaiting pointer lock.
  const unlock=unlockAudioEngineAsync(audioEngine);active=true;canvas.focus();el('walk').textContent='Pause';
  try{await canvas.requestPointerLock();el('message').hidden=true;}catch{el('message').textContent='Hold left mouse to look. WASD moves; Esc pauses.';}
  try{await unlock;}catch(error){el('audio-state').textContent=`Audio unavailable: ${decodeError(error)}`;}
}
el('walk').addEventListener('click',()=>active?pause():void walk(),listener);
canvas.addEventListener('click',()=>{if(!active)void walk();},listener);
el('settings-toggle').addEventListener('click',()=>{pause();const panel=el('footsteps-settings');panel.hidden=!panel.hidden;el('settings-toggle').setAttribute('aria-expanded',String(!panel.hidden));},listener);
el('footsteps-settings').addEventListener('focusin',()=>{if(active)pause();},listener);
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-surface]'))button.addEventListener('click',()=>{goTo?.(button.dataset.surface!);void walk();},listener);
const controls=[['volume','volume'],['walk-distance','walkDistance'],['run-distance','runDistance'],['pitch-variation','pitchVariation']] as const;
function refreshSettings(){
  const settings=footsteps?.settings??FOOTSTEP_DEFAULTS;
  for(const [id,key] of controls){(el(id) as HTMLInputElement).value=String(settings[key]);el(`${id}-value`).textContent=key==='volume'?`${Math.round(settings[key]*100)}%`:key==='pitchVariation'?`±${(settings[key]*100).toFixed(1)}%`:`${settings[key].toFixed(2)} m`;}
  (el('sound-enabled') as HTMLInputElement).checked=settings.enabled;(el('landings-enabled') as HTMLInputElement).checked=landings;
}
for(const [id,key] of controls)el(id).addEventListener('input',()=>{const value=(el(id) as HTMLInputElement).valueAsNumber;if(Number.isFinite(value)){footsteps?.update({[key]:value});refreshSettings();}},listener);
el('sound-enabled').addEventListener('change',()=>{footsteps?.update({enabled:(el('sound-enabled') as HTMLInputElement).checked});audio?.stop();},listener);
el('landings-enabled').addEventListener('change',()=>{landings=(el('landings-enabled') as HTMLInputElement).checked;},listener);
el('foliage-enabled').addEventListener('change',()=>{foliage?.setEnabled((el('foliage-enabled') as HTMLInputElement).checked);foliageAudio?.stop();},listener);
el('foliage-volume').addEventListener('input',()=>{const value=(el('foliage-volume') as HTMLInputElement).valueAsNumber;foliage?.setVolume(value);el('foliage-volume-value').textContent=`${Math.round(value*100)}%`;},listener);
el('bush-test').addEventListener('click',()=>{goToBushes?.();void walk();},listener);
el('settings-reset').addEventListener('click',()=>{footsteps?.update({...FOOTSTEP_DEFAULTS});landings=true;foliage?.setEnabled(true);foliage?.setVolume(.65);foliageAudio?.stop();(el('foliage-enabled') as HTMLInputElement).checked=true;(el('foliage-volume') as HTMLInputElement).value='.65';el('foliage-volume-value').textContent='65%';refreshSettings();},listener);refreshSettings();
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},listener);
window.addEventListener('blur',pause,listener);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},listener);
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){pause();return;}
  if(!active||event.target instanceof Element&&event.target.closest('input,button,select,textarea,a'))return;
  if(event.code==='KeyC'){if(!event.repeat){crouch=crawl||!crouch;crawl=false;}return;}
  if(event.code==='KeyZ'){if(!event.repeat){crawl=!crawl;crouch=false;}return;}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat)jump=true;}
  keys.add(event.code);
},listener);
window.addEventListener('keyup',event=>keys.delete(event.code),listener);
canvas.addEventListener('pointerdown',event=>{if(event.button||!active||document.pointerLockElement===canvas)return;dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);},listener);
window.addEventListener('pointerup',()=>{dragging=false;},listener);
window.addEventListener('mousemove',event=>{if(!active)return;const locked=document.pointerLockElement===canvas;if(!locked&&!dragging)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;pitch=Math.max(-1.45,Math.min(1.45,pitch-(locked?event.movementY:event.clientY-lastY)*.002));lastX=event.clientX;lastY=event.clientY;},listener);

async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable. Open the lab in a WebGPU-enabled browser.');
  const [engine,havok,soundEngine]=await Promise.all([createEngine(canvas,{msaaSamples:4,maxDevicePixelRatio:1.5}),HavokPhysics({locateFile:()=>havokWasm}),createAudioEngineAsync({resumeOnInteraction:false,resumeOnPause:false})]);
  audioEngine=soundEngine;audio=createFootstepAudio(soundEngine);const banks=createDemoFootstepBanks(`${import.meta.env.BASE_URL}footsteps/`);
  const rustleSamples=Array.from({length:3},(_,i)=>`${import.meta.env.BASE_URL}footsteps/Footsteps_Grass/Foley_Grass/Footsteps_Grass_Tall_Movement_${String(i+1).padStart(2,'0')}.wav`);
  foliageAudio=createFootstepAudio(soundEngine,{maxVoices:2});
  foliage=createFoliageRustle({samples:rustleSamples,play:event=>{if(foliageAudio!.play(event)){foliageCount++;el('foliage-state').textContent=`Rustles: ${foliageCount} · ${event.sample.split('/').at(-1)}`;}}});
  const scene=createSceneContext(engine),world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0}),textures:Texture2D[]=[],casters:Mesh[]=[],materials=new Map<string,ReturnType<typeof createPbrMaterial>>();
  const surfaceByBody=new Map<PhysicsBody,string>();let player:LiteCharacterController|undefined,cameraLean:LiteCameraLean|undefined,closed=false;
  dispose=()=>{if(closed)return;closed=true;stopEngine(engine);cameraLean?.dispose();footsteps?.dispose();audio?.dispose();foliageAudio?.dispose();disposeAudioEngine(soundEngine);player?.dispose();disposePhysics(world);disposeScene(scene);textures.forEach(releaseTexture);disposeEngine(engine);};
  scene.clearColor={r:.56,g:.67,b:.72,a:1};addToScene(scene,createHemisphericLight([0,1,0],.9));
  const sun=createDirectionalLight([-.5,-.9,.3],1.2);addToScene(scene,sun);
  const shadows=createCsmDirectionalShadowGenerator(engine,sun,{mapSize:1024,numCascades:2,shadowMaxZ:45,stabilizeCascades:true,worldSpaceBias:.006});sun.shadowGenerator=shadows;
  for(const s of surfaces)materials.set(s.id,createPbrMaterial({baseColorFactor:[...s.color,1],roughnessFactor:s.id==='metal'?.45:s.id==='water'?.35:.95,metallicFactor:s.id==='metal'?.6:0}));
  function box(name:string,surface:string,x:number,y:number,z:number,width:number,height:number,depth:number){
    const mesh=createBox(engine,{width,height,depth});mesh.name=name;mesh.position.set(x,y,z);mesh.material=materials.get(surface)!;mesh.receiveShadows=true;addToScene(scene,mesh);casters.push(mesh);
    const aggregate=createPhysicsAggregate(world,mesh,PhysicsShapeType.BOX,{mass:0,friction:.8,restitution:0});setPhysicsShapeFilterMembershipMask(world,aggregate.shape,1);surfaceByBody.set(aggregate.body,surface);return aggregate;
  }
  box('test-floor','dirt',0,-.21,0,36,.4,48);
  for(const s of surfaces)box(`surface-${s.id}`,s.id,s.x,-.1,s.z,10,.2,12);
  box('wooden-pad-on-rock','wood',2,.1,-2,2,.2,3);
  // Non-collidable stand-ins: only nearby body overlap drives foliage audio.
  const grassLane=surfaces.find(s=>s.id==='grass')!;
  const bushVolumes=surfaces.filter(s=>s.id==='grass'||s.id==='dirt').flatMap(s=>[
    {x:s.x+2,z:s.z-1},{x:s.x+2,z:s.z-3.5},
  ]);
  const bushMaterial=createPbrMaterial({baseColorFactor:[.17,.31,.09,1],roughnessFactor:1,metallicFactor:0});
  for(const [i,b] of bushVolumes.entries())for(let j=0;j<3;j++){
    const mesh=createSphere(engine,{diameter:1.35,segments:8});mesh.name=`rustle-bush-${i}-${j}`;mesh.position.set(b.x+(j-1)*.35,.55+(j===1?.25:0),b.z);mesh.material=bushMaterial;mesh.receiveShadows=true;addToScene(scene,mesh);
  }
  for(const [x,z,w,d] of [[-18,0,.3,48],[18,0,.3,48],[0,-24,36,.3],[0,24,36,.3]])box('boundary','rock',x,.7,z,w,1.4,d);
  // One small atlas paints readable lane names without additional audio/scene dependencies.
  const labelCanvas=document.createElement('canvas');labelCanvas.width=512;labelCanvas.height=128*surfaces.length;const ctx=labelCanvas.getContext('2d')!;
  surfaces.forEach((s,i)=>{ctx.fillStyle='#172c3b';ctx.fillRect(0,i*128,512,128);ctx.fillStyle='#eef3df';ctx.font='bold 48px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(`${i+1}  ${s.label.toUpperCase()}`,256,i*128+64);});
  const labelTexture=createTexture2DFromPixels(engine,new Uint8Array(ctx.getImageData(0,0,labelCanvas.width,labelCanvas.height).data),labelCanvas.width,labelCanvas.height,{srgb:true,minFilter:'linear',magFilter:'linear'});textures.push(labelTexture);
  const labelMaterial=createPbrMaterial({baseColorTexture:labelTexture,roughnessFactor:1,metallicFactor:0,doubleSided:true});
  surfaces.forEach((s,i)=>{
    const z=s.z+2.5,positions=new Float32Array([s.x+3,.015,z-.7,s.x-3,.015,z-.7,s.x-3,.015,z+.7,s.x+3,.015,z+.7]);
    const uv0=(i*128+1)/labelCanvas.height,uv1=((i+1)*128-1)/labelCanvas.height;
    const label=createMeshFromData(engine,`label-${s.id}`,positions,new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),new Uint32Array([0,2,1,0,3,2]),new Float32Array([0,uv0,1,uv0,1,uv1,0,uv1]));label.material=labelMaterial;addToScene(scene,label);
  });
  player=new LiteCharacterController(world,{x:surfaces[0].x,y:1.1,z:surfaces[0].z+5.5},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5,collisionMembershipMask:4});
  const character=player;let snapshot=character.snapshot(),eye=.65,probeElapsed=0,landingArmed=false,airborneImpact=0;
  const camera=createBankedFreeCamera({x:snapshot.position.x,y:1.65,z:snapshot.position.z},{x:snapshot.position.x,y:1,z:snapshot.position.z-5});camera.nearPlane=.04;camera.farPlane=90;camera.fov=1.18;scene.camera=camera;
  const lean=cameraLean=new LiteCameraLean(world,camera,()=>character.physics.getBody());
  const smoothing=new StepCameraSmoothing(character.config.maxStepHeight+character.config.stepSkin+character.config.radius);
  character.events.on('stepped',({height})=>smoothing.correct(height+character.config.stepSkin));character.events.on('snappedDown',({distance})=>smoothing.correct(-distance+character.config.stepSkin));character.events.on('jumped',()=>smoothing.reset());
  function resolveSurface(){
    const p=character.physics.getPosition(),height=character.stance==='crawling'?character.config.crawlingHeight:character.stance==='crouching'?character.config.crouchingHeight:character.config.standingHeight;
    const feet=p.y-height/2,hit=physicsRaycast(world,{x:p.x,y:feet+.25,z:p.z},{x:p.x,y:feet-.4,z:p.z},{membership:1,collideWith:~4});
    currentSurface=hit.body?surfaceByBody.get(hit.body)??'dirt':'dirt';return currentSurface;
  }
  footsteps=createFootsteps({banks,fallbackSurface:'dirt',resolveSurface,play:event=>{
    if(audio!.play(event)){soundCount++;lastSound=event;el('sound-count').textContent=String(soundCount);el('last-kind').textContent=`${event.kind} · ${event.side}`;el('last-sound').textContent=event.sample.split('/').at(-1)!;}
  }});
  const gait=footsteps;refreshSettings();character.events.on('landed',({velocity})=>{
    // Native contact resolution can zero event velocity before it reaches the host.
    if(active&&landings&&landingArmed)gait.land(Math.max(0,-velocity,airborneImpact));airborneImpact=0;
  });
  goTo=id=>{
    const s=surfaces.find(s=>s.id===id);if(!s)return;pause();landingArmed=false;airborneImpact=0;crouch=false;crawl=false;yaw=Math.PI;pitch=-.22;eye=.65;smoothing.reset();
    character.teleport({x:s.x,y:1.1,z:s.z+5.5});snapshot=character.snapshot();lean.reset();gait.reset();currentSurface=s.id;
  };
  goToBushes=()=>{goTo?.('grass');character.teleport({x:grassLane.x+2,y:1.1,z:grassLane.z+1});snapshot=character.snapshot();};
  onPhysicsAfterStep(world,dt=>{
    const previous=snapshot;smoothing.beginStep();
    const forward=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,strafe=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0,sprinting=keys.has('ShiftLeft')||keys.has('ShiftRight');
    snapshot=character.step(dt,{move:{x:Math.sin(yaw)*forward+Math.cos(yaw)*strafe,y:0,z:Math.cos(yaw)*forward-Math.sin(yaw)*strafe},sprint:active&&sprinting,crouch,crawl,jumpPressed:active&&jump});jump=false;
    if(snapshot.grounded){landingArmed=true;airborneImpact=0;}else airborneImpact=Math.max(airborneImpact,-snapshot.velocity.y);
    gait.advance(dt,{distance:Math.hypot(snapshot.position.x-previous.position.x,snapshot.position.z-previous.position.z),moving:!!(forward||strafe),grounded:snapshot.grounded,sliding:snapshot.sliding,active,sprinting,stance:snapshot.stance});
    const height=snapshot.stance==='crawling'?character.config.crawlingHeight:snapshot.stance==='crouching'?character.config.crouchingHeight:character.config.standingHeight;
    const contact=bushVolumes.some(b=>Math.hypot(snapshot.position.x-b.x,snapshot.position.z-b.z)<1.05+character.config.radius&&snapshot.position.y-height/2<1.5&&snapshot.position.y+height/2>0);
    foliage!.advance(dt,{distance:Math.hypot(snapshot.position.x-previous.position.x,snapshot.position.z-previous.position.z),moving:!!(forward||strafe),active,contact});
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    probeElapsed+=dt;if(probeElapsed>=.1&&snapshot.grounded){probeElapsed=0;resolveSurface();}
    if(snapshot.position.y<-10)goTo?.('dirt');
  });
  onBeforeRender(scene,delta=>{
    const dt=Math.min(.1,delta/1000),targetEye=snapshot.stance==='crawling'?.18:snapshot.stance==='crouching'?.35:.65;eye+=(targetEye-eye)*(1-Math.exp(-18*dt));
    lean.update(dt,{origin:{x:snapshot.position.x,y:snapshot.position.y+eye+smoothing.update(dt),z:snapshot.position.z},yaw,pitch,
      amount:active?Number(keys.has('KeyE'))-Number(keys.has('KeyQ')):0});
    const s=surfaces.find(s=>s.id===currentSurface)!;el('surface-name').textContent=s.label;el('surface-contact').textContent=snapshot.grounded?'Surface under your feet':'Airborne — no walking sounds';
    for(const button of document.querySelectorAll<HTMLButtonElement>('[data-surface]'))button.setAttribute('aria-current',String(button.dataset.surface===currentSurface));
    el('speed').textContent=`${snapshot.horizontalSpeed.toFixed(2)} m/s`;el('movement').textContent=!active?'Paused':snapshot.stance==='crawling'?'Crawling':snapshot.stance==='crouching'?'Crouching':snapshot.horizontalSpeed>.1?(keys.has('ShiftLeft')||keys.has('ShiftRight')?'Running':'Walking'):'Standing';
    el('position').textContent=`X ${snapshot.position.x.toFixed(1)} · Y ${snapshot.position.y.toFixed(1)} · Z ${snapshot.position.z.toFixed(1)}`;
    if(ready)el('audio-state').textContent=soundEngine.state==='running'?`${audio!.loadedCount} selected clips ready`:'Click Walk or a surface to enable audio';
  });
  await Promise.all([audio.preload(banks),foliageAudio.preload({bush:{walk:rustleSamples}})]);if(closed)return;el('audio-state').textContent=`${audio.loadedCount} selected clips ready`;
  setShadowTaskCasterMeshes(shadows,casters.filter(m=>m.name==='wooden-pad-on-rock'||m.name==='boundary'));
  await registerSceneWithShadowSupport(scene);await startEngine(engine);
  window.addEventListener('resize',()=>resizeEngine(engine),listener);ready=true;el('status').textContent='Footsteps ready';el('walk').textContent='Walk';
  (el('walk') as HTMLButtonElement).disabled=false;for(const button of document.querySelectorAll<HTMLButtonElement>('[data-surface]'))button.disabled=false;
  (el('bush-test') as HTMLButtonElement).disabled=false;
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';el('message').hidden=false;el('message').textContent=decodeError(error);});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
