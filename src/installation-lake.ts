import {smoothstep} from './terrain';
import {addToScene,createMeshFromData,createShaderMaterial,createSolidTexture2D,onBeforeRender,onSceneDispose,releaseTexture,setShaderTexture,setShaderUniform,
  type EngineContext,type SceneContext,type SceneColorGrab,type Texture2D} from '@babylonjs/lite';
import {CLOUD_SKY_UNIFORMS,CLOUD_SKY_WGSL,updateCloudSky,bindSharedSky} from './sky';
import {type WindControl} from './wind';
import {type OutdoorLightingControl} from './outdoor-lighting';
import {WaterMotion} from './water-motion';
import {AERIAL_WGSL} from './aerial-perspective';

export const INSTALLATION_WATER_LEVEL=-.8;
/** Original east coast, retained beside the cabin. */
export function installationShoreX(z:number){return 8+2.4*Math.sin((z+15)/19)+Math.sin(z/6.5);}
export const INSTALLATION_ISLAND_CENTER={x:-24,z:-11};
/** Approximate signed coastal distance: negative inland, positive in water.
 * Keep this expression identical to islandShore in the water shader. */
export function installationLakeDistance(x:number,z:number){
  const perimeter=(Math.hypot((x+24)/35,(z+11)/49)-1)*35
    +1.2*Math.sin(x*.17+z*.08)*Math.sin(z*.12);
  const east=x-installationShoreX(z),h=Math.max(3-Math.abs(perimeter-east),0)/3;
  return Math.max(perimeter,east)+h*h*.75;
}
/** Concentric strips keep geometry dense around every coast, coarse offshore. */
export function createInstallationWaterGeometry(){
  const segments=384,offsets=[-10,-6,-3,-1,0,.5,1,2,3,4,6,9,14,24,50,100,220,500];
  const positions=new Float32Array(offsets.length*segments*3),normals=new Float32Array(positions.length);
  const indices=new Uint32Array((offsets.length-1)*segments*6),center=INSTALLATION_ISLAND_CENTER;
  for(let col=0;col<segments;col++){
    const angle=col/segments*Math.PI*2,dx=Math.cos(angle),dz=Math.sin(angle);
    let lo=0,hi=90;
    for(let step=0;step<24;step++){
      const radius=(lo+hi)/2;
      if(installationLakeDistance(center.x+dx*radius,center.z+dz*radius)<0)lo=radius;else hi=radius;
    }
    for(let row=0;row<offsets.length;row++){
      const i=(row*segments+col)*3,radius=(lo+hi)/2+offsets[row];
      positions[i]=center.x+dx*radius;positions[i+2]=center.z+dz*radius;normals[i+1]=1;
    }
  }
  let at=0;
  for(let row=0;row<offsets.length-1;row++)for(let col=0;col<segments;col++){
    const next=(col+1)%segments,a=row*segments+col,b=row*segments+next,c=a+segments,d=b+segments;
    indices.set([a,b,c,b,d,c],at);at+=6;
  }
  return {positions,normals,indices};
}
export function installationPebbleCoverage(x:number,z:number){return smoothstep(-4,-1,installationLakeDistance(x,z));}
export function installationDryVegetation(x:number,z:number){return 1-smoothstep(-5,-2,installationLakeDistance(x,z));}
// Broad shore waves, shared by displacement and shading. No high-frequency
// flutter or animated refraction is added at the shallow lip.
const SHORE_WAVE_WGSL=`
  fn lakeShore(z:f32)->f32{return 8.0+2.4*sin((z+15.0)/19.0)+sin(z/6.5);}
  fn islandShore(p:vec2f)->f32{
    let perimeter=(length((p+vec2f(24.0,11.0))/vec2f(35.0,49.0))-1.0)*35.0
      +1.2*sin(p.x*0.17+p.y*0.08)*sin(p.y*0.12);
    let east=p.x-lakeShore(p.y);let h=max(3.0-abs(perimeter-east),0.0)/3.0;
    return max(perimeter,east)+h*h*0.75;
  }
  fn shoreLapping(p:vec2f)->f32{
    let shore=islandShore(p);
    let energy=clamp((shaderUniforms.waterWind.z+shaderUniforms.waterGust.x*0.35)/5.0,0.0,1.0);
    let envelope=1.0-smoothstep(3.0,9.0,abs(shore));
    return 0.04*energy*envelope*sin(shore*0.8+p.y*0.13+shaderUniforms.waterClock.x*1.2);
  }`;
