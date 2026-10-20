import {createEffectWrapper,createEffectRenderTask,createRenderTarget,disposeEffectWrapper,
  onRenderTargetTextureResize,onSceneDispose,setEffectTexture,setEffectUniforms,
  type EngineContext,type SceneContext,type RenderTargetTextureResult} from '@babylonjs/lite';

export const OUTDOOR_GRADE={saturation:.94,strength:.65};
export function createOutdoorColorGrade(engine:EngineContext,scene:SceneContext,source:RenderTargetTextureResult){
  const output=createRenderTarget({lbl:'outdoor-graded-color',format:engine.format,samples:1,size:engine});
  const effect=createEffectWrapper(engine,{name:'outdoor-color-grade',bindings:[
    {name:'sourceSampler',binding:0,kind:'sampler',textureBinding:'source'},
    {name:'source',binding:1,kind:'texture'},
    {name:'grade',binding:2,kind:'uniform',uniformByteLength:16}],
    vertexWGSL:`struct Output{@builtin(position)position:vec4f,@location(0)uv:vec2f};
      @vertex fn effectFullscreenVertex(@builtin(vertex_index)i:u32)->Output{
        let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i];var out:Output;
        out.position=vec4f(p,0,1);out.uv=vec2f(p.x*.5+.5,.5-p.y*.5);return out;
      }`,
    fragmentWGSL:`@group(0)@binding(0)var sourceSampler:sampler;
      @group(0)@binding(1)var source:texture_2d<f32>;
      struct Grade{saturation:f32,strength:f32,shadowTint:f32,highlightTint:f32};@group(0)@binding(2)var<uniform>grade:Grade;
      @fragment fn effectFragment(@location(0)uv:vec2f)->@location(0)vec4f{
        let original=textureSample(source,sourceSampler,uv);
        let linear=pow(max(original.rgb,vec3f(0)),vec3f(2.2));
        let luma=dot(linear,vec3f(.2126,.7152,.0722));
        var graded=mix(vec3f(luma),linear,grade.saturation);
        let shadows=1.0-smoothstep(.035,.3,luma);let highlights=smoothstep(.3,.8,luma);
        // Gentle cool shadow tint and warm highlights, with a small shadow lift.
        graded+=vec3f(-.002,.001,.006)*shadows*grade.shadowTint+vec3f(.006,.003,-.002)*highlights*grade.highlightTint;
        graded=max(graded,vec3f(0));
        let display=pow(clamp(mix(linear,graded,grade.strength),vec3f(0),vec3f(1)),vec3f(1.0/2.2));
        return vec4f(display,original.a);
      }`});
  setEffectTexture(effect,'source',source.texture);
  const settings={...OUTDOOR_GRADE,shadowTint:1,highlightTint:1};
  function update(){setEffectUniforms(effect,new Float32Array([settings.saturation,settings.strength,settings.shadowTint,settings.highlightTint]));}
  update();
  const stopResize=onRenderTargetTextureResize(source,()=>setEffectTexture(effect,'source',source.texture));
  onSceneDispose(scene,()=>{stopResize();disposeEffectWrapper(effect);});
  const task=createEffectRenderTask({name:'outdoor-color-grade',effect,target:output},engine,scene);
  return {task,output,effect,settings,update};
}
