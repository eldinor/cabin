import {TREE_DEFAULTS,TREE_STORAGE,TREE_PRESET,validTrees} from './tree-placement';
import {type addInstallationTrees} from './trees';

export function createTreePanel(control:Awaited<ReturnType<typeof addInstallationTrees>>,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,button=document.createElement('button');button.id='trees-toggle';button.className='explore-button';button.textContent='Trees';button.setAttribute('aria-expanded','false');app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='trees-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['density','Trees per 100 m²',0,12,.5],['spacing','Minimum spacing · m',2,12,.5],['scaleMin','Minimum scale',.5,2,.05],['scaleMax','Maximum scale',.5,2,.05],
    ['large','Large tree weight',0,100,1],['medium','Medium tree weight',0,100,1],['small','Small tree weight',0,100,1],['seed','Placement seed',0,4294967295,1],
    ['lodDistance','LOD switch · m',5,80,1],['lodBand','LOD transition band · m',0,20,1],['drawDistance','Draw distance · m',10,180,1]] as const;
  panel.innerHTML=`<div class="eyebrow"><span>FIR TREE TUNING</span><button id="trees-close" aria-label="Close trees panel">×</button></div>
    <label class="parallax-enabled"><input id="trees-enabled" type="checkbox"> Show fir trees</label>
    <div class="grass-controls">${fields.map(([name,label,min,max,step])=>`<label>${label}<input id="trees-${name}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description">Density follows the forest biome. Size weights are relative. Changes apply live, including trunk collisions.</p>
    <p id="trees-stats"></p><div class="model-actions"><button id="trees-reset">Reset defaults</button><button id="trees-save">Save settings</button></div>
    <div class="model-actions"><button id="trees-copy">Copy JSON</button><button id="trees-export">Export JSON</button></div><p id="trees-status" role="status">Tune the forest around the yard.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(s:string)=>get('trees-status').textContent=s;
  function stats(){const s=control.stats;get('trees-stats').textContent=`${s.trees} fir trees · ${s.colliders} trunk colliders · 16 m chunks`;}
  function refresh(){get<HTMLInputElement>('trees-enabled').checked=control.settings.enabled;for(const [name]of fields)get<HTMLInputElement>(`trees-${name}`).value=String(Number((control.settings[name]*(name==='density'?100:1)).toFixed(4)));stats();}
  let timer:ReturnType<typeof setTimeout>|undefined;
  function commit(){if(timer!==undefined){clearTimeout(timer);timer=undefined;}const next={...control.settings,enabled:get<HTMLInputElement>('trees-enabled').checked};
    for(const [name]of fields)next[name]=get<HTMLInputElement>(`trees-${name}`).valueAsNumber/(name==='density'?100:1);
    if(!validTrees(next)){status('Check ranges, scale limits, size weights and LOD/draw distances.');return false;}control.update(next);stats();status('Live preview updated · unsaved changes.');return true;}
  const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('trees-tuning');};
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();document.getElementById('grass-close')?.click();document.getElementById('parallax-close')?.click();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('trees-tuning');},{signal});
  get('trees-close').addEventListener('click',close,{signal});for(const id of ['grass-toggle','models-toggle','parallax-toggle','enter'])document.getElementById(id)?.addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});get('trees-enabled').addEventListener('change',commit,{signal});
  for(const [name]of fields)get(`trees-${name}`).addEventListener('input',()=>{if(timer!==undefined)clearTimeout(timer);timer=setTimeout(commit,180);},{signal});
  get('trees-reset').addEventListener('click',()=>{if(timer!==undefined)clearTimeout(timer);control.update({...TREE_DEFAULTS});refresh();status('Defaults restored · unsaved changes.');},{signal});
  const json=()=>JSON.stringify({version:1,trees:control.settings},null,2);
  get('trees-save').addEventListener('click',()=>{if(!commit())return;try{localStorage.setItem(TREE_STORAGE,json());localStorage.setItem(`${TREE_STORAGE}-preset`,TREE_PRESET);status('Tree settings saved.');}catch{status('Could not save in this browser.');}},{signal});
  get('trees-copy').addEventListener('click',()=>{if(!commit())return;void(navigator.clipboard?.writeText(json())??Promise.reject()).then(()=>status('Tree JSON copied.')).catch(()=>status('Use Export JSON to save tree settings.'));},{signal});
  get('trees-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`${TREE_STORAGE}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Tree settings exported.');},{signal});
  signal.addEventListener('abort',()=>{if(timer!==undefined)clearTimeout(timer);button.remove();panel.remove();},{once:true});refresh();
}
