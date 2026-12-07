import {createPbrMaterial,loadTexture2D,type EngineContext,type MaterialPlugin} from '@babylonjs/lite';
import {installationTextureUrl} from './installation-assets';

export async function createBoulderMaterials(engine:EngineContext){
  const base=`${import.meta.env.BASE_URL}boulders/rock-face-03/`,options={mipMaps:true,addressModeU:'repeat' as const,addressModeV:'repeat' as const,invertY:false};
  const [color,normal,orm]=await Promise.all([
    loadTexture2D(engine,installationTextureUrl(`${base}rock_face_03_diff_2k.png`),{...options,srgb:true}),
    loadTexture2D(engine,installationTextureUrl(`${base}rock_face_03_nor_gl_2k.png`),options),loadTexture2D(engine,installationTextureUrl(`${base}rock_face_03_arm_2k.png`),options),
  ]);
  function material(detail:boolean){
    const bindings=detail?[['boulderColor',color],['boulderNormal',normal],['boulderOrm',orm]] as const:[['boulderColor',color]] as const;
    const plugin:MaterialPlugin={name:detail?'rock-face-boulder-detail':'rock-face-boulder-distant',priority:300,
      getSamplers:()=>bindings.map(([texture])=>({texture,sampler:`${texture}Sampler`})),
      bindTextures:out=>{for(const [,texture] of bindings)out.push({texture});},
      getActiveTextures:out=>{for(const [,texture] of bindings)out.push(texture);},
      getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        let bp=input.worldPos/4.0;
        let bn=normalize(N_geom);let signs=select(vec3f(-1.0),vec3f(1.0),bn>=vec3f(0.0));
        var weights=pow(abs(bn),vec3f(4.0));weights/=max(dot(weights,vec3f(1.0)),0.001);
        var uvX=bp.zy*vec2f(-signs.x,1.0);var uvY=bp.xz*vec2f(1.0,-signs.y);var uvZ=bp.xy*vec2f(signs.z,1.0);
        let dxX=dpdx(uvX);let dyX=dpdy(uvX);let dxY=dpdx(uvY);let dyY=dpdy(uvY);let dxZ=dpdx(uvZ);let dyZ=dpdy(uvZ);
        let cX=textureSampleGrad(boulderColor,boulderColorSampler,uvX,dxX,dyX).rgb;
        let cY=textureSampleGrad(boulderColor,boulderColorSampler,uvY,dxY,dyY).rgb;
        let cZ=textureSampleGrad(boulderColor,boulderColorSampler,uvZ,dxZ,dyZ).rgb;
        baseColor=cX*weights.x+cY*weights.y+cZ*weights.z;
        metallic=0.0;roughness=.9;occlusion=1.0;
        ${detail?`
        let dX=textureSampleGrad(boulderOrm,boulderOrmSampler,uvX,dxX,dyX).rg;
        let dY=textureSampleGrad(boulderOrm,boulderOrmSampler,uvY,dxY,dyY).rg;
        let dZ=textureSampleGrad(boulderOrm,boulderOrmSampler,uvZ,dxZ,dyZ).rg;
        let data=dX*weights.x+dY*weights.y+dZ*weights.z;
        roughness=clamp(data.y,.55,1.0);occlusion=data.x;
        let nX=textureSampleGrad(boulderNormal,boulderNormalSampler,uvX,dxX,dyX).xyz*2.0-1.0;
        let nY=textureSampleGrad(boulderNormal,boulderNormalSampler,uvY,dxY,dyY).xyz*2.0-1.0;
        let nZ=textureSampleGrad(boulderNormal,boulderNormalSampler,uvZ,dxZ,dyZ).xyz*2.0-1.0;
        let gX=nX.xy/max(nX.z,.4);let gY=nY.xy/max(nY.z,.4);let gZ=nZ.xy/max(nZ.z,.4);
        let perturb=vec3f(0,gX.y,-gX.x*signs.x)*weights.x+vec3f(gY.x,0,-gY.y*signs.y)*weights.y+vec3f(gZ.x*signs.z,gZ.y,0)*weights.z;
        let boundedPerturb=perturb*min(1.0,1.3/max(length(perturb),.001));
        N=normalize(bn+boundedPerturb*.85);
        `:''}
      `}:null};
    return createPbrMaterial({metallicFactor:0,roughnessFactor:.9,plugins:[plugin]});
  }
  return {near:material(true),far:material(false)};
}
