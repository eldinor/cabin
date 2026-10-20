import {getMaterialSource,isPbrMaterial,markMaterialUboDirty,onBeforeRender,onSceneDispose,setFog,setLightDiffuseColor,setLightIntensity,
  setSceneImageProcessing,setShadowGeneratorEnabled,updateProceduralSkyEnvironment,type DirectionalLight,type HemisphericLight,type Mesh,
  type PbrMaterialProps,type ProceduralSkyEnvironment,type ProceduralSkyEnvironmentOptions,type SceneContext,type ShadowGenerator} from '@babylonjs/lite';
import {advanceLightingHour,LIGHTING_DEFAULTS,LIGHTING_STORAGE,lightingProfile,validLighting,type LightingSettings} from './lighting-settings';
import {updateCloudSky} from './sky';

export function readLightingSettings(){
  try{const saved=JSON.parse(localStorage.getItem(LIGHTING_STORAGE)??'null');if(saved?.version===1&&validLighting(saved.lighting))return {...saved.lighting} as LightingSettings;}catch{/* Defaults. */}
  return {...LIGHTING_DEFAULTS};
}
export function skyEnvironmentOptions(s:LightingSettings):ProceduralSkyEnvironmentOptions{
  const p=lightingProfile(s);return {sunDirection:p.sunDirection,luminance:.9,turbidity:3+s.haze*7+s.cloudCover*2,
    rayleigh:1.4,mieCoefficient:.006+s.haze*.007,mieDirectionalG:.75};
}

export function createOutdoorLighting(scene:SceneContext,sun:DirectionalLight,ambient:HemisphericLight,sky:Mesh,
  shadows:ShadowGenerator,environment:ProceduralSkyEnvironment,initial:LightingSettings){
  let settings={...initial},profile=lightingProfile(settings),disposed=false,busy=false,error='',envTimer:ReturnType<typeof setTimeout>|undefined;
  let pendingEnvironment:ProceduralSkyEnvironmentOptions|undefined,clockElapsed=0,envElapsed=0,meshCount=-1;
  const materials=new Map<PbrMaterialProps,number>();
  const lightDirection={x:-profile.sunDirection[0],y:-profile.sunDirection[1],z:-profile.sunDirection[2]};
  let contacts:{intensity:number}|undefined,contactStrength=.2;
  async function refreshEnvironment(){
    envTimer=undefined;if(disposed||busy||!pendingEnvironment)return;
    const options=pendingEnvironment;pendingEnvironment=undefined;busy=true;
    try{await updateProceduralSkyEnvironment(environment,options);error='';}catch(e){if(!disposed)error=String(e);}
    finally{busy=false;if(pendingEnvironment&&!disposed)envTimer=setTimeout(()=>void refreshEnvironment(),200);}
  }
  function queueEnvironment(){pendingEnvironment=skyEnvironmentOptions(settings);if(envTimer!==undefined)clearTimeout(envTimer);
    envTimer=setTimeout(()=>void refreshEnvironment(),350);}
  function apply(){
    profile=lightingProfile(settings);const p=profile;
    Object.assign(lightDirection,{x:-p.sunDirection[0],y:-p.sunDirection[1],z:-p.sunDirection[2]});
    sun.direction.set(lightDirection.x,lightDirection.y,lightDirection.z);
    setLightDiffuseColor(sun,p.sunColor);sun.specular=[...p.sunColor];setLightIntensity(sun,p.sunIntensity);
    ambient.diffuseColor=[...p.ambientColor];ambient.specularColor=[...p.ambientColor];ambient.groundColor=[.23,.24,.19];
    ambient.direction.set(p.sunDirection[0]*.12,1,p.sunDirection[2]*.12);setLightIntensity(ambient,p.ambientIntensity);
    setShadowGeneratorEnabled(shadows,p.sunIntensity>.001);
    setFog(scene,{mode:2,density:p.fogDensity,start:35,end:160,color:p.horizon});
    void setSceneImageProcessing(scene,{exposure:p.exposure,contrast:settings.contrast});
    Object.assign(scene.clearColor,{r:p.horizon[0],g:p.horizon[1],b:p.horizon[2]});updateCloudSky(sky,p);
    if(meshCount!==scene.meshes.length){meshCount=scene.meshes.length;for(const mesh of scene.meshes){if(!mesh.material)continue;const material=getMaterialSource(mesh.material);
      if(isPbrMaterial(material)&&!materials.has(material))materials.set(material,material.environmentIntensity??1);}}
    for(const [material,base] of materials){const intensity=base*p.environmentIntensity;
      if(material.environmentIntensity!==intensity){material.environmentIntensity=intensity;markMaterialUboDirty(material);}}
    if(contacts)contacts.intensity=contactStrength*p.day;
  }
  apply();
  onBeforeRender(scene,delta=>{
    const dt=Math.min(delta/1000,.1);clockElapsed+=dt;envElapsed+=dt;
    if(settings.autoCycle){settings.hour=advanceLightingHour(settings.hour,dt,settings.cycleMinutes);
      if(clockElapsed>=.1){clockElapsed=0;apply();}if(envElapsed>=5){envElapsed=0;queueEnvironment();}}
    if(meshCount!==scene.meshes.length)apply();
  });
  onSceneDispose(scene,()=>{disposed=true;if(envTimer!==undefined)clearTimeout(envTimer);pendingEnvironment=undefined;materials.clear();});
  return {lightDirection,apply,get settings(){return settings;},get profile(){return profile;},get environmentStatus(){return error||((busy||pendingEnvironment)?'Updating environment light':'Environment light ready');},
    bindContacts(value:{intensity:number}){contacts=value;apply();},
    get contactStrength(){return contactStrength;},
    setContactStrength(value:number){contactStrength=value;if(contacts)contacts.intensity=value*profile.day;},
    update(next:LightingSettings){if(!validLighting(next))throw new Error('Invalid lighting settings');settings={...next};apply();queueEnvironment();}};
}
export type OutdoorLightingControl=ReturnType<typeof createOutdoorLighting>;
