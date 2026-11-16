import {type WindControl} from './wind';
import {createFoliageStability} from './foliage-material';
import {createDistantPlantMaterials} from './distant-plant-material';
import {createFirImpostorMaterials,firImpostorBand} from './fir-impostor-material';
import {addToScene,cloneTransformNode,composeMat4,createTransformNode,createPhysicsBody,createPhysicsShape,setPhysicsBodyShape,setPhysicsShapeMaterial,
  PhysicsMotionType,PhysicsShapeType,removePhysicsBody,releasePhysicsShape,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  setThinInstances,setThinInstanceLodPartner,onBeforeRender,onSceneDispose,setMeshVisible,type EngineContext,type SceneContext,type PhysicsWorld,type Mesh,type SceneNode,type FreeCamera,type PhysicsBody,type PhysicsShape} from '@babylonjs/lite';
import {createTreePlacement,TREE_DEFAULTS,TREE_STORAGE,TREE_PRESET,validTrees,type TreeSettings} from './tree-placement';
import {type TerrainData} from './terrain';
import {type GrassExclusion} from './grass-placement';
import {createMaplePlacement,type MapleDescriptor,type MaplePlacement} from './maple-placement';
import {replaceMaplesWithFirs} from './fir-replacements';
import {createFirBarkMaterials} from './fir-bark-material';
import type {PbrMaterialProps} from '@babylonjs/lite';

