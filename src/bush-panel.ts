import {BUSH_DEFAULTS,BUSH_STORAGE,validBushes} from './bush-placement';
import {type addInstallationBushes} from './bushes';
import {type addInstallationGreenBushes} from './green-bushes';
import {GREEN_BUSH_DEFAULTS,GREEN_BUSH_STORAGE} from './green-bush-placement';

type BushPanelControl=Pick<Awaited<ReturnType<typeof addInstallationBushes>>,'settings'|'stats'|'update'>;
export function createBushPanel(lilacs:Awaited<ReturnType<typeof addInstallationBushes>>,pause:()=>void,signal:AbortSignal,green?:Awaited<ReturnType<typeof addInstallationGreenBushes>>){
  let control:BushPanelControl=lilacs,defaults=BUSH_DEFAULTS,storage=BUSH_STORAGE,greenSelected=false;
  const app=document.getElementById('app')!,button=document.createElement('button');button.id='bushes-toggle';button.className='explore-button';button.textContent='Bushes';button.setAttribute('aria-expanded','false');app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='bushes-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['density','Density multiplier',0,6,.25],['scale','Scale multiplier',.25,2,.05],['spacing','Minimum spacing (m)',1,6,.1],['seed','Placement seed',0,4294967295,1],['lodDistance','LOD switch (m)',2,50,1],['lodBand','LOD transition band (m)',0,12,1],['drawDistance','Draw distance (m)',3,100,1],
    ['thinningStart','Thinning starts (m)',0,80,1],['thinningEnd','Thinning ends (m)',1,100,1],['farDensity','Distant density',.2,1,.05]] as const;
  panel.innerHTML=`<div class="eyebrow"><span id="bushes-heading">LILAC BUSH TUNING</span><button id="bushes-close" aria-label="Close bushes panel">×</button></div>
    ${green?'<label class="bush-species">Plant type<select id="bushes-species" aria-label="Bush type"><option value="lilac">Lilacs</option><option value="green">Green bushes</option></select></label>':''}
    <label class="parallax-enabled"><input id="bushes-enabled" type="checkbox"> <span id="bushes-enabled-label">Show lilac bushes</span></label>
    <div class="grass-controls">${fields.map(([name,label,min,max,step])=>`<label>${label}<input id="bushes-${name}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description" id="bushes-description">Small lilacs and saplings form groups around the yard. Scale multiplies their prepared size. Changes apply live.</p>
    <p id="bushes-stats"></p><div class="model-actions"><button id="bushes-reset">Reset defaults</button><button id="bushes-save">Save settings</button></div>
    <div class="model-actions"><button id="bushes-copy">Copy JSON</button><button id="bushes-export">Export JSON</button></div><p id="bushes-status" role="status">Tune the forest around the yard.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(s:string)=>get('bushes-status').textContent=s;
  function stats(){const s=control.stats;get('bushes-stats').textContent=`${s.bushes} ${greenSelected?'green':'lilac'} bushes · no collision · 16 m chunks`;}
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
  get('bushes-reset').addEventListener('click',()=>{if(timer!==undefined)clearTimeout(timer);control.update({...defaults});refresh();status('Defaults restored · unsaved changes.');},{signal});
  const json=()=>JSON.stringify({version:1,bushes:control.settings},null,2);
  get('bushes-save').addEventListener('click',()=>{if(!commit())return;try{localStorage.setItem(storage,json());status('Bush settings saved.');}catch{status('Could not save in this browser.');}},{signal});
  get('bushes-copy').addEventListener('click',()=>{if(!commit())return;void(navigator.clipboard?.writeText(json())??Promise.reject()).then(()=>status('Bush JSON copied.')).catch(()=>status('Use Export JSON to save bush settings.'));},{signal});
  get('bushes-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`${storage}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Bush settings exported.');},{signal});
  if(green)get<HTMLSelectElement>('bushes-species').addEventListener('change',()=>{
    if(timer!==undefined){clearTimeout(timer);timer=undefined;commit();}
    greenSelected=get<HTMLSelectElement>('bushes-species').value==='green';control=greenSelected?green:lilacs;defaults=greenSelected?GREEN_BUSH_DEFAULTS:BUSH_DEFAULTS;storage=greenSelected?GREEN_BUSH_STORAGE:BUSH_STORAGE;
    get('bushes-heading').textContent=greenSelected?'GREEN BUSH TUNING':'LILAC BUSH TUNING';get('bushes-enabled-label').textContent=greenSelected?'Show green bushes':'Show lilac bushes';
    get('bushes-description').textContent=greenSelected?'Four green bush shapes in forest groups. Near mesh, simplified mesh, then distant billboard. Changes apply live.':'Small lilacs and saplings form groups around the yard. Scale multiplies their prepared size. Changes apply live.';
    refresh();status('Tune the selected bush type.');
  },{signal});
  signal.addEventListener('abort',()=>{if(timer!==undefined)clearTimeout(timer);button.remove();panel.remove();},{once:true});refresh();
}
