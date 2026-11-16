import {addToScene,createTransformNode,loadGltf,createPhysicsBody,createPhysicsShape,PhysicsMotionType,PhysicsShapeType,
  setPhysicsBodyShape,setPhysicsBodyTransform,setPhysicsShapeMaterial,releasePhysicsShape,decomposeMat4,
  cloneTransformNode,composeMat4,multiplyMat4,invertMat4,setThinInstances,enableThinInstanceWorldBounds,
  type EngineContext,type SceneContext,type PhysicsWorld,type SceneNode,type Mesh} from '@babylonjs/lite';
import {type StoredModel} from './model-store';
import {installationModelUrl} from './installation-assets';

/** Use the same unscaled bottom-centre pivot as uploaded editor models. */
export async function addStaticModel(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,record:StoredModel,stackYawDegrees?:readonly number[]){
  if(!record.source)throw new Error('Static model source is required');
  const asset=await loadGltf(engine,installationModelUrl(`${import.meta.env.BASE_URL}${record.source}`)),root=createTransformNode(record.id),pivot=createTransformNode('model-base-pivot');
  if(record.placementRevision)root.metadata={placementRevision:record.placementRevision};
  pivot.parent=root;root.children.push(pivot);
  function link(node:SceneNode){node.children.forEach(child=>{child.parent=node;link(child);});}
  asset.entities.forEach(node=>{node.parent=pivot;pivot.children.push(node);link(node);});
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  function measure(node:SceneNode){const mesh=node as Partial<Mesh>;
    if(mesh.boundMin&&mesh.boundMax){const m=node.worldMatrix;
      for(const x of [mesh.boundMin[0],mesh.boundMax[0]])for(const y of [mesh.boundMin[1],mesh.boundMax[1]])for(const z of [mesh.boundMin[2],mesh.boundMax[2]]){
        const p=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
        p.forEach((v,i)=>{min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);});}}
    node.children.forEach(measure);
  }measure(root);
  if(!min.every(Number.isFinite))throw new Error(`No geometry bounds found for ${record.filename}`);
  if(record.pivot==='bottom-center')pivot.position.set(-(min[0]+max[0])/2,-min[1],-(min[2]+max[2])/2);
  root.position.set(...record.position);root.rotation.set(record.rotation[0]*Math.PI/180,record.rotation[1]*Math.PI/180,record.rotation[2]*Math.PI/180);root.scaling.set(...record.scale);
  // Conjugate each layer into mesh-local space: carrier * instance = root * layer * meshLocal.
  // The first identity layer includes the original pallet in the same instanced draw.
  const layers=stackYawDegrees?.map((degrees,index)=>{
    const yaw=degrees*Math.PI/180;
    return composeMat4(0,index*(max[1]-min[1]),0,0,Math.sin(yaw/2),0,Math.cos(yaw/2),1,1,1);
  });
  const collisionNodes=layers?.map(()=>cloneTransformNode(root))??[root];
  if(layers){
    const rootInverse=invertMat4(root.worldMatrix)!;
    function instance(node:SceneNode){
      if('boundMin' in node){const mesh=node as Mesh,local=multiplyMat4(rootInverse,mesh.worldMatrix),inverse=invertMat4(local)!;
        const matrices=new Float32Array(layers!.length*16);
        layers!.forEach((layer,index)=>matrices.set(multiplyMat4(inverse,multiplyMat4(layer,local)),index*16));
        setThinInstances(mesh,matrices,layers!.length);enableThinInstanceWorldBounds(mesh);
      }
      node.children.forEach(instance);
    }instance(root);
  }
  addToScene(scene,root);
  const colliders=collisionNodes.map(node=>({node,body:createPhysicsBody(world,node,PhysicsMotionType.STATIC),shape:undefined as ReturnType<typeof createPhysicsShape>|undefined}));
  function refreshCollision(){colliders.forEach((collider,index)=>{
    const pose=decomposeMat4(layers?multiplyMat4(root.worldMatrix,layers[index]):root.worldMatrix);
    if(layers){collider.node.position.copyFrom(pose.translation);collider.node.rotationQuaternion.copyFrom(pose.rotation);collider.node.scaling.copyFrom(pose.scale);}
    const next=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:collider.node,includeChildMeshes:true});
    setPhysicsShapeMaterial(world,next,.8,0);setPhysicsBodyShape(world,collider.body,next);if(collider.shape)releasePhysicsShape(world,collider.shape);collider.shape=next;
    setPhysicsBodyTransform(world,collider.body,pose.translation,pose.rotation);
  });}refreshCollision();return {root,record,refreshCollision,body:colliders[0].body};
}
