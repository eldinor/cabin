import {addToScene,createTransformNode,loadGltf,createPhysicsBody,createPhysicsShape,createMeshFromData,disposeMeshGpu,
  setPhysicsBodyShape,setPhysicsBodyTransform,setPhysicsShapeMaterial,releasePhysicsShape,decomposeMat4,
  PhysicsMotionType,PhysicsShapeType,setMeshVisible,getCameraPosition,onBeforeRender,type EngineContext,type SceneContext,type PhysicsWorld,type SceneNode,type Mesh} from '@babylonjs/lite';
import {createBoulderMaterials} from './boulder-material';
import {boulderPlacement} from './boulder-placement';
import type {TerrainData} from './terrain';

interface BoulderVariant {id:string;seed:number;width:number;height:number;depth:number;source:string;triangles:number[];bounds:{min:number[];max:number[]};collision:{positions:number[];indices:number[]}}
export async function addInstallationBoulders(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData,existing:readonly SceneNode[]){
  const response=await fetch(`${import.meta.env.BASE_URL}boulders/boulders.json`);if(!response.ok)throw Error('Generate boulders with npm run boulders:assets');
  const manifest=await response.json() as {variants:BoulderVariant[]},materials=await createBoulderMaterials(engine);
  const occupied=existing.map(root=>({x:root.position.x,z:root.position.z}));
  const rocks=[];
  for(const [index,variant] of manifest.variants.entries()){
    const asset=await loadGltf(engine,`${import.meta.env.BASE_URL}${variant.source}`),root=createTransformNode(`generated-boulder-${variant.id}`),levels:Mesh[]=[];
    function configure(node:SceneNode){
      if('_gpu' in node){const mesh=node as unknown as Mesh,low=mesh.name.endsWith('lod1');mesh.material=low?materials.far:materials.near;mesh.receiveShadows=true;levels[low?1:0]=mesh;}
      node.children.forEach(child=>{child.parent=node;configure(child);});
    }
    asset.entities.forEach(node=>{node.parent=root;root.children.push(node);configure(node);});
    if(!levels[0]||!levels[1])throw Error('Boulder asset is missing its LOD pair');
    const pose=boulderPlacement(terrain,index,variant.width,variant.depth,occupied);
    occupied.push({x:pose.x,z:pose.z});root.position.set(pose.x,pose.y,pose.z);root.rotation.y=pose.yaw;
    root.metadata={forestRock:true,generatedBoulder:true,seed:variant.seed,placementRevision:'generated-boulders-v1',dimensionsMetres:{width:variant.width,height:variant.height,depth:variant.depth}};
    setMeshVisible(levels[1],false);addToScene(scene,root);
    const body=createPhysicsBody(world,root,PhysicsMotionType.STATIC);let shape:ReturnType<typeof createPhysicsShape>|undefined;
    function refreshCollision(){
      const points=new Float32Array(variant.collision.positions),proxy=createMeshFromData(engine,'generated-boulder-hull',points,new Float32Array(points.length),new Uint32Array(variant.collision.indices));
      proxy.scaling.set(root.scaling.x,root.scaling.y,root.scaling.z);
      const next=createPhysicsShape(world,{type:PhysicsShapeType.CONVEX_HULL,mesh:proxy});disposeMeshGpu(proxy);
      setPhysicsShapeMaterial(world,next,.8,0);setPhysicsBodyShape(world,body,next);if(shape)releasePhysicsShape(world,shape);shape=next;
      const p=decomposeMat4(root.worldMatrix);setPhysicsBodyTransform(world,body,p.translation,p.rotation);
    }
    refreshCollision();let far=false;
    onBeforeRender(scene,()=>{if(!scene.camera)return;const eye=getCameraPosition(scene.camera);
      const distance=Math.hypot(eye.x-root.position.x,eye.y-root.position.y,eye.z-root.position.z),next=far?distance>29:distance>35;
      if(next!==far){far=next;setMeshVisible(levels[0],!far);setMeshVisible(levels[1],far);}
    });
    rocks.push({id:root.name,label:`Boulder ${index+1} · ${variant.id}`,source:variant.source,root,levels,body,refreshCollision});
  }
  return rocks;
}
