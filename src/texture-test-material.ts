import {loadTexture2D,createPbrMaterial,markMaterialUboDirty,type EngineContext,type MaterialPlugin,type Texture2D} from '@babylonjs/lite';
import {PARALLAX_WGSL} from './parallax';

export const TEXTURE_LAB_TIERS=[{label:'2K',color:2048,detail:2048},{label:'2K base · 1K maps',color:2048,detail:1024},{label:'1K',color:1024,detail:1024}] as const;
export const TEXTURE_LAB_BIOMES=['forest','grass'] as const;
export interface TextureLabSettings {parallax:boolean;relief:number;tileMetres:number}
export async function createTextureLabMaterials(engine:EngineContext,settings:TextureLabSettings){
  const textures=new Map<string,Texture2D>(),pending=new Map<string,Promise<Texture2D>>();
  function texture(biome:string,channel:string,size:number){
    const url=`${import.meta.env.BASE_URL}texture-lab/${biome}/${channel}-${size}.png`;
    let task=pending.get(url);if(!task){task=loadTexture2D(engine,url,{mipMaps:true,invertY:false,srgb:channel==='color',addressModeU:'repeat',addressModeV:'repeat',minFilter:'linear',magFilter:'linear'}).then(t=>{textures.set(url,t);return t;});pending.set(url,task);}return task;
  }
  const materials=await Promise.all(TEXTURE_LAB_BIOMES.map(biome=>Promise.all(TEXTURE_LAB_TIERS.map(async tier=>{
    const [color,normal,orm,height]=await Promise.all([texture(biome,'color',tier.color),texture(biome,'normal',tier.detail),texture(biome,'orm',tier.detail),texture(biome,'height',tier.detail)]);
    const range=biome==='forest'?[0,.9725]:[.0431,.9373-.0431];
    const plugin:MaterialPlugin={name:`resolution-lab-${biome}`,getUniforms:()=>({ubo:[{name:'labRelief',type:'vec4<f32>'}]}),
      writeUbo(data,offsets){data.set([settings.parallax?settings.relief/settings.tileMetres:0,range[0],range[1],settings.tileMetres],offsets.get('labRelief')!/4);},
      getSamplers:()=>[{texture:'labHeight',sampler:'labHeightSampler'}],bindTextures:out=>out.push({texture:height}),getActiveTextures:out=>out.push(height),
      getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_DEFINITIONS:PARALLAX_WGSL,CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        let labUV=input.uv/material.labRelief.w;
        let labDx=dpdx(labUV);let labDy=dpdy(labUV);
        let labViewW=scene.vEyePosition.xyz-input.worldPos;
        let labView=normalize(transpose(TBN)*normalize(labViewW));
        let labFade=(1.0-smoothstep(8.0,24.0,length(labViewW)))*smoothstep(0.08,0.25,labView.z);
        let labDetail=parallaxUV(labHeight,labHeightSampler,labUV,labView,material.labRelief.x*labFade,material.labRelief.yz,labDx,labDy);
        baseColor=textureSampleGrad(baseColorTexture,baseColorSampler,labDetail,labDx,labDy).rgb;
        let labData=textureSampleGrad(ormTexture,ormSampler,labDetail,labDx,labDy).rgb;
        roughness=max(labData.g,0.55);occlusion=labData.r;metallic=0.0;
        let labNormal=normalize(textureSampleGrad(normalTexture,normalSampler_,labDetail,labDx,labDy).rgb*2.0-1.0);
        N=normalize(TBN*labNormal);
      `}:null};
    return createPbrMaterial({baseColorTexture:color,normalTexture:normal,ormTexture:orm,roughnessFactor:1,metallicFactor:0,reflectance:.04,enableSpecularAA:true,plugins:[plugin]});
  }))));
  return {materials,textures,update(){materials.flat().forEach(markMaterialUboDirty);}};
}
