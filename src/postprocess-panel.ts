import {type addOutdoorPipeline} from './atmosphere';
import {type OutdoorLightingControl} from './outdoor-lighting';
import {COLOR_LUT_NAMES} from './color-lut';

type Field={key:string;label:string;min?:number;max?:number;step?:number;options?:string[];get:()=>number|boolean;set:(value:number|boolean)=>void};
type Group={id:string;label:string;note:string;fields:Field[];update:()=>void};
const STORAGE='installation-postprocess-settings';

export function createPostProcessPanel(p:ReturnType<typeof addOutdoorPipeline>,lighting:OutdoorLightingControl,pause:()=>void,signal:AbortSignal){
  const number=(key:string,label:string,min:number,max:number,step:number,get:()=>number,set:(v:number)=>void):Field=>
    ({key,label,min,max,step,get,set:v=>set(v as number)});
  const boolean=(key:string,label:string,get:()=>boolean,set:(v:boolean)=>void):Field=>({key,label,get,set:v=>set(v as boolean)});
  const contacts=p.contacts,grade=p.grading.settings,smaa=p.smaa,bloom=p.bloomControls,taa=p.taa;
  const groups:Group[]=[
    {id:'lut',label:'Color LUT',note:'A subtle finishing grade after tone mapping. Off or strength 0 bypasses it. Black and white remain neutral; works through the day/night cycle.',update:p.grading.update,fields:[
      {...number('preset','Look',0,COLOR_LUT_NAMES.length-1,1,()=>p.grading.lut.preset,v=>p.grading.lut.preset=v),options:[...COLOR_LUT_NAMES]},
      number('strength','LUT strength',0,1,.01,()=>p.grading.lut.strength,v=>p.grading.lut.strength=v),
    ]},
    {id:'contacts',label:'Contact shadows',note:'Half resolution. Strength follows daylight. Distances are in metres.',update:()=>{contacts.resetVersion++;},fields:[
      boolean('enabled','Enabled',()=>contacts.enabled,v=>contacts.enabled=v),
      number('intensity','Daylight strength',0,1,.01,()=>lighting.contactStrength,v=>lighting.setContactStrength(v)),
      number('stepCount','Ray steps',1,32,1,()=>contacts.stepCount,v=>contacts.stepCount=v),
      number('maxDistance','Ray length (m)',.01,2,.01,()=>contacts.maxDistance,v=>contacts.maxDistance=v),
      number('thickness','Thickness (m)',.001,.5,.001,()=>contacts.thickness,v=>contacts.thickness=v),
      number('bias','Depth bias (m)',0,.1,.001,()=>contacts.bias,v=>contacts.bias=v),
      number('normalBias','Normal bias (m)',0,.1,.001,()=>contacts.normalBias,v=>contacts.normalBias=v),
      number('temporalWeight','Current frame weight',.01,1,.01,()=>contacts.temporalWeight,v=>contacts.temporalWeight=v),
      number('spatialRadius','Filter radius (px)',0,4,.1,()=>contacts.spatialRadius,v=>contacts.spatialRadius=v),
      ...(['Red','Green','Blue'] as const).map((label,i)=>number(`tint${i}`,`Tint ${label}`,0,1,.01,()=>contacts.tint[i],v=>{
        const tint:[number,number,number]=[...contacts.tint];tint[i]=v;contacts.tint=tint;
      })),
    ]},
    {id:'grading',label:'Color grading',note:'Strength 0 bypasses this grade. Tints affect shadows and highlights separately. Color LUT has its own bypass and strength.',update:p.grading.update,fields:[
      number('saturation','Saturation',0,2,.01,()=>grade.saturation,v=>grade.saturation=v),
      number('strength','Strength',0,1,.01,()=>grade.strength,v=>grade.strength=v),
      number('shadowTint','Cool shadow tint',0,3,.05,()=>grade.shadowTint,v=>grade.shadowTint=v),
      number('highlightTint','Warm highlight tint',0,3,.05,()=>grade.highlightTint,v=>grade.highlightTint=v),
    ]},
    {id:'smaa',label:'SMAA',note:'Spatial edge antialiasing. Lower thresholds detect more edges and texture noise.',update:()=>smaa.updateUniforms(),fields:[
      number('threshold','Edge threshold',.001,.5,.001,()=>smaa.threshold,v=>smaa.threshold=v),
      number('maxSearchSteps','Search length (px)',1,112,1,()=>smaa.maxSearchSteps,v=>smaa.maxSearchSteps=v),
      boolean('diagonalDetection','Detect diagonals',()=>smaa.diagonalDetection,v=>smaa.diagonalDetection=v),
      number('minDiagonalRun','Minimum diagonal (px)',1,16,1,()=>smaa.minDiagonalRun,v=>smaa.minDiagonalRun=v),
      boolean('cornerDetection','Detect corners',()=>smaa.cornerDetection,v=>smaa.cornerDetection=v),
      boolean('dominantAxisBlend','Prefer stronger edge',()=>smaa.dominantAxisBlend,v=>smaa.dominantAxisBlend=v),
    ]},
    {id:'bloom',label:'Bloom',note:'Linear HDR highlights before tone mapping. Extraction exposure multiplies the shared Lighting exposure. Weight 0 removes glow.',update:()=>bloom.updateUniforms(),fields:[
      number('weight','Glow weight',0,1,.005,()=>bloom.weight,v=>bloom.weight=v),
      number('threshold','Exposed HDR threshold',0,10,.01,()=>bloom.threshold,v=>bloom.threshold=v),
      number('kernel','Blur width (px)',1,128,1,()=>bloom.kernel,v=>bloom.kernel=v),
      number('exposure','Highlight exposure',.1,4,.05,()=>bloom.exposure,v=>bloom.exposure=v),
    ]},
    {id:'taa',label:'TAA',note:'Fixed sample for stable shorelines and needles. Weight 1 removes history smoothing. Turning off movement reset can cause trails.',update:()=>taa.updateUniforms(),fields:[
      number('factor','Current frame weight',.01,1,.01,()=>taa.factor,v=>taa.factor=v),
      boolean('disableOnCameraMove','Reset when camera moves',()=>taa.disableOnCameraMove,v=>taa.disableOnCameraMove=v),
    ]},
    {id:'tonemapping',label:'Tone mapping · AgX / ACES',note:'One final display transform after HDR bloom and grading. Exposure is shared with Lighting and follows time of day.',update:p.grading.update,fields:[
      {...number('operator','Tone mapper',0,1,1,()=>p.grading.tone.operator,v=>p.grading.tone.operator=v),options:['AgX','ACES']},
      number('exposure','Exposure',.25,3,.05,()=>lighting.settings.exposure,v=>lighting.update({...lighting.settings,exposure:v})),
      number('contrast','Contrast',.8,1.2,.01,()=>lighting.settings.contrast,v=>lighting.update({...lighting.settings,contrast:v})),
    ]},
  ];
  if(p.meshBlending){const {blend,geometry}=p.meshBlending;
    groups.unshift({id:'meshBlending',label:'Mesh blending',note:'Softens rock, cabin and well contacts with ground. Radius is in metres. Plants are excluded from this pass. High quality costs more GPU time.',update:()=>blend.updateUniforms(),fields:[
      boolean('enabled','Enabled',()=>blend.enabled,v=>{blend.enabled=v;geometry.executionEnabled=v;}),
      {...number('quality','Quality',0,3,1,()=>blend.quality,v=>blend.quality=v),options:['Low','Medium','High','Cinematic']},
      number('radius','Blend radius (m)',0,.3,.005,()=>blend.radiusClasses[0].worldRadius,v=>blend.radiusClasses[0].worldRadius=v),
      number('minimumPixels','Minimum radius (px)',0,6,.25,()=>blend.radiusClasses[0].minimumProjectedRadius,v=>blend.radiusClasses[0].minimumProjectedRadius=v),
      number('slopeFactor','Slope factor',1,6,.1,()=>blend.slopeFactor,v=>blend.slopeFactor=v),
      {...number('debug','Debug view',0,12,1,()=>blend.debugMode,v=>blend.debugMode=v),options:['Off','Mesh groups','Candidate direction','Seam fade','Rejection reason','Search stages','Continuation','Tiny object','Multiple targets','Target color','Shadow attenuation','Color interpolation','World position']},
    ]});
  }
  const snapshot=()=>Object.fromEntries(groups.map(g=>[g.id,Object.fromEntries(g.fields.map(f=>[f.key,f.get()]))]));
  const defaults=snapshot();
  function restore(value:unknown){
    if(!value||typeof value!=='object')return;
    for(const g of groups){const values=(value as Record<string,unknown>)[g.id];if(!values||typeof values!=='object')continue;
      for(const f of g.fields){const v=(values as Record<string,unknown>)[f.key];
        if(typeof f.get()==='boolean'){if(typeof v==='boolean')f.set(v);}
        else if(typeof v==='number'&&Number.isFinite(v)&&v>=f.min!&&v<=f.max!&&!(f.step===1&&!Number.isInteger(v)))f.set(v);
      }g.update();
    }
  }
  try{const saved=JSON.parse(localStorage.getItem(STORAGE)??'null');if(saved?.version===2)restore(saved.effects);
    else if(saved?.version===1){const {aces,bloom:oldBloom,...effects}=saved.effects??{};
      // The old display-space bloom threshold has no equivalent HDR meaning.
      restore({...effects,tonemapping:{...aces,operator:0},bloom:oldBloom?{weight:oldBloom.weight,kernel:oldBloom.kernel}:undefined});}
  }catch{/* Use pipeline defaults. */}
  const app=document.getElementById('app')!,button=document.createElement('button');
  button.id='postprocess-toggle';button.className='explore-button';button.textContent='PostProcess';button.setAttribute('aria-expanded','false');
  app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='postprocess-panel';panel.className='grass-panel parallax-panel panel';panel.hidden=true;
  panel.innerHTML=`<div class="eyebrow"><span>POSTPROCESS</span><button id="postprocess-close" aria-label="Close postprocess panel">Close</button></div>
    <label class="model-label">Effect<select id="postprocess-effect">${groups.map(g=>`<option value="${g.id}">${g.label}</option>`).join('')}</select></label>
    <p id="postprocess-description" class="model-description"></p><div id="postprocess-controls" class="grass-controls"></div>
    <p class="model-description">HDR / MSAA 4x → mesh blending → contacts → bloom → grading / tone mapping → SMAA → TAA. Changes apply live.</p>
    <div class="model-actions"><button id="postprocess-reset">Reset defaults</button><button id="postprocess-save">Save settings</button></div>
    <div class="model-actions"><button id="postprocess-copy">Copy JSON</button><button id="postprocess-export">Export JSON</button></div>
    <p id="postprocess-status" role="status">Choose an effect to tune.</p>`;app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,status=(s:string)=>get('postprocess-status').textContent=s;
  const selected=()=>groups.find(g=>g.id===get<HTMLSelectElement>('postprocess-effect').value)!;
  function refresh(){const g=selected();get('postprocess-description').textContent=g.note;
    get('postprocess-controls').innerHTML=g.fields.map(f=>typeof f.get()==='boolean'
      ?`<label class="postprocess-check"><input id="postprocess-${f.key}" type="checkbox" ${f.get()?'checked':''}>${f.label}</label>`
      :f.options?`<label>${f.label}<select id="postprocess-${f.key}">${f.options.map((label,i)=>`<option value="${i}" ${f.get()===i?'selected':''}>${label}</option>`).join('')}</select></label>`
      :`<label>${f.label}<input id="postprocess-${f.key}" aria-label="${f.label}" type="number" min="${f.min}" max="${f.max}" step="${f.step}" value="${f.get()}"></label>`).join('');
  }
  function commit(){const g=selected(),values=g.fields.map(f=>{const input=get<HTMLInputElement>(`postprocess-${f.key}`);return typeof f.get()==='boolean'?input.checked:f.options?Number(input.value):input.valueAsNumber;});
    if(values.some((v,i)=>typeof v==='number'&&(!Number.isFinite(v)||v<g.fields[i].min!||v>g.fields[i].max!||(g.fields[i].step===1&&!Number.isInteger(v))))){status('Check the parameter ranges.');return false;}
    g.fields.forEach((f,i)=>f.set(values[i]));g.update();status('Updated. Save to keep these settings.');return true;
  }
  const json=()=>JSON.stringify({version:2,colorPipeline:'linear-hdr',effects:snapshot()},null,2);
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('postprocess-tuning');}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();for(const id of ['grass','trees','bushes','wind','lighting','parallax'])document.getElementById(`${id}-close`)?.click();
    refresh();panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('postprocess-tuning');},{signal});
  for(const id of ['grass','trees','bushes','wind','lighting','parallax','models'])document.getElementById(`${id}-toggle`)?.addEventListener('click',close,{signal});
  document.getElementById('enter')?.addEventListener('click',close,{signal});get('postprocess-close').addEventListener('click',close,{signal});
  get('postprocess-effect').addEventListener('change',refresh,{signal});
  get('postprocess-controls').addEventListener('input',commit,{signal});panel.addEventListener('pointerdown',pause,{signal});
  get('postprocess-reset').addEventListener('click',()=>{restore(defaults);refresh();status('Pipeline defaults restored.');},{signal});
  get('postprocess-save').addEventListener('click',()=>{if(commit())try{localStorage.setItem(STORAGE,json());status('Postprocess settings saved.');}catch{status('Browser storage is unavailable.');}},{signal});
  get('postprocess-copy').addEventListener('click',()=>{if(commit())void(navigator.clipboard?.writeText(json())??Promise.reject()).then(()=>status('Postprocess JSON copied.')).catch(()=>status('Use Export JSON to save the settings.'));},{signal});
  get('postprocess-export').addEventListener('click',()=>{if(!commit())return;const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='postprocess-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},{signal});
  signal.addEventListener('abort',()=>{button.remove();panel.remove();},{once:true});refresh();
}
