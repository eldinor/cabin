import {addToScene,cloneTransformNode,composeMat4,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,setThinInstances,onBeforeRender,onSceneDispose,setMeshVisible,getCameraPosition,
  type EngineContext,type SceneContext,type SceneNode,type Mesh,type PbrMaterialProps} from '@babylonjs/lite';
import {createGreenBushPlacement,GREEN_BUSH_DEFAULTS,GREEN_BUSH_STORAGE,type GreenBushDescriptor,type GreenBushPlacement,type PlantRoot} from './green-bush-placement';
import {createGreenBushLodMaterials,greenBushLodRanges} from './green-bush-lod';
import {createFoliageStability} from './foliage-material';
import {createDistantPlantMaterials} from './distant-plant-material';
import {grassDensityFraction} from './grass-thinning';
import {validBushes,type BushSettings} from './bush-placement';
import type {TerrainData} from './terrain';
import type {GrassExclusion} from './grass-placement';
import type {WindControl} from './wind';

interface PlantNeighbours{placements:readonly PlantRoot[];onPlacementChange(listener:()=>void):()=>void}
export async function addInstallationGreenBushes(engine:EngineContext,scene:SceneContext,terrain:TerrainData,exclusions:()=>GrassExclusion[],lilacs:PlantNeighbours,firs:PlantNeighbours,treeRoots:()=>readonly PlantRoot[],wind:WindControl){
  let settings={...GREEN_BUSH_DEFAULTS};try{const saved=JSON.parse(localStorage.getItem(GREEN_BUSH_STORAGE)??'null');if(saved?.version===1&&validBushes({...settings,...saved.bushes}))settings={...settings,...saved.bushes};}catch{/* Defaults. */}
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}bushes/green-bushes.glb`),fetch(`${import.meta.env.BASE_URL}bushes/green-bushes.json`)]);
  if(!response.ok)throw new Error('Green bush dimensions could not be loaded');const descriptors=await response.json() as GreenBushDescriptor[],templates=new Map<string,Mesh>();
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  const foliageBounds=new Map(descriptors.map(d=>{const m=templates.get(`green-bush-${d.variant}-lod0-foliage`)!;return [d.variant,{min:[...m.boundMin!],max:[...m.boundMax!]}] as const;}));
  const stabilize=createFoliageStability(scene),distant=createDistantPlantMaterials(),lodMaterial=createGreenBushLodMaterials(scene,()=>settings);
  for(const d of descriptors)for(const lod of [0,2,3] as const)for(const part of lod===3?['impostor']:d.hasBark?['bark','foliage']:['foliage']){
    const mesh=templates.get(`green-bush-${d.variant}-lod${lod}-${part}`)!;
    if(lod>0)mesh.material=distant(mesh.material as PbrMaterialProps);
    if(lod!==3)wind.attach(mesh,'bushes',d.height);lodMaterial(mesh,lod,d.height);if(part!=='bark')stabilize(mesh);
  }
  type Group={mesh:Mesh;plants:GreenBushPlacement[];lod:0|2|3;key:string};
  const groups:Group[]=[],lastEye=[NaN,NaN,NaN];let placements:GreenBushPlacement[]=[],active=0,impostors=0;
  function refresh(){
    lastEye.fill(NaN);placements=createGreenBushPlacement(terrain,exclusions(),lilacs.placements,treeRoots(),descriptors,settings);
    groups.forEach(g=>{g.plants=[];g.key='@reset';setThinInstances(g.mesh,new Float32Array(0),0);setMeshVisible(g.mesh,false);});
    for(const d of descriptors){const chunks=new Map<string,GreenBushPlacement[]>();
      for(const plant of placements.filter(p=>p.variant===d.variant)){const key=`${Math.floor(plant.x/16)*16}:${Math.floor(plant.z/16)*16}`;if(!chunks.has(key))chunks.set(key,[]);chunks.get(key)!.push(plant);}
      // One shared distant draw per variant, with near/mid draws in 16 m chunks.
      for(const lod of [0,2,3] as const)for(const [chunk,plants]of lod===3?[['far',placements.filter(p=>p.variant===d.variant)] as const]:chunks)for(const part of lod===3?['impostor']:d.hasBark?['bark','foliage']:['foliage']){
        const name=`green-bush-chunk-${chunk}-${d.variant}-${part}-lod${lod}`;let g=groups.find(g=>g.mesh.name===name);
        if(!g){const mesh=cloneTransformNode(templates.get(`green-bush-${d.variant}-lod${lod}-${part}`)!) as Mesh;mesh.name=name;mesh.pickable=false;setThinInstances(mesh,new Float32Array(0),0);enableThinInstanceWorldBounds(mesh);setMeshVisible(mesh,false);addToScene(scene,mesh);g={mesh,plants:[],lod,key:'@reset'};groups.push(g);}
        g.plants=[...plants];
      }
    }updateLods();
  }
  function updateLods(){const eye=scene.camera?getCameraPosition(scene.camera):undefined;if(!eye)return;if(eye.x===lastEye[0]&&eye.y===lastEye[1]&&eye.z===lastEye[2])return;lastEye[0]=eye.x;lastEye[1]=eye.y;lastEye[2]=eye.z;
    const r=greenBushLodRanges(settings),visible=new Map<GreenBushPlacement,number>();
    for(const p of placements){const d=Math.hypot(eye.x-p.x,eye.y-p.y,eye.z-p.z);if(d<r.drawEnd&&p.priority<=grassDensityFraction(d,settings.thinningStart,settings.thinningEnd,settings.farDensity))visible.set(p,d);}
    active=visible.size;impostors=0;
    for(const g of groups){const selected=g.plants.filter(p=>{const d=visible.get(p);return d!==undefined&&(g.lod===0?d<r.nearEnd:g.lod===2?d>=r.nearStart&&d<r.farEnd:d>=r.farStart);});
      if(g.lod===3)impostors+=selected.length;
      const key=selected.map(p=>`${p.x},${p.z}`).join(';');if(key===g.key)continue;g.key=key;
      const matrices=new Float32Array(selected.length*16);selected.forEach((p,i)=>matrices.set(composeMat4(p.x,p.y,p.z,0,Math.sin(p.yaw/2),0,Math.cos(p.yaw/2),p.scale,p.scale,p.scale),i*16));setThinInstances(g.mesh,matrices,selected.length);setMeshVisible(g.mesh,selected.length>0);
    }
  }
  refresh();onBeforeRender(scene,updateLods);const unsubLilacs=lilacs.onPlacementChange(refresh),unsubFirs=firs.onPlacementChange(refresh);
  onSceneDispose(scene,()=>{unsubLilacs();unsubFirs();templates.forEach(disposeMeshGpu);});
  return {refresh,foliageBounds,get placements(){return placements;},get settings(){return settings;},get stats(){return {bushes:placements.length,chunks:new Set(placements.map(p=>`${Math.floor(p.x/16)}:${Math.floor(p.z/16)}`)).size,active,impostors};},update(next:BushSettings){
    const replant=['enabled','density','scale','spacing','seed'].some(key=>next[key as keyof BushSettings]!==settings[key as keyof BushSettings]);settings={...next};lastEye.fill(NaN);if(replant)refresh();else updateLods();
  }};
}
