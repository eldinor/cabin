import {type WindControl} from './wind';
import {installationModelUrl,installationPgGrassEnabled} from './installation-assets';
import {PG_GRASS_MESHES,PG_GRASS_STORAGE,pgGrassDefaults} from './pg-grass-profile';
import {createPGPlantMaterial} from './pg-plant-material';
import {configurePlantDecoders} from './plant-decoders';
import {ENTRANCE_DETAILS_ENABLED,entranceDetailLayout} from './entrance-detail-layout';
import {addToScene,cloneTransformNode,composeMat4,disposeMeshGpu,enableThinInstanceWorldBounds,enableThinInstanceDynamicDrawCount,loadGltf,
  onBeforeRender,setMeshVisible,setThinInstances,setThinInstanceCount,setThinInstanceColors,setThinInstanceLodPartner,setThinInstanceCullBoundsPad,type PbrMaterialProps,type EngineContext,type FreeCamera,type Mesh,type SceneContext,type SceneNode} from '@babylonjs/lite';
import {createGrassSlopeNormals,shearGrassMatrix} from './grass-slope';
import {createPlantRootShading} from './plant-root-shading';
import {createDistantPlantMaterials} from './distant-plant-material';
import {GRASS_MATERIAL_MODE} from './grass-material-variants';
import {createPackedGrassMaterials} from './grass-packed-material';
import {grassDensityFraction,grassPriority} from './grass-thinning';
import {createGrassPlacement,type GrassExclusion,type LushGrassArea} from './grass-placement';
import {GRASS_DEFAULTS,GRASS_DENSITY_REVISION,GRASS_BUDGET_REVISION,upgradeGrassBudget,VEGETATION_STORAGE,validGrass,vegetationJSON,type GrassSettings} from './vegetation-settings';
import {type TerrainData} from './terrain';
import {type DoorPlane} from './door-interaction';

