import {addToScene,createPointLight,invertMat4,multiplyMat4,onBeforeRender,type Mesh,type SceneContext,type SceneNode} from '@babylonjs/lite';
import type {OutdoorLightingControl} from './outdoor-lighting';
import {CABIN_METRES_PER_UNIT} from './cabin';
import {updateSceneLight,updateSceneLightPosition} from './scene-light-controls';
import {smoothstep} from './terrain';

export function addCabinInteriorLight(scene:SceneContext,root:SceneNode,lighting:OutdoorLightingControl){
  let interior:Mesh|undefined;const cabinMeshes=new Set<string>();
  function visit(node:SceneNode){if('boundMin' in node){const mesh=node as Mesh;mesh.id??=`cabin-interior-receiver-${cabinMeshes.size}`;cabinMeshes.add(mesh.id);if(node.name==='Main_Interior_0')interior=mesh;}node.children.forEach(visit);}
  visit(root);
  if(!interior?.boundMin||!interior.boundMax)throw new Error('Cabin interior mesh not found for interior light');
  const inverse=invertMat4(root.worldMatrix);
  if(!inverse)throw new Error('Cabin transform is not invertible');
  const local=multiplyMat4(inverse,interior.worldMatrix),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const x of [interior.boundMin[0],interior.boundMax[0]])for(const y of [interior.boundMin[1],interior.boundMax[1]])for(const z of [interior.boundMin[2],interior.boundMax[2]]){
    const p=[local[0]*x+local[4]*y+local[8]*z+local[12],local[1]*x+local[5]*y+local[9]*z+local[13],local[2]*x+local[6]*y+local[10]*z+local[14]];
    p.forEach((v,i)=>{min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);});
  }
  const x=(min[0]+max[0])*.5,z=(min[2]+max[2])*.5;
  const y=Math.max(min[1],Math.min(min[1]+2.05/CABIN_METRES_PER_UNIT,max[1]-.35/CABIN_METRES_PER_UNIT));
  const light=createPointLight([0,0,0],0);light.name='cabin-interior-pointlight';light.diffuse=[1,.55,.15];light.specular=[1,.65,.25];light.range=5;
  // Keep this shadowless room fill from spilling onto the outside terrain/forest.
  light.includedOnlyMeshIds=cabinMeshes;addToScene(scene,light);
  let previous=-1;
  function update(){const m=root.worldMatrix;
    updateSceneLightPosition(light,[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]);
    const night=1-smoothstep(-.08,.04,lighting.profile.sunDirection[1]);
    if(Math.abs(night-previous)>1e-5){previous=night;updateSceneLight(light,{intensity:6*night});}
  }
  update();onBeforeRender(scene,update);return {light,update};
}
