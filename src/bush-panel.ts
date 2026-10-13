import {BUSH_DEFAULTS,BUSH_STORAGE,validBushes} from './bush-placement';
import {type addInstallationBushes} from './bushes';

export function createBushPanel(control:Awaited<ReturnType<typeof addInstallationBushes>>,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,button=document.createElement('button');button.id='bushes-toggle';button.className='explore-button';button.textContent='Bushes';button.setAttribute('aria-expanded','false');app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='bushes-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['density','Density multiplier',0,6,.25],['scale','Scale multiplier',.25,2,.05],['spacing','Minimum spacing (m)',1,6,.1],['seed','Placement seed',0,4294967295,1],['lodDistance','LOD switch (m)',2,50,1],['lodBand','LOD transition band (m)',0,12,1],['drawDistance','Draw distance (m)',3,100,1]] as const;
  panel.innerHTML=`<div class="eyebrow"><span>LILAC BUSH TUNING</span><button id="bushes-close" aria-label="Close bushes panel">×</button></div>
    <label class="parallax-enabled"><input id="bushes-enabled" type="checkbox"> Show lilac bushes</label>
    <div class="grass-controls">${fields.map(([name,label,min,max,step])=>`<label>${label}<input id="bushes-${name}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description">Small lilacs and saplings form groups around the yard. Scale multiplies their prepared size. Changes apply live.</p>
    <p id="bushes-stats"></p><div class="model-actions"><button id="bushes-reset">Reset defaults</button><button id="bushes-save">Save settings</button></div>
    <div class="model-actions"><button id="bushes-copy">Copy JSON</button><button id="bushes-export">Export JSON</button></div><p id="bushes-status" role="status">Tune the forest around the yard.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(s:string)=>get('bushes-status').textContent=s;
  function stats(){const s=control.stats;get('bushes-stats').textContent=`${s.bushes} lilac bushes · no collision · 16 m chunks`;}
  function refresh(){get<HTMLInputElement>('bushes-enabled').checked=control.settings.enabled;for(const [name]of fields)get<HTMLInputElement>(`bushes-${name}`).value=String(Number((control.settings[name]*1).toFixed(4)));stats();}
  let timer:ReturnType<typeof setTimeout>|undefined;
  function commit(){if(timer!==undefined){clearTimeout(timer);timer=undefined;}const next={...control.settings,enabled:get<HTMLInputElement>('bushes-enabled').checked};
    for(const [name]of fields)next[name]=get<HTMLInputElement>(`bushes-${name}`).valueAsNumber/1;
    if(!validBushes(next)){status('Check ranges, scale limits and LOD/draw distances.');return false;}control.update(next);stats();status('Live preview updated · unsaved changes.');return true;}
  const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('bushes-tuning');};
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();document.getElementById('grass-close')?.click();document.getElementById('trees-close')?.click();document.getElementById('parallax-close')?.click();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('bushes-tuning');},{signal});
  get('bushes-close').addEventListener('click',close,{signal});for(const id of ['grass-toggle','trees-toggle','models-toggle','parallax-toggle','enter'])document.getElementById(id)?.addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});get('bushes-enabled').addEventListener('change',commit,{signal});
  for(const [name]of fields)get(`bushes-${name}`).addEventListener('input',()=>{if(timer!==undefined)clearTimeout(timer);timer=setTimeout(commit,180);},{signal});
  get('bushes-reset').addEventListener('click',()=>{if(timer!==undefined)clearTimeout(timer);control.update({...BUSH_DEFAULTS});refresh();status('Defaults restored · unsaved changes.');},{signal});
  const json=()=>JSON.stringify({version:1,bushes:control.settings},null,2);
  get('bushes-save').addEventListener('click',()=>{if(!commit())return;try{localStorage.setItem(BUSH_STORAGE,json());status('Bush settings saved.');}catch{status('Could not save in this browser.');}},{signal});
  get('bushes-copy').addEventListener('click',()=>{if(!commit())return;void(navigator.clipboard?.writeText(json())??Promise.reject()).then(()=>status('Bush JSON copied.')).catch(()=>status('Use Export JSON to save bush settings.'));},{signal});
  get('bushes-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`${BUSH_STORAGE}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Bush settings exported.');},{signal});
  signal.addEventListener('abort',()=>{if(timer!==undefined)clearTimeout(timer);button.remove();panel.remove();},{once:true});refresh();
}
