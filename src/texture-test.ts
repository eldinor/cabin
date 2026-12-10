import './texture-test.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController} from '@bjs-cc/litecc';
import {addToScene,createEngine,createSceneContext,createFreeCamera,createBox,createMeshFromData,createPbrMaterial,
  createTexture2DFromPixels,releaseTexture,createDirectionalLight,createHemisphericLight,enableMaterialPlugins,createHavokWorld,createPhysicsAggregate,
  PhysicsShapeType,onPhysicsAfterStep,onBeforeRender,registerSceneWithShadowSupport,startEngine,stopEngine,resizeEngine,
  disposePhysics,disposeScene,disposeEngine,decodeError,setMeshVisible,type Texture2D} from '@babylonjs/lite';
import {createTextureLabMaterials,TEXTURE_LAB_TIERS,TEXTURE_LAB_BIOMES,type TextureLabSettings} from './texture-test-material';
import {CHARACTER_PHYSICS} from './character-physics';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!,app=document.querySelector<HTMLElement>('#app')!;
const settings:TextureLabSettings={parallax:true,relief:.06,tileMetres:2},laneX=[-6,0,6];
const mib=(tier:typeof TEXTURE_LAB_TIERS[number])=>(4/3*4*(tier.color**2+3*tier.detail**2)/1024**2).toFixed(1);
app.innerHTML=`<header><strong>CABIN<small>TEXTURE RESOLUTION LAB</small></strong><span id="status" role="status">Preparing textures</span>
  <a href="./installations.html">Installation test</a><a href="./footsteps.html">Footsteps test</a><button id="ui-toggle">Hide panels · H</button><button id="walk" disabled>Loading…</button></header>
  <div id="crosshair"></div><p id="message">Three resolution strips. Forest is the front half; grass is the back half.</p>
  <aside id="texture-controls"><h1>Comparison controls</h1><p>All strips share lighting, texture scale and parallax. Walk across them or use the lane buttons.</p>
    <div class="texture-focus"><button id="focus-forest" disabled>Forest</button><button id="focus-grass" disabled>Grass</button></div>
    <label class="texture-check"><input id="parallax" type="checkbox" checked> Parallax · 24 steps</label>
    <label class="texture-field">Relief <output id="relief-value">6 cm</output><input id="relief" type="range" min="0" max=".12" step=".005" value=".06"></label>
    <label class="texture-field">Texture tile <output id="tile-value">2 m</output><input id="tile" type="range" min="1" max="4" step=".25" value="2"></label>
    <label class="texture-field">Sun elevation <output id="sun-value">40°</output><input id="sun" type="range" min="10" max="80" step="5" value="40"></label>
    <p id="texture-state">Loading 2K and 1K texture sets…</p><p>Keys 1 / 2 / 3 move to the matching lane without changing your viewing angle or distance along it.</p>
  </aside>
  <aside id="texture-legend"><h1>Three strips</h1>${TEXTURE_LAB_TIERS.map((tier,i)=>`<div class="tier-card" data-tier="${i}"><b>${i+1} · ${tier.label}</b><button data-lane="${i}" disabled>Go here</button><p>Base ${tier.color}² · Normal / ARM / Height ${tier.detail}²<br>~${mib(tier)} MiB per set with mipmaps</p></div>`).join('')}
    <p>Forest: forrest_ground_01<br>Grass: leafy_grass</p><p>Memory figures are nominal RGBA8 texture sizes. Maps are shared between strips; these are not separate FPS benchmarks.</p></aside>
  <footer><span id="position"></span><span>WASD move · Shift run · Space jump · C crouch · Mouse look · Esc pause</span></footer>`;
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),listener={signal:events.signal},keys=new Set<string>();
let active=false,ready=false,crouch=false,jump=false,yaw=Math.PI,pitch=-.32,lane=1,dragging=false,lastX=0,lastY=0,hidden=false;
let dispose:(()=>void)|undefined,moveLane:((index:number)=>void)|undefined,focusBiome:((index:number)=>void)|undefined,updateMaterial:(()=>void)|undefined,setSun:((degrees:number)=>void)|undefined;
function pause(){active=false;keys.clear();jump=false;dragging=false;if(ready)el('walk').textContent='Walk';if(document.pointerLockElement===canvas)document.exitPointerLock();}
async function walk(){if(!ready)return;active=true;canvas.focus();el('walk').textContent='Pause';try{await canvas.requestPointerLock();el('message').hidden=true;}catch{el('message').textContent='Hold left mouse to look. WASD moves; Esc pauses.';}}
function toggleUI(){hidden=!hidden;el('texture-controls').hidden=hidden;el('texture-legend').hidden=hidden;el('ui-toggle').textContent=hidden?'Show panels · H':'Hide panels · H';}
el('walk').addEventListener('click',()=>active?pause():void walk(),listener);el('ui-toggle').addEventListener('click',toggleUI,listener);
canvas.addEventListener('click',()=>{if(!active)void walk();},listener);
el('texture-controls').addEventListener('focusin',pause,listener);el('texture-legend').addEventListener('focusin',pause,listener);
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-lane]'))button.addEventListener('click',()=>moveLane?.(Number(button.dataset.lane)),listener);
el('focus-forest').addEventListener('click',()=>focusBiome?.(0),listener);el('focus-grass').addEventListener('click',()=>focusBiome?.(1),listener);
el('parallax').addEventListener('change',()=>{settings.parallax=(el('parallax') as HTMLInputElement).checked;updateMaterial?.();},listener);
el('relief').addEventListener('input',()=>{settings.relief=(el('relief') as HTMLInputElement).valueAsNumber;el('relief-value').textContent=`${(settings.relief*100).toFixed(1)} cm`;updateMaterial?.();},listener);
el('tile').addEventListener('input',()=>{settings.tileMetres=(el('tile') as HTMLInputElement).valueAsNumber;el('tile-value').textContent=`${settings.tileMetres} m`;updateMaterial?.();},listener);
el('sun').addEventListener('input',()=>{const angle=(el('sun') as HTMLInputElement).valueAsNumber;el('sun-value').textContent=`${angle}°`;setSun?.(angle);},listener);
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},listener);
window.addEventListener('blur',pause,listener);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},listener);
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){pause();return;}
  if(event.target instanceof Element&&event.target.closest('input,select,textarea,button,a'))return;
  if(event.code==='KeyH'&&!event.repeat){toggleUI();return;}
  if(/^Digit[123]$/.test(event.code)&&!event.repeat){moveLane?.(Number(event.code.at(-1))-1);return;}
  if(!active)return;if(event.code==='KeyC'){if(!event.repeat)crouch=!crouch;return;}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat)jump=true;}keys.add(event.code);
},listener);
window.addEventListener('keyup',event=>keys.delete(event.code),listener);
canvas.addEventListener('pointerdown',event=>{if(event.button!==0||!active||document.pointerLockElement===canvas)return;dragging=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);},listener);
window.addEventListener('pointerup',()=>{dragging=false;},listener);
window.addEventListener('mousemove',event=>{if(!active)return;const locked=document.pointerLockElement===canvas;if(!locked&&!dragging)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;pitch=Math.max(-1.45,Math.min(1.45,pitch-(locked?event.movementY:event.clientY-lastY)*.002));lastX=event.clientX;lastY=event.clientY;},listener);

