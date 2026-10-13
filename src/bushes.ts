import {type WindControl} from './wind';
import {addToScene,cloneTransformNode,composeMat4,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  setThinInstances,setThinInstanceLodPartner,onBeforeRender,setMeshVisible,type EngineContext,type SceneContext,type Mesh,type SceneNode,type FreeCamera} from '@babylonjs/lite';
import {createBushPlacement,BUSH_DEFAULTS,BUSH_STORAGE,BUSH_DENSITY_REVISION,BUSH_RENDER_REVISION,validBushes,type BushSettings} from './bush-placement';
import {type TerrainData} from './terrain';
import {type GrassExclusion} from './grass-placement';

interface LilacDescriptor{variant:number;name:string;height:number;trunkRadius:number;lod0:number;lod2:number}
export async function addInstallationBushes(engine:EngineContext,scene:SceneContext,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl){
  let settings={...BUSH_DEFAULTS};try{const saved=JSON.parse(localStorage.getItem(BUSH_STORAGE)??'null');
    const current=localStorage.getItem(`${BUSH_STORAGE}-density-revision`)===BUSH_DENSITY_REVISION;
    if(saved?.version===1&&validBushes(saved.bushes)){
      settings={...saved.bushes};if(!current)settings.density=Math.min(6,settings.density*3);
    }
    if(!current){localStorage.setItem(BUSH_STORAGE,JSON.stringify({version:1,bushes:settings}));localStorage.setItem(`${BUSH_STORAGE}-density-revision`,BUSH_DENSITY_REVISION);}
    if(localStorage.getItem(`${BUSH_STORAGE}-render-revision`)!==BUSH_RENDER_REVISION){
      settings={...settings,density:6,lodDistance:6,lodBand:2,drawDistance:20};
      localStorage.setItem(BUSH_STORAGE,JSON.stringify({version:1,bushes:settings}));localStorage.setItem(`${BUSH_STORAGE}-render-revision`,BUSH_RENDER_REVISION);
    }
  }catch{/* Use defaults. */}
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}bushes/lilacs-lod0-lod2.glb`),fetch(`${import.meta.env.BASE_URL}bushes/lilacs.json`)]);
  if(!response.ok)throw new Error('Lilac dimensions could not be loaded');const descriptors=await response.json() as LilacDescriptor[],templates=new Map<string,Mesh>();
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as unknown as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  const chunks:Array<{x:number;z:number;visible:boolean;pairs:Array<{variant:number;full:Mesh;low:Mesh}>}>=[];
  for(let z=-24;z<=-8;z+=16)for(let x=-24;x<=8;x+=16)chunks.push({x,z,visible:true,pairs:descriptors.flatMap(d=>['bark','foliage'].map(part=>{
    const full=cloneTransformNode(templates.get(`lilac-${d.variant}-lod0-${part}`)!) as Mesh,low=cloneTransformNode(templates.get(`lilac-${d.variant}-lod2-${part}`)!) as Mesh;
    full.name=`lilac-chunk-${x}-${z}-${d.variant}-${part}-lod0`;low.name=`lilac-chunk-${x}-${z}-${d.variant}-${part}-lod2`;full.pickable=low.pickable=false;
    wind?.attach(full,'bushes',d.height);wind?.attach(low,'bushes',d.height);
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);return {variant:d.variant,full,low};
  }))});
  let count=0;
  function refresh(){
    const trees=createBushPlacement(terrain,exclusions(),settings);count=trees.length;
    for(const chunk of chunks)chunk.pairs.forEach(({variant,full,low})=>{const selected=trees.filter(t=>t.chunkX===chunk.x&&t.chunkZ===chunk.z&&t.variant===variant),matrices=new Float32Array(selected.length*16);
      selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
      setMeshVisible(full,chunk.visible&&selected.length>0);setMeshVisible(low,chunk.visible&&selected.length>0);
      setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});
    });
  }refresh();templates.forEach(disposeMeshGpu);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-9,0),Math.max(Math.abs(eye.z-chunk.z)-9,0)),visible=settings.enabled&&distance<settings.drawDistance+(chunk.visible?2:0);
      if(visible!==chunk.visible){chunk.visible=visible;chunk.pairs.forEach(({full,low})=>{const populated=(full.thinInstances?.count??0)>0;setMeshVisible(full,visible&&populated);setMeshVisible(low,visible&&populated);});}}
  });
  return {refresh,get settings(){return settings;},get stats(){return {bushes:count,chunks:chunks.length};},update(next:BushSettings){settings={...next};refresh();}};
}
