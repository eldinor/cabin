import {createPbrMaterial,enablePbrMaterialPluginVertexData,type DirectionalLight,type MaterialPlugin,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';

/** Lite 1.33's optimised 3x3 tent: two bilinear comparison samples per axis. */
export function grassShadowAxis(fraction:number){
  const weights=[3-2*fraction,1+2*fraction];
  return {weights,offsets:[(2-fraction)/weights[0]-1,fraction/weights[1]+1]};
}

/** Specialise grass LOD1 through public material hooks. Keep the native CSM
 * resources, transforms, edge handling and cascades; replace only filtering.
 * Shader-local names below are a Lite 1.33 compatibility boundary. */
export function createGrassShadowFilter(scene:SceneContext,sun:DirectionalLight,kernel:'3x3'|'native'='3x3'){
  enablePbrMaterialPluginVertexData();
  const sunIndex=scene.lights.indexOf(sun);
  if(sunIndex<0)throw new Error('Grass shadows require the scene sun');
  const suffix=`_${sunIndex}`,cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  const plugin:MaterialPlugin={name:`grass-shadow-${kernel}`,priority:900,getCustomCode:stage=>stage==='fragment'?{
    CUSTOM_FRAGMENT_DEFINITIONS:`
      fn grassShadowSample(layer:i32,world:vec4f)->f32{
        let p=csmInfo${suffix}.cascadeTransforms[layer]*world;let clip=p.xyz/p.w;
        let uv=vec2f(.5*clip.x+.5,.5-.5*clip.y);let depth=clamp(clip.z,0.0,.99999994);
        let inv=csmInfo${suffix}.shadowsInfo.z;let tc=uv*csmInfo${suffix}.shadowsInfo.y+.5;
        let st=fract(tc);let base=(floor(tc)-.5)*inv;
        let w0=3.0-2.0*st;let w1=1.0+2.0*st;
        let a=((2.0-st)/w0-1.0)*inv;let b=(st/w1+1.0)*inv;
        var value=w0.x*w0.y*textureSampleCompareLevel(csmTex${suffix},csmComp${suffix},base+vec2f(a.x,a.y),layer,depth);
        value+=w1.x*w0.y*textureSampleCompareLevel(csmTex${suffix},csmComp${suffix},base+vec2f(b.x,a.y),layer,depth);
        value+=w0.x*w1.y*textureSampleCompareLevel(csmTex${suffix},csmComp${suffix},base+vec2f(a.x,b.y),layer,depth);
        value+=w1.x*w1.y*textureSampleCompareLevel(csmTex${suffix},csmComp${suffix},base+vec2f(b.x,b.y),layer,depth);
        value=mix(csmInfo${suffix}.shadowsInfo.x,1.0,value/16.0);
        return computeFallOffCsm${suffix}(value,clip.xy,csmInfo${suffix}.shadowsInfo.w);
      }
      fn grassShadow(world:vec4f,viewZ:f32)->f32{
        let count=i32(csmInfo${suffix}.csmParams.x);var idx=-1;var diff=0.0;
        for(var i=0;i<count;i++){diff=csmInfo${suffix}.viewFrustumZ[i]-viewZ;if(diff>=0.0){idx=i;break;}}
        if(idx<0){idx=count-1;}
        var value=grassShadowSample(idx,world);
        let ratio=clamp(diff/csmInfo${suffix}.frustumLengths[idx],0.0,1.0)*csmInfo${suffix}.csmParams.y;
        if(idx<count-1&&ratio<1.0){value=mix(grassShadowSample(idx+1,world),value,ratio);}
        return value;
      }`,
    CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
      // Re-evaluate the identical native direct-light equations with the new
      // shadow factor. Original direct-light/CSM results become dead output;
      // IBL, GGX, sky diffuse, AO, colour and emissive stay untouched.
      let grassFilterShadow=${kernel==='native'?`computeShadowCSM${suffix}`:'grassShadow'}(vec4f(input.worldPos,1.0),(scene.view*vec4f(input.worldPos,1.0)).z);
      var grassDiffuse=vec3f(0);var grassSpecular=vec3f(0);
      for(var gi=0u;gi<lightCount;gi++){
        let index=mli(gi);let pl=computePbrLight(lights.lights[index],N,input.worldPos,material.lightFalloffMode);
        let sf=select(1.0,grassFilterShadow,index==${sunIndex}u);
        if(pl.isHemi){grassDiffuse+=pl.color*surfaceAlbedo*material.directIntensity*sf;}
        else{grassDiffuse+=surfaceAlbedo*(1.0/PI)*pl.NdotL*pl.color*pl.atten*material.directIntensity*sf;}
        if(pl.NdotL>0.0&&pl.atten>0.0){
          let halfVector=normalize(V+pl.L);let nh=clamp(dot(N,halfVector),.0000001,1.0);let vh=saturate(dot(V,halfVector));
          let d=distributionGGX(nh,directAlphaG);let g=geometrySmithGGX(pl.NdotL,NdotV,directAlphaG);
          let f=fresnelSchlick(vh,colorF0,colorF90);
          grassSpecular+=f*d*g*pl.NdotL*pl.specColor*pl.atten*material.directIntensity*sf;
        }
      }
      color=finalIrradiance+finalRadianceScaled+grassSpecular*energyConservation+grassDiffuse+emissive;
    `}:null};
  return (source:PbrMaterialProps)=>{
    let material=cache.get(source);if(material)return material;
    material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});cache.set(source,material);return material;
  };
}
