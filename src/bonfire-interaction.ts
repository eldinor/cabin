import {getMaterialSource,markMaterialUboDirty,setPbrEmissive,type Mesh,type PbrMaterialProps,type SceneNode} from '@babylonjs/lite';

/** Texture multiplier is absolute: override the asset's baked HDR strength. */
export function createBonfireInteraction(root:SceneNode){
  const materials=new Map<PbrMaterialProps,[number,number,number]>();
  function visit(node:SceneNode){
    const mesh=node as Partial<Mesh>;
    if(mesh.material){const material=getMaterialSource(mesh.material) as PbrMaterialProps;
      if(material.emissiveTexture&&!materials.has(material)){
        const color:[number,number,number]=[.1,.1,.1];setPbrEmissive(material,color);markMaterialUboDirty(material);materials.set(material,color);
      }
    }node.children.forEach(visit);
  }visit(root);
  let ignited=false,elapsed=2,level=.1,startLevel=.1;
  const duration=2;
  function toggle(){ignited=!ignited;startLevel=level;elapsed=0;}
  function ignite(){if(!ignited)toggle();}
  function update(dt:number){
    if(elapsed>=duration||dt<=0||!Number.isFinite(dt))return;
    elapsed=Math.min(duration,elapsed+dt);const t=elapsed/duration;level=startLevel+((ignited?1:.1)-startLevel)*t*t*(3-2*t);
    for(const [material,color] of materials){color.fill(level);markMaterialUboDirty(material);}
  }
  return {ignite,toggle,update,get ignited(){return ignited;},get level(){return level;},get intensity(){return Math.max(0,(level-.1)/.9);},get materialCount(){return materials.size;}};
}
