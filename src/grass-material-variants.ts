import {createPbrMaterial,type DirectionalLight,type MaterialPlugin,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';
import {createGrassShadowFilter} from './grass-shadow-filter';
export type GrassMaterialMode='original'|'compact-shadows'|'native-shadow-reference'|'matte-distant'|'packed-near';
/** Benchmark fixtures replace this choice before scene registration. */
export const GRASS_MATERIAL_MODE:GrassMaterialMode='packed-near';
export function createGrassMaterialVariant(scene:SceneContext,sun:DirectionalLight,mode:GrassMaterialMode=GRASS_MATERIAL_MODE){
  if(mode==='original'||mode==='packed-near')return (source:PbrMaterialProps)=>source;
  if(mode==='compact-shadows'||mode==='native-shadow-reference')return createGrassShadowFilter(scene,sun,mode==='compact-shadows'?'3x3':'native');
  const cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  const plugin:MaterialPlugin={name:'grass-distant-no-specular',priority:900,
    getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:
      'color=finalIrradiance+directDiffuse+emissive;'}:null};
  return (source:PbrMaterialProps)=>{
    let material=cache.get(source);if(material)return material;
    material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});cache.set(source,material);return material;
  };
}
