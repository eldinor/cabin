import {addToScene,cloneTransformNode,composeMat4,createTransformNode,createPhysicsBody,createPhysicsShape,setPhysicsBodyShape,setPhysicsShapeMaterial,
  PhysicsMotionType,PhysicsShapeType,removePhysicsBody,releasePhysicsShape,disposeMeshGpu,enableThinInstanceWorldBounds,loadGltf,
  setThinInstances,onBeforeRender,onSceneDispose,setMeshVisible,getCameraPosition,type EngineContext,type SceneContext,type PhysicsWorld,type Mesh,type SceneNode,type PhysicsBody,type PhysicsShape} from '@babylonjs/lite';
import {createFoliageStability} from './foliage-material';
import {createDistantPlantMaterials} from './distant-plant-material';
import {createMapleLodMaterials} from './maple-lod-material';
import {mapleNearBand} from './maple-lod';
import {createMaplePlacement,type MapleDescriptor,type MaplePlacement} from './maple-placement';
import type {addInstallationTrees} from './trees';
import type {TerrainData} from './terrain';
import type {GrassExclusion} from './grass-placement';
import type {WindControl} from './wind';

export async function addInstallationMaples(engine:EngineContext,scene:SceneContext,world:PhysicsWorld,terrain:TerrainData,exclusions:()=>GrassExclusion[],firs:Awaited<ReturnType<typeof addInstallationTrees>>,wind:WindControl){
  const [asset,response]=await Promise.all([loadGltf(engine,`${import.meta.env.BASE_URL}trees/maples.glb`),fetch(`${import.meta.env.BASE_URL}trees/maples.json`)]);
  if(!response.ok)throw new Error('Maple dimensions could not be loaded');const descriptors=await response.json() as MapleDescriptor[],templates=new Map<string,Mesh>();
  function visit(n:SceneNode){if('boundMin' in n)templates.set(n.name,n as Mesh);n.children.forEach(visit);}asset.entities.forEach(visit);
  const stabilize=createFoliageStability(scene),distant=createDistantPlantMaterials(),lodMaterial=createMapleLodMaterials(scene,()=>firs.settings);
  // Prepare shared variant materials once, then clone only populated chunks.
  for(const d of descriptors)for(const lod of [0,2,3] as const)for(const part of lod===3?['impostor']:['bark','foliage']){
    const mesh=templates.get(`maple-${d.variant}-lod${lod}-${part}`)!;
    if(lod>0)mesh.material=distant(mesh.material as import('@babylonjs/lite').PbrMaterialProps);
    if(lod!==3)wind.attach(mesh,'trees',d.height,part==='foliage');
    lodMaterial(mesh,lod,d.height);if(part!=='bark')stabilize(mesh);
  }
  type Group={mesh:Mesh;trees:MaplePlacement[];lod:0|2|3;key:string};
  const groups:Group[]=[],colliders:Array<{body:PhysicsBody;shape:PhysicsShape}>=[];let placements:MaplePlacement[]=[];
  const lastEye=[NaN,NaN,NaN];let lastNearStart=NaN,lastNearEnd=NaN;
  function refresh(){
    lastEye.fill(NaN);
    for(const c of colliders){removePhysicsBody(world,c.body);releasePhysicsShape(world,c.shape);}colliders.length=0;
    placements=createMaplePlacement(terrain,exclusions(),firs.placements,descriptors);
    // Reuse existing renderables: new groups may be registered on later edits.
    groups.forEach(g=>{g.trees=[];g.key='';setThinInstances(g.mesh,new Float32Array(0),0);setMeshVisible(g.mesh,false);});
    for(const d of descriptors){const chunks=new Map<string,MaplePlacement[]>();
      for(const tree of placements.filter(t=>t.variant===d.variant)){const key=`${Math.floor(tree.x/16)*16}:${Math.floor(tree.z/16)*16}`;if(!chunks.has(key))chunks.set(key,[]);chunks.get(key)!.push(tree);}
      for(const [chunk,trees]of chunks)for(const lod of [0,2,3] as const)for(const part of lod===3?['impostor']:['bark','foliage']){
        const name=`maple-chunk-${chunk}-${d.variant}-${part}-lod${lod}`;let group=groups.find(g=>g.mesh.name===name);
        if(!group){const mesh=cloneTransformNode(templates.get(`maple-${d.variant}-lod${lod}-${part}`)!) as Mesh;mesh.name=name;mesh.pickable=false;
          setThinInstances(mesh,new Float32Array(0),0);enableThinInstanceWorldBounds(mesh);setMeshVisible(mesh,false);addToScene(scene,mesh);
          group={mesh,trees:[],lod,key:''};groups.push(group);}
        group.trees=trees;
      }
    }
    for(const tree of placements){const d=descriptors[tree.variant],radius=Math.max(.05,d.trunkRadius*tree.scale),height=Math.max(radius*2,Math.min(d.height*.6,8)*tree.scale);
      const node=createTransformNode('maple-trunk-collider',tree.x,tree.y,tree.z),body=createPhysicsBody(world,node,PhysicsMotionType.STATIC),shape=createPhysicsShape(world,{type:PhysicsShapeType.CAPSULE,parameters:{radius,pointA:{x:0,y:radius,z:0},pointB:{x:0,y:height-radius,z:0}}});
      setPhysicsShapeMaterial(world,shape,.8,0);setPhysicsBodyShape(world,body,shape);colliders.push({body,shape});
    }
    updateLods();
  }
  function updateLods(){const eye=scene.camera?getCameraPosition(scene.camera):undefined;if(!eye)return;
    const near=mapleNearBand(firs.settings);
    if(eye.x===lastEye[0]&&eye.y===lastEye[1]&&eye.z===lastEye[2]&&near.start===lastNearStart&&near.end===lastNearEnd)return;
    lastEye[0]=eye.x;lastEye[1]=eye.y;lastEye[2]=eye.z;lastNearStart=near.start;lastNearEnd=near.end;
    for(const g of groups){const selected=g.trees.filter(t=>{const distance=Math.hypot(eye.x-t.x,eye.y-t.y,eye.z-t.z);return g.lod===0?distance<near.end:g.lod===2?distance>=near.start&&distance<42:distance>=34&&distance<90;});
      const key=selected.map(t=>`${t.x},${t.z}`).join(';');if(key===g.key)continue;g.key=key;
      const matrices=new Float32Array(selected.length*16);selected.forEach((t,i)=>matrices.set(composeMat4(t.x,t.y,t.z,0,Math.sin(t.yaw/2),0,Math.cos(t.yaw/2),t.scale,t.scale,t.scale),i*16));
      setThinInstances(g.mesh,matrices,selected.length);setMeshVisible(g.mesh,selected.length>0);
    }
  }
  refresh();onBeforeRender(scene,updateLods);const unsubscribe=firs.onPlacementChange(refresh);onSceneDispose(scene,unsubscribe);
  // Templates stay off-scene for later replanting, with shared GPU geometry.
  onSceneDispose(scene,()=>templates.forEach(disposeMeshGpu));
  return {refresh,get placements(){return placements;},get stats(){return {trees:placements.length,colliders:colliders.length,variants:descriptors.map(d=>placements.filter(t=>t.variant===d.variant).length)};}};
}
