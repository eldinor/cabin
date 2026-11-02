import {LIGHTING_DEFAULTS,LIGHTING_STORAGE,lightingJSON,validLighting,withLightingWeather,type LightingSettings} from './lighting-settings';
import {type OutdoorLightingControl} from './outdoor-lighting';

export function createLightingPanel(control:OutdoorLightingControl,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,button=document.createElement('button');
  button.id='lighting-toggle';button.className='explore-button';button.textContent='Lighting';button.setAttribute('aria-expanded','false');
  app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='lighting-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['hour','Time of day (hours)',0,24,.1],['cycleMinutes','Full day duration (min)',1,120,1],
    ['cloudCover','Cloud cover',0,1,.05],['haze','Atmospheric haze',0,1,.05],['sunStrength','Sun strength',0,3,.1],
    ['ambientStrength','Ambient strength',0,3,.1],['environmentStrength','Environment strength',0,3,.1],
    ['exposure','Exposure',.25,3,.05],['contrast','Contrast',.8,1.2,.01],['fogDensity','Fog density',0,.02,.0005],
    ['fogStart','Fog start (m)',0,100,1],['fogHeightFalloff','Fog height falloff (1/m)',0,.3,.005],['aerialStrength','Aerial strength',0,3,.05],
    ['sunElevation','Noon elevation (degrees)',20,80,1],['northRotation','Sun path rotation (degrees)',0,360,5]] as const;
  panel.innerHTML=`<div class="eyebrow"><span>OUTDOOR LIGHTING</span><button id="lighting-close" aria-label="Close lighting panel">Close</button></div>
    <p id="lighting-time"></p><div class="lighting-presets">${[['dawn','Dawn'],['day','Day'],['dusk','Dusk'],['night','Night']].map(([id,label])=>`<button id="lighting-${id}">${label}</button>`).join('')}</div>
    <div class="model-actions"><button id="lighting-sunny">Sunny</button><button id="lighting-overcast">Overcast</button></div>
    <label class="parallax-enabled"><input id="lighting-autoCycle" type="checkbox"> Run day/night cycle</label>
    <label class="parallax-enabled"><input id="lighting-moon-shadows" type="checkbox" aria-label="Moon shadows"> Enable moon shadows</label>
    <div class="grass-controls">${fields.map(([key,label,min,max,step])=>`<label>${label}<input id="lighting-${key}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description">Sky, sunlight, shadows, ambient light and fog follow the same clock. Changes apply live.</p>
    <p id="lighting-environment"></p>
    <div class="model-actions"><button id="lighting-reset">Reset defaults</button><button id="lighting-save">Save settings</button></div>
    <div class="model-actions"><button id="lighting-copy">Copy JSON</button><button id="lighting-export">Export JSON</button></div>
    <p id="lighting-status" role="status">Sunny daylight with directional shadows. Weather presets preserve the clock and exposure.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(text:string)=>get('lighting-status').textContent=text;
  function clock(){const total=Math.floor(control.settings.hour%24*60),elevation=Math.asin(control.profile.sunDirection[1])*180/Math.PI;
    get<HTMLInputElement>('lighting-moon-shadows').checked=control.moonShadowsEnabled;
    get('lighting-environment').textContent=control.environmentStatus;
    get('lighting-time').textContent=`${String(Math.floor(total/60)).padStart(2,'0')}:${String(total%60).padStart(2,'0')} | Sun ${elevation.toFixed(0)} degrees`;
    if(control.settings.autoCycle&&document.activeElement!==get('lighting-hour'))get<HTMLInputElement>('lighting-hour').value=control.settings.hour.toFixed(2);
  }
  function refresh(){get<HTMLInputElement>('lighting-autoCycle').checked=control.settings.autoCycle;for(const [key] of fields)get<HTMLInputElement>(`lighting-${key}`).value=String(control.settings[key]);clock();}
  function commit(event?:Event){if((event?.target as HTMLElement|undefined)?.id==='lighting-moon-shadows'){
      control.setMoonShadowsEnabled(get<HTMLInputElement>('lighting-moon-shadows').checked);status('Moon shadows updated. Save to keep this setting.');return true;}
    const next:LightingSettings={...control.settings,autoCycle:get<HTMLInputElement>('lighting-autoCycle').checked};
    for(const [key] of fields)next[key]=get<HTMLInputElement>(`lighting-${key}`).valueAsNumber;
    if(!validLighting(next)){status('Check the lighting parameter ranges.');return false;}control.update(next);clock();status('Lighting updated. Save to keep these settings.');return true;
  }
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('lighting-tuning');}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();for(const id of ['grass-close','trees-close','bushes-close','wind-close','parallax-close'])document.getElementById(id)?.click();
    refresh();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('lighting-tuning');},{signal});
  get('lighting-close').addEventListener('click',close,{signal});
  for(const id of ['grass-toggle','trees-toggle','bushes-toggle','wind-toggle','models-toggle','parallax-toggle','enter'])document.getElementById(id)?.addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});panel.addEventListener('input',commit,{signal});
  for(const [id,hour] of [['dawn',6.5],['day',12],['dusk',18],['night',0]] as const)get(`lighting-${id}`).addEventListener('click',()=>{control.update({...control.settings,hour,autoCycle:false});refresh();status(`${id[0].toUpperCase()+id.slice(1)} lighting applied.`);},{signal});
  for(const weather of ['sunny','overcast'] as const)get(`lighting-${weather}`).addEventListener('click',()=>{
    control.update(withLightingWeather(control.settings,weather));refresh();status(`${weather==='sunny'?'Sunny':'Overcast'} weather applied. Time and exposure preserved.`);
  },{signal});
  get('lighting-reset').addEventListener('click',()=>{control.setMoonShadowsEnabled(true);control.update({...LIGHTING_DEFAULTS});refresh();status('Noon defaults restored.');},{signal});
  get('lighting-save').addEventListener('click',()=>{if(commit())try{localStorage.setItem(LIGHTING_STORAGE,lightingJSON(control.settings));control.saveMoonSettings();status('Lighting settings saved.');}catch{status('Browser storage is unavailable.');}},{signal});
  get('lighting-copy').addEventListener('click',()=>{if(commit())void(navigator.clipboard?.writeText(lightingJSON(control.settings))??Promise.reject()).then(()=>status('Lighting JSON copied.')).catch(()=>status('Use Export JSON to save the settings.'));},{signal});
  get('lighting-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([lightingJSON(control.settings)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='lighting-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},{signal});
  const timer=setInterval(()=>{if(!panel.hidden)clock();},500);
  signal.addEventListener('abort',()=>{clearInterval(timer);button.remove();panel.remove();},{once:true});refresh();
}
