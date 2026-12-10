import {addTask,addMeshToTask,removeMeshFromTask,createBankedFreeCamera,createRenderTask,createPbrMaterial,createComputeTask,
  getMaterialSource,isPbrMaterial,getViewProjectionMatrix,markMaterialUboDirty,rebuildMaterial,onSceneDispose,
  type EngineContext,type SceneContext,type PointLight,type Mesh,type PbrMaterialProps,type MaterialPlugin,type PluginSamplerDecl} from '@babylonjs/lite';
import {createPointShadowTarget} from './point-shadow-target';
import {lightAdjustment} from './scene-light-controls';

const SIZE=256,NEAR=.12,FAR=16;
const AXES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
export function addPointLampShadows(engine:EngineContext,scene:SceneContext,lights:PointLight[]){
  const target=createPointShadowTarget(engine,SIZE,lights.length*6),materials=new Set<PbrMaterialProps>();
  const worldBounds=new WeakMap<Mesh,{version:number;revision:number;matrix:Float32Array;min:number[];max:number[]}>();
  const depthMaterial=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,doubleSided:true,
    plugins:[{name:'point-lamp-depth',getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:'color=vec3f(input.clipPos.z);'}:null}]});
  const matrices=Array.from({length:lights.length*6},()=>new Float32Array(16));
  let renders=0,enabled=true,registered=false;
  // This task runs after all scene callbacks, so gizmo/door/clock updates are
  // reflected in shadow cameras and receivers in the very same frame.
  const prepare=createComputeTask(engine,'point-shadow-prepare');
  prepare.execute=()=>{refresh();return 0;};addTask(scene,prepare);
  const groups=lights.map((light,index)=>{
    const faces=AXES.map((axis,face)=>{
      const up=face===2?{x:0,y:0,z:-1}:face===3?{x:0,y:0,z:1}:{x:0,y:1,z:0};
      const camera=createBankedFreeCamera({x:0,y:0,z:0},{x:axis[0],y:axis[1],z:axis[2]},up);
      camera.fov=Math.PI/2;camera.nearPlane=NEAR;camera.farPlane=FAR;
      const task=createRenderTask({name:`point-shadow-${index}-${face}`,rt:target.targets[index*6+face],cam:camera,clr:true,clrColor:{r:0,g:0,b:0,a:1}},engine,scene);
      addTask(scene,task);return {camera,task,axis};
    });
    return {light,index,faces,casters:new Set<Mesh>(),signature:'',valid:false};
  });
  function isCaster(mesh:Mesh){
    if(mesh.thinInstances||!mesh.material||!mesh.boundMin||!mesh.boundMax)return false;
    const name=mesh.name;
    if(name.includes('ground')||name.includes('water')||name.includes('sky')||name.includes('mesh-decal')||name==='future-fence-footprint')return false;
    const material=getMaterialSource(mesh.material);
    return isPbrMaterial(material)&&!material.alphaBlend&&material.name!=='blinn2SG'&&material.name!=='light';
  }
  function nearby(mesh:Mesh,light:PointLight){
    const m=mesh.worldMatrix,version=mesh.worldMatrixVersion,cached=worldBounds.get(mesh);
    let min=cached?.min,max=cached?.max;
    // Lite 1.44 versions track invalidation, including a temporarily restored
    // door pose. Only actual world-transform changes invalidate cached shadows.
    const moved=!cached||(cached.version!==version&&cached.matrix.some((value,i)=>value!==m[i]));
    if(cached&&!moved)cached.version=version;
    if(moved){min=[Infinity,Infinity,Infinity];max=[-Infinity,-Infinity,-Infinity];
    for(const x of [mesh.boundMin![0],mesh.boundMax![0]])for(const y of [mesh.boundMin![1],mesh.boundMax![1]])for(const z of [mesh.boundMin![2],mesh.boundMax![2]]){
      const p=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
      p.forEach((v,i)=>{min![i]=Math.min(min![i],v);max![i]=Math.max(max![i],v);});
    }
    worldBounds.set(mesh,{version,revision:(cached?.revision??0)+1,matrix:new Float32Array(m),min:min!,max:max!});}
    const p=[light.position.x,light.position.y,light.position.z];
    return Math.hypot(...p.map((v,i)=>Math.max(min![i]-v,0,v-max![i])))<FAR;
  }
  const uniforms=[...matrices.map((_,i)=>({name:`lampShadowMatrix${i}`,type:'mat4x4<f32>'})),
    ...lights.map((_,i)=>({name:`lampShadowPosition${i}`,type:'vec4<f32>'}))];
  const helper=groups.map(({index})=>`
    fn lampShadow${index}(world:vec3f,normal:vec3f)->f32{
      let p=world+normal*.025;let d=p-material.lampShadowPosition${index}.xyz;let a=abs(d);
      if(max(a.x,max(a.y,a.z))>=${FAR}.0){return 1.0;}
      var face=select(1u,0u,d.x>=0.0);
      if(a.y>a.x&&a.y>=a.z){face=select(3u,2u,d.y>=0.0);}else if(a.z>a.x&&a.z>a.y){face=select(5u,4u,d.z>=0.0);}
      let transforms=array<mat4x4f,6>(${Array.from({length:6},(_,f)=>`material.lampShadowMatrix${index*6+f}`).join(',')});
      let clip=transforms[face]*vec4f(p,1);let ndc=clip.xyz/clip.w;
      if(clip.w<=0.0||ndc.z<=0.0||ndc.z>=1.0){return 1.0;}
      let uv=vec2f(.5+.5*ndc.x,.5-.5*ndc.y);let depth=min(1.0,ndc.z+.00012);
      var value=0.0;
      for(var y=0;y<2;y++){for(var x=0;x<2;x++){
        let offset=(vec2f(f32(x),f32(y))-.5)/${SIZE}.0;
        let stored=textureSampleLevel(lampShadowArray,lampShadowSampler,clamp(uv+offset,vec2f(0),vec2f(1)),i32(${index*6}u+face),0.0).r;
        value+=select(0.0,1.0,depth>=stored);
      }}
      let edge=1.0-smoothstep(14.0,${FAR}.0,max(a.x,max(a.y,a.z)));
      return mix(1.0,mix(.08,1.0,value*.25),edge);
    }`).join('\n');
  const correction=groups.map(({light,index})=>{
    const slot=scene.lights.indexOf(light);
    return `if(material.lampShadowPosition${index}.w>.5){
      for(var local=0u;local<lightCount;local++){
        if(mli(local)==${slot}u){
          let visibility=lampShadow${index}(input.worldPos,N_geom);
          if(visibility<.999){
            let pl=computePbrLight(lights.lights[${slot}],N,input.worldPos,material.lightFalloffMode);
            let diffuse=surfaceAlbedo*(1.0/PI)*pl.NdotL*pl.color*pl.atten*material.directIntensity;
            var specular=vec3f(0);
            if(pl.NdotL>0.0&&pl.atten>0.0){let h=normalize(V+pl.L);let nh=clamp(dot(N,h),.0000001,1.0);let vh=saturate(dot(V,h));
              specular=fresnelSchlick(vh,colorF0,colorF90)*distributionGGX(nh,directAlphaG)*geometrySmithGGX(pl.NdotL,NdotV,directAlphaG)*pl.NdotL*pl.specColor*pl.atten*material.directIntensity*energyConservation;
            }
            color=max(vec3f(0),color-(diffuse+specular)*(1.0-visibility));
          }
        }
      }
    }`;
  }).join('\n');
  // Public material hooks; shader-local BRDF names are a Lite 1.33 boundary.
  // Only each lamp's direct contribution is shadowed; sky/other lights stay intact.
  const plugin:MaterialPlugin={name:'point-lamp-shadows',priority:920,getUniforms:()=>({ubo:uniforms}),
    // Runtime composer supports arrays; 1.33's declaration narrows this to 2D.
    getSamplers:()=>[{texture:'lampShadowArray',sampler:'lampShadowSampler',textureType:'texture_2d_array<f32>'}] as unknown as PluginSamplerDecl[],
    bindTextures:out=>out.push({texture:target.sampled}),getActiveTextures:out=>out.push(target.sampled),
    writeUbo(data,offsets){matrices.forEach((m,i)=>{const offset=offsets.get(`lampShadowMatrix${i}`);if(offset!==undefined)data.set(m,offset/4);});
      groups.forEach(({light,index,valid})=>{const offset=offsets.get(`lampShadowPosition${index}`);if(offset!==undefined)data.set([light.position.x,light.position.y,light.position.z,enabled&&valid&&light.intensity>0&&lightAdjustment(light).shadows!==false?1:0],offset/4);});},
    getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_DEFINITIONS:helper,CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:correction}:null};
  function refresh(){let changed=false;
    for(const mesh of scene.meshes){if(!mesh.material)continue;const material=getMaterialSource(mesh.material);
      if(!isPbrMaterial(material)||materials.has(material)||mesh.name.includes('sky'))continue;
      material.plugins=[...(material.plugins??[]),plugin];materials.add(material);
      if(registered)void rebuildMaterial(scene,material);
    }
    const candidates=scene.meshes.filter(isCaster);
    for(const group of groups){const {light,faces,index}=group,p=light.position;
      const wasValid=group.valid,wanted=enabled&&light.intensity>0&&lightAdjustment(light).shadows!==false;
      const casters=candidates.filter(mesh=>nearby(mesh,light));
      const signature=`${p.x},${p.y},${p.z}:${light.intensity>0}:${lightAdjustment(light).shadows!==false}:${casters.map(m=>`${m.id??m.name}:${worldBounds.get(m)!.revision}:${m.visible}`).join('|')}`;
      const dirty=signature!==group.signature;group.signature=signature;
      for(const mesh of group.casters)if(!casters.includes(mesh))faces.forEach(({task})=>removeMeshFromTask(task,mesh));
      for(const mesh of casters)if(!group.casters.has(mesh))faces.forEach(({task})=>addMeshToTask(task,mesh,{material:depthMaterial}));
      group.casters=new Set(casters);
      faces.forEach(({task,camera,axis},face)=>{
        task.executionEnabled=wanted&&(dirty||!group.valid);
        if(task.executionEnabled){camera.position.set(p.x,p.y,p.z);camera.target.set(p.x+axis[0],p.y+axis[1],p.z+axis[2]);
          matrices[index*6+face].set(getViewProjectionMatrix(camera,1));renders++;
        }
      });
      if(wanted)group.valid=true;else if(dirty)group.valid=false;
      if(dirty||wasValid!==group.valid)changed=true;
    }
    if(changed)for(const material of materials)markMaterialUboDirty(material);
  }
  refresh();onSceneDispose(scene,target.dispose);
  return {groups,get faceRenders(){return renders;},mapSize:SIZE,
    registered(){registered=true;},
    setEnabled(value:boolean){enabled=value;for(const material of materials)markMaterialUboDirty(material);},dispose:target.dispose};
}
