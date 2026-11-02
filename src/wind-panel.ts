import {WIND_DEFAULTS,WIND_STORAGE,validWind,windJSON,type WindSettings} from './wind-settings';
import {type WindControl} from './wind';

export function createWindPanel(control:WindControl,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,button=document.createElement('button');
  button.id='wind-toggle';button.className='explore-button';button.textContent='Wind';button.setAttribute('aria-expanded','false');
  app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='wind-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['speed','Speed (m/s)',0,20,.1],['direction','Toward bearing (degrees)',0,360,5],
    ['gustStrength','Gust addition (m/s)',0,10,.1],['gustInterval','Gust interval (s)',1,60,1],['gustSize','Gust size (m)',2,100,1],
    ['turbulence','Turbulence',0,1,.05],['seed','Wind seed',0,4294967295,1],
    ['grass','Grass response',0,2,.1],['clover','Clover response',0,2,.1],['flowers','Flower response',0,2,.1],
    ['bushes','Bush response',0,2,.1],['trees','Tree response',0,2,.1]] as const;
  panel.innerHTML=`<div class="eyebrow"><span>SHARED WIND</span><button id="wind-close" aria-label="Close wind panel">Close</button></div>
    <label class="parallax-enabled"><input id="wind-enabled" type="checkbox"> Enable wind</label>
    <div class="grass-controls">${fields.map(([key,label,min,max,step])=>`<label>${label}<input id="wind-${key}" type="number" aria-label="${label}" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description">Direction travels toward: 0 north, 90 east. Grass and clover wind fades between 5 and 15 m; tree sway fades between 20 and 50 m. Distant tree billboards stay still. Bush wind stays active. No leaf flutter. Changes blend smoothly.</p>
    <div class="model-actions"><button id="wind-reset">Reset defaults</button><button id="wind-save">Save settings</button></div>
    <div class="model-actions"><button id="wind-copy">Copy JSON</button><button id="wind-export">Export JSON</button></div>
    <p id="wind-status" role="status">Plants share one wind field. Water response will follow later.</p>`;
  app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(text:string)=>get('wind-status').textContent=text;
  function refresh(){get<HTMLInputElement>('wind-enabled').checked=control.settings.enabled;for(const [key] of fields)get<HTMLInputElement>(`wind-${key}`).value=String(control.settings[key]);}
  function commit(){const next:WindSettings={...control.settings,enabled:get<HTMLInputElement>('wind-enabled').checked};
    for(const [key] of fields)next[key]=get<HTMLInputElement>(`wind-${key}`).valueAsNumber;
    if(!validWind(next)){status('Check the wind parameter ranges.');return false;}
    control.update(next);status('Live wind updated. Save to keep these settings.');return true;
  }
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('wind-tuning');}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();for(const id of ['grass-close','trees-close','bushes-close','parallax-close'])document.getElementById(id)?.click();
    refresh();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('wind-tuning');},{signal});
  get('wind-close').addEventListener('click',close,{signal});
  for(const id of ['grass-toggle','trees-toggle','bushes-toggle','models-toggle','parallax-toggle','enter'])document.getElementById(id)?.addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});panel.addEventListener('input',commit,{signal});
  get('wind-reset').addEventListener('click',()=>{control.update({...WIND_DEFAULTS});refresh();status('Defaults restored.');},{signal});
  get('wind-save').addEventListener('click',()=>{if(commit())try{localStorage.setItem(WIND_STORAGE,windJSON(control.settings));status('Wind settings saved.');}catch{status('Browser storage is unavailable.');}},{signal});
  get('wind-copy').addEventListener('click',()=>{if(commit())void(navigator.clipboard?.writeText(windJSON(control.settings))??Promise.reject()).then(()=>status('Wind JSON copied.')).catch(()=>status('Use Export JSON to save the settings.'));},{signal});
  get('wind-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([windJSON(control.settings)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download='wind-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},{signal});
  signal.addEventListener('abort',()=>{button.remove();panel.remove();},{once:true});refresh();
}
