import {lightingProfile,LIGHTING_DEFAULTS,type LightingProfile} from './lighting-settings';
import {addToScene,createShaderMaterial,createSphere,onBeforeRender,setShaderUniform,type Mesh,type ShaderMaterial,type EngineContext,type FreeCamera,type SceneContext} from '@babylonjs/lite';
import {setShaderTexture} from '@babylonjs/lite';
import {sceneSharedSky} from './shared-sky';

// Sample the sky by direction, never by face UVs or the distance to sky geometry.
// This keeps the horizon and clouds continuous across the whole dome.
export function addCloudSky(engine:EngineContext,scene:SceneContext){
  const sky=createSphere(engine,{diameter:160,segments:48});
  sky.name='atmospheric-sky';sky.pickable=false;sky.receiveShadows=false;sky.renderOrder=-100;
  sky.material=createShaderMaterial({name:'directional-sky-and-clouds',attributes:['position'],
    uniforms:['world',...CLOUD_SKY_UNIFORMS],samplers:['sharedSky'],backFaceCulling:false,depthWrite:false,depthCompare:'greater-equal',
    vertexSource:`struct SkyVertex{ @builtin(position) clip:vec4f, @location(0) direction:vec3f }
      @vertex fn mainVertex(@location(0) position:vec3f)->SkyVertex{
        var out:SkyVertex;out.clip=scene.viewProjection*shaderSystem.world*vec4f(position,1.0);
        out.clip.z=0.0;out.direction=position;return out;
      }`,
    fragmentSource:`${CLOUD_SKY_WGSL}
      @fragment fn mainFragment(@location(0) direction:vec3f)->@location(0)vec4f{return vec4f(cloudSky(direction),1.0);}`});
  updateCloudSky(sky,lightingProfile(LIGHTING_DEFAULTS));
  bindSharedSky(sky.material as ShaderMaterial,scene);
  addToScene(scene,sky);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;
    if(eye)sky.position.set(eye.x,eye.y,eye.z);});
  return sky;
}

export function bindSharedSky(material:ShaderMaterial,scene:SceneContext){
  const shared=sceneSharedSky(scene);if(!shared)throw new Error('Shared sky must be initialized before sky or water materials');
  setShaderTexture(material,'sharedSky',shared.panorama);
}

export function updateCloudSky(sky:Mesh,p:LightingProfile){
  const material=sky.material as ShaderMaterial;
  for(const [name,value] of [
    ['skySun',[...p.sunDirection,p.day]],['skyZenith',[...p.zenith,p.cloudCover]],['skyHorizon',[...p.horizon,p.twilight]],
    ['skyCloudDark',[...p.cloudDark,0]],['skyCloudLight',[...p.cloudLight,p.exposure]],['skySunColor',[...p.sunColor,0]],
    ['skyMoon',[...p.moonDirection,p.moonVisible]],
  ] as const)setShaderUniform(material,name,value);
}

export const CLOUD_SKY_UNIFORMS=['skySun','skyZenith','skyHorizon','skyCloudDark','skyCloudLight','skySunColor','skyMoon'].map(name=>({name,type:'vec4<f32>' as const}));
export const CLOUD_SKY_WGSL=`
      fn cloudSky(direction:vec3f)->vec3f{
        let ray=normalize(direction);
        let sun=normalize(shaderUniforms.skySun.xyz);let towardSun=max(dot(ray,sun),0.0);
        let uv=vec2f(atan2(ray.x,ray.z)/6.28318530718+.5,acos(clamp(ray.y,-1.0,1.0))/3.14159265359);
        let sky=textureSampleLevel(sharedSky,sharedSkySampler,uv,0.0);
        var color=max(sky.rgb,vec3f(0));
        // Twice the previous angular diameter for both celestial disks.
        let disk=smoothstep(.99976,.99992,towardSun)*(1.0-sky.a)*shaderUniforms.skySun.w;
        color=mix(color,shaderUniforms.skySunColor.rgb*24.0,disk);
        let towardMoon=max(dot(ray,normalize(shaderUniforms.skyMoon.xyz)),0.0);
        let moonVisibility=shaderUniforms.skyMoon.w*(1.0-sky.a);
        let moonDisk=smoothstep(.99988,.99996,towardMoon)*moonVisibility;
        color+=vec3f(.5,.65,1.0)*pow(towardMoon,128.0)*.025*moonVisibility;
        color=mix(color,vec3f(1.5,1.7,2.1),moonDisk);
        return color;
      }`;
