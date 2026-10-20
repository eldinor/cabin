import {createPbrMaterial,getPbrAlphaCutoff,setPbrAlphaCutoff,type PbrMaterialProps} from '@babylonjs/lite';

/** Albedo-only plant detail in Lite's native lit PBR path. Keeping that path
 * preserves fog, ACES, environment/daylight and shared wind/root/slope plugins.
 * Build from public fields so loaded normal/ORM/UV2 extension flags don't leak. */
export function createDistantPlantMaterials(){
  const cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  return (source:PbrMaterialProps)=>{
    let material=cache.get(source);if(material)return material;
    const factor=source.baseColorFactor??[1,1,1,1];
    material=createPbrMaterial({name:'distant-plant-albedo',baseColorTexture:source.baseColorTexture,
      baseColorFactor:[factor[0]*.97,factor[1]*.97,factor[2]*.97,factor[3]],
      alpha:source.alpha??1,alphaBlend:false,doubleSided:source.doubleSided??true,
      metallicFactor:0,roughnessFactor:1,reflectance:.02,occlusionStrength:0,
      enableSpecularAA:false,environmentIntensity:source.environmentIntensity??1,
      directIntensity:source.directIntensity??1,plugins:[...(source.plugins??[])]});
    const cutoff=getPbrAlphaCutoff(source);if(cutoff!==undefined&&cutoff>0)setPbrAlphaCutoff(material,cutoff);
    cache.set(source,material);return material;
  };
}