async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable.');
  const [engine,havok]=await Promise.all([createEngine(canvas,{msaaSamples:4,maxDevicePixelRatio:1.5}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine),world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  let closed=false,character:LiteCharacterController|undefined;const textures=new Set<Texture2D>();
  dispose=()=>{if(closed)return;closed=true;stopEngine(engine);character?.dispose();disposePhysics(world);disposeScene(scene);textures.forEach(releaseTexture);disposeEngine(engine);};
  scene.clearColor={r:.58,g:.67,b:.71,a:1};addToScene(scene,createHemisphericLight([0,1,0],.8));
  const sun=createDirectionalLight([-.55,-.64,.45],1.5);addToScene(scene,sun);
  setSun=degrees=>{const a=degrees*Math.PI/180;sun.direction.set(-Math.cos(a)*.77,-Math.sin(a),Math.cos(a)*.64);};setSun(40);
  const pool=await createTextureLabMaterials(engine,settings);pool.textures.forEach(t=>textures.add(t));if(closed){pool.textures.forEach(releaseTexture);return;}
  updateMaterial=pool.update;
  const panels=[];
  for(const [row,biome]of TEXTURE_LAB_BIOMES.entries())for(let i=0;i<3;i++){
    // Explicit tangents put normal mapping and the parallax plugin in the same frame.
    const panel=createMeshFromData(engine,`texture-${biome}-${i}`,
      new Float32Array([-2.95,0,6,2.95,0,6,-2.95,0,-6,2.95,0,-6]),
      new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),new Uint32Array([3,1,0,2,3,0]),
      new Float32Array([0,12,5.9,12,0,0,5.9,0]),undefined,new Float32Array([1,0,0,-1,1,0,0,-1,1,0,0,-1,1,0,0,-1]));
    panel.position.set(laneX[i],0,row===0?6:-6);panel.material=pool.materials[row][i];addToScene(scene,panel);panels.push(panel);
  }
  enableMaterialPlugins(scene);
  const frameMaterial=createPbrMaterial({baseColorFactor:[.09,.13,.13,1],roughnessFactor:1,metallicFactor:0});
  const floor=createBox(engine,{width:20,height:.2,depth:28});floor.name='texture-lab-floor';floor.position.y=-.11;floor.material=frameMaterial;addToScene(scene,floor);createPhysicsAggregate(world,floor,PhysicsShapeType.BOX,{mass:0,friction:.8});
  for(const [x,z,w,d]of [[-10,0,.2,28],[10,0,.2,28],[0,-14,20,.2],[0,14,20,.2]]){
    const edge=createBox(engine,{width:w,height:1.4,depth:d});edge.position.set(x,.6,z);setMeshVisible(edge,false);addToScene(scene,edge);createPhysicsAggregate(world,edge,PhysicsShapeType.BOX,{mass:0});
  }
  const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=6*128;const ctx=atlas.getContext('2d')!;
  TEXTURE_LAB_BIOMES.forEach((biome,row)=>TEXTURE_LAB_TIERS.forEach((tier,i)=>{const y=(row*3+i)*128;ctx.fillStyle='#1a3038';ctx.fillRect(0,y,1024,128);ctx.fillStyle='#eff4de';ctx.font='bold 44px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(`${biome.toUpperCase()}  /  ${tier.label}`,512,y+64);}));
  const labelTexture=createTexture2DFromPixels(engine,new Uint8Array(ctx.getImageData(0,0,atlas.width,atlas.height).data),atlas.width,atlas.height,{srgb:true,minFilter:'linear',magFilter:'linear'});textures.add(labelTexture);
  const labelMaterial=createPbrMaterial({baseColorTexture:labelTexture,roughnessFactor:1,metallicFactor:0});
  for(let row=0;row<2;row++)for(let i=0;i<3;i++){
    const x=laneX[i],z=row===0?12.65:-.45,v0=(row*3+i)/6,v1=(row*3+i+1)/6;
    const mesh=createMeshFromData(engine,`texture-label-${row}-${i}`,new Float32Array([x+2.6,.012,z-.3,x-2.6,.012,z-.3,x-2.6,.012,z+.3,x+2.6,.012,z+.3]),
      new Float32Array([0,1,0,0,1,0,0,1,0,0,1,0]),new Uint32Array([0,2,1,0,3,2]),new Float32Array([0,v0,1,v0,1,v1,0,v1]));mesh.material=labelMaterial;addToScene(scene,mesh);
  }
  character=new LiteCharacterController(world,{x:0,y:1,z:13.2},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5});const player=character;
  let snapshot=player.snapshot(),eye=.65;
  const camera=createFreeCamera({x:0,y:1.65,z:13.2},{x:0,y:.2,z:7});camera.nearPlane=.04;camera.farPlane=75;camera.fov=1.18;scene.camera=camera;
  moveLane=index=>{if(!ready)return;const current=laneX.reduce((best,x,i)=>Math.abs(snapshot.position.x-x)<Math.abs(snapshot.position.x-laneX[best])?i:best,0);
    const offset=Math.max(-2.7,Math.min(2.7,snapshot.position.x-laneX[current]));player.teleport({x:laneX[index]+offset,y:snapshot.position.y,z:snapshot.position.z});snapshot=player.snapshot();lane=index;};
  focusBiome=row=>{pause();crouch=false;eye=.65;yaw=Math.PI;pitch=-.5;player.teleport({x:laneX[lane],y:.9,z:row===0?10.5:-1.5});snapshot=player.snapshot();};
  onPhysicsAfterStep(world,dt=>{
    const forward=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,strafe=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    snapshot=player.step(dt,{move:{x:Math.sin(yaw)*forward+Math.cos(yaw)*strafe,y:0,z:Math.cos(yaw)*forward-Math.sin(yaw)*strafe},sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch,jumpPressed:active&&jump});jump=false;
    if(snapshot.position.y<-5)focusBiome?.(0);
  });
  onBeforeRender(scene,delta=>{
    const dt=Math.min(delta/1000,.1);eye+=((snapshot.stance==='crouching'?.35:.65)-eye)*(1-Math.exp(-18*dt));
    camera.position.set(snapshot.position.x,snapshot.position.y+eye,snapshot.position.z);camera.target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
    lane=laneX.reduce((best,x,i)=>Math.abs(snapshot.position.x-x)<Math.abs(snapshot.position.x-laneX[best])?i:best,0);
    document.querySelectorAll<HTMLElement>('[data-tier]').forEach((card,i)=>card.setAttribute('aria-current',String(i===lane)));
    el('position').textContent=`${snapshot.position.z>=0?'FOREST':'GRASS'} · Strip ${lane+1} · X ${snapshot.position.x.toFixed(1)} Z ${snapshot.position.z.toFixed(1)} · ${snapshot.stance}`;
  });
  await registerSceneWithShadowSupport(scene);if(closed)return;await startEngine(engine);
  window.addEventListener('resize',()=>resizeEngine(engine),listener);ready=true;el('status').textContent='Texture ground ready';el('walk').textContent='Walk';
  el('texture-state').textContent='2 materials · 3 tiers · 16 unique maps. Base color uses sRGB; other maps use linear sampling.';
  for(const button of document.querySelectorAll<HTMLButtonElement>('button[disabled]'))button.disabled=false;
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';el('message').hidden=false;el('message').textContent=`${decodeError(error)}. Generate assets with npm run textures:lab.`;});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
