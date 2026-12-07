import {addToScene,createPointLight,getMaterialSource,isPbrMaterial,onBeforeRender,setPbrEmissive,
  type Mesh,type PbrMaterialProps,type SceneContext,type SceneNode} from '@babylonjs/lite';
import type {OutdoorLightingControl} from './outdoor-lighting';
import {smoothstep} from './terrain';
import {updateSceneLight,updateSceneLightPosition} from './scene-light-controls';

/** Warm entrance light, following the placed lamp and the shared solar clock. */
export function addWallLamp(scene:SceneContext,root:SceneNode,lighting:OutdoorLightingControl){
  let lens:Mesh|undefined;
  const emissive=new Set<PbrMaterialProps>();
  function visit(node:SceneNode){
    if('material' in node){const mesh=node as Mesh,material=getMaterialSource(mesh.material);
      // The supplied GLB assigns blinn2SG to its luminous glass tube.
      if(isPbrMaterial(material)&&material.name==='blinn2SG'){
        lens=mesh;emissive.add(material);
      }
    }
    node.children.forEach(visit);
  }visit(root);
  const light=createPointLight([0,0,0],0);
  light.name='cabin-wall-lamp-pointlight';light.diffuse=[1,.72,.43];light.specular=[1,.8,.58];light.range=9;
  addToScene(scene,light);
  // Automatic until the player uses the switch; manual state lasts this session.
  let manual:boolean|null=null,previous=-1;
  function update(){
    const m=root.worldMatrix;
    const frontLength=Math.hypot(m[8],m[9],m[10]);
    const lm=lens?.worldMatrix??m;
    const centre=lens?.boundMin&&lens.boundMax?lens.boundMin.map((v,i)=>(v+lens!.boundMax![i])*.5):[0,.15,0];
    const [x,y,z]=centre;
    // Start outside the shade, rather than illuminating from inside the casing.
    updateSceneLightPosition(light,[lm[0]*x+lm[4]*y+lm[8]*z+lm[12]+m[8]/frontLength*.12,
      lm[1]*x+lm[5]*y+lm[9]*z+lm[13]+m[9]/frontLength*.12,
      lm[2]*x+lm[6]*y+lm[10]*z+lm[14]+m[10]/frontLength*.12]);
    const level=manual===null?1-smoothstep(-.08,.04,lighting.profile.sunDirection[1]):Number(manual);
    if(Math.abs(level-previous)>1e-5){
      previous=level;updateSceneLight(light,{intensity:12*level});
      for(const material of emissive)setPbrEmissive(material,[1.5*level,1.08*level,.645*level]);
    }
  }
  update();onBeforeRender(scene,update);
  return {light,update,toggle(){manual=!(previous>.001);update();},get on(){return previous>.001;}};
}
