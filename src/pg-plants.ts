import './pg-plants.css';
import HavokPhysics from '@babylonjs/havok';
import havokWasm from '@babylonjs/havok/lib/esm/HavokPhysics.wasm?url';
import {LiteCharacterController} from '@bjs-cc/litecc';
import {addToScene,cloneTransformNode,composeMat4,createEngine,createSceneContext,createFreeCamera,
  createMeshFromData,createPbrMaterial,loadGltf,loadTexture2D,setThinInstances,
  enableThinInstanceWorldBounds,enableThinInstanceDynamicDrawCount,setThinInstanceCount,setThinInstanceColors,setThinInstanceLodPartner,setMeshVisible,enableMaterialPlugins,createHavokWorld,createPhysicsShape,createPhysicsAggregate,
  PhysicsShapeType,onPhysicsAfterStep,onBeforeRender,registerSceneWithShadowSupport,startEngine,stopEngine,
  resizeEngine,disposePhysics,disposeScene,disposeEngine,disposeMeshGpu,releaseTexture,decodeError,
  getMeshGeometry,getMaterialSource,rebuildMaterial,type Mesh,type SceneNode,type PbrMaterialProps,type MaterialPlugin} from '@babylonjs/lite';
import {CHARACTER_PHYSICS} from './character-physics';
import {addOutdoorAtmosphere,addOutdoorPipeline} from './atmosphere';
import {LIGHTING_DEFAULTS} from './lighting-settings';
import {createWind} from './wind';
import {WIND_DEFAULTS} from './wind-settings';
import {grassPriority} from './grass-thinning';
import {createPackedGrassMaterials} from './grass-packed-material';
import {createDistantPlantMaterials} from './distant-plant-material';
import {createGrassSlopeNormals} from './grass-slope';
import {createPlantRootShading} from './plant-root-shading';
import {createPGPlantMaterial} from './pg-plant-material';
import {createPGTerrainMaterials} from './pg-terrain-material';
import {createPolyHavenGroundMaterial} from './forest-ground-06-material';
import {configurePlantDecoders} from './plant-decoders';

interface PlantDescriptor{name:string;height:number;triangles:number;min:number[];max:number[]}
type PlantSystem='pg'|'ours';
const presets={pg:{density:4,scale:1.3,plant:'mix'},ours:{density:24,scale:1,plant:'mix'}};
let system:PlantSystem='pg';
const canvas=document.querySelector<HTMLCanvasElement>('#world')!,app=document.getElementById('app')!;
const base=`${import.meta.env.BASE_URL}pg-plants/`;
const settings={density:4,scale:1.3,drawDistance:36,wind:3,plant:'mix',thinning:.35};
app.innerHTML=`<header><strong>CABIN<small>PLAYGROUND PLANTS · BABYLON LITE</small></strong><span id="status" role="status">Loading reference plants</span>
  <a href="./index.html">All demos</a><a href="./inst_1k.html">Installation 1K</a><a href="./controller.html">Controller test</a><a href="./footsteps.html">Footsteps test</a><a href="./looting.html">Looting test</a><a href="./newgrass.html">KTX grass</a><button id="panels">Hide panel · H</button><button id="walk" disabled>Loading…</button></header>
  <div id="crosshair"></div><p id="message">Original Playground plant meshes and textures, rendered in Lite. Click Walk to explore.</p>
  <aside id="plant-controls"><h1>Grass A/B comparison</h1><p>Same field, camera, lighting, wind and distance controls. Density and scale are kept separately for each set.</p>
    <label>Compare<select id="system"><option value="pg">A · Playground plants</option><option value="ours">B · Our installation grass</option></select></label>
    <label>Plants<select id="plant"><option value="mix">Meadow mix</option><option>Grass_A</option><option>Grass_B</option><option>Grass_C</option><option>GrassDry_A</option><option>GrassDry_B</option><option>Fern_A</option></select></label>
    <label>Density · clusters/m²<output id="density-value">4</output><input id="density" type="range" min="0" max="12" step=".5" value="4"></label>
    <label>Scale<output id="scale-value">1.3</output><input id="scale" type="range" min=".5" max="3" step=".05" value="1.3"></label>
    <label>Draw distance · m<output id="drawDistance-value">36</output><input id="drawDistance" type="range" min="12" max="60" step="2" value="36"></label>
    <label>Distant density<output id="thinning-value">35%</output><input id="thinning" type="range" min=".1" max="1" step=".05" value=".35"></label>
    <label>Wind · m/s<output id="wind-value">3</output><input id="wind" type="range" min="0" max="20" step=".5" value="3"></label>
    <div class="plant-actions"><button id="reset-view">Reset view</button><button id="match-coverage">Match coverage</button></div><p id="plant-stats">Preparing assets…</p><p>Our grass uses packed near shading and LOD1 at 7 m. Playground uses full meshes. Match coverage applies the measured density/scale preset with calm wind.</p>
  </aside><footer><span id="position"></span><span>WASD move · Shift run · Space jump · C crouch · Mouse look · Esc pause</span></footer>`;
