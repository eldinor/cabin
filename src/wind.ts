import {createPbrMaterial,enablePbrMaterialPluginVertexData,getCameraPosition,markMaterialUboDirty,onBeforeRender,onSceneDispose,
  type MaterialPlugin,type Mesh,type PbrMaterialProps,type SceneContext} from '@babylonjs/lite';
import {WindState,WIND_DEFAULTS,WIND_STORAGE,validWind,type WindPlant} from './wind-settings';
import {WIND_BEND_WGSL} from './wind-response';

// Slow stem/branch bending only; no independent leaf or tip flutter.
const RESPONSE={grass:[.07,.9],clover:[.05,.75],flowers:[.06,.65],bushes:[.055,.65],trees:[.035,.45]} as const;

export function createWind(scene:SceneContext){
  enablePbrMaterialPluginVertexData();
  let settings={...WIND_DEFAULTS};
  try{const saved=JSON.parse(localStorage.getItem(WIND_STORAGE)??'null');if(saved?.version===1&&validWind(saved.wind))settings={...saved.wind};}catch{/* Defaults. */}
  const state=new WindState(settings),materials=new Set<PbrMaterialProps>(),cache=new Map<PbrMaterialProps,Map<string,PbrMaterialProps>>();
  onBeforeRender(scene,delta=>{state.advance(Math.min(delta/1000,.1));for(const material of materials)markMaterialUboDirty(material);});
  onSceneDispose(scene,()=>{materials.clear();cache.clear();});
  function attach(mesh:Mesh,plant:WindPlant,height:number,treeFoliage=false,treeImpostor=false){
    const branchMotion=plant==='trees'&&!treeImpostor;
    const source=mesh.material as PbrMaterialProps,key=`${plant}:${height}:${treeFoliage}:${treeImpostor}`;
    let variants=cache.get(source);if(!variants){variants=new Map();cache.set(source,variants);}
    let material=variants.get(key);
    if(!material){
      const [bend,frequency]=RESPONSE[plant];
      const distanceFade=plant==='grass'||plant==='clover'||plant==='trees';
      // Tree crowns need readable, slow motion across the nearby forest.
      // Grass keeps its shorter range to suppress distant alpha shimmer.
      const fadeNear=plant==='trees'?25:5,fadeFar=plant==='trees'?70:15;
      const plugin:MaterialPlugin={name:'world-wind',getUniforms:()=>({ubo:['windFlow','windWeather','windState','windPlant','windView'].map(name=>({name,type:'vec4<f32>',visibility:'vertex' as const}))}),
        getVaryings:()=>[{name:'windRotation',type:'vec4f'},...(branchMotion?[{name:'windBranchRotation',type:'vec4f' as const}]:[])],
        writeUbo(data,offsets){
          const s=state.current,angle=s.direction*Math.PI/180;
          const eye=scene.camera?getCameraPosition(scene.camera):undefined;
          for(const [name,values] of [
            ['windFlow',[Math.sin(angle),Math.cos(angle),s.speed,state.time]],
            ['windWeather',[s.gustStrength,s.gustInterval,s.gustSize,s.turbulence]],
            ['windState',[state.travel,(s.seed%4096)*.01,s[plant],0]],
            ['windPlant',[Math.max(height,.01),bend,0,frequency]],
            // Use the player camera even in shadow passes, so silhouettes agree.
            ['windView',[eye?.x??0,eye?.y??0,eye?.z??0,distanceFade?1:0]],
          ] as const){const offset=offsets.get(name);if(offset!==undefined)data.set(values,offset/4);}
        },
        // Lite orders the thin-instance VW fragment after plugins. Deform at
        // MAIN_END, once finalWorld contains the actual instance transform.
        getCustomCode(stage){return stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
          let windViewDistance=distance(finalWorld[3].xyz,material.windView.xyz);
          let windDistanceFade=mix(1.0,1.0-smoothstep(${fadeNear.toFixed(1)},${fadeFar.toFixed(1)},windViewDistance),material.windView.w);
          out.windRotation=vec4f(0.0,1.0,0.0,1.0);
          ${branchMotion?'out.windBranchRotation=vec4f(1.0,0.0,0.0,1.0);':''}
          // Plants beyond their wind range remain at rest and skip deformation work.
          if(windDistanceFade>0.0){
          let windRoot=finalWorld[3].xz;
          let windBearing=material.windFlow.xy;
          let windTime=material.windFlow.w;
          let windPhase=dot(windRoot,windBearing)*6.283185/material.windWeather.z
            -material.windState.x*6.283185/material.windWeather.z+material.windState.y;
          let windPulse=pow(0.5+0.5*sin(windTime*6.283185/material.windWeather.y+material.windState.y),2.0);
          let windGust=windPulse*pow(0.5+0.5*sin(windPhase),2.0);
          let windSpeed=material.windFlow.z+material.windWeather.x*windGust;
          let windTurn=material.windWeather.w*0.25*sin(windTime*0.7+dot(windRoot,vec2f(0.11,0.17))+material.windState.y);
          let windDirection=windBearing*cos(windTurn)+vec2f(-windBearing.y,windBearing.x)*sin(windTurn);
          let plantPhase=dot(windRoot,vec2f(0.173,0.317))+material.windState.y;
          let plantHeight=clamp(position.y/material.windPlant.x,0.0,1.0);
          ${treeImpostor?`
          // One broad bend of the card: no animated alpha/UVs or needle flutter.
          let windWeight=plantHeight*.30*windDistanceFade;
          `:plant==='trees'?`
          // Shared stem curve keeps bark and foliage attached at the trunk.
          // Roots and the lower fifth stay fixed; the crown takes most sway.
          let crownWeight=smoothstep(.2,1.0,plantHeight);
          let stemWeight=crownWeight*crownWeight*.18;
          // Retain broad crown follow, reserving bend room for local branch flex.
          let crownReach=smoothstep(.01,.22,length(position.xz)/material.windPlant.x);
          let crownFollow=crownReach*smoothstep(.12,.50,plantHeight)*(.75+.18*sin(windTime*.60+material.windState.x*.015+plantPhase));
          let windWeight=min(1.0,stemWeight+crownFollow*.60)*windDistanceFade;
          `:'let windWeight=pow(plantHeight,1.4)*windDistanceFade;'}
          // Low plants visibly ease and recover, rather than holding a near-static lean.
          // Travel changes their pace smoothly as wind speed changes; no tip flutter.
          let windSway=${plant==='trees'?'0.5+0.5':'0.55+0.45'}*sin(windTime*material.windPlant.w+material.windState.x*${plant==='trees'?'.03':'.05'}+plantPhase);
          ${WIND_BEND_WGSL}
          let windAngle=windBaseAngle*windWeight*windSway;
          let windAxis=vec3f(windDirection.y,0.0,-windDirection.x);
          let windSin=sin(windAngle);let windCos=cos(windAngle);
          ${treeImpostor?`
          // Preserve the unbent instance basis used to choose the stable atlas view.
          // Shift the crown coherently while keeping the base and texture fixed.
          let windWorldPosition=finalWorld*vec4f(position,1.0);
          let windOffset=vec3f(windDirection.x,0.0,windDirection.y)*material.windPlant.x*length(finalWorld[1].xyz)*windSin;
          out.worldPos=windWorldPosition.xyz+windOffset;
          out.clipPos=scene.viewProjection*vec4f(out.worldPos,1.0);
          `:`
          // Rotate around the instance root; normals and shadow positions use the same matrix.
          for(var windColumn=0u;windColumn<3u;windColumn++){
            let v=finalWorld[windColumn].xyz;
            finalWorld[windColumn]=vec4f(v*windCos+cross(windAxis,v)*windSin+windAxis*dot(windAxis,v)*(1.0-windCos),0.0);
          }
          let windWorldPosition=finalWorld*vec4f(position,1.0);
          ${branchMotion?`
          // Bend around a local stem-height pivot, instead of rotating all
          // branches around the ground. Both bark and needles sample this field.
          let branchRadius=length(position.xz);
          let branchReach=smoothstep(.02,.16,branchRadius/material.windPlant.x);
          let branchHeight=smoothstep(.025,.20,plantHeight);
          let branchLocalDirection=position.xz/max(branchRadius,.001);
          let branchPhase=plantPhase+plantHeight*5.0+dot(branchLocalDirection,vec2f(1.9,2.7));
          let branchWave=sin(windTime*.85+material.windState.x*.025+branchPhase);
          let branchVector=(finalWorld*vec4f(position.x,0.0,position.z,0.0)).xyz;
          let branchAxisVector=vec3f(-branchVector.z,0.0,branchVector.x);
          let branchAxis=branchAxisVector/max(length(branchAxisVector),.001);
          let branchExposure=.6+.4*abs(dot(branchVector.xz/max(length(branchVector.xz),.001),windDirection));
          let branchAngle=windBaseAngle*branchReach*branchHeight*windDistanceFade*branchExposure*(branchWave*.75-.25)*.65;
          let branchSin=sin(branchAngle);let branchCos=cos(branchAngle);
          let branchPivot=(finalWorld*vec4f(0.0,position.y,0.0,1.0)).xyz;
          let branchPosition=branchPivot+branchVector*branchCos+cross(branchAxis,branchVector)*branchSin+branchAxis*dot(branchAxis,branchVector)*(1.0-branchCos);
          out.worldPos=branchPosition;
          out.clipPos=scene.viewProjection*vec4f(branchPosition,1.0);
          out.windBranchRotation=vec4f(branchAxis.xz,branchSin,branchCos);
          `:`out.worldPos=windWorldPosition.xyz;out.clipPos=scene.viewProjection*windWorldPosition;`}
          out.windRotation=vec4f(windDirection,windSin,windCos);
          `}
          }
        `}:{CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
          // Rotate the completed normal-map result, keeping its tangent frame
          // consistent without referencing tangents omitted by depth variants.
          let windNormalAxis=vec3f(input.windRotation.y,0.0,-input.windRotation.x);
          let windNormalSin=input.windRotation.z;let windNormalCos=input.windRotation.w;
          N=normalize(N*windNormalCos+cross(windNormalAxis,N)*windNormalSin+windNormalAxis*dot(windNormalAxis,N)*(1.0-windNormalCos));
          N_geom=normalize(N_geom*windNormalCos+cross(windNormalAxis,N_geom)*windNormalSin+windNormalAxis*dot(windNormalAxis,N_geom)*(1.0-windNormalCos));
          ${branchMotion?`
          let branchNormalAxis=vec3f(input.windBranchRotation.x,0.0,input.windBranchRotation.y);
          let branchNormalSin=input.windBranchRotation.z;let branchNormalCos=input.windBranchRotation.w;
          N=normalize(N*branchNormalCos+cross(branchNormalAxis,N)*branchNormalSin+branchNormalAxis*dot(branchNormalAxis,N)*(1.0-branchNormalCos));
          N_geom=normalize(N_geom*branchNormalCos+cross(branchNormalAxis,N_geom)*branchNormalSin+branchNormalAxis*dot(branchNormalAxis,N_geom)*(1.0-branchNormalCos));
          `:''}
          NdotVUnclamped=dot(N,V);NdotV=abs(NdotVUnclamped)+0.0000001;
        `};},
      };
      material=createPbrMaterial({...source,enableSpecularAA:source.enableSpecularAA??true,plugins:[...(source.plugins??[]),plugin]});variants.set(key,material);materials.add(material);
    }
    mesh.material=material;
    // Bounds include maximum permitted bend for GPU and chunk culling.
    if(mesh.boundMin&&mesh.boundMax){
      const pad=height*Math.sin(.42)+.12;
      mesh.boundMin=[mesh.boundMin[0]-pad,mesh.boundMin[1]-pad,mesh.boundMin[2]-pad];
      mesh.boundMax=[mesh.boundMax[0]+pad,mesh.boundMax[1]+pad,mesh.boundMax[2]+pad];
    }
  }
  return {state,attach,get settings(){return state.settings;},update:state.update.bind(state)};
}
export type WindControl=ReturnType<typeof createWind>;
