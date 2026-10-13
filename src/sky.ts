import {lightingProfile,LIGHTING_DEFAULTS,type LightingProfile} from './lighting-settings';
import {addToScene,createShaderMaterial,createSphere,onBeforeRender,setShaderUniform,type Mesh,type ShaderMaterial,type EngineContext,type FreeCamera,type SceneContext} from '@babylonjs/lite';

// Sample the sky by direction, never by face UVs or the distance to sky geometry.
// This keeps the horizon and clouds continuous across the whole dome.
export function addCloudSky(engine:EngineContext,scene:SceneContext){
  const sky=createSphere(engine,{diameter:160,segments:48});
  sky.name='atmospheric-sky';sky.pickable=false;sky.receiveShadows=false;sky.renderOrder=-100;
  sky.material=createShaderMaterial({name:'directional-sky-and-clouds',attributes:['position'],
    uniforms:['world',...CLOUD_SKY_UNIFORMS],backFaceCulling:false,depthWrite:false,depthCompare:'greater-equal',
    vertexSource:`struct SkyVertex{ @builtin(position) clip:vec4f, @location(0) direction:vec3f }
      @vertex fn mainVertex(@location(0) position:vec3f)->SkyVertex{
        var out:SkyVertex;out.clip=scene.viewProjection*shaderSystem.world*vec4f(position,1.0);
        out.clip.z=0.0;out.direction=position;return out;
      }`,
    fragmentSource:`${CLOUD_SKY_WGSL}
      @fragment fn mainFragment(@location(0) direction:vec3f)->@location(0)vec4f{return vec4f(cloudSky(direction),1.0);}`});
  updateCloudSky(sky,lightingProfile(LIGHTING_DEFAULTS));
  addToScene(scene,sky);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;
    if(eye)sky.position.set(eye.x,eye.y,eye.z);});
  return sky;
}

export function updateCloudSky(sky:Mesh,p:LightingProfile){
  const material=sky.material as ShaderMaterial;
  for(const [name,value] of [
    ['skySun',[...p.sunDirection,p.day]],['skyZenith',[...p.zenith,p.cloudCover]],['skyHorizon',[...p.horizon,p.twilight]],
    ['skyCloudDark',[...p.cloudDark,0]],['skyCloudLight',[...p.cloudLight,p.exposure]],['skySunColor',[...p.sunColor,0]],
  ] as const)setShaderUniform(material,name,value);
}

export const CLOUD_SKY_UNIFORMS=['skySun','skyZenith','skyHorizon','skyCloudDark','skyCloudLight','skySunColor'].map(name=>({name,type:'vec4<f32>' as const}));
export const CLOUD_SKY_WGSL=`
      fn skyHash(p:vec2f)->f32{return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
      fn skyNoise(p:vec2f)->f32{
        let cell=floor(p);let f=fract(p);let t=f*f*(3.0-2.0*f);
        return mix(mix(skyHash(cell),skyHash(cell+vec2f(1,0)),t.x),
          mix(skyHash(cell+vec2f(0,1)),skyHash(cell+vec2f(1,1)),t.x),t.y);
      }
      fn skyFbm(p0:vec2f)->f32{
        var p=p0;var value=0.0;var amplitude=0.52;
        for(var i=0;i<5;i++){value+=amplitude*skyNoise(p);p=vec2f(p.x*.8-p.y*.6,p.x*.6+p.y*.8)*2.03+vec2f(17.3,9.2);amplitude*=.48;}
        return value;
      }
      fn cloudSky(direction:vec3f)->vec3f{
        let ray=normalize(direction);let elevation=max(ray.y,0.0);
        let sun=normalize(shaderUniforms.skySun.xyz);let towardSun=max(dot(ray,sun),0.0);
        let horizon=shaderUniforms.skyHorizon.rgb;let zenith=shaderUniforms.skyZenith.rgb;
        var color=mix(horizon,zenith,pow(elevation,.42));
        color+=shaderUniforms.skySunColor.rgb*.1*pow(towardSun,12.0)*(1.0-elevation*.4)*shaderUniforms.skySun.w;
        // A projected layer with domain warping produces broad soft cloud banks.
        let p=ray.xz/(elevation+.18)*2.4;
        let warp=vec2f(skyFbm(p*.55+vec2f(11.2,3.4)),skyFbm(p*.55+vec2f(2.8,21.7)))-.5;
        let cloudNoise=skyFbm(p+warp*.85);
        let cloud=smoothstep(mix(.68,.28,shaderUniforms.skyZenith.w),mix(.82,.52,shaderUniforms.skyZenith.w),cloudNoise)*smoothstep(.015,.16,elevation);
        let shade=skyFbm(p+warp*.85+sun.xz*.16);
        let cloudLight=clamp(.48+(shade-cloudNoise)*2.4+(1.0-cloud)*.2+towardSun*.12,0.0,1.0);
        let cloudColor=mix(shaderUniforms.skyCloudDark.rgb,shaderUniforms.skyCloudLight.rgb,cloudLight);
        color=mix(color,cloudColor,cloud*.94);
        let disk=smoothstep(.99994,.99998,towardSun)*(1.0-cloud)*shaderUniforms.skySun.w;
        color=mix(color,shaderUniforms.skySunColor.rgb,disk);
        color=clamp(color*pow(shaderUniforms.skyCloudLight.w,.25),vec3f(0),vec3f(1));
        return color;
      }`;