app.insertAdjacentHTML('beforeend',`<aside id="ground-controls"><h1>Ground</h1>
  <label for="ground">Terrain texture</label><select id="ground" disabled><option value="brownleaves">Brown Mud Leaves 01 · Poly Haven</option><option value="forest06">Forest Ground 06 · Poly Haven</option><option value="blend">PG meadow blend</option><option value="leafy">Leafy grass · previous ground</option></select>
  <p id="ground-description">Loading original Playground terrain layers…</p><p>Same ground for both plant sets.</p></aside>`);
const el=(id:string)=>document.getElementById(id)!;
const events=new AbortController(),listener={signal:events.signal},keys=new Set<string>();
let active=false,ready=false,jump=false,crouch=false,yaw=Math.PI,pitch=-.15,hidden=false,drag=false,lastX=0,lastY=0;
let dispose:(()=>void)|undefined,refresh:(()=>void)|undefined,resetView:(()=>void)|undefined,updateWind:(()=>void)|undefined;
function pause(){active=false;keys.clear();jump=false;drag=false;if(ready)el('walk').textContent='Walk';if(document.pointerLockElement===canvas)document.exitPointerLock();}
async function walk(){if(!ready)return;active=true;canvas.focus();el('walk').textContent='Pause';try{await canvas.requestPointerLock();el('message').hidden=true;}catch{el('message').textContent='Hold left mouse to look. WASD moves; Esc pauses.';}}
function togglePanel(){hidden=!hidden;el('plant-controls').hidden=hidden;el('ground-controls').hidden=hidden;el('panels').textContent=hidden?'Show panel · H':'Hide panel · H';}
el('walk').addEventListener('click',()=>active?pause():void walk(),listener);el('panels').addEventListener('click',togglePanel,listener);
canvas.addEventListener('click',()=>{if(!active)void walk();},listener);
el('plant-controls').addEventListener('focusin',pause,listener);el('reset-view').addEventListener('click',()=>resetView?.(),listener);
el('ground-controls').addEventListener('focusin',pause,listener);
el('plant').addEventListener('change',()=>{settings.plant=(el('plant') as HTMLSelectElement).value;refresh?.();},listener);
function switchSystem(next:PlantSystem){
  Object.assign(presets[system],{density:settings.density,scale:settings.scale,plant:settings.plant});system=next;Object.assign(settings,presets[next]);
  (el('system') as HTMLSelectElement).value=next;
  const options=next==='pg'?['mix','Grass_A','Grass_B','Grass_C','GrassDry_A','GrassDry_B','Fern_A']:['mix','fresh','aged','dry','tall'];
  el('plant').innerHTML=options.map(name=>`<option value="${name}">${name==='mix'?'Meadow mix':name}</option>`).join('');
  (el('plant') as HTMLSelectElement).value=settings.plant;
  (el('density') as HTMLInputElement).max=next==='pg'?'12':'64';
  for(const key of ['density','scale'] as const){(el(key) as HTMLInputElement).value=String(settings[key]);el(`${key}-value`).textContent=String(settings[key]);}
  refresh?.();
}
el('system').addEventListener('change',()=>switchSystem((el('system') as HTMLSelectElement).value as PlantSystem),listener);
el('match-coverage').addEventListener('click',()=>{
  Object.assign(settings,system==='pg'?{density:4,scale:1.3}:{density:56,scale:1.25},{drawDistance:36,thinning:.35,wind:0});
  for(const key of ['density','scale','drawDistance','thinning','wind'] as const){(el(key) as HTMLInputElement).value=String(settings[key]);el(`${key}-value`).textContent=key==='thinning'?`${Math.round(settings[key]*100)}%`:String(settings[key]);}
  refresh?.();updateWind?.();
},listener);
for(const key of ['density','scale','drawDistance','thinning','wind'] as const)el(key).addEventListener('input',()=>{
  settings[key]=(el(key) as HTMLInputElement).valueAsNumber;el(`${key}-value`).textContent=key==='thinning'?`${Math.round(settings[key]*100)}%`:String(settings[key]);
  if(key==='wind')updateWind?.();else if(key==='density'||key==='scale')refresh?.();
},listener);
document.addEventListener('pointerlockchange',()=>{if(active&&document.pointerLockElement!==canvas)pause();},listener);
window.addEventListener('blur',pause,listener);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();},listener);
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){pause();return;}if(event.target instanceof Element&&event.target.closest('input,select,button,a'))return;
  if(event.code==='KeyH'&&!event.repeat){togglePanel();return;}if(!active)return;
  if(event.code==='KeyC'){if(!event.repeat)crouch=!crouch;return;}
  if(event.code==='Space'){event.preventDefault();if(!event.repeat)jump=true;}keys.add(event.code);
},listener);
window.addEventListener('keyup',event=>keys.delete(event.code),listener);
canvas.addEventListener('pointerdown',event=>{if(event.button!==0||!active||document.pointerLockElement===canvas)return;drag=true;lastX=event.clientX;lastY=event.clientY;canvas.setPointerCapture(event.pointerId);},listener);
window.addEventListener('pointerup',()=>{drag=false;},listener);
window.addEventListener('mousemove',event=>{if(!active)return;const locked=document.pointerLockElement===canvas;if(!locked&&!drag)return;
  yaw+=(locked?event.movementX:event.clientX-lastX)*.002;pitch=Math.max(-1.45,Math.min(1.45,pitch-(locked?event.movementY:event.clientY-lastY)*.002));lastX=event.clientX;lastY=event.clientY;},listener);