export function addInstallationWater(engine:EngineContext,scene:SceneContext,area:{minX:number;maxX:number;minZ:number;maxZ:number},wind:WindControl,lighting:OutdoorLightingControl){
  const {positions,normals,indices}=createInstallationWaterGeometry();
  const water=createMeshFromData(engine,'installation-lake-water',positions,normals,indices);water.pickable=false;water.renderOrder=50;
  water.position.set(0,INSTALLATION_WATER_LEVEL,0);
  water.boundMin=[area.minX-550,-.1,area.minZ-550];water.boundMax=[area.maxX+550,.1,area.maxZ+550];
  const motion=new WaterMotion(wind.state);
  const material=createShaderMaterial({name:'wind-driven-lake-water',attributes:['position'],
    uniforms:['world','viewProjection','cameraPosition','screenSize',...CLOUD_SKY_UNIFORMS,
      ...['waterWind','waterGust','waterClock','waterLight','waterAerial','waterHorizon'].map(name=>({name,type:'vec4<f32>' as const}))],
    samplers:['opaqueScene','sharedSky'],needAlphaBlending:true,transmissive:true,backFaceCulling:false,depthWrite:false,
    vertexSource:`${SHORE_WAVE_WGSL}
      struct WaterVertex{@builtin(position) clip:vec4f,@location(0) world:vec3f};
      @vertex fn mainVertex(@location(0) position:vec3f)->WaterVertex{
        var out:WaterVertex;var p=shaderSystem.world*vec4f(position,1.0);p.y+=shoreLapping(p.xz);out.world=p.xyz;out.clip=scene.viewProjection*p;return out;
      }`,
    fragmentSource:`${CLOUD_SKY_WGSL}${SHORE_WAVE_WGSL}${AERIAL_WGSL}
      // Wave gradients are analytic and filtered as their wavelengths become subpixel.
      fn waterWave(p:vec2f,d:vec2f,k:f32,phase:f32,a:f32)->vec2f{
        let angle=dot(p,d)*k-phase;
        let footprint=fwidth(angle);let waveFilter=1.0/(1.0+footprint*footprint*4.0);
        return d*(cos(angle)*a*k*waveFilter);
      }
      @fragment fn mainFragment(@location(0) world:vec3f,@builtin(position) pixel:vec4f)->@location(0)vec4f{
        let shore=islandShore(world.xz);
        let depth=2.0*smoothstep(0.0,18.0,max(shore,0.0));
        // Blend against the real MSAA scene at the bank, not a lower-resolution
        // copy of the pebbles. Keep the edge at least two screen pixels wide.
        let shoreWidth=max(0.75,fwidth(shore)*2.0);
        let lapHeight=world.y-(${INSTALLATION_WATER_LEVEL});
        // Fade before the displaced sheet intersects the bottom. This avoids
        // exposing a hard depth-test edge as each broad wave recedes.
        let waterDepth=select(shore*0.16,depth,shore>=0.0)+lapHeight;
        let shoreOpacity=smoothstep(0.05-lapHeight*8.0,0.05-lapHeight*8.0+shoreWidth,shore)
          *smoothstep(0.008,0.035,waterDepth);
        let eye=shaderSystem.cameraPosition;let view=normalize(eye-world);let viewDistance=distance(eye,world);
        let d=normalize(shaderUniforms.waterWind.xy);
        let phase=shaderUniforms.waterClock.x;
        let gustPhase=(dot(world.xz,d)-shaderUniforms.waterClock.z)*6.283185/shaderUniforms.waterGust.z+shaderUniforms.waterClock.w;
        let gustPulse=pow(0.5+0.5*sin(shaderUniforms.waterClock.y*6.283185/shaderUniforms.waterGust.y+shaderUniforms.waterClock.w),2.0);
        let gust=gustPulse*pow(0.5+0.5*sin(gustPhase),2.0);
        let speed=shaderUniforms.waterWind.z+shaderUniforms.waterGust.x*gust;
        let strength=clamp(speed/7.0,0.0,1.0);
        // The shallow lip stays still; waves/refraction start farther offshore.
        let shoreWaves=smoothstep(0.08,0.35,depth);
        let nearDetail=1.0-smoothstep(8.0,35.0,viewDistance);
        let crosswind=normalize(d+vec2f(-d.y,d.x)*0.6);
        var slope=waterWave(world.xz,d,6.0,phase,0.012*strength)
          +waterWave(world.xz,crosswind,13.0,phase*1.53+2.4,0.004*strength*(1.0+shaderUniforms.waterWind.w*0.5))
          +waterWave(world.xz,normalize(d-vec2f(-d.y,d.x)*0.8),32.0,phase*2.7+4.1,0.0015*strength*nearDetail);
        slope*=shoreWaves;
        slope+=vec2f(shoreLapping(world.xz+vec2f(.1,0))-shoreLapping(world.xz-vec2f(.1,0)),
          shoreLapping(world.xz+vec2f(0,.1))-shoreLapping(world.xz-vec2f(0,.1)))/.2;
        let normal=normalize(vec3f(-slope.x,1.0,-slope.y));
        let reflected=reflect(-view,normal);
        let sky=cloudSky(reflected);
        let fresnel=0.0204+0.9796*pow(1.0-clamp(abs(dot(normal,view)),0.0,1.0),5.0);
        let uv=pixel.xy/shaderSystem.screenSize;
        let distortion=normal.xz*0.008*shoreWaves;
        let behind=textureSample(opaqueScene,opaqueSceneSampler,clamp(uv+distortion,vec2f(0.002),vec2f(0.998))).rgb;
        // Extinction follows the underwater ray length, not just vertical
        // depth. Grazing views must not expose the distant seabed like glass.
        let opticalDepth=max(waterDepth,0.0)/max(abs(view.y),0.06);
        let transmittance=exp(-vec3f(1.65,0.9,0.65)*opticalDepth);
        let body=vec3f(0.016,0.033,0.036)*(0.05+0.95*shaderUniforms.skySun.w);
        var transmitted=mix(body,max(behind,vec3f(0)),transmittance);
        // The grabbed pixel sees farther along the viewing ray than the water
        // surface point. Test that ray's deepest possible bottom intersection
        // (the bed is at most 2 m deep), so its rectangular edge cannot leak
        // through near-shore pixels at low camera angles.
        let bedPoint=world.xz-view.xz*(2.0/max(view.y,0.02));
        let bedMargin=min(min(bedPoint.x-(${area.minX}),(${area.maxX})-bedPoint.x),
          min(bedPoint.y-(${area.minZ}),(${area.maxZ})-bedPoint.y));
        let hideBed=max(smoothstep(8.0,22.0,shore),1.0-smoothstep(0.0,6.0,bedMargin));
        transmitted=mix(transmitted,body,hideBed);
        var color=mix(transmitted,max(sky,vec3f(0)),fresnel);
        let sun=normalize(shaderUniforms.skySun.xyz);
        let highlight=pow(max(dot(reflected,sun),0.0),mix(650.0,180.0,strength));
        color+=shaderUniforms.skySunColor.rgb*highlight*shaderUniforms.waterLight.x*0.35*(1.0-shaderUniforms.skyZenith.w*0.7);
        color=aerialPerspective(color,eye,world,shaderUniforms.waterAerial,shaderUniforms.skySun,
          vec4f(shaderUniforms.skySunColor.rgb,shaderUniforms.skyCloudLight.w),sharedSky,sharedSkySampler);
        // The water sheet extends beyond the camera's far plane. Converge to
        // the actual sky before clipping, rather than exposing a horizontal cut.
        let horizon=smoothstep(shaderUniforms.waterHorizon.x*.6,shaderUniforms.waterHorizon.x*.95,viewDistance);
        if(horizon>0.0){color=mix(color,cloudSky(world-eye),horizon);}
        if(shoreOpacity<0.001){discard;}
        return vec4f(color,shoreOpacity);
      }`});
  bindSharedSky(material,scene);
  const placeholder=createSolidTexture2D(engine,.05,.08,.09);setShaderTexture(material,'opaqueScene',placeholder);
  let grab:SceneColorGrab|undefined,bound:Texture2D|undefined;
  water.material=material;
  function update(delta=0){
    motion.advance(Math.min(delta/1000,.1),wind.state);const s=wind.state.current,angle=motion.direction*Math.PI/180;
    updateCloudSky(water,lighting.profile);
    setShaderUniform(material,'waterWind',[Math.sin(angle),Math.cos(angle),motion.speed,s.turbulence]);
    setShaderUniform(material,'waterGust',[motion.gustStrength,s.gustInterval,s.gustSize,0]);
    setShaderUniform(material,'waterClock',[motion.phase,wind.state.time,wind.state.travel,(s.seed%4096)*.01]);
    setShaderUniform(material,'waterLight',[lighting.profile.sunIntensity,lighting.profile.fogDensity,0,0]);
    setShaderUniform(material,'waterAerial',[lighting.profile.fogDensity,lighting.settings.fogHeightFalloff,lighting.settings.fogStart,lighting.settings.aerialStrength]);
    setShaderUniform(material,'waterHorizon',[scene.camera?.farPlane??200,0,0,0]);
    if(grab?.texture&&grab.texture!==bound){bound=grab.texture;setShaderTexture(material,'opaqueScene',bound);}
  }
  update();addToScene(scene,water);onBeforeRender(scene,update);
  onSceneDispose(scene,()=>releaseTexture(placeholder));
  return {mesh:water,motion,bindRefraction(value:SceneColorGrab){grab=value;update();}};
}
