import {type WindControl} from './wind';
import {createFoliageStability} from './foliage-material';
import {addToScene,cloneTransformNode,composeMat4,createTransformNode,createPhysicsBody,createPhysicsShape,setPhysicsBodyShape,setPhysicsShapeMaterial,
  PhysicsMotionType,PhysicsShapeType,removePhysicsBody,releasePhysicsShape,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  setThinInstances,setThinInstanceLodPartner,onBeforeRender,setMeshVisible,type EngineContext,type SceneContext,type PhysicsWorld,type Mesh,type SceneNode,type FreeCamera,type PhysicsBody,type PhysicsShape} from '@babylonjs/lite';
import {createTreePlacement,TREE_DEFAULTS,TREE_STORAGE,TREE_PRESET,validTrees,type TreeSettings} from './tree-placement';
import {type TerrainData} from './terrain';
import {type GrassExclusion} from './grass-placement';

interface FirDescriptor{variant:number;name:string;height:number;trunkRadius:number;lod0:number;lod1:number}
export async function addInstallationTrees(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl){
  const stabilizeFoliage=createFoliageStability(scene);
  let settings={...TREE_DEFAULTS};try{const saved=JSON.parse(localStorage.getItem(TREE_STORAGE)??'null'),current=localStorage.getItem(`${TREE_STORAGE}-preset`)===TREE_PRESET;
    if(current&&saved?.version===1&&validTrees(saved.trees))settings={...saved.trees};
    if(!current){localStorage.setItem(TREE_STORAGE,JSON.stringify({version:1,trees:settings}));localStorage.setItem(`${TREE_STORAGE}-preset`,TREE_PRESET);}
  }catch{/* Use defaults. */}
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}trees/firs-lod0-lod1.glb`),fetch(`${import.meta.env.BASE_URL}trees/firs.json`)]);
  if(!response.ok)throw new Error('Fir tree dimensions could not be loaded');const descriptors=await response.json() as FirDescriptor[],templates=new Map<string,Mesh>();
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as unknown as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  // One shared local sphere makes bark/needles choose the same LOD threshold.
  const bounds=descriptors.map(d=>{
    const meshes=[0,1].flatMap(lod=>['bark','foliage'].map(part=>templates.get(`fir-${d.variant}-lod${lod}-${part}`)!));
    const pad=d.height*Math.sin(.42)+.12;
    return {min:[0,1,2].map(axis=>Math.min(...meshes.map(m=>m.boundMin![axis]))-pad) as [number,number,number],
      max:[0,1,2].map(axis=>Math.max(...meshes.map(m=>m.boundMax![axis]))+pad) as [number,number,number]};
  });
  const chunks:Array<{x:number;z:number;visible:boolean;pairs:Array<{variant:number;full:Mesh;low:Mesh}>}>=[];
  for(let z=-40;z<=24;z+=16)for(let x=-40;x<=24;x+=16)chunks.push({x,z,visible:true,pairs:descriptors.flatMap(d=>['bark','foliage'].map(part=>{
    const full=cloneTransformNode(templates.get(`fir-${d.variant}-lod0-${part}`)!) as Mesh,low=cloneTransformNode(templates.get(`fir-${d.variant}-lod1-${part}`)!) as Mesh;
    full.name=`fir-chunk-${x}-${z}-${d.variant}-${part}-lod0`;low.name=`fir-chunk-${x}-${z}-${d.variant}-${part}-lod1`;full.pickable=low.pickable=false;
    wind?.attach(full,'trees',d.height);wind?.attach(low,'trees',d.height);
    if(part==='foliage'){stabilizeFoliage(full);stabilizeFoliage(low);}
    full.boundMin=[...bounds[d.variant].min];low.boundMin=[...bounds[d.variant].min];
    full.boundMax=[...bounds[d.variant].max];low.boundMax=[...bounds[d.variant].max];
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);return {variant:d.variant,full,low};
  }))});
  const colliders:Array<{body:PhysicsBody;shape:PhysicsShape}>=[];let count=0;
  function refresh(){for(const c of colliders){removePhysicsBody(world,c.body);releasePhysicsShape(world,c.shape);}colliders.length=0;
    const trees=createTreePlacement(terrain,exclusions(),settings);count=trees.length;
    for(const chunk of chunks)chunk.pairs.forEach(({variant,full,low})=>{const selected=trees.filter(t=>t.chunkX===chunk.x&&t.chunkZ===chunk.z&&t.variant===variant),matrices=new Float32Array(selected.length*16);
      selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
      setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});
    });
    for(const tree of trees){const d=descriptors[tree.variant],radius=d.trunkRadius*tree.scale,height=d.height*tree.scale;
      const node=createTransformNode('fir-trunk-collider',tree.x,tree.y,tree.z),body=createPhysicsBody(world,node,PhysicsMotionType.STATIC);
      const shape=createPhysicsShape(world,{type:PhysicsShapeType.CAPSULE,parameters:{radius,pointA:{x:0,y:radius,z:0},pointB:{x:0,y:height-radius,z:0}}});setPhysicsShapeMaterial(world,shape,.8,0);setPhysicsBodyShape(world,body,shape);colliders.push({body,shape});
    }
  }refresh();templates.forEach(disposeMeshGpu);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-11,0),Math.max(Math.abs(eye.z-chunk.z)-11,0)),visible=settings.enabled&&distance<settings.drawDistance+(chunk.visible?4:0);
      if(visible!==chunk.visible){chunk.visible=visible;chunk.pairs.forEach(({full,low})=>{setMeshVisible(full,visible);setMeshVisible(low,visible);});}}
  });
  return {refresh,get settings(){return settings;},get stats(){return {trees:count,chunks:chunks.length,colliders:colliders.length};},update(next:TreeSettings){settings={...next};refresh();}};
}