const groundHeight=(x:number,z:number)=>.3*Math.sin(x*.12)*Math.cos(z*.1)+.2*Math.sin(z*.16);
async function boot(){
  if(!navigator.gpu)throw Error('WebGPU is unavailable.');
  const [engine,havok]=await Promise.all([createEngine(canvas,{maxDevicePixelRatio:1.5,msaaSamples:1}),HavokPhysics({locateFile:()=>havokWasm})]);
  const scene=createSceneContext(engine,{defaultRenderTask:false}),world=createHavokWorld(scene,havok,{x:0,y:-CHARACTER_PHYSICS.gravity,z:0});
  let closed=false,character:LiteCharacterController|undefined;
  const groundTextures:Awaited<ReturnType<typeof loadTexture2D>>[]=[];
  dispose=()=>{if(closed)return;closed=true;stopEngine(engine);character?.dispose();disposePhysics(world);disposeScene(scene);groundTextures.forEach(releaseTexture);disposeEngine(engine);};
  const atmosphere=await addOutdoorAtmosphere(engine,scene);atmosphere.lighting.update({...LIGHTING_DEFAULTS});
  const wind=createWind(scene);wind.update({...WIND_DEFAULTS});Object.assign(wind.state.current,WIND_DEFAULTS);
  updateWind=()=>wind.update({...WIND_DEFAULTS,speed:settings.wind,gustStrength:settings.wind?2:0});
  // Retain the previous ground as a selector option and historical benchmark baseline.
  const groundMaps=await Promise.all(['diff','nor_gl','arm'].map(suffix=>loadTexture2D(engine,
    `${import.meta.env.BASE_URL}inst-1k/roads/add/leafy_grass_2k/textures/leafy_grass_${suffix}_2k.webp`,
    {mipMaps:true,invertY:false,srgb:suffix==='diff',addressModeU:'repeat',addressModeV:'repeat'})));
  groundTextures.push(...groundMaps);
  const pgGround=await createPGTerrainMaterials(engine);pgGround.textures.forEach(t=>groundTextures.push(t));
  const groundMaterials=pgGround.materials;
  const [forest06,brownLeaves]=await Promise.all([createPolyHavenGroundMaterial(engine,'forest-ground-06'),createPolyHavenGroundMaterial(engine,'brown-mud-leaves-01')]);
  forest06.textures.forEach(t=>groundTextures.push(t));groundMaterials.set('forest06',forest06.material);
  brownLeaves.textures.forEach(t=>groundTextures.push(t));groundMaterials.set('brownleaves',brownLeaves.material);
  groundMaterials.set('leafy',createPbrMaterial({name:'Leafy grass comparison ground',baseColorTexture:groundMaps[0],normalTexture:groundMaps[1],ormTexture:groundMaps[2],metallicFactor:0,roughnessFactor:1}));
  for(const layer of pgGround.layers){const option=document.createElement('option');option.value=layer.name;option.textContent=`PG ${layer.name.replaceAll('_',' ')}`;el('ground').append(option);}
  let groundChoice=new URLSearchParams(location.search).get('ground')??'brownleaves';if(!groundMaterials.has(groundChoice))groundChoice='brownleaves';
  (el('ground') as HTMLSelectElement).value=groundChoice;
  function groundDescription(){const layer=pgGround.layers.find(l=>l.name===groundChoice);
    el('ground-description').textContent=groundChoice==='brownleaves'?'Poly Haven Brown Mud Leaves 01 · 2K WebP · 1.3 m tile · 8× anisotropic filtering. Height-map parallax: 4 cm relief, fading over 8–24 m.':
      groundChoice==='forest06'?'Poly Haven Forest Ground 06 · 2K WebP · 2.1 m tile · 8× anisotropic filtering. Height-map parallax: 4 cm relief, fading over 8–24 m.':
      layer?`Original ${layer.dimensions.albedo.join(' × ')} maps · ${layer.tileMetres[0].toFixed(1)} m tile${layer.name==='Grass_A'?' (source 20 m)':''} · 8× anisotropic filtering. Source tint, normal strength and mask remaps.`:
      groundChoice==='blend'?'KTX grass A + Grass B + Grass Soil A. Original 2K maps · Grass A trials a 4 m tile · 8× anisotropic filtering.':'Previous leafy_grass 1K ground · 2 m tile. Used in the November 14 A/B benchmark.';
  }groundDescription();
  const segments=96,size=80,positions=[],normals=[],uvs=[],indices=[],tangents=[];
  for(let row=0;row<=segments;row++)for(let col=0;col<=segments;col++){
    const x=(col/segments-.5)*size,z=(row/segments-.5)*size;
    const gx=(groundHeight(x+.05,z)-groundHeight(x-.05,z))/.1,gz=(groundHeight(x,z+.05)-groundHeight(x,z-.05))/.1,n=Math.hypot(gx,1,gz);
    positions.push(x,groundHeight(x,z),z);normals.push(-gx/n,1/n,-gz/n);uvs.push(x/2,z/2);tangents.push(1,0,0,-1);
    if(row<segments&&col<segments){const a=row*(segments+1)+col,b=a+1,c=a+segments+1,d=c+1;indices.push(a,b,c,b,d,c);}
  }
  const ground=createMeshFromData(engine,'pg-plant-ground',new Float32Array(positions),new Float32Array(normals),new Uint32Array(indices),new Float32Array(uvs),undefined,new Float32Array(tangents));
  ground.material=groundMaterials.get(groundChoice)!;
  addToScene(scene,ground);createPhysicsAggregate(world,ground,PhysicsShapeType.MESH,{shape:createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:ground}),mass:0,friction:.8});
  configurePlantDecoders();
  const [asset,response,ourAsset]=await Promise.all([loadGltf(engine,base+'plants.glb'),fetch(base+'plants.json'),
    loadGltf(engine,`${import.meta.env.BASE_URL}inst-1k/grass/grass-packed-lods.glb`)]);
  if(!response.ok)throw Error('Plant descriptors are missing.');const descriptors=await response.json() as PlantDescriptor[];
  const templates=new Map<string,Mesh>();function visit(node:SceneNode){if('boundMin' in node)templates.set(node.name,node as Mesh);node.children.forEach(visit);}asset.entities.forEach(visit);
  // Unity mask is metallic/AO/detail/smoothness, not glTF ORM.
  for(const d of descriptors){const mesh=templates.get(d.name);if(!mesh)throw Error(`Missing plant mesh ${d.name}`);
    mesh.material=createPGPlantMaterial(mesh.material as PbrMaterialProps);
    wind.attach(mesh,'grass',d.height);
  }
  const ourTemplates=new Map<string,Mesh>();function visitOurs(node:SceneNode){if('boundMin' in node)ourTemplates.set(node.name,node as Mesh);node.children.forEach(visitOurs);}ourAsset.entities.forEach(visitOurs);
  const packed=createPackedGrassMaterials(),distant=createDistantPlantMaterials(),slope=createGrassSlopeNormals(),roots=createPlantRootShading();
  const ourDescriptors=['fresh','aged','dry','tall'].map(name=>{
    const full=ourTemplates.get(`grass-${name}-lod0`)!,low=ourTemplates.get(`grass-${name}-lod1`)!;
    if(!full||!low)throw Error(`Missing installation grass ${name}`);
    const height=full.boundMax![1];
    full.material=roots(slope(packed(full.material as PbrMaterialProps)),height);
    low.material=distant(roots(slope(low.material as PbrMaterialProps),height));
    wind.attach(full,'grass',height);wind.attach(low,'grass',height);
    // Counts are taken from actual indexed geometry rather than hardcoded asset budgets.
    return {name,height,triangles:(getMeshGeometry(full)?.indices.length??0)/3,min:[...full.boundMin!],max:[...full.boundMax!]};
  });
  const descriptions={pg:descriptors,ours:ourDescriptors};
  const chunks:Array<{x:number;z:number;system:PlantSystem;pairs:Array<{mesh:Mesh;low?:Mesh;d:PlantDescriptor;count:number}>}>=[];
  for(const kind of ['pg','ours'] as const)for(let z=-32;z<32;z+=8)for(let x=-32;x<32;x+=8){
    const pairs=descriptions[kind].map(d=>{
      const mesh=cloneTransformNode(kind==='pg'?templates.get(d.name)!:ourTemplates.get(`grass-${d.name}-lod0`)!) as Mesh;
      const low=kind==='ours'?cloneTransformNode(ourTemplates.get(`grass-${d.name}-lod1`)!) as Mesh:undefined;
      for(const [lod,m] of [mesh,low].entries()){if(!m)continue;m.name=`grass-chunk-${kind}-${x}-${z}-${d.name}-lod${lod}`;m.pickable=false;
        setThinInstances(m,new Float32Array(0),0);enableThinInstanceDynamicDrawCount(m);enableThinInstanceWorldBounds(m);addToScene(scene,m);}
      if(low)setThinInstanceLodPartner(mesh,low,{distance:7,band:2});return {mesh,low,d,count:0};
    });chunks.push({x,z,system:kind,pairs});
  }
  templates.forEach(disposeMeshGpu);ourTemplates.forEach(disposeMeshGpu);
  let planted=0,submitted=0,triangles=0;
  refresh=()=>{
    planted=0;
    for(const chunk of chunks){if(chunk.system!==system)continue;
      const ds=descriptions[system],maximum=system==='pg'?12:64,instances=ds.map(()=>[] as Array<{rank:number;matrix:Float32Array}>);let seed=((chunk.x*73856093)^(chunk.z*19349663)^718923)>>>0;
      const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};const spacing=Math.sqrt(1/maximum);
      for(let dz=spacing/2;dz<8;dz+=spacing)for(let dx=spacing/2;dx<8;dx+=spacing){
        const x=chunk.x+dx+(rand()-.5)*spacing*.85,z=chunk.z+dz+(rand()-.5)*spacing*.85,roll=rand(),v=rand(),yaw=rand()*Math.PI*2,scale=settings.scale*(.8+rand()*.4);
        if(roll>settings.density/maximum||Math.hypot(x,z-14)<1.1)continue;
        const index=settings.plant==='mix'?(system==='pg'?(v<.35?0:v<.85?1:v<.96?2:5):(v<.75?0:v<.92?1:v<.98?2:3)):ds.findIndex(d=>d.name===settings.plant);
        const m=new Float32Array(Array.from(composeMat4(x,groundHeight(x,z)-.015,z,0,Math.sin(yaw/2),0,Math.cos(yaw/2),scale,scale,scale)));
        // Shear the footprint onto the slope while keeping stems upright.
        const gx=(groundHeight(x+.1,z)-groundHeight(x-.1,z))/.2,gz=(groundHeight(x,z+.1)-groundHeight(x,z-.1))/.2;
        m[1]+=gx*m[0]+gz*m[2];m[9]+=gx*m[8]+gz*m[10];instances[index].push({rank:grassPriority(x,z,index,718923),matrix:m});planted++;
      }
      chunk.pairs.forEach((p,i)=>{const selected=instances[i].sort((a,b)=>a.rank-b.rank),matrices=new Float32Array(selected.length*16),colors=new Float32Array(selected.length*4);
        selected.forEach((item,index)=>{matrices.set(item.matrix,index*16);const x=item.matrix[12],z=item.matrix[14],tone=1-.08+.08*(Math.sin(x*31.7+z*17.9)*.5+.5);colors.set([tone,tone,tone*.97,1],index*4);});
        p.count=selected.length;setThinInstances(p.mesh,matrices,p.count);
        if(p.low){setThinInstances(p.low,matrices,p.count);setThinInstanceColors(p.mesh,colors);setThinInstanceColors(p.low,colors);}
      });
    }
  };refresh();enableMaterialPlugins(scene);
  character=new LiteCharacterController(world,{x:0,y:groundHeight(0,14)+1,z:14},{...CHARACTER_PHYSICS,standingHeight:1.65,radius:.25,walkSpeed:3,sprintSpeed:5.5});
  const player=character;let snapshot=player.snapshot(),eye=.65;
  const camera=createFreeCamera({x:0,y:1.7,z:14},{x:0,y:1,z:0});camera.nearPlane=.04;camera.farPlane=250;camera.fov=1.1;scene.camera=camera;
  resetView=()=>{pause();crouch=false;yaw=Math.PI;pitch=-.15;player.teleport({x:0,y:groundHeight(0,14)+1,z:14});snapshot=player.snapshot();};
  onPhysicsAfterStep(world,dt=>{const forward=active?Number(keys.has('KeyW'))-Number(keys.has('KeyS')):0,strafe=active?Number(keys.has('KeyD'))-Number(keys.has('KeyA')):0;
    snapshot=player.step(dt,{move:{x:Math.sin(yaw)*forward+Math.cos(yaw)*strafe,y:0,z:Math.cos(yaw)*forward-Math.sin(yaw)*strafe},sprint:active&&(keys.has('ShiftLeft')||keys.has('ShiftRight')),crouch,jumpPressed:active&&jump});jump=false;
    if(Math.abs(snapshot.position.x)>38||Math.abs(snapshot.position.z)>38||snapshot.position.y<-4)resetView?.();});
  let hudTime=0;
  onBeforeRender(scene,delta=>{
    eye+=((snapshot.stance==='crouching'?.35:.65)-eye)*(1-Math.exp(-18*Math.min(delta/1000,.1)));
    camera.position.set(snapshot.position.x,snapshot.position.y+eye,snapshot.position.z);camera.target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
    submitted=0;triangles=0;
    for(const c of chunks){const distance=Math.hypot(Math.max(Math.abs(camera.position.x-c.x-4)-4,0),Math.max(Math.abs(camera.position.z-c.z-4)-4,0));
      const fraction=1-(1-settings.thinning)*Math.min(1,Math.max(0,(distance-8)/22));
      for(const p of c.pairs){const count=c.system===system&&distance<settings.drawDistance?Math.round(p.count*fraction):0;
        // Fixed instance order; density thinning never repositions retained clusters.
        if(p.mesh.thinInstances?.count!==count)setThinInstanceCount(p.mesh,count);
        setMeshVisible(p.mesh,count>0);if(p.low)setMeshVisible(p.low,count>0);submitted+=count;triangles+=count*p.d.triangles;}
    }
    hudTime+=delta;if(hudTime>250){hudTime=0;el('plant-stats').textContent=`${system==='pg'?'Playground':'Installation'} · ${planted.toLocaleString()} planted · ${submitted.toLocaleString()} submitted · ${(triangles/1e6).toFixed(2)}M LOD0 triangles${system==='ours'?' (LOD1 reduces this)':''}`;
      el('position').textContent=`X ${snapshot.position.x.toFixed(1)} Z ${snapshot.position.z.toFixed(1)} · ${snapshot.stance}`;}
  });
  const pipeline=addOutdoorPipeline(engine,scene,atmosphere.lighting);atmosphere.aerial.refresh();atmosphere.refreshShadows();
  await registerSceneWithShadowSupport(scene);atmosphere.aerial.registered();if(closed)return;await startEngine(engine);
  const groundSelect=el('ground') as HTMLSelectElement;groundSelect.disabled=false;
  groundSelect.addEventListener('change',async()=>{
    pause();groundSelect.disabled=true;
    const previous=groundChoice,next=groundSelect.value,oldMaterial=ground.material;
    try{
      const target=groundMaterials.get(next)!;
      // Carry the scene's linear/HDR/aerial plugins across to a newly selected layer.
      const common=(getMaterialSource(oldMaterial) as PbrMaterialProps).plugins?.filter(p=>!p.name.startsWith('pg-'))??[];
      target.plugins=[...(target.plugins??[]),...common.filter(p=>!target.plugins?.some(existing=>existing.name===p.name))];
      ground.material=target;await rebuildMaterial(scene,target);groundChoice=next;groundDescription();
    }catch(error){ground.material=oldMaterial;groundSelect.value=previous;el('ground-description').textContent=`Unable to switch ground: ${decodeError(error)}`;console.error(error);}
    finally{groundSelect.disabled=false;}
  },listener);
  if(new URLSearchParams(location.search).has('benchmark'))Object.assign(window,{pgPlantBench:{scene,engine,wind,atmosphere,pipeline,chunks,
    get stats(){return {system,planted,submitted,lod0TriangleBudget:triangles};},get settings(){return {...settings};},get ground(){return groundChoice;},
    switchSystem,configure(options:Partial<typeof settings>){Object.assign(settings,options);refresh?.();updateWind?.();},
    setView(x:number,z:number,angle:number,tilt:number){pause();yaw=angle;pitch=tilt;player.teleport({x,y:groundHeight(x,z)+.85,z});snapshot=player.snapshot();},
  }});
  ready=true;el('status').textContent='Plant test ready';el('walk').textContent='Walk';(el('walk') as HTMLButtonElement).disabled=false;
  window.addEventListener('resize',()=>resizeEngine(engine),listener);
}
boot().catch(error=>{console.error(error);dispose?.();el('status').textContent='Unable to start';el('message').hidden=false;el('message').textContent=`${decodeError(error)}. Prepare reference assets with npm run plants:pg.`;});
if(import.meta.hot)import.meta.hot.dispose(()=>{events.abort();dispose?.();});
window.addEventListener('pagehide',()=>{events.abort();dispose?.();},{once:true});
