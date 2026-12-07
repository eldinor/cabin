import {addToScene,createPointLight,createPbrMaterial,getMaterialSource,onBeforeRender,setPbrEmissive,
  type Mesh,type PbrMaterialProps,type SceneContext,type SceneNode} from '@babylonjs/lite';
import type {OutdoorLightingControl} from './outdoor-lighting';
import {updateSceneLight,updateSceneLightPosition} from './scene-light-controls';
import {smoothstep} from './terrain';

/** The authored luminous lens supplies the position, including its arm offset. */
export function addStreetLampLight(scene:SceneContext,root:SceneNode,lighting:OutdoorLightingControl){
  let lens:Mesh|undefined;
  function visit(node:SceneNode){if(node.name==='pCylinder14_light__0'&&'boundMin' in node)lens=node as Mesh;node.children.forEach(visit);}
  visit(root);
  if(!lens?.boundMin||!lens.boundMax)throw new Error('Street lamp lens not found');
  const emitter=lens,centre=emitter.boundMin!.map((v,i)=>(v+emitter.boundMax![i])*.5);
  // The source glass is BLEND at 7.4% opacity. Its tiny, double-sided surface
  // competes with the housing in the transparent pass at distance. A luminous
  // opaque diffuser uses normal depth/MSAA coverage instead of alpha sorting.
  const source=getMaterialSource(emitter.material) as PbrMaterialProps;
  const material=createPbrMaterial({...source,alphaBlend:false,alpha:1,baseColorFactor:[0,0,0,1],
    metallicFactor:0,roughnessFactor:1,enableSpecularAA:true});
  emitter.material=material;
  const light=createPointLight([0,0,0],0);
  light.name='street-lamp-pointlight';light.diffuse=[1,.85,.65];light.specular=[1,.9,.75];light.range=12;
  addToScene(scene,light);
  let previous=-1;
  function update(){const m=emitter.worldMatrix,r=root.worldMatrix,[x,y,z]=centre;
    const length=Math.hypot(r[4],r[5],r[6]),dx=-r[4]/length,dy=-r[5]/length,dz=-r[6]/length;
    // Sit just below the lens, clear of the metal housing.
    updateSceneLightPosition(light,[m[0]*x+m[4]*y+m[8]*z+m[12]+dx*.06,
      m[1]*x+m[5]*y+m[9]*z+m[13]+dy*.06,m[2]*x+m[6]*y+m[10]*z+m[14]+dz*.06]);
    const night=1-smoothstep(-.08,.04,lighting.profile.sunDirection[1]);
    if(Math.abs(night-previous)>1e-5){previous=night;updateSceneLight(light,{intensity:18*night});setPbrEmissive(material,[2*night,1.7*night,1.3*night]);}
  }
  update();onBeforeRender(scene,update);return {light,update};
}
