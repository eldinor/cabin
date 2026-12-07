import {createPbrMaterial,type MaterialPlugin,type PbrMaterialProps} from '@babylonjs/lite';
const materials=new WeakMap<PbrMaterialProps,PbrMaterialProps>();

/** Lite interpretation of the reference plants' Unity mask (not glTF ORM). */
export function createPGPlantMaterial(source:PbrMaterialProps){
  const existing=materials.get(source);if(existing)return existing;
  const mask:MaterialPlugin={name:'pg-unity-mask',priority:350,getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
    let pgMask=textureSample(ormTexture,ormSampler,input.uv);metallic=0.0;occlusion=pgMask.g;roughness=max(.65,1.0-pgMask.a);
  `}:null};
  const material=createPbrMaterial({...source,metallicFactor:0,roughnessFactor:1,enableSpecularAA:true,plugins:[...(source.plugins??[]),mask]});
  materials.set(source,material);return material;
}
