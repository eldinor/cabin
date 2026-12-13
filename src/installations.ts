import {createLightingPanel} from './lighting-panel';
import {createLightsPanel} from './lights-panel';
import {createPostProcessPanel} from './postprocess-panel';
import {createWind} from './wind';
import {createWindPanel} from './wind-panel';
import './style.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import { addToScene, createBox, createMeshFromData, createPbrMaterial,setPbrEmissive, createEngine, createBankedFreeCamera,enableMaterialPlugins,
  createHavokWorld, createSceneContext, createPhysicsAggregate,
  createPhysicsShape, createPhysicsBody, createTransformNode, setPhysicsBodyShape, PhysicsMotionType,
  PhysicsShapeType, onBeforeRender, onPhysicsAfterStep, startEngine, stopEngine, resizeEngine,
  disposeEngine, disposeScene, disposePhysics, physicsRaycast, decodeError,registerSceneWithShadowSupport } from '@babylonjs/lite';
import { LiteCharacterController, LiteCameraLean } from '@bjs-cc/litecc';
import { addCabin, CABIN_FILE } from './cabin';
import { FENCE_YARD } from './fence';
import { createModelEditor } from './model-editor';
import { clamp,sampleHeight } from './terrain';
import { createInstallationTerrain,INSTALLATION_GROUND } from './installation-terrain';
import {addInstallationWater,INSTALLATION_WATER_LEVEL} from './installation-lake';
import { createForestGroundMaterial } from './forest-ground-material';
import { createParallaxPanel } from './parallax-panel';
import { addInstallationDecals } from './mesh-decals';
import {addInstallationTrunks} from './trunks';

// Keep the prepared variants available, without loading or colliding them for now.
const INSTALLATION_TRUNKS_ENABLED=false;
// Visual direction: fir-only forest. Retain the switch for archived maple comparisons.
const FIR_ONLY_FOREST=true;
import { addForestRocks } from './forest-rocks';
import {addInstallationBoulders} from './boulders';
import { addInstallationGrass,grassExclusions } from './grass';
import { createGrassPanel } from './grass-panel';
import {addInstallationTrees} from './trees';
import {createTreePanel} from './tree-panel';
import {addInstallationBushes} from './bushes';
import {createBushPanel} from './bush-panel';
import {addStaticModel} from './static-model';
import {OLD_WOODEN_SHED,LOG_PILE,WHEELBARROW,OLD_WELL,WOODEN_PALLET,FIRE_PIT,OUTDOOR_BENCH,WOODEN_BENCH_CHAIR,WATER_TOWER,INDUSTRIAL_WALL_LIGHT,STREET_LAMP,INSTALLATION_HEIGHT_FIXES} from './installation-models';
import { doorAimDistance } from './door-interaction';
import {createBonfireInteraction} from './bonfire-interaction';
import {createBonfireEffect} from './bonfire-effect';
import {addInstallationMaples} from './maples';
import {addInstallationGreenBushes} from './green-bushes';
import { StepCameraSmoothing } from './step-camera';
import {CHARACTER_PHYSICS} from './character-physics';
import {addOutdoorAtmosphere,addOutdoorPipeline} from './atmosphere';
import {addWallLamp} from './wall-lamp';
import {addCabinInteriorLight} from './cabin-interior-light';
import {addStreetLampLight} from './street-lamp-light';
import {addPointLampShadows} from './point-lamp-shadows';
import {createInstallationFootsteps} from './installation-footsteps';
import {createFootstepsPanel} from './footsteps-panel';
import {addEntranceDetails} from './entrance-details';
import {installation1kEnabled,installationPgGrassEnabled} from './installation-assets';

