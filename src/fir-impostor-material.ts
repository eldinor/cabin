import {createPbrMaterial,enablePbrMaterialPluginVertexData,getCameraPosition,markMaterialUboDirty,onBeforeRender,onSceneDispose,
  type Mesh,type PbrMaterialProps,type SceneContext,type MaterialPlugin} from '@babylonjs/lite';

export const firImpostorBand=(lodDistance:number,lodBand:number,height=4)=>{const start=Math.max(24,height*4.3,lodDistance+lodBand+8);return {start,end:start+8};};
export function createFirImpostorMaterials(scene:SceneContext,band:(height:number)=>{start:number;end:number}){
  enablePbrMaterialPluginVertexData();const cache=new Map<PbrMaterialProps,Map<string,PbrMaterialProps>>(),materials=new Set<PbrMaterialProps>();
  onBeforeRender(scene,()=>materials.forEach(markMaterialUboDirty));onSceneDispose(scene,()=>{cache.clear();materials.clear();});
  return (mesh:Mesh,impostor:boolean,height:number)=>{
    const source=mesh.material as PbrMaterialProps,key=`${impostor}:${height}`;let variants=cache.get(source);if(!variants){variants=new Map();cache.set(source,variants);}let material=variants.get(key);
    if(!material){const plugin:MaterialPlugin={name:'fir-impostor-transition',priority:500,
      getUniforms:()=>({ubo:[{name:'firFarEye',type:'vec4<f32>',visibility:'vertex'},{name:'firFarBand',type:'vec4<f32>',visibility:'vertex'}]}),getVaryings:()=>[{name:'firFar',type:'vec2f'}],
      writeUbo(data,offsets){const eye=scene.camera?getCameraPosition(scene.camera):{x:0,y:0,z:0},b=band(height);for(const [name,values]of [['firFarEye',[eye.x,eye.y,eye.z,0]],['firFarBand',[b.start,b.end,0,0]]] as const){const offset=offsets.get(name);if(offset!==undefined)data.set(values,offset/4);}},
      getCustomCode(stage){return stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
        out.firFar=vec2f(smoothstep(material.firFarBand.x,material.firFarBand.y,distance(finalWorld[3].xyz,material.firFarEye.xyz)),1.0);
        ${impostor?`
        let firView=normalize(material.firFarEye.xyz-(finalWorld*vec4f(0.0,${height*.5},0.0,1.0)).xyz);
        let firNormal=normalize((finalWorld*vec4f(normal,0.0)).xyz);
        let firLocal=vec2f(dot(normalize(finalWorld[0].xyz),firView),dot(normalize(finalWorld[2].xyz),firView));
        let firAngle=round(atan2(firLocal.y,firLocal.x)/1.570796327)*1.570796327;
        let firBest=normalize(finalWorld[0].xyz)*cos(firAngle)+normalize(finalWorld[2].xyz)*sin(firAngle);
        let firTop=firView.y>dot(firBest,firView);
        out.firFar.y=select(select(0.0,1.0,dot(firNormal,firBest)>.99),select(0.0,1.0,firNormal.y>.99),firTop);
        `:''}
      `}:{CUSTOM_FRAGMENT_MAIN_BEGIN:`
        let firPixel=vec2u(input.clipPos.xy)%vec2u(4u);
        let firBayer=array<f32,16>(0.0,8.0,2.0,10.0,12.0,4.0,14.0,6.0,3.0,11.0,1.0,9.0,15.0,7.0,13.0,5.0);
        let firThreshold=(firBayer[firPixel.y*4u+firPixel.x]+.5)/16.0;
        ${impostor?'if(firThreshold>=input.firFar.x||input.firFar.y<.5){discard;}':'if(firThreshold<input.firFar.x){discard;}'}
      `};}};
      material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});variants.set(key,material);materials.add(material);
    }mesh.material=material;
  };
}