function footprint(root:SceneNode,padding:number):GrassExclusion{
  const box={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity};
  function visit(node:SceneNode){const mesh=node as Partial<Mesh>;
    if(mesh.boundMin&&mesh.boundMax){const m=node.worldMatrix;
      for(const x of [mesh.boundMin[0],mesh.boundMax[0]])for(const y of [mesh.boundMin[1],mesh.boundMax[1]])for(const z of [mesh.boundMin[2],mesh.boundMax[2]]){
        const wx=m[0]*x+m[4]*y+m[8]*z+m[12],wz=m[2]*x+m[6]*y+m[10]*z+m[14];
        box.minX=Math.min(box.minX,wx);box.maxX=Math.max(box.maxX,wx);box.minZ=Math.min(box.minZ,wz);box.maxZ=Math.max(box.maxZ,wz);}}
    node.children.forEach(visit);
  }visit(root);return {minX:box.minX-padding,maxX:box.maxX+padding,minZ:box.minZ-padding,maxZ:box.maxZ+padding};
}
export async function addInstallationGrass(engine:EngineContext,scene:SceneContext,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl,lushAreas:()=>readonly LushGrassArea[]=()=>[],shadowFilter?:(source:PbrMaterialProps)=>PbrMaterialProps){
  const pgGrass=installationPgGrassEnabled(),storageKey=pgGrass?PG_GRASS_STORAGE:VEGETATION_STORAGE;
  let settings={...GRASS_DEFAULTS};
  try{const saved=JSON.parse(localStorage.getItem(VEGETATION_STORAGE)??'null'),merged={...GRASS_DEFAULTS};
    for(const key of Object.keys(merged) as Array<keyof GrassSettings>)if(saved?.grass?.[key]!==undefined)Object.assign(merged,{[key]:saved.grass[key]});
    const revision=localStorage.getItem(`${VEGETATION_STORAGE}-density-revision`),current=revision===GRASS_DENSITY_REVISION;
    if(saved?.version===1&&validGrass(merged)){
      if(!current){
        if(saved.grass.density!==undefined)merged.density=Math.min(20,merged.density*(revision==='double-grass-density-v1'?2:4));
        if(saved.grass.cloverDensity!==undefined)merged.cloverDensity=Math.min(5,merged.cloverDensity*2);
      }
      settings=merged;
    }
    const budgetCurrent=localStorage.getItem(`${VEGETATION_STORAGE}-budget-revision`)===GRASS_BUDGET_REVISION;
    if(!budgetCurrent)settings=upgradeGrassBudget(settings);
    if(!pgGrass&&(!current||!budgetCurrent)){localStorage.setItem(VEGETATION_STORAGE,vegetationJSON(settings));
      localStorage.setItem(`${VEGETATION_STORAGE}-density-revision`,GRASS_DENSITY_REVISION);
      localStorage.setItem(`${VEGETATION_STORAGE}-budget-revision`,GRASS_BUDGET_REVISION);}
  }catch{/* Use defaults when browser storage is unavailable. */}
  const defaults=pgGrass?pgGrassDefaults(settings):{...GRASS_DEFAULTS};
  if(pgGrass){settings={...defaults};try{const saved=JSON.parse(localStorage.getItem(storageKey)??'null'),merged={...defaults,...saved?.grass};
    if(saved?.version===1&&validGrass(merged))settings=merged;
  }catch{/* Use the PG defaults without writing to the original page's settings. */}}
  const packedNear=GRASS_MATERIAL_MODE==='packed-near';
  if(pgGrass)configurePlantDecoders();
  const urls=[pgGrass?`${import.meta.env.BASE_URL}pg-plants/plants.glb`:installationModelUrl(`${import.meta.env.BASE_URL}grass/${packedNear?'grass-packed-lods.glb':'grass-lods.glb'}`),
    ...['dandelion-lods.glb','clover-lods.glb'].map(file=>installationModelUrl(`${import.meta.env.BASE_URL}grass/${file}`))];
  const assets=await Promise.all(urls.map(url=>loadGltf(engine,url))),templates=new Map<string,Mesh>();
  function visit(node:SceneNode){if('boundMin' in node)templates.set(node.name,node as unknown as Mesh);node.children.forEach(visit);}assets.forEach(asset=>asset.entities.forEach(visit));
  const variants=['fresh','aged','dry','tall','dandelion-1','dandelion-2','dandelion-3','dandelion-4','dandelion-5','clover-1','clover-1-flower','clover-2','clover-2-flower','clover-3','clover-3-flower'];
  const plan=createGrassPlacement(terrain,exclusions(),settings,lushAreas());
  const slopeNormals=createGrassSlopeNormals();
  const rootShading=createPlantRootShading();
  const distantMaterial=createDistantPlantMaterials();
  const packedMaterial=createPackedGrassMaterials();
  const chunks=plan.map(chunk=>({x:chunk.x,z:chunk.z,visible:true,pairs:(chunk.simple?variants.slice(0,4):variants).map((variant,index)=>{
    const isPG=pgGrass&&index<4,source=templates.get(isPG?PG_GRASS_MESHES[index]:`grass-${variant}-lod0`)!;
    const full=cloneTransformNode(source) as Mesh,low=cloneTransformNode(isPG?source:templates.get(`grass-${variant}-lod1`)!) as Mesh;
    full.name=`grass-chunk-${chunk.x}-${chunk.z}-${variant}-lod0`;low.name=`grass-chunk-${chunk.x}-${chunk.z}-${variant}-lod1`;
    full.pickable=low.pickable=false;
    const height=Math.max(source.boundMax?.[1]??.3,.01),plant=index>=9?'clover':index>=4?'flowers':'grass';
    const radius=Math.hypot(
      Math.max(Math.abs(source.boundMin?.[0]??0),Math.abs(source.boundMax?.[0]??0)),
      Math.max(Math.abs(source.boundMin?.[2]??0),Math.abs(source.boundMax?.[2]??0)));
    if(isPG){
      full.material=slopeNormals(createPGPlantMaterial(full.material as PbrMaterialProps));
      low.material=slopeNormals(low.material as PbrMaterialProps);
      full.metadata={...full.metadata,pgGrassMesh:PG_GRASS_MESHES[index]};low.metadata={...low.metadata,pgGrassMesh:PG_GRASS_MESHES[index]};
    }else if(index<9){
      if(index<4&&packedNear)full.material=packedMaterial(full.material as PbrMaterialProps);
      full.material=rootShading(slopeNormals(full.material as PbrMaterialProps),height);
      low.material=rootShading(slopeNormals(low.material as PbrMaterialProps),height);
    }
    low.material=distantMaterial(low.material as PbrMaterialProps);
    if(index<4&&shadowFilter)low.material=shadowFilter(low.material as PbrMaterialProps);
    wind?.attach(full,plant,height);wind?.attach(low,plant,height);
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);
    enableThinInstanceDynamicDrawCount(full);
    enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);
    return {full,low,radius,capacity:0,active:0};
  })}));
  let instanceCount=0,flowerCount=0,cloverCount=0;
  function refresh(){const next=createGrassPlacement(terrain,exclusions(),settings,lushAreas());instanceCount=next.reduce((sum,c)=>sum+c.tufts.length,0);flowerCount=next.reduce((sum,c)=>sum+c.tufts.filter(t=>t.variant>=4&&t.variant<9).length,0);cloverCount=next.reduce((sum,c)=>sum+c.tufts.filter(t=>t.variant>=9).length,0);
    const lookup=new Map(next.map(chunk=>[`${chunk.x},${chunk.z}`,chunk.tufts]));
    for(const chunk of chunks){const tufts=lookup.get(`${chunk.x},${chunk.z}`)??[];
      chunk.pairs.forEach((pair,variant)=>{const {full,low}=pair,selected=tufts.filter(t=>t.variant===variant)
        .sort((a,b)=>grassPriority(a.x,a.z,variant,settings.seed)-grassPriority(b.x,b.z,variant,settings.seed)),matrices=new Float32Array(selected.length*16);
        pair.capacity=pair.active=selected.length;
        let shearPad=0;
        const colors=new Float32Array(selected.length*4);
        selected.forEach((t,i)=>{const q=t.rotation??[0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2)],matrix=composeMat4(t.x,t.y,t.z,q[0],q[1],q[2],q[3],t.scale,t.scale,t.scale);
          const sheared=variant<9?shearGrassMatrix(matrix,terrain,pair.radius*t.scale):undefined;
          if(sheared)shearPad=Math.max(shearPad,sheared.pad);
          matrices.set(sheared?.matrix??matrix,i*16);
          const tone=1-settings.colorVariation+settings.colorVariation*(Math.sin(t.x*31.7+t.z*17.9)*.5+.5);colors.set([tone,tone, tone*.97,1],i*4);});
        setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
        setThinInstanceCullBoundsPad(full,shearPad+.02);setThinInstanceCullBoundsPad(low,shearPad+.02);
        setThinInstanceColors(full,colors);setThinInstanceColors(low,colors);
      });}
  }refresh();templates.forEach(disposeMeshGpu);
  let submitted=instanceCount;
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    submitted=0;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-4,0),Math.max(Math.abs(eye.z-chunk.z)-4,0));
      const visible=settings.enabled&&chunk.pairs.some(pair=>pair.capacity>0)&&distance<settings.drawDistance+(chunk.visible?2:0);
      if(visible!==chunk.visible){chunk.visible=visible;chunk.pairs.forEach(({full,low})=>{setMeshVisible(full,visible);setMeshVisible(low,visible);});}
      const fraction=grassDensityFraction(distance,settings.thinningStart,settings.thinningEnd,settings.farDensity);
      for(const pair of chunk.pairs){if(!pair.capacity)continue;
        const target=Math.round(pair.capacity*fraction),hysteresis=Math.max(1,Math.ceil(pair.capacity*.015));
        // Fixed rank + count hysteresis: retained plants keep their transform,
        // color and LOD index. No animated alpha or reshuffling on movement.
        if(target===pair.capacity||Math.abs(target-pair.active)>=hysteresis){
          if(target!==pair.active){pair.active=target;setThinInstanceCount(pair.full,target);}
        }
        if(visible)submitted+=pair.active;
      }
    }
  });
  return {refresh,chunks,pgGrass,storageKey,defaults,get settings(){return settings;},get stats(){return {chunks:chunks.length,instances:instanceCount,submitted,flowers:flowerCount,clover:cloverCount};},
    update(next:GrassSettings){
      const distanceKeys=new Set(['lodDistance','lodBand','drawDistance','thinningStart','thinningEnd','farDensity']);
      const replant=(Object.keys(next) as Array<keyof GrassSettings>).some(key=>!distanceKeys.has(key)&&next[key]!==settings[key]);
      settings={...next};if(replant)refresh();
      chunks.forEach(chunk=>chunk.pairs.forEach(({full,low})=>setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand})));
    }};
}
export function grassExclusions(cabin:SceneNode,rocks:SceneNode[],door:DoorPlane){
  const building=footprint(cabin,.45);
  const corners=[0,12].flatMap(distance=>[-1.15,1.15].map(side=>({
    x:door.center.x-door.normal.x*distance+door.right.x*side,z:door.center.z-door.normal.z*distance+door.right.z*side})));
  const approach={minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z))};
  return [building,...(ENTRANCE_DETAILS_ENABLED?entranceDetailLayout(door).clearance:[approach]),...rocks.map(root=>footprint(root,.2))];
}
