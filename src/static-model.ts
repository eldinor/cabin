import {addToScene,createTransformNode,loadGltf,createPhysicsBody,createPhysicsShape,PhysicsMotionType,PhysicsShapeType,
  setPhysicsBodyShape,setPhysicsBodyTransform,setPhysicsShapeMaterial,releasePhysicsShape,decomposeMat4,
  type EngineContext,type SceneContext,type PhysicsWorld,type SceneNode,type Mesh} from '@babylonjs/lite';
import {type StoredModel} from './model-store';

/** Use the same unscaled bottom-centre pivot as uploaded editor models. */
export async function addStaticModel(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,record:StoredModel){
  if(!record.source)throw new Error('Static model source is required');
  const asset=await loadGltf(engine,`${import.meta.env.BASE_URL}${record.source}`),root=createTransformNode(record.id),pivot=createTransformNode('model-base-pivot');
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
  addToScene(scene,root);
  const body=createPhysicsBody(world,root,PhysicsMotionType.STATIC);let shape:ReturnType<typeof createPhysicsShape>|undefined;
  function refreshCollision(){const next=createPhysicsShape(world,{type:PhysicsShapeType.MESH,mesh:root,includeChildMeshes:true});
    setPhysicsShapeMaterial(world,next,.8,0);setPhysicsBodyShape(world,body,next);if(shape)releasePhysicsShape(world,shape);shape=next;
    const pose=decomposeMat4(root.worldMatrix);setPhysicsBodyTransform(world,body,pose.translation,pose.rotation);
  }refreshCollision();return {root,record,refreshCollision};
}
