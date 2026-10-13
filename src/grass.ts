import {type WindControl} from './wind';
import {addToScene,cloneTransformNode,composeMat4,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  onBeforeRender,setMeshVisible,setThinInstances,setThinInstanceColors,setThinInstanceLodPartner,type EngineContext,type FreeCamera,type Mesh,type SceneContext,type SceneNode} from '@babylonjs/lite';
import {createGrassPlacement,type GrassExclusion} from './grass-placement';
import {GRASS_DEFAULTS,GRASS_DENSITY_REVISION,VEGETATION_STORAGE,validGrass,vegetationJSON,type GrassSettings} from './vegetation-settings';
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
export async function addInstallationGrass(engine:EngineContext,scene:SceneContext,terrain:TerrainData,exclusions:()=>GrassExclusion[],wind?:WindControl){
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
    if(!current){localStorage.setItem(VEGETATION_STORAGE,vegetationJSON(settings));localStorage.setItem(`${VEGETATION_STORAGE}-density-revision`,GRASS_DENSITY_REVISION);}
  }catch{/* Use defaults when browser storage is unavailable. */}
  const assets=await Promise.all(['grass-lods.glb','dandelion-lods.glb','clover-lods.glb'].map(file=>loadGltf(engine,`${import.meta.env.BASE_URL}grass/${file}`))),templates=new Map<string,Mesh>();
  function visit(node:SceneNode){if('boundMin' in node)templates.set(node.name,node as unknown as Mesh);node.children.forEach(visit);}assets.forEach(asset=>asset.entities.forEach(visit));
  const variants=['fresh','aged','dry','tall','dandelion-1','dandelion-2','dandelion-3','dandelion-4','dandelion-5','clover-1','clover-1-flower','clover-2','clover-2-flower','clover-3','clover-3-flower'];
  const plan=createGrassPlacement(terrain,exclusions(),settings);
  const chunks=plan.map(chunk=>({x:chunk.x,z:chunk.z,visible:true,pairs:variants.map((variant,index)=>{
    const full=cloneTransformNode(templates.get(`grass-${variant}-lod0`)!) as Mesh,low=cloneTransformNode(templates.get(`grass-${variant}-lod1`)!) as Mesh;
    full.name=`grass-chunk-${chunk.x}-${chunk.z}-${variant}-lod0`;low.name=`grass-chunk-${chunk.x}-${chunk.z}-${variant}-lod1`;
    full.pickable=low.pickable=false;
    const height=Math.max(templates.get(`grass-${variant}-lod0`)!.boundMax?.[1]??.3,.01),plant=index>=9?'clover':index>=4?'flowers':'grass';
    wind?.attach(full,plant,height);wind?.attach(low,plant,height);
    setThinInstances(full,new Float32Array(0),0);setThinInstances(low,new Float32Array(0),0);
    enableThinInstanceWorldBounds(full);enableThinInstanceWorldBounds(low);
    setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand});addToScene(scene,full);addToScene(scene,low);
    return {full,low};
  })}));
  let instanceCount=0,flowerCount=0,cloverCount=0;
  function refresh(){const next=createGrassPlacement(terrain,exclusions(),settings);instanceCount=next.reduce((sum,c)=>sum+c.tufts.length,0);flowerCount=next.reduce((sum,c)=>sum+c.tufts.filter(t=>t.variant>=4&&t.variant<9).length,0);cloverCount=next.reduce((sum,c)=>sum+c.tufts.filter(t=>t.variant>=9).length,0);
    for(const chunk of chunks){const tufts=next.find(c=>c.x===chunk.x&&c.z===chunk.z)?.tufts??[];
      chunk.pairs.forEach(({full,low},variant)=>{const selected=tufts.filter(t=>t.variant===variant),matrices=new Float32Array(selected.length*16);
        const colors=new Float32Array(selected.length*4);
        selected.forEach((t,i)=>{const q=t.rotation??[0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2)];matrices.set(composeMat4(t.x,t.y,t.z,q[0],q[1],q[2],q[3],t.scale,t.scale,t.scale),i*16);
          const tone=1-settings.colorVariation+settings.colorVariation*(Math.sin(t.x*31.7+t.z*17.9)*.5+.5);colors.set([tone,tone, tone*.97,1],i*4);});
        setThinInstances(full,matrices,selected.length);setThinInstances(low,matrices,selected.length);
        setThinInstanceColors(full,colors);setThinInstanceColors(low,colors);
      });}
  }refresh();templates.forEach(disposeMeshGpu);
  onBeforeRender(scene,()=>{const eye=(scene.camera as FreeCamera|undefined)?.position;if(!eye)return;
    for(const chunk of chunks){const distance=Math.hypot(Math.max(Math.abs(eye.x-chunk.x)-4,0),Math.max(Math.abs(eye.z-chunk.z)-4,0));
      const visible=settings.enabled&&distance<settings.drawDistance+(chunk.visible?2:0);
      if(visible!==chunk.visible){chunk.visible=visible;chunk.pairs.forEach(({full,low})=>{setMeshVisible(full,visible);setMeshVisible(low,visible);});}}
  });
  return {refresh,chunks,get settings(){return settings;},get stats(){return {chunks:chunks.length,instances:instanceCount,flowers:flowerCount,clover:cloverCount};},
    update(next:GrassSettings){settings={...next};refresh();chunks.forEach(chunk=>chunk.pairs.forEach(({full,low})=>setThinInstanceLodPartner(full,low,{distance:settings.lodDistance,band:settings.lodBand})));}};
}
export function grassExclusions(cabin:SceneNode,rocks:SceneNode[],door:DoorPlane){
  const building=footprint(cabin,.45);
  const corners=[0,12].flatMap(distance=>[-1.15,1.15].map(side=>({
    x:door.center.x-door.normal.x*distance+door.right.x*side,z:door.center.z-door.normal.z*distance+door.right.z*side})));
  const approach={minX:Math.min(...corners.map(p=>p.x)),maxX:Math.max(...corners.map(p=>p.x)),minZ:Math.min(...corners.map(p=>p.z)),maxZ:Math.max(...corners.map(p=>p.z))};
  return [building,approach,...rocks.map(root=>footprint(root,.2))];
}
