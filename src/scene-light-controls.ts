import {setLightIntensity,setLightDiffuseColor,type LightBase} from '@babylonjs/lite';

type RGB=[number,number,number];
export type SceneLight=LightBase&{intensity:number;diffuse?:RGB;diffuseColor?:RGB;specular?:RGB;specularColor?:RGB;groundColor?:RGB;range?:number};
export interface LightAdjustment{enabled:boolean;strength:number;tint:RGB;range:number|null;offset?:RGB;shadows?:boolean}
export function defaultLightAdjustment(light:SceneLight):LightAdjustment{
  if(light.name==='outdoor-moon')return {enabled:true,strength:3,tint:[.000005077051900661759,.9913928435929399,.9573695761995268],range:null};
  if(light.name==='street-lamp-pointlight')return {enabled:true,strength:.7,tint:[1,1,1],range:null,offset:[-.5448575343705389,-.10259466672875117,0]};
  return light.name==='cabin-wall-lamp-pointlight'
    ?{enabled:true,strength:.3,tint:[0,1,.6730490732809419],range:9}
    :{enabled:light.name!=='outdoor-ambient',strength:1,tint:[1,1,1],range:null};
}
interface BaseLight{intensity:number;diffuse?:RGB;specular?:RGB;ground?:RGB;range?:number;position?:RGB}
const states=new WeakMap<SceneLight,{settings:LightAdjustment;base:BaseLight}>();
function copyBase<T extends Partial<BaseLight>>(base:T):T{
  const copy={...base};
  // Lite's diffuse setter writes into the existing RGB array. Never retain
  // that mutable array (or a controller's array) as the untinted baseline.
  for(const key of ['diffuse','specular','ground','position'] as const)if(base[key])copy[key]=[...base[key]] as RGB;
  return copy;
}
function state(light:SceneLight){
  let entry=states.get(light);
  if(!entry){entry={settings:defaultLightAdjustment(light),base:copyBase({intensity:light.intensity,
    diffuse:light.diffuse??light.diffuseColor,specular:light.specular??light.specularColor,ground:light.groundColor,range:light.range})};states.set(light,entry);}
  return entry;
}
export function lightAdjustment(light:SceneLight){return state(light).settings;}
export function readSavedLightAdjustment(light:SceneLight):LightAdjustment|null{
  try{const saved=JSON.parse(localStorage.getItem('installation-scene-lights')??'null'),settings=saved?.version===1?saved.lights?.[light.name]:null;
    return validLightAdjustment(settings)?settings:null;
  }catch{return null;}
}
export function saveLightAdjustment(light:SceneLight){
  const saved=JSON.parse(localStorage.getItem('installation-scene-lights')??'null');
  localStorage.setItem('installation-scene-lights',JSON.stringify({version:1,lights:{...(saved?.version===1?saved.lights:{}),[light.name]:lightAdjustment(light)}},null,2));
}
function apply(light:SceneLight){
  const {base,settings:s}=state(light),tint=(c:RGB)=>c.map((v,i)=>v*s.tint[i]) as RGB;
  setLightIntensity(light,s.enabled?base.intensity*s.strength:0);
  if(base.diffuse){const color=tint(base.diffuse);if(light.diffuse)setLightDiffuseColor(light as SceneLight&{diffuse:RGB},color);else light.diffuseColor=color;}
  if(base.specular){if(light.specular)light.specular=tint(base.specular);else light.specularColor=tint(base.specular);}
  if(base.ground)light.groundColor=tint(base.ground);
  if(base.range!==undefined)light.range=s.range??base.range;
  applyPosition(light);
}
function applyPosition(light:SceneLight){const {base,settings}=state(light);
  if(base.position){const offset=settings.offset??[0,0,0];light.position.set(base.position[0]+offset[0],base.position[1]+offset[1],base.position[2]+offset[2]);}
}
/** Store the model-driven world position independently from the editor offset. */
export function updateSceneLightPosition(light:SceneLight,position:RGB){state(light).base.position=[...position];applyPosition(light);}
/** Controllers supply untuned values, so multipliers never accumulate per frame. */
export function updateSceneLight(light:SceneLight,base:Partial<BaseLight>){Object.assign(state(light).base,copyBase(base));apply(light);}
export function adjustSceneLight(light:SceneLight,settings:LightAdjustment){
  const entry=state(light);
  if(!entry.base.position&&(light.lightType==='point'||light.lightType==='spot'))entry.base.position=[light.position.x,light.position.y,light.position.z];
  entry.settings={...settings,tint:[...settings.tint],...(settings.offset?{offset:[...settings.offset]}:{})};apply(light);
}
export function validLightAdjustment(value:unknown):value is LightAdjustment{
  if(!value||typeof value!=='object')return false;const s=value as LightAdjustment;
  return typeof s.enabled==='boolean'&&Number.isFinite(s.strength)&&s.strength>=0&&s.strength<=10&&
    Array.isArray(s.tint)&&s.tint.length===3&&s.tint.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
    (s.range===null||(Number.isFinite(s.range)&&s.range>=.1&&s.range<=100))&&
    (s.offset===undefined||(Array.isArray(s.offset)&&s.offset.length===3&&s.offset.every(v=>Number.isFinite(v)&&Math.abs(v)<=1000)))&&
    (s.shadows===undefined||typeof s.shadows==='boolean');
}