const width=INSTALLATION_GROUND.maxX-INSTALLATION_GROUND.minX;
const depth=INSTALLATION_GROUND.maxZ-INSTALLATION_GROUND.minZ;
const canvas=document.querySelector<HTMLCanvasElement>('#world')!,app=document.querySelector<HTMLDivElement>('#app')!;
app.classList.add('installation-app');
app.innerHTML=`<header class="topbar">
  <a class="brand" href="./index.html"><span class="brand-mark">⌂</span><span>CABIN<small>${installationPgGrassEnabled()?'INSTALLATION · KTX GRASS · 1K':installation1kEnabled()?'INSTALLATION · 1K WEBP':'INSTALLATION TEST'}</small></span></a>
  <div class="world-tag"><span class="status-dot"></span><span id="status">Preparing test ground</span></div>
  <nav class="demo-links" aria-label="Demo pages"><a class="test-page-link" href="./index.html">All demos</a><a class="test-page-link" href="./inst_1k.html">Cabin island</a><a class="test-page-link" href="./controller.html">Controller test</a>
  <a class="test-page-link" href="./footsteps.html">Footsteps test</a>
  <a class="test-page-link" href="./looting.html">Looting test</a>
  <a class="test-page-link" href="./newgrass.html">KTX grass</a>
  <a class="test-page-link" href="./pg-plants.html">PG plants</a></nav>
  <button id="models-toggle" class="explore-button" disabled aria-expanded="false">Models</button>
  <button id="enter" class="explore-button" disabled><span id="enter-label">Loading…</span></button>
</header><div class="crosshair"></div><div id="door-prompt" class="interaction-prompt" hidden>Press F</div>
<p id="hint" class="runtime-hint" hidden role="status"></p>
<aside class="installation-info panel"><div class="eyebrow">INSTALLATION TEST GROUND</div>
  <p class="installation-size">15 × 18 m</p><p>Marked yard footprint</p>
  <dl><div><dt>Cabin footprint</dt><dd id="cabin-size">Loading…</dd></div><div><dt>Outside each side</dt><dd>50 m</dd></div><div><dt>Total ground</dt><dd>${width} × ${depth} m</dd></div><div><dt>Yard elevation</dt><dd>0 m · flat</dd></div></dl>
  <p>50% grass · 50% forest floor · no rocks in yard.<br>The outline marks the future fence.</p>
  <p>Hold Q / E to lean while walking. F interacts when aiming at a door, lamp or fire.</p>
  <a href="./looting.html" class="primary">Looting system</a>
  <a href="./footsteps.html" class="primary">Footsteps system</a>
</aside><footer class="bottom-bar"><span id="zone">INSTALLATION TEST</span><span id="position"></span><span id="movement">PLACEMENT</span><span class="bottom-help">WASD · Move &nbsp; Space · Jump &nbsp; Esc · Pause</span></footer>`;
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const events=new AbortController(),options={signal:events.signal},keys=new Set<string>();
let active=false,placement=false,ready=false,dragging=false,jump=false,yaw=Math.PI,pitch=-.25,lastX=0,lastY=0;
let crouchToggled=false;
let closePlacement:(()=>void)|undefined,reset:(()=>void)|undefined,dispose:(()=>void)|undefined;
let footsteps:Awaited<ReturnType<typeof createInstallationFootsteps>>|undefined;
function pause(){active=false;keys.clear();jump=false;dragging=false;footsteps?.reset();if(ready)el('enter-label').textContent='Walk';if(document.pointerLockElement===canvas)document.exitPointerLock();}
async function walk(){if(!ready)return;closePlacement?.();active=true;el('enter-label').textContent='Pause';
  // Resume audio while still inside the user's click gesture.
  const unlock=footsteps?.unlock().catch(error=>{el('hint').textContent=`Sound unavailable: ${decodeError(error)}`;el('hint').hidden=false;});
  try{await canvas.requestPointerLock();}catch{el('hint').textContent='Drag the scene to look; WASD moves.';el('hint').hidden=false;}await unlock;}
