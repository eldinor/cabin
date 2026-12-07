import {createPbrMaterial,getOrCreateSampler,loadTexture2D,type EngineContext,type MaterialPlugin} from '@babylonjs/lite';
import {PARALLAX_WGSL} from './parallax';

/** Independent Poly Haven ground trial for the plant lab. */
export async function createPolyHavenGroundMaterial(engine:EngineContext,asset:'forest-ground-06'|'brown-mud-leaves-01'){
  const label=asset==='forest-ground-06'?'Forest Ground 06':'Brown Mud Leaves 01';
  const base=`${import.meta.env.BASE_URL}pg-plants/${asset}/`,response=await fetch(base+'manifest.json');
  if(!response.ok)throw Error(`${label} maps are missing. Prepare the terrain trial assets.`);
  const info=await response.json() as {tileMetres:number;heightRange:[number,number];reliefMetres:number};
  const textures=await Promise.all(['color','normal','arm','height'].map(channel=>loadTexture2D(engine,base+channel+'.webp',{
    mipMaps:true,srgb:channel==='color',invertY:false,addressModeU:'repeat',addressModeV:'repeat',minFilter:'linear',magFilter:'linear',
  })));
  const sampler=getOrCreateSampler(engine,{addressModeU:'repeat',addressModeV:'repeat',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',maxAnisotropy:8});
  textures.forEach(texture=>texture.sampler=sampler);
  const [color,normal,arm,height]=textures;
  const plugin:MaterialPlugin={name:`pg-${asset}`,priority:350,
    getSamplers:()=>[{texture:'forest06Height',sampler:'forest06HeightSampler'}],
    bindTextures:out=>out.push({texture:height}),getActiveTextures:out=>out.push(height),
    getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_DEFINITIONS:PARALLAX_WGSL,CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
      let forest06UV=input.worldPos.xz/${info.tileMetres.toFixed(8)};
      let forest06Dx=dpdx(forest06UV);let forest06Dy=dpdy(forest06UV);
      let forest06Eye=scene.vEyePosition.xyz-input.worldPos;
      let forest06View=normalize(transpose(TBN)*normalize(forest06Eye));
      let forest06Fade=(1.0-smoothstep(8.0,24.0,length(forest06Eye)))*smoothstep(.08,.25,forest06View.z);
      let forest06Detail=parallaxUV(forest06Height,forest06HeightSampler,forest06UV,forest06View,
        ${(info.reliefMetres/info.tileMetres).toFixed(8)}*forest06Fade,vec2f(${info.heightRange.map(v=>v.toFixed(8)).join(',')}),forest06Dx,forest06Dy);
      baseColor=textureSampleGrad(baseColorTexture,baseColorSampler,forest06Detail,forest06Dx,forest06Dy).rgb;
      let forest06Data=textureSampleGrad(ormTexture,ormSampler,forest06Detail,forest06Dx,forest06Dy).rgb;
      occlusion=forest06Data.r;roughness=max(.35,forest06Data.g);metallic=0.0;
      let forest06Normal=normalize(textureSampleGrad(normalTexture,normalSampler_,forest06Detail,forest06Dx,forest06Dy).rgb*2.0-1.0);
      N=normalize(TBN*forest06Normal);
    `}:null};
  const material=createPbrMaterial({name:`${label} · Poly Haven`,baseColorTexture:color,normalTexture:normal,ormTexture:arm,
    metallicFactor:0,roughnessFactor:1,reflectance:.04,enableSpecularAA:true,plugins:[plugin]});
  return {material,textures};
}
