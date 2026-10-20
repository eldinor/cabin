import {createPbrMaterial,markMaterialUboDirty,onBeforeRender,onSceneDispose,setAlphaToCoverage,setPbrAlphaCutoff,setShadowCasterMaterial,
  type MaterialPlugin,type Mesh,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';

/** Smooth visible cutout edges with MSAA coverage, retaining cutout shadow masks. */
export function createFoliageStability(scene:SceneContext){
  const cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  const coverage:MaterialPlugin={name:'foliage-coverage',priority:600,getCustomCode(stage){return stage==='fragment'?{
    CUSTOM_FRAGMENT_UPDATE_ALPHA:`
      let foliageWidth=max(fwidth(alpha),0.04);
      alpha=clamp((alpha-0.45)/foliageWidth+0.5,0.0,1.0);
    `}:null;}};
  onBeforeRender(scene,()=>{for(const material of cache.values())markMaterialUboDirty(material);});
  onSceneDispose(scene,()=>cache.clear());
  return (mesh:Mesh)=>{
    const source=mesh.material as PbrMaterialProps;let material=cache.get(source);
    if(!material){
      material=createPbrMaterial({...source,alphaBlend:false,alpha:1,enableSpecularAA:source.enableSpecularAA??true,plugins:[...(source.plugins??[]),coverage]});
      setPbrAlphaCutoff(material,.001);setAlphaToCoverage(material,true);
      // The original wind material keeps its 0.45 cutout in single-sample shadows.
      setShadowCasterMaterial(material,source);cache.set(source,material);
    }
    mesh.material=material;
  };
}