el('enter').addEventListener('click',()=>active?pause():void walk(),options);
canvas.addEventListener('click',()=>{if(!placement&&!active)void walk();},options);
canvas.addEventListener('contextmenu',event=>{if(placement)event.preventDefault();},options);
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},options);
window.addEventListener('blur',pause,options);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},options);
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){pause();closePlacement?.();return;}
  if(event.target instanceof Element&&event.target.closest('input,select,textarea'))return;
  if(event.code==='KeyR'&&!placement&&!event.repeat){reset?.();return;}
  if(!active&&!placement)return;
  if(event.code==='KeyC'){event.preventDefault();if(active&&!placement&&!event.repeat)crouchToggled=!crouchToggled;return;}
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ControlLeft','ControlRight','PageUp','PageDown'].includes(event.code))event.preventDefault();
  if(event.code==='Space'&&!event.repeat)jump=true;keys.add(event.code);
},options);
window.addEventListener('keyup',event=>keys.delete(event.code),options);
canvas.addEventListener('pointerdown',event=>{
  if(placement?event.button!==2:!active||document.pointerLockElement===canvas)return;
  dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);
},options);
window.addEventListener('pointerup',()=>{dragging=false;},options);
window.addEventListener('mousemove',event=>{
  if(!active&&!placement)return;const locked=document.pointerLockElement===canvas;if(!locked&&!dragging)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;
  pitch=clamp(pitch-(locked?event.movementY:event.clientY-lastY)*.002,-1.45,1.45);
  lastX=event.clientX;lastY=event.clientY;
},options);

