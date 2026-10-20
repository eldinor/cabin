import {createPbrMaterial,enablePbrMaterialPluginVertexData,getCameraPosition,markMaterialUboDirty,onBeforeRender,onSceneDispose,
  type MaterialPlugin,type Mesh,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';
import type {BushSettings} from './bush-placement';

export function greenBushLodRanges(settings:BushSettings){
  const half=Math.max(1,settings.lodBand)/2,nearStart=Math.max(0,settings.lodDistance-half),nearEnd=settings.lodDistance+half;
  const farStart=Math.max(20,nearEnd+6);return {nearStart,nearEnd,farStart,farEnd:farStart+6,drawStart:Math.max(0,settings.drawDistance-5),drawEnd:settings.drawDistance};
}
/** Explicit three-stage cutout LODs, independent of Lite's two-mesh partner limit. */
export function createGreenBushLodMaterials(scene:SceneContext,settings:()=>BushSettings){
  enablePbrMaterialPluginVertexData();const materials=new Set<PbrMaterialProps>();
  onBeforeRender(scene,()=>materials.forEach(markMaterialUboDirty));onSceneDispose(scene,()=>materials.clear());
  return (mesh:Mesh,lod:0|2|3,height:number)=>{
    const plugin:MaterialPlugin={name:`green-bush-lod-${lod}`,priority:500,
      getUniforms:()=>({ubo:['greenEye','greenLods','greenDraw'].map(name=>({name,type:'vec4<f32>',visibility:'vertex' as const}))}),
      getVaryings:()=>[{name:'greenLod',type:'vec4f'}],
      writeUbo(data,offsets){const eye=scene.camera?getCameraPosition(scene.camera):{x:0,y:0,z:0},r=greenBushLodRanges(settings());
        for(const [name,values]of [['greenEye',[eye.x,eye.y,eye.z,0]],['greenLods',[r.nearStart,r.nearEnd,r.farStart,r.farEnd]],['greenDraw',[r.drawStart,r.drawEnd,0,0]]] as const){const offset=offsets.get(name);if(offset!==undefined)data.set(values,offset/4);}},
      getCustomCode(stage){return stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
        let greenDistance=distance(finalWorld[3].xyz,material.greenEye.xyz);
        out.greenLod=vec4f(smoothstep(material.greenLods.x,material.greenLods.y,greenDistance),smoothstep(material.greenLods.z,material.greenLods.w,greenDistance),smoothstep(material.greenDraw.x,material.greenDraw.y,greenDistance),1.0);
        ${lod===3?`
        let greenView=normalize(material.greenEye.xyz-(finalWorld*vec4f(0.0,${height*.5},0.0,1.0)).xyz);
        let greenNormal=normalize((finalWorld*vec4f(normal,0.0)).xyz);
        let greenLocal=vec2f(dot(normalize(finalWorld[0].xyz),greenView),dot(normalize(finalWorld[2].xyz),greenView));
        // The author's three side normals begin at PI, spaced by 120 degrees.
        let greenAngle=round((atan2(greenLocal.y,greenLocal.x)-3.141592654)/2.094395102)*2.094395102+3.141592654;
        let greenBest=normalize(finalWorld[0].xyz)*cos(greenAngle)+normalize(finalWorld[2].xyz)*sin(greenAngle);
        let greenTop=greenView.y>dot(greenBest,greenView);
        out.greenLod.w=select(select(0.0,1.0,dot(greenNormal,greenBest)>.99),select(0.0,1.0,greenNormal.y>.99),greenTop);
        `:''}
      `}:{CUSTOM_FRAGMENT_MAIN_BEGIN:`
        let greenPixel=vec2u(input.clipPos.xy)%vec2u(4u);
        let greenBayer=array<f32,16>(0.0,8.0,2.0,10.0,12.0,4.0,14.0,6.0,3.0,11.0,1.0,9.0,15.0,7.0,13.0,5.0);
        let greenThreshold=(greenBayer[greenPixel.y*4u+greenPixel.x]+.5)/16.0;
        if(greenThreshold<input.greenLod.z){discard;}
        ${lod===0?'if(greenThreshold<input.greenLod.x){discard;}':lod===2?'if(greenThreshold>=input.greenLod.x||greenThreshold<input.greenLod.y){discard;}':'if(greenThreshold>=input.greenLod.y||input.greenLod.w<.5){discard;}'}
      `};},
    };
    const source=mesh.material as PbrMaterialProps,material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});mesh.material=material;materials.add(material);
  };
}
