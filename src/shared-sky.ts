import {loadHdrEnvironment,onSceneDispose,setEnvironmentRotation,type EngineContext,type SceneContext,type Texture2D} from '@babylonjs/lite';
import {skyRGBE,SKY_WIDTH,SKY_HEIGHT} from './sky-model';
import {createSkyBaker} from './sky-baker';
import {type LightingProfile} from './lighting-settings';

/** Lite 1.33 compatibility boundary: no public GPU queue getter is exposed.
 * All other interaction uses public texture/environment handles. Recheck on upgrade. */
function skyDevice(engine:EngineContext){
  const device=(engine as unknown as {_device:GPUDevice})._device;
  if(!device?.queue)throw new Error('Shared sky requires the Lite 1.33 WebGPU device adapter');
  return device;
}
const skies=new WeakMap<SceneContext,SharedSky>();
export function sceneSharedSky(scene:SceneContext){return skies.get(scene);}
export type SharedSky=Awaited<ReturnType<typeof createSharedSky>>;

/** One persistent linear panorama + prefiltered PBR cube + diffuse SH. */
export async function createSharedSky(engine:EngineContext,scene:SceneContext,initial:LightingProfile){
  const device=skyDevice(engine),baker=createSkyBaker();
  onSceneDispose(scene,()=>baker.dispose());
  const first=await baker.bake(initial),url=URL.createObjectURL(new Blob([skyRGBE(first.bake)],{type:'image/vnd.radiance'}));
  const imageProcessing={...scene.imageProcessing};
  // One loader call establishes Lite's BRDF/env bindings and disposal ownership.
  // The loader changes display settings; preserve this stage's existing colour path.
  const environment=await loadHdrEnvironment(scene,url,{faceSize:64,skipSkybox:true,skipGround:true});
  Object.assign(scene.imageProcessing,imageProcessing);
  // Keep the recovery URL until scene disposal; no repeated loaders or BRDF allocation.
  const texture=device.createTexture({label:'shared-linear-sky',size:[SKY_WIDTH,SKY_HEIGHT],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  const sampler=device.createSampler({addressModeU:'repeat',addressModeV:'clamp-to-edge',minFilter:'linear',magFilter:'linear'});
  const panorama:Texture2D={texture,view:texture.createView(),sampler,width:SKY_WIDTH,height:SKY_HEIGHT};
  const module=device.createShaderModule({label:'shared-sky-environment-bake',code:`
    @group(0)@binding(0)var sky:texture_2d<f32>;@group(0)@binding(1)var skySampler:sampler;
    @group(0)@binding(2)var output:texture_storage_2d_array<rgba16float,write>;
    @group(0)@binding(3)var<uniform>params:vec4f;
    const PI=3.14159265359;
    fn direction(face:u32,uv:vec2f)->vec3f{
      let u=uv.x*2.0-1.0;let v=uv.y*2.0-1.0;
      switch face{case 0u:{return normalize(vec3f(1,-v,-u));}case 1u:{return normalize(vec3f(-1,-v,u));}
        case 2u:{return normalize(vec3f(u,1,v));}case 3u:{return normalize(vec3f(u,-1,-v));}
        case 4u:{return normalize(vec3f(u,-v,1));}default:{return normalize(vec3f(-u,-v,-1));}}
    }
    fn radiance(d:vec3f)->vec3f{return textureSampleLevel(sky,skySampler,vec2f(atan2(d.x,d.z)/(2.0*PI)+.5,acos(clamp(d.y,-1.0,1.0))/PI),0).rgb;}
    fn radicalInverse(i:u32)->f32{return f32(reverseBits(i))*2.3283064365386963e-10;}
    @compute @workgroup_size(8,8,1)fn main(@builtin(global_invocation_id)gid:vec3u){
      let size=textureDimensions(output);if(any(gid.xy>=size)||gid.z>=6u){return;}
      let n=direction(gid.z,(vec2f(gid.xy)+.5)/vec2f(size));var color=radiance(n);
      if(params.x>0.0){
        let up=select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>.99);let tangent=normalize(cross(up,n));let bitangent=cross(n,tangent);
        let alpha=clamp(pow(2.0,params.x/.8)/64.0,.001,1.0);let a2=alpha*alpha;
        var sum=vec3f(0);var weight=0.0;
        for(var i=0u;i<64u;i++){
          let xi=radicalInverse(i);let phi=2.0*PI*f32(i)/64.0;
          let cosTheta=sqrt((1.0-xi)/(1.0+(a2-1.0)*xi));let sinTheta=sqrt(max(0.0,1.0-cosTheta*cosTheta));
          let h=tangent*cos(phi)*sinTheta+bitangent*sin(phi)*sinTheta+n*cosTheta;
          let l=reflect(-n,h);let w=max(dot(n,l),0.0);sum+=radiance(l)*w;weight+=w;
        }
        color=sum/max(weight,.0001);
      }
      textureStore(output,vec2i(gid.xy),i32(gid.z),vec4f(color,1));
    }`});
  const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}});
  const buffers:GPUBuffer[]=[],groups:GPUBindGroup[]=[];
  for(let mip=0;mip<environment.specularCube.mipLevelCount;mip++){
    const buffer=device.createBuffer({label:'sky-mip-params',size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buffer,0,new Float32Array([mip,0,0,0]));buffers.push(buffer);
    groups.push(device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:panorama.view},{binding:1,resource:sampler},
      {binding:2,resource:environment.specularCube.createView({dimension:'2d-array',baseMipLevel:mip,mipLevelCount:1})},{binding:3,resource:{buffer}}]}));
  }
  let disposed=false,revision=0,lastBakeMs=0,lastKey='';
  async function update(profile:LightingProfile){
    const key=JSON.stringify([profile.sunDirection,profile.horizon,profile.zenith,profile.cloudCover,profile.cloudDark,profile.cloudLight,profile.sunColor,profile.day]);
    if(disposed||key===lastKey)return false;
    const start=performance.now(),{bake,half}=revision===0?first:await baker.bake(profile);
    if(disposed)return false;
    device.queue.writeTexture({texture},half,{bytesPerRow:SKY_WIDTH*8},[SKY_WIDTH,SKY_HEIGHT]);
    environment.irradianceSH.set(bake.polynomial);environment.sphericalHarmonics.set(bake.sh);
    const encoder=device.createCommandEncoder({label:'shared-sky-refresh'});
    for(let mip=0;mip<groups.length;mip++){
      const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,groups[mip]);
      const size=Math.max(1,64>>mip);pass.dispatchWorkgroups(Math.ceil(size/8),Math.ceil(size/8),6);pass.end();
    }
    device.queue.submit([encoder.finish()]);setEnvironmentRotation(scene,0);
    lastKey=key;revision++;lastBakeMs=performance.now()-start;return true;
  }
  await update(initial);
  const control={panorama,environment,update,get revision(){return revision;},get lastBakeMs(){return lastBakeMs;}};
  skies.set(scene,control);
  onSceneDispose(scene,()=>{disposed=true;skies.delete(scene);texture.destroy();buffers.forEach(b=>b.destroy());URL.revokeObjectURL(url);});
  return control;
}