async function boot(){
  if(!navigator.gpu)throw new Error('WebGPU is unavailable. Use a WebGPU-enabled browser on localhost.');
  // Post-processing presents directly to the single-sample swapchain. Lite's
  // utility overlay must use that same path, rather than looking for an MSAA base pass.
  const [engine,havok]=await Promise.all([createEngine(canvas,{maxDevicePixelRatio:1.5,msaaSamples:1}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine,{defaultRenderTask:false});
  const atmosphere=await addOutdoorAtmosphere(engine,scene);
  const wind=createWind(scene);
  const world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  const terrain=createInstallationTerrain();
  const tangents=new Float32Array(terrain.heights.length*4);
  for(let i=0;i<terrain.heights.length;i++){const nx=terrain.normals[i*3],ny=terrain.normals[i*3+1],nz=terrain.normals[i*3+2];
    const tx=1-nx*nx,ty=-nx*ny,tz=-nx*nz,length=Math.hypot(tx,ty,tz);tangents.set([tx/length,ty/length,tz/length,1],i*4);}
  const ground=createMeshFromData(engine,'installation-ground',terrain.positions,terrain.normals,terrain.indices,terrain.uvs,undefined,tangents);
  const groundMaterial=await createForestGroundMaterial(engine,{maps:'installations/biomes',width,depth,reliefScale:.5,waterLevel:INSTALLATION_WATER_LEVEL});ground.material=groundMaterial;enableMaterialPlugins(scene);addToScene(scene,ground);
  const water=addInstallationWater(engine,scene,INSTALLATION_GROUND,wind,atmosphere.lighting);
  const groundShape=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:ground});
  const groundPhysics=createPhysicsAggregate(world,ground,PhysicsShapeType.MESH,{shape:groundShape,mass:0,friction:.8,restitution:0});
  const guideMaterial=createPbrMaterial({baseColorFactor:[.85,.91,.65,1],metallicFactor:0,roughnessFactor:1});setPbrEmissive(guideMaterial,[.2,.24,.13]);
  const yardWidth=FENCE_YARD.maxX-FENCE_YARD.minX,yardDepth=FENCE_YARD.maxZ-FENCE_YARD.minZ;
  for(const [x,z,w,d] of [
    [(FENCE_YARD.minX+FENCE_YARD.maxX)/2,FENCE_YARD.minZ,yardWidth,.08],
    [(FENCE_YARD.minX+FENCE_YARD.maxX)/2,FENCE_YARD.maxZ,yardWidth,.08],
    [FENCE_YARD.minX,(FENCE_YARD.minZ+FENCE_YARD.maxZ)/2,.08,yardDepth],
    [FENCE_YARD.maxX,(FENCE_YARD.minZ+FENCE_YARD.maxZ)/2,.08,yardDepth],
  ]){const guide=createBox(engine,{width:w,height:.012,depth:d});guide.name='future-fence-footprint';guide.position.set(x,.008,z);guide.material=guideMaterial;addToScene(scene,guide);}
  for(const [x,z,w,d] of [
    [INSTALLATION_GROUND.minX-.25,-11,.5,depth+1],[INSTALLATION_GROUND.maxX+.25,-11,.5,depth+1],
    [-8,INSTALLATION_GROUND.minZ-.25,width+1,.5],[-8,INSTALLATION_GROUND.maxZ+.25,width+1,.5],
  ]){const node=createTransformNode('test-ground-edge',x,7,z),body=createPhysicsBody(world,node,PhysicsMotionType.STATIC);
    setPhysicsBodyShape(world,body,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:w,y:26,z:d}}}));}
  const cabin=await addCabin(engine,scene,world,terrain,{x:-8,z:-15});
  const dimensions=(cabin.placement.metadata as {dimensionsMetres:{width:number;depth:number}}).dimensionsMetres;
  el('cabin-size').textContent=`${dimensions.width.toFixed(1)} × ${dimensions.depth.toFixed(1)} m`;
  const character=new LiteCharacterController(world,{x:-5.76,y:1.1,z:-3},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5,collisionMembershipMask:4});
  let snapshot=character.snapshot();
  const camera=createBankedFreeCamera({x:-5.76,y:4,z:5},{x:-5.76,y:1,z:-7});camera.nearPlane=.05;camera.farPlane=200;camera.fov=1.18;scene.camera=camera;
  const lean=new LiteCameraLean(world,camera,()=>character.physics.getBody());
  const smoothing=new StepCameraSmoothing(character.config.maxStepHeight+character.config.stepSkin+character.config.radius);
  character.events.on('stepped',({height})=>smoothing.correct(height+character.config.stepSkin));
  character.events.on('snappedDown',({distance})=>smoothing.correct(-distance+character.config.stepSkin));
  character.events.on('jumped',()=>smoothing.reset());
  const editor=createModelEditor(engine,scene,world,terrain,camera,pause,enabled=>{pause();placement=enabled;app.classList.toggle('placement-mode',enabled);},events.signal,
    {storage:'cabin-installation-placements',exportName:'installation-model-placements.json',layoutRevision:'cabin-back-7m',legacyCabinOffset:[0,0,-7],legacyCabinOffsets:{'cabin-back-5m':[0,0,-2],'cabin-back-10m':[0,0,3]},legacyModelHeights:INSTALLATION_HEIGHT_FIXES});
  let decals:Awaited<ReturnType<typeof addInstallationDecals>>|undefined;
  let grass:Awaited<ReturnType<typeof addInstallationGrass>>|undefined;
  let trees:Awaited<ReturnType<typeof addInstallationTrees>>|undefined;
  let bushes:Awaited<ReturnType<typeof addInstallationBushes>>|undefined;
  let trunks:Awaited<ReturnType<typeof addInstallationTrunks>>|undefined;
  let entranceDetails:ReturnType<typeof addEntranceDetails>|undefined;
  closePlacement=editor.close;editor.registerBuiltin('world-cabin','Cabin',CABIN_FILE,cabin.placement,()=>{cabin.refreshCollision();decals?.refresh();entranceDetails?.refresh();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();});
  const rocks=await addForestRocks(engine,scene,world,terrain);
  rocks.forEach(rock=>editor.registerBuiltin(rock.id,rock.label,rock.source,rock.root,()=>{rock.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();}));
  const boulders=await addInstallationBoulders(engine,scene,world,terrain,rocks.map(rock=>rock.root));
  boulders.forEach(rock=>editor.registerBuiltin(rock.id,rock.label,rock.source,rock.root,()=>{rock.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();}));
  const oldShed=await addStaticModel(engine,scene,world,OLD_WOODEN_SHED);
  editor.registerBuiltin(OLD_WOODEN_SHED.id,OLD_WOODEN_SHED.filename,OLD_WOODEN_SHED.source!,oldShed.root,()=>{oldShed.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const logPile=await addStaticModel(engine,scene,world,LOG_PILE);
  editor.registerBuiltin(LOG_PILE.id,LOG_PILE.filename,LOG_PILE.source!,logPile.root,()=>{logPile.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const wheelbarrow=await addStaticModel(engine,scene,world,WHEELBARROW);
  editor.registerBuiltin(WHEELBARROW.id,WHEELBARROW.filename,WHEELBARROW.source!,wheelbarrow.root,()=>{wheelbarrow.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const well=await addStaticModel(engine,scene,world,OLD_WELL);
  editor.registerBuiltin(OLD_WELL.id,OLD_WELL.filename,OLD_WELL.source!,well.root,()=>{well.refreshCollision();decals?.refresh();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const pallet=await addStaticModel(engine,scene,world,WOODEN_PALLET,[0,4,-3,6]);
  editor.registerBuiltin(WOODEN_PALLET.id,WOODEN_PALLET.filename,WOODEN_PALLET.source!,pallet.root,()=>{pallet.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const bonfire=await addStaticModel(engine,scene,world,FIRE_PIT);
  const bonfireGlow=createBonfireInteraction(bonfire.root);
  const bonfireEffect=createBonfireEffect(engine,scene,bonfire.root,terrain,wind.state);
  editor.registerBuiltin(FIRE_PIT.id,FIRE_PIT.filename,FIRE_PIT.source!,bonfire.root,()=>{bonfire.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const bench=await addStaticModel(engine,scene,world,OUTDOOR_BENCH);
  editor.registerBuiltin(OUTDOOR_BENCH.id,OUTDOOR_BENCH.filename,OUTDOOR_BENCH.source!,bench.root,()=>{bench.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const benchChair=await addStaticModel(engine,scene,world,WOODEN_BENCH_CHAIR);
  editor.registerBuiltin(WOODEN_BENCH_CHAIR.id,WOODEN_BENCH_CHAIR.filename,WOODEN_BENCH_CHAIR.source!,benchChair.root,()=>{benchChair.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const waterTower=await addStaticModel(engine,scene,world,WATER_TOWER);
  editor.registerBuiltin(WATER_TOWER.id,WATER_TOWER.filename,WATER_TOWER.source!,waterTower.root,()=>{waterTower.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  const wallLight=await addStaticModel(engine,scene,world,INDUSTRIAL_WALL_LIGHT);
  editor.registerBuiltin(INDUSTRIAL_WALL_LIGHT.id,INDUSTRIAL_WALL_LIGHT.filename,INDUSTRIAL_WALL_LIGHT.source!,wallLight.root,()=>wallLight.refreshCollision(),'bottom-center');
  const streetLamp=await addStaticModel(engine,scene,world,STREET_LAMP);
  editor.registerBuiltin(STREET_LAMP.id,STREET_LAMP.filename,STREET_LAMP.source!,streetLamp.root,()=>{streetLamp.refreshCollision();grass?.refresh();trees?.refresh();bushes?.refresh();trunks?.refresh();},'bottom-center');
  await editor.restore();
  const cabinLamp=addWallLamp(scene,wallLight.root,atmosphere.lighting);
  addCabinInteriorLight(scene,cabin.placement,atmosphere.lighting);
  const streetLight=addStreetLampLight(scene,streetLamp.root,atmosphere.lighting);
  decals=await addInstallationDecals(engine,scene,terrain,cabin.placement,cabin.door.closedPlane,well.root);
  entranceDetails=addEntranceDetails(engine,scene,terrain,cabin.door.closedPlane,pallet.root,boulders[0].levels[1].material as import('@babylonjs/lite').PbrMaterialProps);
  const vegetationExclusions=()=>[...grassExclusions(cabin.placement,[...rocks.map(rock=>rock.root),...boulders.map(rock=>rock.root),oldShed.root,logPile.root,wheelbarrow.root,well.root,pallet.root,bonfire.root,bench.root,benchChair.root,waterTower.root,streetLamp.root],cabin.door.closedPlane()),...decals!.exclusions];
  grass=await addInstallationGrass(engine,scene,terrain,vegetationExclusions,wind,()=>{
    const m=well.root.worldMatrix;return [{x:m[12],z:m[14],radius:3.6}];
  },atmosphere.grassShadowFilter);
  createParallaxPanel(groundMaterial.terrainParallax,['forest','grass','rocky','pebbles'],pause,events.signal,'installation-terrain-parallax');
  createGrassPanel(grass,()=>{pause();closePlacement?.();},events.signal);
  trees=await addInstallationTrees(engine,scene,world,terrain,vegetationExclusions,wind,{replaceMaples:FIR_ONLY_FOREST});
  const maples=FIR_ONLY_FOREST?undefined:await addInstallationMaples(engine,scene,world,terrain,vegetationExclusions,trees,wind);
  createTreePanel(trees,()=>{pause();closePlacement?.();},events.signal);
  bushes=await addInstallationBushes(engine,scene,terrain,vegetationExclusions,wind);
  const greenBushes=await addInstallationGreenBushes(engine,scene,terrain,vegetationExclusions,bushes,trees,()=>[...trees!.vegetationRoots,...(maples?.placements??[])],wind);
  createBushPanel(bushes,()=>{pause();closePlacement?.();},events.signal,greenBushes);
  if(INSTALLATION_TRUNKS_ENABLED)trunks=await addInstallationTrunks(engine,scene,world,terrain,vegetationExclusions);
  createWindPanel(wind,()=>{pause();closePlacement?.();},events.signal);
  createLightingPanel(atmosphere.lighting,()=>{pause();closePlacement?.();},events.signal);
  const surfaceNodes=new Map<string,string>([
    [cabin.placement.name,'wood'],[oldShed.root.name,'wood'],[logPile.root.name,'wood'],[pallet.root.name,'wood'],
    [bench.root.name,'wood'],[benchChair.root.name,'wood'],[well.root.name,'rock'],[wheelbarrow.root.name,'metal'],
    [waterTower.root.name,'metal'],[streetLamp.root.name,'metal'],[wallLight.root.name,'metal'],[bonfire.root.name,'metal'],
    ...rocks.map(r=>[r.root.name,'rock'] as [string,string]),...boulders.map(r=>[r.root.name,'rock'] as [string,string]),
  ]);
  try{
    footsteps=await createInstallationFootsteps({world,character,groundBody:groundPhysics.body,surfaceNodes,stairBody:()=>cabin.stairRamp.body,
      soilCoverage:(x,z)=>decals!.soilCoverage(x,z),terrainHeight:(x,z)=>sampleHeight(terrain,x,z),foliage:[bushes,greenBushes,trees],isActive:()=>active&&!placement});
    createFootstepsPanel(footsteps,()=>{pause();closePlacement?.();},events.signal);
  }catch(error){el('hint').textContent=`Movement audio could not load: ${decodeError(error)}`;el('hint').hidden=false;}
  reset=()=>{footsteps?.reset();keys.clear();jump=false;smoothing.reset();lean.reset();yaw=Math.PI;pitch=placement?-.30:-.25;
    if(placement)camera.position.set(-8,7,12);else{character.teleport({x:-5.76,y:1.1,z:-3});snapshot=character.snapshot();}};
  function doorTarget(){if(!active)return false;const forward={x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)};
    const distance=doorAimDistance(cabin.door.plane(),camera.position,forward);if(distance===null)return false;
    const hit=physicsRaycast(world,camera.position,{x:camera.position.x+forward.x*distance,y:camera.position.y+forward.y*distance,z:camera.position.z+forward.z*distance});
    return !hit.hasHit||hit.hitDistance>=distance-.12;}
  function bonfireTarget(){
    if(!active)return false;
    const forward={x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)};
    const hit=physicsRaycast(world,camera.position,{x:camera.position.x+forward.x*2.5,y:camera.position.y+forward.y*2.5,z:camera.position.z+forward.z*2.5});
    return hit.hasHit&&hit.body===bonfire.body;
  }
  function lampTarget(){
    if(!active||placement)return false;
    const forward={x:Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)};
    const hit=physicsRaycast(world,camera.position,{x:camera.position.x+forward.x*3.5,y:camera.position.y+forward.y*3.5,z:camera.position.z+forward.z*3.5});
    return hit.hasHit&&hit.body===wallLight.body;
  }
  window.addEventListener('keydown',event=>{
    if(event.code!=='KeyF'||event.repeat||event.target instanceof Element&&event.target.closest('input,select,textarea'))return;
    if(lampTarget()){event.preventDefault();cabinLamp.toggle();}
    else if(bonfireTarget()){event.preventDefault();bonfireGlow.toggle();}
    else if(doorTarget()){event.preventDefault();cabin.door.toggle();}
  },options);
  onPhysicsAfterStep(world,dt=>{cabin.door.update(dt);
    const previous=snapshot;smoothing.beginStep();
    const forward=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,strafe=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    snapshot=character.step(dt,{move:{x:Math.sin(yaw)*forward+Math.cos(yaw)*strafe,y:0,z:Math.cos(yaw)*forward-Math.sin(yaw)*strafe},
      sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch:crouchToggled,jumpPressed:active&&jump});jump=false;yaw+=snapshot.supportYawDelta;
    footsteps?.advance(dt,previous,snapshot,!!(forward||strafe),keys.has('ShiftLeft')||keys.has('ShiftRight'));
    smoothing.finishStep(snapshot.position.y-previous.position.y,snapshot.velocity.y*dt,previous.grounded||snapshot.grounded);
    if(snapshot.position.y<-10)reset?.();
  });
  let eye=.65;
  onBeforeRender(scene,delta=>{const dt=Math.min(delta/1000,.1);
    bonfireGlow.update(dt);
    bonfireEffect.update(dt,bonfireGlow.intensity);
    if(active||placement){yaw+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*dt*1.5;pitch=clamp(pitch+(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt,-1.45,1.45);}
    if(placement){const forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS')),strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'));
      const length=Math.max(1,Math.hypot(forward,strafe)),speed=(keys.has('ShiftLeft')||keys.has('ShiftRight')?10:5)*dt;
      camera.position.set(camera.position.x+(Math.sin(yaw)*forward+Math.cos(yaw)*strafe)/length*speed,
        camera.position.y+(Number(keys.has('PageUp'))-Number(keys.has('PageDown')))*speed,camera.position.z+(Math.cos(yaw)*forward-Math.sin(yaw)*strafe)/length*speed);
      lean.reset();
      camera.target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
      camera.upVector.set(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch));
    }else{
      eye+=((snapshot.stance==='crouching'?.35:.65)-eye)*(1-Math.exp(-18*dt));
      lean.update(dt,{origin:{x:snapshot.position.x,y:snapshot.position.y+eye+smoothing.update(dt),z:snapshot.position.z},yaw,pitch,
        amount:active?Number(keys.has('KeyE'))-Number(keys.has('KeyQ')):0});
    }
    const lampAimed=lampTarget(),fireTarget=!lampAimed&&bonfireTarget(),doorAimed=!lampAimed&&!fireTarget&&doorTarget();
    el('door-prompt').hidden=!lampAimed&&!fireTarget&&!doorAimed;
    el('door-prompt').dataset.target=lampAimed?'cabin-light':fireTarget?'bonfire':doorAimed?'door':'';
    el('door-prompt').dataset.state=lampAimed?(cabinLamp.on?'on':'off'):fireTarget?(bonfireGlow.ignited?'lit':'unlit'):cabin.door.open?'open':'closed';
    const p=placement?camera.position:snapshot.position;el('position').textContent=`X ${p.x.toFixed(1)} · Y ${p.y.toFixed(1)} · Z ${p.z.toFixed(1)} m`;
    el('movement').textContent=placement?'PLACEMENT':snapshot.stance==='crouching'?'CROUCHING':snapshot.grounded?(snapshot.horizontalSpeed>.2?'WALKING':'STANDING'):'AIRBORNE';
  });
  window.addEventListener('resize',()=>resizeEngine(engine),options);
  dispose=()=>{stopEngine(engine);lean.dispose();footsteps?.dispose();editor.dispose();character.dispose();disposePhysics(world);disposeScene(scene);disposeEngine(engine);};
  atmosphere.lighting.apply();atmosphere.refreshShadows();atmosphere.aerial.refresh();
  const lampShadows=addPointLampShadows(engine,scene,[cabinLamp.light,streetLight.light]);
  const pipeline=addOutdoorPipeline(engine,scene,atmosphere.lighting,water,true);
  await registerSceneWithShadowSupport(scene);await editor.registerGizmos();
  lampShadows.registered();
  atmosphere.aerial.registered();
  // Restore effect uniforms only after the GPU passes have been recorded.
  createPostProcessPanel(pipeline,atmosphere.lighting,()=>{pause();closePlacement?.();},events.signal);
  await createLightsPanel(engine,scene,pause,enabled=>{pause();placement=enabled;app.classList.toggle('placement-mode',enabled);},events.signal,atmosphere.lighting);
  await startEngine(engine);
  ready=true;el<HTMLButtonElement>('enter').disabled=false;el('enter-label').textContent='Walk';el('status').textContent='Test ground ready';
  reset();
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';el('hint').hidden=false;el('hint').textContent=decodeError(error);});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
