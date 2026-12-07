import {addToScene,cloneTransformNode,createMeshFromData,createPhysicsBody,createPhysicsShape,createTransformNode,
  decomposeMat4,disposeMeshGpu,loadGltf,PhysicsMotionType,PhysicsShapeType,releasePhysicsShape,setPhysicsBodyShape,
  setPhysicsBodyTransform,setPhysicsShapeMaterial,type EngineContext,type Mesh,type PbrMaterialProps,type PhysicsWorld,type SceneContext,type SceneNode} from '@babylonjs/lite';
import {type TerrainData} from './terrain';
import {pineGroundPose} from './pine-grounding';
import {installationRockPlacements,ROCK_PLACEMENT_REVISION} from './rock-placement';
import {installationRockUrl} from './installation-assets';

function measure(root:SceneNode){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  function visit(node:SceneNode){const mesh=node as Partial<Mesh>;
    if(mesh.boundMin&&mesh.boundMax){const m=node.worldMatrix;
      for(const x of [mesh.boundMin[0],mesh.boundMax[0]])for(const y of [mesh.boundMin[1],mesh.boundMax[1]])for(const z of [mesh.boundMin[2],mesh.boundMax[2]]){
        const p=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
        p.forEach((v,i)=>{min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);});}}
    node.children.forEach(visit);
  }visit(root);return {min,max};
}
function link(node:SceneNode){node.children.forEach(child=>{child.parent=node;link(child);});}

export async function addForestRocks(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData){
  const files=['glb/pine_wood_stone_1-opt.glb'];
  const assets=await Promise.all(files.map(file=>loadGltf(engine,installationRockUrl(`${import.meta.env.BASE_URL}${file}`))));
  // Treat the pine scans as solid rocks, overriding their exported BLEND mode.
  // Opaque rendering writes depth and avoids transparency triangle sorting.
  const configured=new Set<PbrMaterialProps>();
  function opaque(node:SceneNode){
    const material=(node as Partial<Mesh>).material as PbrMaterialProps|undefined;
    if(material&&!configured.has(material)){
      material.alphaBlend=false;material.alpha=1;material.doubleSided=false;
      configured.add(material);
    }
    node.children.forEach(opaque);
  }
  assets.forEach(asset=>asset.entities.forEach(opaque));
  const prototypes:SceneNode[]=[];
  for(let i=0;i<assets.length;i++){
    const roots=[createTransformNode('pine-stone-1-prototype')];
    assets[i].entities.forEach(node=>{node.parent=roots[0];roots[0].children.push(node);});
    for(const imported of roots){link(imported);const bounds=measure(imported),root=createTransformNode('forest-rock-prototype');
      const offset=createTransformNode('rock-bottom-pivot',-(bounds.min[0]+bounds.max[0])/2,-bounds.min[1],-(bounds.min[2]+bounds.max[2])/2);
      imported.parent=offset;offset.children.push(imported);offset.parent=root;root.children.push(offset);prototypes.push(root);
    }
  }
  const rocks=installationRockPlacements().map(({x,z,index:i})=>{
    const prototype=0,root=cloneTransformNode(prototypes[0]);
    const scale=.82+(i*7%9)*.045;root.name=`forest-rock-${i+1}`;root.scaling.set(scale,scale,scale);
    root.rotation.y=(i*137.5%360)*Math.PI/180;
    const bounds=measure(prototypes[0]),w=bounds.max[0]-bounds.min[0],h=bounds.max[1]-bounds.min[1],d=bounds.max[2]-bounds.min[2];
    const pose=pineGroundPose(terrain,x,z,root.rotation.y,w*scale,d*scale);
    root.rotationQuaternion.set(pose.rotation.x,pose.rotation.y,pose.rotation.z,pose.rotation.w);
    root.position.set(x,pose.y,z);root.metadata={forestRock:true,prototype,placementRevision:ROCK_PLACEMENT_REVISION,dimensionsMetres:{width:w,height:h,depth:d}};addToScene(scene,root);
    const body=createPhysicsBody(world,root,PhysicsMotionType.STATIC);
    let shape:ReturnType<typeof createPhysicsShape>|undefined;
    function refreshCollision(){
      // Eight-point tapered hull excludes the captured pine-litter skirt and
      // avoids using the scan's 20,000 triangles as collision geometry.
      const points=new Float32Array([-.34*w,.04*h,-.34*d,.34*w,.04*h,-.34*d,.34*w,.04*h,.34*d,-.34*w,.04*h,.34*d,
        -.25*w,.85*h,-.25*d,.25*w,.85*h,-.25*d,.25*w,.85*h,.25*d,-.25*w,.85*h,.25*d]);
      const proxy=createMeshFromData(engine,'forest-rock-collision-hull',points,new Float32Array(24),new Uint32Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]));
      proxy.scaling.set(root.scaling.x,root.scaling.y,root.scaling.z);
      const next=createPhysicsShape(world,{type:PhysicsShapeType.CONVEX_HULL,mesh:proxy});
      disposeMeshGpu(proxy);
      setPhysicsShapeMaterial(world,next,.8,0);setPhysicsBodyShape(world,body,next);if(shape)releasePhysicsShape(world,shape);shape=next;
      const pose=decomposeMat4(root.worldMatrix);setPhysicsBodyTransform(world,body,pose.translation,pose.rotation);
    }refreshCollision();
    return {id:root.name,label:`Forest rock ${i+1} · pine 1`,source:files[0],root,refreshCollision};
  });
  // Clones retain their own claims on the shared GPU buffers. Release the
  // unrendered templates so hot reloads do not leave extra geometry claims.
  function release(node:SceneNode){node.children.forEach(release);if('_gpu' in node)disposeMeshGpu(node as unknown as Mesh);}
  prototypes.forEach(release);
  return rocks;
}
