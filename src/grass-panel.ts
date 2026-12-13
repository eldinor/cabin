import {GRASS_MAX_DENSITY,validGrass,vegetationJSON} from './vegetation-settings';
import {type addInstallationGrass} from './grass';

type GrassControl=Awaited<ReturnType<typeof addInstallationGrass>>;
export function createGrassPanel(control:GrassControl,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,top=app.querySelector('.topbar')!;
  const button=document.createElement('button');button.id='grass-toggle';button.className='explore-button';button.textContent='Grass';button.setAttribute('aria-expanded','false');
  top.insertBefore(button,document.getElementById('parallax-toggle')??document.getElementById('enter'));
  const panel=document.createElement('aside');panel.id='grass-panel';panel.className='grass-panel panel';panel.hidden=true;
  const fields=[['density',control.pgGrass?'Density · PG clusters/m²':'Density · tufts/m²',0,GRASS_MAX_DENSITY,.5],['forestDensity','Forest density · %',0,100,1],
    ['scaleMin','Minimum scale',.1,3,.05],['scaleMax','Maximum scale',.1,3,.05],
    ['fresh',control.pgGrass?'Grass A weight':'Fresh weight',0,100,1],['aged',control.pgGrass?'Grass B weight':'Aged weight',0,100,1],['dry',control.pgGrass?'Dry B weight':'Dry weight',0,100,1],['tall',control.pgGrass?'Grass C weight':'Tall weight',0,100,1],
    ['jitter','Position variation · %',0,100,1],['patchiness','Patchiness · %',0,100,1],['colorVariation','Color variation · %',0,50,1],['seed','Placement seed',0,4294967295,1],
    ['lodDistance','LOD switch · m',1,100,1],['lodBand','LOD transition band · m',0,20,1],['drawDistance','Draw distance · m',2,150,1],
    ['flowerDensity','Flower density · plants/m²',0,3,.05],['flowerScale','Flower scale',.1,3,.05],
    ['cloverDensity','Clover density · patches/m²',0,5,.1],['cloverScale','Clover scale',.1,3,.05],
    ['thinningStart','Thinning starts · m',0,100,1],['thinningEnd','Thinning ends · m',1,150,1],['farDensity','Distant density · %',5,100,1]] as const;
  const percentages=new Set<string>(['forestDensity','jitter','patchiness','colorVariation','farDensity']);
  panel.innerHTML=`<div class="eyebrow"><span>GRASS TUNING</span><button id="grass-close" aria-label="Close grass panel">×</button></div>
    <label class="parallax-enabled"><input id="grass-enabled" type="checkbox"> Show grass, flowers and clover</label>
    <div class="grass-controls">${fields.map(([name,label,min,max,step])=>`<label>${label}<input id="grass-${name}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}"></label>`).join('')}</div>
    <p class="model-description">${control.pgGrass?'KTX grass keeps its full geometry, with simpler shading at distance. Flowers and clover retain their original LODs. ':''}Mix weights are relative. Thinning uses distance to the nearest chunk edge and keeps stable tuft subsets.</p>
    <p id="grass-stats"></p>
    <div class="model-actions"><button id="grass-reset">Reset defaults</button><button id="grass-save">Save settings</button></div>
    <div class="model-actions"><button id="grass-copy">Copy JSON</button><button id="grass-export">Export JSON</button></div>
    <p id="grass-status" role="status">Tune the grass around the cabin.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!;
  const status=(text:string)=>get('grass-status').textContent=text;
  const stats=()=>{const s=control.stats;get('grass-stats').textContent=`${(s.instances-s.flowers-s.clover).toLocaleString()} grass + ${s.flowers} flowers + ${s.clover} clover · ${s.chunks} chunks`;};
  function refresh(){get<HTMLInputElement>('grass-enabled').checked=control.settings.enabled;
    for(const [name]of fields)get<HTMLInputElement>(`grass-${name}`).value=String(Number((control.settings[name]*(percentages.has(name)?100:1)).toFixed(4)));stats();}
  let timer:ReturnType<typeof setTimeout>|undefined;
  function commit(){if(timer!==undefined){clearTimeout(timer);timer=undefined;}
    const next={...control.settings,enabled:get<HTMLInputElement>('grass-enabled').checked};
    for(const [name]of fields)next[name]=get<HTMLInputElement>(`grass-${name}`).valueAsNumber/(percentages.has(name)?100:1);
    if(!validGrass(next)){status('Check ranges: scale maximum >= minimum, draw distance > LOD, thinning end > start, and positive mix weights.');return false;}
    control.update(next);stats();status('Live preview updated · unsaved changes.');return true;
  }
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('grass-tuning');}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();document.getElementById('parallax-close')?.click();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('grass-tuning');},{signal});
  for(const id of ['models-toggle','parallax-toggle','enter'])document.getElementById(id)?.addEventListener('click',close,{signal});
  get('grass-close').addEventListener('click',close,{signal});panel.addEventListener('pointerdown',pause,{signal});
  get('grass-enabled').addEventListener('change',commit,{signal});
  for(const [name]of fields)get(`grass-${name}`).addEventListener('input',()=>{if(timer!==undefined)clearTimeout(timer);timer=setTimeout(commit,120);},{signal});
  get('grass-reset').addEventListener('click',()=>{if(timer!==undefined)clearTimeout(timer);control.update({...control.defaults});refresh();status('Defaults restored · unsaved changes.');},{signal});
  get('grass-save').addEventListener('click',()=>{if(!commit())return;try{localStorage.setItem(control.storageKey,vegetationJSON(control.settings));status('Grass settings saved.');}catch{status('Could not save settings in this browser.');}},{signal});
  get('grass-copy').addEventListener('click',()=>{if(!commit())return;const text=vegetationJSON(control.settings);
    void (navigator.clipboard?.writeText(text)??Promise.reject()).then(()=>status('Grass JSON copied.')).catch(()=>{
      const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';panel.append(area);area.select();
      try{status(document.execCommand('copy')?'Grass JSON copied.':'Use Export JSON to save settings.');}catch{status('Use Export JSON to save settings.');}finally{area.remove();}
    });},{signal});
  get('grass-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([vegetationJSON(control.settings)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download=control.pgGrass?'newgrass-settings.json':'installation-vegetation-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Grass settings exported.');},{signal});
  signal.addEventListener('abort',()=>{if(timer!==undefined)clearTimeout(timer);button.remove();panel.remove();},{once:true});refresh();
}
