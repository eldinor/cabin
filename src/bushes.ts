import {type WindControl} from './wind';
import {installationModelUrl} from './installation-assets';
import {createDistantPlantMaterials} from './distant-plant-material';
import {grassDensityFraction,grassPriority} from './grass-thinning';
import {addToScene,cloneTransformNode,composeMat4,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  setThinInstances,setThinInstanceCount,enableThinInstanceDynamicDrawCount,setThinInstanceLodPartner,onBeforeRender,setMeshVisible,type EngineContext,type SceneContext,type Mesh,type SceneNode,type FreeCamera} from '@babylonjs/lite';
import {createBushPlacement,BUSH_DEFAULTS,BUSH_STORAGE,BUSH_DENSITY_REVISION,BUSH_RENDER_REVISION,validBushes,type BushSettings} from './bush-placement';
import {type TerrainData} from './terrain';
import {type GrassExclusion} from './grass-placement';

interface LilacDescriptor{variant:number;name:string;height:number;trunkRadius:number;lod0:number;lod2:number}
export async function addInstallationBushes(engine:EngineContext,scene:SceneContext,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl){
  const distantMaterial=createDistantPlantMaterials();
  let settings={...BUSH_DEFAULTS};try{const saved=JSON.parse(localStorage.getItem(BUSH_STORAGE)??'null');
    const current=localStorage.getItem(`${BUSH_STORAGE}-density-revision`)===BUSH_DENSITY_REVISION;
    if(saved?.version===1&&validBushes({...BUSH_DEFAULTS,...saved.bushes})){
      settings={...BUSH_DEFAULTS,...saved.bushes};if(!current)settings.density=Math.min(6,settings.density*3);
    }
    if(!current){localStorage.setItem(BUSH_STORAGE,JSON.stringify({version:1,bushes:settings}));localStorage.setItem(`${BUSH_STORAGE}-density-revision`,BUSH_DENSITY_REVISION);}
    if(localStorage.getItem(`${BUSH_STORAGE}-render-revision`)!==BUSH_RENDER_REVISION){
      settings={...settings,density:6,lodDistance:6,lodBand:2,drawDistance:20};
      localStorage.setItem(BUSH_STORAGE,JSON.stringify({version:1,bushes:settings}));localStorage.setItem(`${BUSH_STORAGE}-render-revision`,BUSH_RENDER_REVISION);
    }
  }catch{/* Use defaults. */}
  const [asset,response]=await Promise.all([loadGltf(engine,installationModelUrl(`${import.meta.env.BASE_URL}bushes/lilacs-lod0-lod2-optimized.glb`)),fetch(`${import.meta.env.BASE_URL}bushes/lilacs.json`)]);
  if(!response.ok)throw new Error('Lilac dimensions could not be loaded');const descriptors=await response.json() as LilacDescriptor[],templates=new Map<string,Mesh>();
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as unknown as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  const foliageBounds=new Map(descriptors.map(d=>{const m=templates.get(`lilac-${d.variant}-lod0-foliage`)!;return [d.variant,{min:[...m.boundMin!],max:[...m.boundMax!]}] as const;}));
  const chunks:Array<{x:number;z:number;visible:boolean;pairs:Array<{variant:number;full:Mesh;low:Mesh;capacity:number;active:number}>}>=[];
  for(let z=-24;z<=-8;z+=16)for(let x=-24;x<=8;x+=16)chunks.push({x,z,visible:true,pairs:descriptors.flatMap(d=>['bark','foliage'].map(part=>{
    const full=cloneTransformNode(templates.get(`lilac-${d.variant}-lod0-${part}`)!) as Mesh,low=cloneTransformNode(templates.get(`lilac-${d.variant}-lod2-${part}`)!) as Mesh;
    full.name=`lilac-chunk-${x}-${z}-${d.variant}-${part}-lod0`;low.name=`lilac-chunk-${x}-${z}-${d.variant}-${part}-lod2`;full.pickable=low.pickable=false;
    low.material=distantMaterial(low.material as import('@babylonjs/lite').PbrMaterialProps);
    wind?.attach(full,'bushes',d.height);wind?.attach(low,'bushes',d.height);
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    enableThinInstanceDynamicDrawCount(full);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);return {variant:d.variant,full,low,capacity:0,active:0};
  }))});
  let count=0,placements:ReturnType<typeof createBushPlacement>=[];const placementListeners=new Set<()=>void>();
  function refresh(){
    const trees=createBushPlacement(terrain,exclusions(),settings);placements=trees;count=trees.length;
    for(const chunk of chunks)chunk.pairs.forEach(pair=>{const {variant,full,low}=pair,selected=trees.filter(t=>t.chunkX===chunk.x&&t.chunkZ===chunk.z&&t.variant===variant)
      .sort((a,b)=>grassPriority(a.x,a.z,variant,settings.seed)-grassPriority(b.x,b.z,variant,settings.seed)),matrices=new Float32Array(selected.length*16);
      pair.capacity=pair.active=selected.length;
      selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
      setMeshVisible(full,chunk.visible&&selected.length>0);setMeshVisible(low,chunk.visible&&selected.length>0);
      setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});
    });
    placementListeners.forEach(listener=>listener());
  }refresh();templates.forEach(disposeMeshGpu);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-9,0),Math.max(Math.abs(eye.z-chunk.z)-9,0)),visible=settings.enabled&&distance<settings.drawDistance+(chunk.visible?2:0);
      if(visible!==chunk.visible){chunk.visible=visible;chunk.pairs.forEach(({full,low})=>{const populated=(full.thinInstances?.count??0)>0;setMeshVisible(full,visible&&populated);setMeshVisible(low,visible&&populated);});}
      const fraction=grassDensityFraction(distance,settings.thinningStart,settings.thinningEnd,settings.farDensity);
      for(const pair of chunk.pairs){const target=Math.max(pair.capacity?1:0,Math.round(pair.capacity*fraction));
        if(target!==pair.active){pair.active=target;setThinInstanceCount(pair.full,target);}
      }
    }
  });
  return {refresh,foliageBounds,get placements(){return placements;},onPlacementChange(listener:()=>void){placementListeners.add(listener);return ()=>{placementListeners.delete(listener);};},get settings(){return settings;},get stats(){return {bushes:count,chunks:chunks.length};},update(next:BushSettings){
    const distanceKeys=new Set(['lodDistance','lodBand','drawDistance','thinningStart','thinningEnd','farDensity']);
    const replant=(Object.keys(next) as Array<keyof BushSettings>).some(key=>!distanceKeys.has(key)&&next[key]!==settings[key]);
    settings={...next};if(replant)refresh();chunks.forEach(c=>c.pairs.forEach(({full,low})=>setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand})));
  }};
}