interface FirDescriptor{variant:number;name:string;height:number;trunkRadius:number;lod0:number;lod1:number}
// Kept as a single flag for repeatable same-scene A/B GPU measurements.
export const FIR_IMPOSTORS_ENABLED=true;
export async function addInstallationTrees(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl,options:{replaceMaples?:boolean}={}){
  const stabilizeFoliage=createFoliageStability(scene);
  const distantMaterial=createDistantPlantMaterials();
  const barkMaterial=createFirBarkMaterials();
  let settings={...TREE_DEFAULTS};try{const saved=JSON.parse(localStorage.getItem(TREE_STORAGE)??'null'),current=localStorage.getItem(`${TREE_STORAGE}-preset`)===TREE_PRESET;
    if(current&&saved?.version===1&&validTrees(saved.trees))settings={...saved.trees};
    if(!current){localStorage.setItem(TREE_STORAGE,JSON.stringify({version:1,trees:settings}));localStorage.setItem(`${TREE_STORAGE}-preset`,TREE_PRESET);}
  }catch{/* Use defaults. */}
  // Undo only the experimental defaults if a live HMR session stored them.
  try{if(localStorage.getItem(`${TREE_STORAGE}-forest-lod-revision`)==='lod6-band4-v1'){
    if(settings.lodDistance===6&&settings.lodBand===4)settings={...settings,lodDistance:8,lodBand:5};
    localStorage.setItem(TREE_STORAGE,JSON.stringify({version:1,trees:settings}));localStorage.setItem(`${TREE_STORAGE}-forest-lod-revision`,'lod8-band5-restored');
  }}catch{/* In-memory settings still work. */}
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}trees/firs-lod0-lod1-optimized.glb`),fetch(`${import.meta.env.BASE_URL}trees/firs.json`)]);
  if(!response.ok)throw new Error('Fir tree dimensions could not be loaded');const descriptors=await response.json() as FirDescriptor[],templates=new Map<string,Mesh>();
  let mapleDimensions:MapleDescriptor[]=[];
  if(options.replaceMaples){const response=await fetch(`${import.meta.env.BASE_URL}trees/maples.json`);
    if(!response.ok)throw Error('Forest gap layout metadata could not be loaded');mapleDimensions=await response.json();}
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as unknown as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  // Original needle geometry bounds, before render bounds are padded for wind/LOD.
  const foliageBounds=new Map(descriptors.map(d=>{const m=templates.get(`fir-${d.variant}-lod0-foliage`)!;return [d.variant,{min:[...m.boundMin!],max:[...m.boundMax!]}] as const;}));
  const farMaterial=createFirImpostorMaterials(scene,height=>firImpostorBand(settings.lodDistance,settings.lodBand,height));
  const impostors:Array<{variant:number;mesh:Mesh;key:string}>=[];
  if(FIR_IMPOSTORS_ENABLED){
    const farAsset=await loadGltf(engine,`${import.meta.env.BASE_URL}trees/fir-impostors.glb`);
    const farTemplates=new Map<string,Mesh>();function find(n:SceneNode){if('boundMin' in n)farTemplates.set(n.name,n as Mesh);n.children.forEach(find);}farAsset.entities.forEach(find);
    for(const d of descriptors){const template=farTemplates.get(`fir-${d.variant}-lod3-impostor`)!;const mesh=cloneTransformNode(template) as Mesh;
      mesh.name=`fir-impostor-${d.variant}-lod3`;mesh.pickable=false;mesh.material=distantMaterial(mesh.material as import('@babylonjs/lite').PbrMaterialProps);
      wind?.attach(mesh,'trees',d.height,false,true);
      farMaterial(mesh,true,d.height);stabilizeFoliage(mesh);setThinInstances(mesh,new Float32Array(0),0);enableThinInstanceWorldBounds(mesh);setMeshVisible(mesh,false);addToScene(scene,mesh);
      impostors.push({variant:d.variant,mesh,key:''});
    }farTemplates.forEach(disposeMeshGpu);
  }
  // One shared local sphere makes bark/needles choose the same LOD threshold.
  const bounds=descriptors.map(d=>{
    const meshes=[0,1].flatMap(lod=>['bark','foliage'].map(part=>templates.get(`fir-${d.variant}-lod${lod}-${part}`)!));
    const pad=d.height*Math.sin(.42)+.12;
    return {min:[0,1,2].map(axis=>Math.min(...meshes.map(m=>m.boundMin![axis]))-pad) as [number,number,number],
      max:[0,1,2].map(axis=>Math.max(...meshes.map(m=>m.boundMax![axis]))+pad) as [number,number,number]};
  });
  type FirPlacement=ReturnType<typeof createTreePlacement>[number];
  const chunks:Array<{x:number;z:number;visible:boolean;pairs:Array<{variant:number;full:Mesh;low:Mesh;trees:FirPlacement[];key:string}>}>=[];
  function ensureChunk(x:number,z:number){
    if(chunks.some(c=>c.x===x&&c.z===z))return;
    chunks.push({x,z,visible:true,pairs:descriptors.flatMap(d=>['bark','foliage'].map(part=>{
    const full=cloneTransformNode(templates.get(`fir-${d.variant}-lod0-${part}`)!) as Mesh,low=cloneTransformNode(templates.get(`fir-${d.variant}-lod1-${part}`)!) as Mesh;
    full.name=`fir-chunk-${x}-${z}-${d.variant}-${part}-lod0`;low.name=`fir-chunk-${x}-${z}-${d.variant}-${part}-lod1`;full.pickable=low.pickable=false;
    low.material=distantMaterial(low.material as import('@babylonjs/lite').PbrMaterialProps);
    wind?.attach(full,'trees',d.height,part==='foliage');wind?.attach(low,'trees',d.height,part==='foliage');
    if(FIR_IMPOSTORS_ENABLED){farMaterial(full,false,d.height);farMaterial(low,false,d.height);}
    if(part==='foliage'){stabilizeFoliage(full);stabilizeFoliage(low);}
    else {full.material=barkMaterial(full.material as PbrMaterialProps);low.material=barkMaterial(low.material as PbrMaterialProps);}
    full.boundMin=[...bounds[d.variant].min];low.boundMin=[...bounds[d.variant].min];
    full.boundMax=[...bounds[d.variant].max];low.boundMax=[...bounds[d.variant].max];
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);return {variant:d.variant,full,low,trees:[],key:''};
  }))});}
  for(let z=-40;z<=24;z+=16)for(let x=-40;x<=24;x+=16)ensureChunk(x,z);
  const colliders:Array<{body:PhysicsBody;shape:PhysicsShape}>=[];let count=0,placements:ReturnType<typeof createTreePlacement>=[];
  let basePlacements:ReturnType<typeof createTreePlacement>=[],gapPlacements:MaplePlacement[]=[];
  const placementListeners=new Set<()=>void>();
  const lastEye=[NaN,NaN,NaN];let impostorCount=0;
  function refresh(){for(const c of colliders){removePhysicsBody(world,c.body);releasePhysicsShape(world,c.shape);}colliders.length=0;
    lastEye.fill(NaN);
    impostors.forEach(group=>{group.key='@reset';});
    const excluded=exclusions();basePlacements=createTreePlacement(terrain,excluded,settings);
    gapPlacements=options.replaceMaples&&settings.enabled?createMaplePlacement(terrain,excluded,basePlacements,mapleDimensions):[];
    const trees=[...basePlacements,...replaceMaplesWithFirs(gapPlacements,mapleDimensions,descriptors)];placements=trees;count=trees.length;
    trees.forEach(t=>ensureChunk(t.chunkX,t.chunkZ));
    for(const chunk of chunks)chunk.pairs.forEach(pair=>{const {variant,full,low}=pair,selected=trees.filter(t=>t.chunkX===chunk.x&&t.chunkZ===chunk.z&&t.variant===variant),matrices=new Float32Array(selected.length*16);pair.trees=selected;pair.key='@reset';
      selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
      setMeshVisible(full,chunk.visible&&selected.length>0);setMeshVisible(low,chunk.visible&&selected.length>0);
      setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});
    });
    for(const tree of trees){const d=descriptors[tree.variant],radius=d.trunkRadius*tree.scale,height=d.height*tree.scale;
      const node=createTransformNode('fir-trunk-collider',tree.x,tree.y,tree.z),body=createPhysicsBody(world,node,PhysicsMotionType.STATIC);
      const shape=createPhysicsShape(world,{type:PhysicsShapeType.CAPSULE,parameters:{radius,pointA:{x:0,y:radius,z:0},pointB:{x:0,y:height-radius,z:0}}});setPhysicsShapeMaterial(world,shape,.8,0);setPhysicsBodyShape(world,body,shape);colliders.push({body,shape});
    }
    placementListeners.forEach(listener=>listener());
  }refresh();onSceneDispose(scene,()=>templates.forEach(disposeMeshGpu));
  function updateDistanceLods(){const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-11,0),Math.max(Math.abs(eye.z-chunk.z)-11,0)),visible=settings.enabled&&distance<settings.drawDistance+(chunk.visible?4:0);
      if(visible!==chunk.visible){chunk.visible=visible;lastEye.fill(NaN);chunk.pairs.forEach(({full,low})=>{const populated=(full.thinInstances?.count??0)>0;setMeshVisible(full,visible&&populated);setMeshVisible(low,visible&&populated);});}}
    if(!FIR_IMPOSTORS_ENABLED||eye.x===lastEye[0]&&eye.y===lastEye[1]&&eye.z===lastEye[2])return;
    lastEye[0]=eye.x;lastEye[1]=eye.y;lastEye[2]=eye.z;
    const distance=(t:FirPlacement)=>Math.hypot(t.x-eye.x,t.y-eye.y,t.z-eye.z);
    const upload=(mesh:Mesh,selected:FirPlacement[])=>{const matrices=new Float32Array(selected.length*16);selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));setThinInstances(mesh,matrices,selected.length);};
    for(const chunk of chunks)for(const pair of chunk.pairs){const band=firImpostorBand(settings.lodDistance,settings.lodBand,descriptors[pair.variant].height),selected=pair.trees.filter(t=>distance(t)<band.end),key=selected.map(t=>`${t.x},${t.z}`).join(';');
      if(key!==pair.key){pair.key=key;upload(pair.full,selected);upload(pair.low,selected);}
      setMeshVisible(pair.full,chunk.visible&&selected.length>0);setMeshVisible(pair.low,chunk.visible&&selected.length>0);
    }
    impostorCount=0;
    for(const group of impostors){const band=firImpostorBand(settings.lodDistance,settings.lodBand,descriptors[group.variant].height),selected=placements.filter(t=>t.variant===group.variant&&distance(t)>=band.start&&chunks.some(c=>c.x===t.chunkX&&c.z===t.chunkZ&&c.visible)),key=selected.map(t=>`${t.x},${t.z}`).join(';');
      impostorCount+=selected.length;if(key!==group.key){group.key=key;upload(group.mesh,selected);}setMeshVisible(group.mesh,selected.length>0);
    }
  }updateDistanceLods();onBeforeRender(scene,updateDistanceLods);
  return {refresh,foliageBounds,get placements(){return placements;},get basePlacements(){return basePlacements;},get replacedMaplePlacements(){return gapPlacements;},
    get vegetationRoots(){return [...basePlacements,...gapPlacements];},
    onPlacementChange(listener:()=>void){placementListeners.add(listener);return ()=>{placementListeners.delete(listener);};},get settings(){return settings;},get stats(){return {trees:count,baseFirs:basePlacements.length,replacedMaples:gapPlacements.length,chunks:chunks.length,colliders:colliders.length,impostors:impostorCount};},update(next:TreeSettings){
    const distanceKeys=new Set(['lodDistance','lodBand','drawDistance']);
    const replant=(Object.keys(next) as Array<keyof TreeSettings>).some(key=>!distanceKeys.has(key)&&next[key]!==settings[key]);
    settings={...next};lastEye.fill(NaN);if(replant)refresh();chunks.forEach(c=>c.pairs.forEach(({full,low})=>setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand})));updateDistanceLods();
  }};
}
