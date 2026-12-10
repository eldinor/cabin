import {createGeometryRendererTask,createMeshBlendingPostProcessTask,GeometryTextureType,
  MeshBlendQuality,MeshBlendDepthType,MeshBlendingRadiusClass,packMeshBlendingTag,getMaterialSource,
  cloneTransformNode,createStandardMaterial,getPbrAlphaCutoff,onBeforeRender,onSceneDispose,disposeMeshGpu,setMeshVisible,
  type EngineContext,type SceneContext,type RenderTarget,type SceneNode,type Mesh} from '@babylonjs/lite';
import {OLD_WELL} from './installation-models';

/** Ground / rock / cabin / well contacts blend; other solids remain zero-tag occluders. */
export function addRockMeshBlending(engine:EngineContext,scene:SceneContext,source:RenderTarget){
  const lightweight=true;
  const radius=MeshBlendingRadiusClass.Small;
  const meshes=scene.meshes.filter(mesh=>{
    if(!mesh.material)return false;
    const material=getMaterialSource(mesh.material);
    return mesh.name!=='installation-lake-water'&&mesh.name!=='future-fence-footprint'
      &&!mesh.name.endsWith('mesh-decal')&&mesh.name!=='atmospheric-sky'
      &&!['grass-chunk-','fir-chunk-','fir-impostor-','maple-chunk-','green-bush-chunk-','lilac-chunk-','cut-trunk-chunk-','entrance-debris-'].some(prefix=>mesh.name.startsWith(prefix))
      &&!('alphaBlend' in material&&material.alphaBlend);
  });
  for(const mesh of meshes){
    let rock=false,cabin=false,well=false;
    for(let node:SceneNode|null=mesh;node;node=node.parent as SceneNode|null){
      if((node.metadata as {forestRock?:boolean}|undefined)?.forestRock){rock=true;break;}
      if(node.name==='cabin-shed')cabin=true;
      if(node.name===OLD_WELL.id)well=true;
    }
    mesh.meshBlendingTag=mesh.name==='installation-ground'?packMeshBlendingTag(1,radius)
      :rock?packMeshBlendingTag(2,radius):cabin?packMeshBlendingTag(3,radius):well?packMeshBlendingTag(4,radius):0;
  }
  // Off-scene clones share vertex/index buffers and parent transforms. They are
  // used only by this auxiliary task, never by the beauty, shadows or physics.
  // Keep cutout materials intact so a future masked solid retains its holes.
  const proxies:Array<{original:Mesh;proxy:Mesh}>=[];
  if(lightweight){
    const materials=new Map<boolean,ReturnType<typeof createStandardMaterial>>();
    function release(node:SceneNode){node.children.forEach(release);if('_gpu' in node)disposeMeshGpu(node as unknown as Mesh);}
    for(const original of meshes){
      const material=getMaterialSource(original.material);
      if((getPbrAlphaCutoff(material)??0)>0||('alphaCutOff' in material&&Number(material.alphaCutOff)>0))continue;
      const doubleSided='doubleSided' in material?Boolean(material.doubleSided)
        :'backFaceCulling' in material?!material.backFaceCulling:false;
      let simple=materials.get(doubleSided);
      if(!simple){simple=createStandardMaterial();simple.disableLighting=true;simple.backFaceCulling=!doubleSided;materials.set(doubleSided,simple);}
      const proxy=cloneTransformNode(original) as Mesh;
      proxy.children.forEach(release);proxy.children=[];proxy.parent=original.parent;
      proxy.name=`blend-proxy:${original.name}`;proxy.material=simple;proxy.receiveShadows=false;proxy.hasVertexAlpha=false;
      proxies.push({original,proxy});
    }
    onBeforeRender(scene,()=>{for(const {original,proxy} of proxies){
      proxy.parent=original.parent;proxy.position.copyFrom(original.position);proxy.rotationQuaternion.copyFrom(original.rotationQuaternion);proxy.scaling.copyFrom(original.scaling);
      setMeshVisible(proxy,original.visible!==false&&scene.meshes.includes(original));
    }});
    onSceneDispose(scene,()=>proxies.forEach(({proxy})=>disposeMeshGpu(proxy)));
  }
  const proxyBySource=new Map(proxies.map(({original,proxy})=>[original,proxy]));
  // Tags are integer data and cannot use MSAA. Keep the beauty pass at 4x;
  // this separate pass only redraws solid geometry. The current blend contacts
  // have no overlapping vegetation, so thousands of foliage draws are unnecessary.
  const geometry=createGeometryRendererTask({name:'outdoor-mesh-blend-geometry',size:engine,samples:1,
    meshes:meshes.map(mesh=>proxyBySource.get(mesh)??mesh),
    textureDescriptions:[{type:GeometryTextureType.MESH_BLEND_TAG},{type:GeometryTextureType.VIEW_DEPTH},
      ...lightweight?[]:[{type:GeometryTextureType.ALBEDO}]]},engine,scene);
  const blend=createMeshBlendingPostProcessTask({name:'outdoor-mesh-blending',sourceTexture:source,
    meshBlendTagTexture:geometry.geometryMeshBlendTagTexture!,depthTexture:geometry.geometryViewDepthTexture!,
    baseColorTexture:geometry.geometryAlbedoTexture,camera:scene.camera!,quality:MeshBlendQuality.Medium,
    depthType:MeshBlendDepthType.View,slopeFactor:2},engine,scene);
  blend.radiusClasses[0].worldRadius=.08;
  blend.radiusClasses[0].minimumProjectedRadius=1.5;
  return {geometry,blend};
}
