import { TERRAIN_TEXTURES,TERRAIN_PARALLAX_PRESET,type TerrainTexture,type ParallaxSettings,type TerrainParallaxControl } from './terrain-parallax';

export function createParallaxPanel(control:TerrainParallaxControl,textures:TerrainTexture[],pause:()=>void,signal:AbortSignal,storage:string){
  const app=document.getElementById('app')!,top=app.querySelector('.topbar')!;
  const button=document.createElement('button');button.id='parallax-toggle';button.className='explore-button';button.textContent='Parallax';button.setAttribute('aria-expanded','false');
  top.insertBefore(button,document.getElementById('enter'));
  const panel=document.createElement('aside');panel.id='parallax-panel';panel.className='parallax-panel panel';panel.hidden=true;
  const parameters=[['relief','Relief depth · cm',0,20,.1],['heightMin','Height map minimum',0,.99,.01],['heightMax','Height map maximum',.01,1,.01],
    ['steps','Ray-march steps',8,64,1],['fadeNear','Fade starts · m',0,100,1],['fadeFar','Fade ends · m',1,200,1]] as const;
  panel.innerHTML=`<div class="eyebrow"><span>PARALLAX TUNING</span><button id="parallax-close" aria-label="Close parallax panel">×</button></div>
    <label class="model-label">Terrain texture<select id="parallax-texture">${textures.map(name=>`<option value="${name}">${TERRAIN_TEXTURES[name]}</option>`).join('')}</select></label>
    <label class="parallax-enabled"><input id="parallax-enabled" type="checkbox"> Enable parallax</label>
    <div class="parallax-controls">${parameters.map(([name,label,min,max,step])=>`<label>${label}<input id="parallax-${name}" aria-label="${label}" type="number" min="${min}" max="${max}" step="${step}" data-parameter="${name}"></label>`).join('')}</div>
    <div class="model-actions"><button id="parallax-reset">Reset texture</button><button id="parallax-save">Save settings</button></div>
    <div class="model-actions"><button id="parallax-copy">Copy JSON</button><button id="parallax-export">Export JSON</button></div>
    <p class="model-description">Changes apply live. This changes visual relief; collision and ground height stay the same. Higher step counts cost more GPU time.</p>
    <p id="parallax-status" role="status">Select a texture to tune.</p>`;
  app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!;
  const selector=get<HTMLSelectElement>('parallax-texture'),enabled=get<HTMLInputElement>('parallax-enabled');
  const selected=()=>selector.value as TerrainTexture;
  const status=(text:string)=>get('parallax-status').textContent=text;
  function valid(s:ParallaxSettings){return typeof s.enabled==='boolean'&&Number.isFinite(s.relief)&&s.relief>=0&&s.relief<=.2
    &&Number.isFinite(s.heightMin)&&Number.isFinite(s.heightMax)&&s.heightMin>=0&&s.heightMax<=1&&s.heightMax>s.heightMin
    &&Number.isInteger(s.steps)&&s.steps>=8&&s.steps<=64&&Number.isFinite(s.fadeNear)&&s.fadeNear>=0&&s.fadeNear<=100
    &&Number.isFinite(s.fadeFar)&&s.fadeFar>s.fadeNear&&s.fadeFar<=200;}
  function refresh(){const s=control.settings[selected()];enabled.checked=s.enabled;
    for(const [name] of parameters)get<HTMLInputElement>(`parallax-${name}`).value=String(name==='relief'?s[name]*100:name==='heightMin'||name==='heightMax'?Number(s[name].toFixed(4)):s[name]);}
  function commit(){
    const s={...control.settings[selected()],enabled:enabled.checked};
    for(const [name] of parameters){const value=get<HTMLInputElement>(`parallax-${name}`).valueAsNumber;s[name]=name==='relief'?value/100:value;}
    if(!valid(s)){status('Check values: maximum height must exceed minimum, fade end must exceed start, and steps must be 8–64.');return false;}
    control.settings[selected()]=s;control.update();status('Live preview updated · unsaved changes.');return true;
  }
  try{const saved=JSON.parse(localStorage.getItem(storage)??'null'),current=localStorage.getItem(`${storage}-preset`)===TERRAIN_PARALLAX_PRESET;
    if(saved){for(const name of textures)if((current||name==='pebbles')&&saved[name]&&valid(saved[name]))control.settings[name]={...saved[name]};control.update();}
    if(!current){localStorage.setItem(storage,JSON.stringify(Object.fromEntries(textures.map(name=>[name,control.settings[name]]))));localStorage.setItem(`${storage}-preset`,TERRAIN_PARALLAX_PRESET);}
  }
  catch{status('Saved settings could not be read; using defaults.');}
  refresh();
  const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('parallax-tuning');};
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('parallax-tuning');},{signal});
  get('parallax-close').addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});
  selector.addEventListener('change',()=>{refresh();status('Select values to update the live preview.');},{signal});
  enabled.addEventListener('change',commit,{signal});
  for(const [name] of parameters)get(`parallax-${name}`).addEventListener('input',commit,{signal});
  get('parallax-reset').addEventListener('click',()=>{control.settings[selected()]={...control.defaults[selected()]};control.update();refresh();status('Texture reset to defaults · unsaved changes.');},{signal});
  get('parallax-save').addEventListener('click',()=>{if(!commit())return;try{localStorage.setItem(storage,JSON.stringify(Object.fromEntries(textures.map(name=>[name,control.settings[name]]))));status('Parallax settings saved.');}catch{status('Could not save settings in this browser.');}},{signal});
  const json=()=>JSON.stringify({version:1,reliefUnits:'metres',fadeUnits:'metres',textures:Object.fromEntries(textures.map(name=>[name,{texture:TERRAIN_TEXTURES[name],...control.settings[name]}]))},null,2);
  get('parallax-copy').addEventListener('click',()=>{if(!commit())return;const text=json();
    const copy=navigator.clipboard?.writeText(text)??Promise.reject(new Error('Clipboard unavailable'));
    void copy.then(()=>status('Parallax JSON copied.')).catch(()=>{
      const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.opacity='0';panel.append(area);area.select();
      try{status(document.execCommand('copy')?'Parallax JSON copied.':'Clipboard unavailable. Use Export JSON.');}catch{status('Clipboard unavailable. Use Export JSON.');}finally{area.remove();}
    });
  },{signal});
  get('parallax-export').addEventListener('click',()=>{if(!commit())return;
    const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=`${storage}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Parallax settings exported.');
  },{signal});
  signal.addEventListener('abort',()=>{button.remove();panel.remove();},{once:true});
}
