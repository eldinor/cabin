import {createPbrMaterial,enablePbrMaterialPluginVertexData,getCameraPosition,markMaterialUboDirty,onBeforeRender,onSceneDispose,
  type MaterialPlugin,type Mesh,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';
import {mapleNearBand} from './maple-lod';
import type {TreeSettings} from './tree-placement';

/** Three separately binned LODs, with complementary fixed-screen dithering.
 * Distances use the player camera even in shadows. No animated noise/seed. */
export function createMapleLodMaterials(scene:SceneContext,settings:()=>Pick<TreeSettings,'lodDistance'|'lodBand'>){
  enablePbrMaterialPluginVertexData();const materials=new Set<PbrMaterialProps>();
  onBeforeRender(scene,()=>materials.forEach(markMaterialUboDirty));
  onSceneDispose(scene,()=>materials.clear());
  return (mesh:Mesh,lod:0|2|3,height:number)=>{
    const plugin:MaterialPlugin={name:`maple-lod-${lod}`,priority:500,
      getUniforms:()=>({ubo:[{name:'mapleEye',type:'vec4<f32>',visibility:'vertex'},{name:'mapleNear',type:'vec4<f32>',visibility:'vertex'}]}),
      getVaryings:()=>[{name:'mapleLod',type:'vec4f'}],
      writeUbo(data,offsets){const eye=scene.camera?getCameraPosition(scene.camera):undefined,offset=offsets.get('mapleEye');if(offset!==undefined)data.set([eye?.x??0,eye?.y??0,eye?.z??0,0],offset/4);
        const near=mapleNearBand(settings()),nearOffset=offsets.get('mapleNear');if(nearOffset!==undefined)data.set([near.start,near.end,0,0],nearOffset/4);},
      getCustomCode(stage){return stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
        let mapleDistance=distance(material.mapleEye.xyz,finalWorld[3].xyz);
        out.mapleLod=vec4f(smoothstep(material.mapleNear.x,material.mapleNear.y,mapleDistance),smoothstep(34.0,42.0,mapleDistance),smoothstep(80.0,90.0,mapleDistance),1.0);
        ${lod===3?`
        let mapleView=normalize(material.mapleEye.xyz-(finalWorld*vec4f(0.0,${height*.5},0.0,1.0)).xyz);
        let mapleNormal=normalize((finalWorld*vec4f(normal,0.0)).xyz);
        // Pick the nearest of eight authored side views (or the top), rather
        // than layering all atlas views over each other with alpha blending.
        let mapleLocalView=vec2f(dot(normalize(finalWorld[0].xyz),mapleView),dot(normalize(finalWorld[2].xyz),mapleView));
        let mapleAngle=round(atan2(mapleLocalView.y,mapleLocalView.x)/0.785398163)*0.785398163;
        let mapleBest=normalize(finalWorld[0].xyz)*cos(mapleAngle)+normalize(finalWorld[2].xyz)*sin(mapleAngle);
        let mapleTop=mapleView.y>dot(mapleBest,mapleView);
        out.mapleLod.w=select(select(0.0,1.0,dot(mapleNormal,mapleBest)>.99),select(0.0,1.0,mapleNormal.y>.99),mapleTop);
        `:''}
      `}:{CUSTOM_FRAGMENT_MAIN_BEGIN:`
        let maplePixel=vec2u(input.clipPos.xy)%vec2u(4u);
        let mapleBayer=array<f32,16>(0.0,8.0,2.0,10.0,12.0,4.0,14.0,6.0,3.0,11.0,1.0,9.0,15.0,7.0,13.0,5.0);
        let mapleThreshold=(mapleBayer[maplePixel.y*4u+maplePixel.x]+.5)/16.0;
        ${lod===0?'if(mapleThreshold<input.mapleLod.x){discard;}':lod===2?'if(mapleThreshold>=input.mapleLod.x||mapleThreshold<input.mapleLod.y){discard;}':'if(mapleThreshold>=input.mapleLod.y||mapleThreshold<input.mapleLod.z||input.mapleLod.w<.5){discard;}'}
      `};},
    };
    const source=mesh.material as PbrMaterialProps,material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});
    mesh.material=material;materials.add(material);
  };
}
