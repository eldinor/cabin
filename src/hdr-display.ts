import {createEffectWrapper,createEffectRenderTask,createRenderTarget,disposeEffectWrapper,onBeforeRender,
  onRenderTargetTextureResize,onSceneDispose,setEffectTexture,setEffectUniforms,createTexture3DFromPixels,releaseTexture,type EngineContext,type SceneContext,type RenderTargetTextureResult} from '@babylonjs/lite';
import {type OutdoorLightingControl} from './outdoor-lighting';
import {HDR_TONEMAPPING_WGSL} from './hdr-tonemapping';
import {bakeColorLut,COLOR_LUT_SIZE,COLOR_LUT_NAMES} from './color-lut';

/** HDR grade + exposure + final display transform, replacing the old grade pass. */
export function createHdrDisplay(engine:EngineContext,scene:SceneContext,source:RenderTargetTextureResult,lighting:OutdoorLightingControl){
  const output=createRenderTarget({lbl:'outdoor-display-color',format:engine.format,samples:1,size:engine});
  const settings={saturation:.94,strength:.65,shadowTint:1,highlightTint:1},tone={operator:0};
  const lut={preset:1,strength:.35},luts=COLOR_LUT_NAMES.map((_,index)=>createTexture3DFromPixels(engine,bakeColorLut(index),COLOR_LUT_SIZE,COLOR_LUT_SIZE,COLOR_LUT_SIZE,{srgb:false,filter:'linear',addressMode:'clamp-to-edge'}));
  const effect=createEffectWrapper(engine,{name:'outdoor-display-transform',bindings:[
    {name:'sourceSampler',binding:0,kind:'sampler',textureBinding:'source'},
    {name:'source',binding:1,kind:'texture'},
    {name:'display',binding:2,kind:'uniform',uniformByteLength:48},
    {name:'gradeLutSampler',binding:3,kind:'sampler',textureBinding:'gradeLut'},
    {name:'gradeLut',binding:4,kind:'texture',viewDimension:'3d'}],
    vertexWGSL:`struct Output{@builtin(position)position:vec4f,@location(0)uv:vec2f};
      @vertex fn effectFullscreenVertex(@builtin(vertex_index)i:u32)->Output{
        let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i];var out:Output;
        out.position=vec4f(p,0,1);out.uv=vec2f(p.x*.5+.5,.5-p.y*.5);return out;}`,
    fragmentWGSL:`@group(0)@binding(0)var sourceSampler:sampler;@group(0)@binding(1)var source:texture_2d<f32>;
      struct Display{grade:vec4f,transform:vec4f,options:vec4f};@group(0)@binding(2)var<uniform>display:Display;
      @group(0)@binding(3)var gradeLutSampler:sampler;@group(0)@binding(4)var gradeLut:texture_3d<f32>;
      ${HDR_TONEMAPPING_WGSL}
      @fragment fn effectFragment(@location(0)uv:vec2f)->@location(0)vec4f{
        let original=textureSample(source,sourceSampler,uv);
        let exposed=max(original.rgb,vec3f(0))*display.transform.x;
        let luma=dot(exposed,vec3f(.2126,.7152,.0722));
        var graded=mix(vec3f(luma),exposed,display.grade.x);
        let shadows=1.0-smoothstep(.035,.3,luma);let highlights=smoothstep(.3,.8,luma);
        // Preserve black rather than adding blue illumination to unlit pixels.
        graded+=vec3f(-.002,.001,.006)*shadows*display.grade.z*luma/(luma+.015)
          +vec3f(.006,.003,-.002)*highlights*display.grade.w;
        var color=max(mix(exposed,graded,display.grade.y),vec3f(0));
        if(abs(display.transform.y-1.0)>.0001){color=.18*pow(max(color/.18,vec3f(1e-8)),vec3f(display.transform.y));}
        var mapped=islandAgx(color);if(display.transform.z>.5){mapped=islandAces(color);}
        var encoded=clamp(islandSrgb(mapped),vec3f(0),vec3f(1));
        if(display.options.x>0.0){
          let size=display.options.y;let uvw=(encoded*(size-1.0)+.5)/size;
          let gradedDisplay=textureSampleLevel(gradeLut,gradeLutSampler,uvw,0.0).rgb;
          encoded=mix(encoded,gradedDisplay,display.options.x);
        }
        return vec4f(encoded,original.a);
      }`});
  setEffectTexture(effect,'source',source.texture);
  let key='',revision=0,selected=-1;
  function update(){const values=[settings.saturation,settings.strength,settings.shadowTint,settings.highlightTint,
    lighting.profile.exposure,lighting.settings.contrast,tone.operator,0,lut.preset===0?0:lut.strength,COLOR_LUT_SIZE,lut.preset,0],next=values.join(',');
    if(selected!==lut.preset){selected=lut.preset;setEffectTexture(effect,'gradeLut',luts[selected]);}
    if(next!==key){key=next;revision++;setEffectUniforms(effect,new Float32Array(values));}}
  update();onBeforeRender(scene,update);
  const stop=onRenderTargetTextureResize(source,()=>setEffectTexture(effect,'source',source.texture));
  onSceneDispose(scene,()=>{stop();disposeEffectWrapper(effect);luts.forEach(releaseTexture);});
  const task=createEffectRenderTask({name:'outdoor-display-transform',effect,target:output},engine,scene);
  return {task,output,effect,settings,tone,lut,update,get revision(){return revision;}};
}
