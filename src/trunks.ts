import {addToScene,cloneTransformNode,composeMat4,createTransformNode,createPhysicsBody,createPhysicsShape,
  setPhysicsBodyShape,setPhysicsShapeMaterial,PhysicsMotionType,PhysicsShapeType,removePhysicsBody,releasePhysicsShape,
  disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,onBeforeRender,setMeshVisible,setThinInstances,setThinInstanceLodPartner,setPbrAlphaCutoff,
  type EngineContext,type SceneContext,type PhysicsWorld,type Mesh,type PbrMaterialProps,type PhysicsBody,type PhysicsShape,type FreeCamera} from '@babylonjs/lite';
import {createDistantPlantMaterials} from './distant-plant-material';
import {createTrunkPlacement} from './trunk-placement';
import type {TerrainData} from './terrain';
import type {GrassExclusion} from './grass-placement';

interface Descriptor{variant:number;name:string;width:number;height:number;depth:number}
export async function addInstallationTrunks(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData,exclusions:()=>GrassExclusion[]){
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}trunks/cut-trunks.glb`),fetch(`${import.meta.env.BASE_URL}trunks/trunks.json`)]);
  if(!response.ok)throw Error('Cut trunk dimensions could not be loaded');
  const descriptors=await response.json() as Descriptor[],templates=new Map<string,Mesh>(),distant=createDistantPlantMaterials();
  function collect(node:import('@babylonjs/lite').SceneNode){if('boundMin' in node)templates.set(node.name,node as Mesh);node.children.forEach(collect);}asset.entities.forEach(collect);
  // The pack relies on two-sided surfaces. Culling them can look transparent
  // even when alpha blending is disabled; preserve their solid visible faces.
  for(const mesh of templates.values()){
    const material=mesh.material as PbrMaterialProps;
    material.alphaBlend=false;material.alpha=1;material.doubleSided=true;
    const color=material.baseColorFactor??[1,1,1,1];material.baseColorFactor=[color[0],color[1],color[2],1];
    setPbrAlphaCutoff(material,0);
  }
  const chunks:Array<{x:number;z:number;visible:boolean;pairs:Array<{full:Mesh;low:Mesh;variant:number}>}>=[];
  for(const z of [-32,-16,0])for(const x of [-32,-16,0]){
    const pairs=descriptors.map(d=>{
      const template=templates.get(d.name);if(!template)throw Error(`Missing ${d.name}`);
      const full=cloneTransformNode(template) as Mesh,low=cloneTransformNode(template) as Mesh;
      full.name=`cut-trunk-chunk-${x}-${z}-${d.variant}-lod0`;low.name=`cut-trunk-chunk-${x}-${z}-${d.variant}-lod1`;
      full.pickable=low.pickable=false;low.material=distant(low.material as PbrMaterialProps);
      // At ~1K triangles per source, the first far LOD shares geometry and only
      // simplifies its material. No geometry reduction is claimed for this pass.
      for(const mesh of [full,low]){setThinInstances(mesh,new Float32Array(0),0);enableThinInstanceWorldBounds(mesh);addToScene(scene,mesh);}
      setThinInstanceLodPartner(full,low,{distance:12,band:3});return {full,low,variant:d.variant};
    });chunks.push({x,z,pairs,visible:true});
  }
  const colliders:Array<{body:PhysicsBody;shape:PhysicsShape}>=[];let count=0;
  function refresh(){
    for(const c of colliders){removePhysicsBody(world,c.body);releasePhysicsShape(world,c.shape);}colliders.length=0;
    const firs=scene.meshes.filter(m=>m.name.startsWith('fir-chunk-')&&m.name.endsWith('-bark-lod0')).flatMap(m=>{
      const thin=m.thinInstances;return thin?Array.from({length:thin.count},(_,i)=>({x:thin.matrices[i*16+12],z:thin.matrices[i*16+14]})):[];
    });
    const placements=createTrunkPlacement(terrain,exclusions(),firs);count=placements.length;
    for(const chunk of chunks)for(const pair of chunk.pairs){
      const selected=placements.filter(t=>t.variant===pair.variant&&Math.floor((t.x+8)/16)*16===chunk.x&&Math.floor((t.z+8)/16)*16===chunk.z);
      const matrices=new Float32Array(selected.length*16);
      selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));
      for(const mesh of [pair.full,pair.low]){setThinInstances(mesh,matrices,selected.length);setMeshVisible(mesh,selected.length>0&&chunk.visible);}
    }
    for(const t of placements){const d=descriptors[t.variant],height=d.height*t.scale,radius=Math.min(d.width,d.depth)*t.scale*.22;
      const node=createTransformNode('cut-trunk-collider',t.x,t.y,t.z),body=createPhysicsBody(world,node,PhysicsMotionType.STATIC);
      const shape=createPhysicsShape(world,{type:PhysicsShapeType.CAPSULE,parameters:{radius,pointA:{x:0,y:radius,z:0},pointB:{x:0,y:Math.max(radius,height-radius),z:0}}});
      setPhysicsShapeMaterial(world,shape,.8,0);setPhysicsBodyShape(world,body,shape);colliders.push({body,shape});
    }
  }
  refresh();templates.forEach(disposeMeshGpu);
  onBeforeRender(scene,()=>{
    const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(0,Math.abs(eye.x-chunk.x)-8),Math.max(0,Math.abs(eye.z-chunk.z)-8));
      const visible=distance<35+(chunk.visible?3:0);
      if(visible!==chunk.visible){chunk.visible=visible;for(const pair of chunk.pairs)for(const mesh of [pair.full,pair.low])setMeshVisible(mesh,visible&&(mesh.thinInstances?.count??0)>0);}
    }
  });
  return {refresh,get stats(){return {trunks:count,variants:descriptors.length,colliders:colliders.length};}};
}
