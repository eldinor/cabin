import {enablePbrMaterialPluginVertexData,getMaterialSource,isPbrMaterial,markMaterialUboDirty,onBeforeRender,rebuildMaterial,
  type MaterialPlugin,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';
import {type OutdoorLightingControl} from './outdoor-lighting';

/** Closed-form integral over the segment AFTER the clear foreground interval. */
export function aerialExtinction(eyeY:number,worldY:number,distance:number,density:number,falloff:number,start:number,strength:number){
  if(distance<=start||distance<=0||density===0||strength===0)return 0;
  const length=distance-start,y=eyeY+(worldY-eyeY)*start/distance,dy=(worldY-eyeY)*length/distance,t=falloff*dy;
  const average=Math.abs(t)<.001?1-t*.5+t*t/6:-Math.expm1(-t)/t;
  const integral=Math.exp(Math.min(20,Math.max(-20,-falloff*y)))*length*average;
  return -Math.expm1(-density*strength*Math.max(0,integral));
}
/** All inputs and composition are unexposed linear HDR radiance. */
export const AERIAL_WGSL=`
  fn aerialPerspective(color:vec3f,eye:vec3f,world:vec3f,params:vec4f,sun:vec4f,tint:vec4f,sky:texture_2d<f32>,skySampler:sampler)->vec3f{
    let delta=world-eye;let distance=length(delta);
    if(distance<=params.z||params.x<=0.0||params.w<=0.0){return color;}
    let ray=delta/max(distance,.0001);let segment=distance-params.z;
    let y=eye.y+delta.y*params.z/distance;let t=params.y*delta.y*segment/distance;
    var average=1.0-t*.5+t*t/6.0;
    if(abs(t)>=.001){average=(1.0-exp(clamp(-t,-40.0,40.0)))/t;}
    let integral=exp(clamp(-params.y*y,-20.0,20.0))*segment*max(average,0.0);
    let ext=1.0-exp(-params.x*params.w*integral);
    let uv=vec2f(atan2(ray.x,ray.z)/6.28318530718+.5,acos(clamp(ray.y,-1.0,1.0))/3.14159265359);
    let exactSample=textureSampleLevel(sky,skySampler,uv,0.0);
    let toward=max(dot(ray,sun.xyz),0.0);
    let disk=smoothstep(.99994,.99998,toward)*(1.0-exactSample.a)*sun.w;
    let exact=mix(exactSample.rgb,tint.rgb*24.0,disk);
    let tilted=normalize(ray+vec3f(0,.35,0));
    let nearUV=vec2f(atan2(tilted.x,tilted.z)/6.28318530718+.5,acos(clamp(tilted.y,-1.0,1.0))/3.14159265359);
    let nearSky=textureSampleLevel(sky,skySampler,nearUV,0.0).rgb;
    // The solar lobe is a short-path correction; fade it out before full extinction.
    let near=nearSky+tint.rgb*pow(toward,12.0)*.08*sun.w;
    let inscatter=mix(near,exact,smoothstep(.55,.995,ext));
    return max(mix(color,inscatter,ext),vec3f(0));
  }`;

export function createAerialPerspective(scene:SceneContext,lighting:OutdoorLightingControl){
  // This public bridge uses NI after lighting and BC before the final return.
  enablePbrMaterialPluginVertexData();
  const materials=new Set<PbrMaterialProps>();let registered=false;
  // Save/restore the radiance around Lite 1.33's inline display block. Public
  // plugin hooks preserve native cutout/alpha handling; unused display maths is
  // optimized away. Recheck the hook ordering on a Lite upgrade.
  const linear:MaterialPlugin={name:'island-linear-radiance',priority:940,getCustomCode:stage=>stage==='fragment'?{
    CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:'let islandLinearRadiance=color;',
    CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:'color=islandLinearRadiance;'}:null};
  const parameters=()=>{const s=lighting.settings;return [lighting.profile.fogDensity,s.fogHeightFalloff,s.fogStart,s.aerialStrength];};
  const plugin:MaterialPlugin={name:'island-aerial-perspective',priority:950,
    getUniforms:()=>({ubo:[{name:'islandAerial',type:'vec4<f32>'},{name:'islandAerialSun',type:'vec4<f32>'},{name:'islandAerialTint',type:'vec4<f32>'}]}),
    writeUbo(data,offsets){const p=lighting.profile;data.set(parameters(),offsets.get('islandAerial')!/4);
      data.set([...p.sunDirection,p.day],offsets.get('islandAerialSun')!/4);data.set([...p.sunColor,p.exposure],offsets.get('islandAerialTint')!/4);},
    getSamplers:()=>[{texture:'islandAerialSky',sampler:'islandAerialSampler'}],
    bindTextures:out=>out.push({texture:lighting.sky.panorama}),getActiveTextures:out=>out.push(lighting.sky.panorama),
    getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_DEFINITIONS:AERIAL_WGSL,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:'color=aerialPerspective(color,scene.vEyePosition.xyz,input.worldPos,material.islandAerial,material.islandAerialSun,material.islandAerialTint,islandAerialSky,islandAerialSampler);'}:null};
  let previous='';
  function refresh(){
    for(const mesh of scene.meshes){if(!mesh.material)continue;const material=getMaterialSource(mesh.material);
      if(!isPbrMaterial(material)||materials.has(material))continue;
      materials.add(material);
      if(!material.plugins?.some(p=>p.name===plugin.name)){
        material.plugins=[...(material.plugins??[]).filter(p=>p.name!==linear.name),linear,plugin];if(registered)void rebuildMaterial(scene,material);
      }
    }
    const key=JSON.stringify([parameters(),lighting.profile.sunDirection,lighting.profile.sunColor,lighting.profile.exposure,lighting.profile.day]);
    if(key!==previous){previous=key;for(const material of materials)markMaterialUboDirty(material);}
  }
  onBeforeRender(scene,refresh);
  return {refresh,parameters,registered(){registered=true;}};
}
