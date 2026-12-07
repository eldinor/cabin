import {createPbrMaterial,type MaterialPlugin,type PbrMaterialProps} from '@babylonjs/lite';

/** Packed atlas is normal XY / roughness / AO, all linear. Decode before
 * surface reflectance, slope-normal correction and wind. Colour/alpha unchanged. */
export function createPackedGrassMaterials(){
  const cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  const plugin:MaterialPlugin={name:'grass-packed-surface',priority:350,getCustomCode:stage=>stage==='fragment'?{
    CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
      let packedGrass=textureSample(normalTexture,normalSampler_,input.uv);
      let packedXY=packedGrass.rg*2.0-1.0;
      let packedZ=sqrt(max(0.0,1.0-dot(packedXY,packedXY)));
      N=normalize(TBN*vec3f(packedXY,packedZ));if(!frontFacing){N=-N;}
      roughness=packedGrass.b;metallic=0.0;occlusion=packedGrass.a;
    `}:null};
  return (source:PbrMaterialProps)=>{
    let material=cache.get(source);if(material)return material;
    material=createPbrMaterial({...source,metallicFactor:0,roughnessFactor:1,occlusionStrength:1,
      plugins:[...(source.plugins??[]),plugin]});cache.set(source,material);return material;
  };
}
