import {getMaterialSource,isPbrMaterial,markMaterialUboDirty,onBeforeRender,onSceneDispose,setFog,
  setShadowGeneratorEnabled,type DirectionalLight,type HemisphericLight,type Mesh,
  type PbrMaterialProps,type SceneContext,type ShadowGenerator} from '@babylonjs/lite';
import {advanceLightingHour,LIGHTING_DEFAULTS,LIGHTING_STORAGE,lightingProfile,validLighting,restoreLighting,type LightingSettings} from './lighting-settings';
import {updateCloudSky} from './sky';
import {type SharedSky} from './shared-sky';
import {updateSceneLight,lightAdjustment,adjustSceneLight,readSavedLightAdjustment,saveLightAdjustment} from './scene-light-controls';

export function readLightingSettings(){
  try{const saved=restoreLighting(JSON.parse(localStorage.getItem(LIGHTING_STORAGE)??'null'));if(saved)return saved;}catch{/* Defaults. */}
  return {...LIGHTING_DEFAULTS};
}
export function createOutdoorLighting(scene:SceneContext,sun:DirectionalLight,ambient:HemisphericLight,sky:Mesh,
  shadows:ShadowGenerator,environment:SharedSky,initial:LightingSettings,moon?:{light:DirectionalLight;shadows:ShadowGenerator}){
  let settings={...initial},profile=lightingProfile(settings),disposed=false,busy=false,error='',envTimer:ReturnType<typeof setTimeout>|undefined;
  let pendingEnvironment:ReturnType<typeof lightingProfile>|undefined,clockElapsed=0,envElapsed=0,meshCount=-1;
  const materials=new Map<PbrMaterialProps,number>();
  const lightDirection={x:-profile.sunDirection[0],y:-profile.sunDirection[1],z:-profile.sunDirection[2]};
  let contacts:{intensity:number}|undefined,contactStrength=.2;
  if(moon){const saved=readSavedLightAdjustment(moon.light);if(saved)adjustSceneLight(moon.light,saved);}
  async function refreshEnvironment(){
    envTimer=undefined;if(disposed||busy||!pendingEnvironment)return;
    const options=pendingEnvironment;pendingEnvironment=undefined;busy=true;
    try{await environment.update(options);error='';}catch(e){if(!disposed)error=String(e);}
    finally{busy=false;if(pendingEnvironment&&!disposed)envTimer=setTimeout(()=>void refreshEnvironment(),200);}
  }
  function queueEnvironment(){pendingEnvironment=lightingProfile(settings);if(envTimer===undefined)envTimer=setTimeout(()=>void refreshEnvironment(),350);}
  function apply(){
    profile=lightingProfile(settings);const p=profile;
    Object.assign(lightDirection,{x:-p.sunDirection[0],y:-p.sunDirection[1],z:-p.sunDirection[2]});
    sun.direction.set(lightDirection.x,lightDirection.y,lightDirection.z);
    updateSceneLight(sun,{diffuse:p.sunColor,specular:p.sunColor,intensity:p.sunIntensity});
    if(moon){moon.light.direction.set(-p.moonDirection[0],-p.moonDirection[1],-p.moonDirection[2]);
      updateSceneLight(moon.light,{diffuse:p.moonColor,specular:p.moonColor,intensity:p.moonIntensity});
      setShadowGeneratorEnabled(moon.shadows,moon.light.intensity>.0001&&lightAdjustment(moon.light).shadows!==false);
    }
    ambient.direction.set(p.sunDirection[0]*.12,1,p.sunDirection[2]*.12);
    updateSceneLight(ambient,{diffuse:p.ambientColor,specular:p.ambientColor,ground:p.groundColor,intensity:p.ambientIntensity*(.65+.35*(1-p.day))});
    setShadowGeneratorEnabled(shadows,sun.intensity>.001&&lightAdjustment(sun).shadows!==false);
    // Aerial shading replaces built-in fog; keep it off to avoid applying haze twice.
    setFog(scene,{mode:0,density:p.fogDensity,start:settings.fogStart,end:160,color:p.horizon});
    // Exposure/contrast belong to the final HDR display transform, never assets.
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
      if(clockElapsed>=.1){clockElapsed=0;apply();}if(envElapsed>=1){envElapsed=0;queueEnvironment();}}
    if(meshCount!==scene.meshes.length)apply();
    setShadowGeneratorEnabled(shadows,sun.intensity>.001&&lightAdjustment(sun).shadows!==false);
    if(moon)setShadowGeneratorEnabled(moon.shadows,moon.light.intensity>.0001&&lightAdjustment(moon.light).shadows!==false);
  });
  onSceneDispose(scene,()=>{disposed=true;if(envTimer!==undefined)clearTimeout(envTimer);pendingEnvironment=undefined;materials.clear();});
  return {lightDirection,apply,get settings(){return settings;},get profile(){return profile;},get environmentStatus(){return error||((busy||pendingEnvironment)?'Updating environment light':'Environment light ready');},
    get moonShadowsEnabled(){return !!moon&&lightAdjustment(moon.light).shadows!==false;},
    setMoonShadowsEnabled(enabled:boolean){if(moon){adjustSceneLight(moon.light,{...lightAdjustment(moon.light),shadows:enabled});
      setShadowGeneratorEnabled(moon.shadows,enabled&&moon.light.intensity>.0001);}},
    saveMoonSettings(){if(moon)saveLightAdjustment(moon.light);},
    bindContacts(value:{intensity:number}){contacts=value;apply();},
    get sky(){return environment;},
    get contactStrength(){return contactStrength;},
    setContactStrength(value:number){contactStrength=value;if(contacts)contacts.intensity=value*profile.day;},
    update(next:LightingSettings){if(!validLighting(next))throw new Error('Invalid lighting settings');settings={...next};apply();queueEnvironment();}};
}
export type OutdoorLightingControl=ReturnType<typeof createOutdoorLighting>;
