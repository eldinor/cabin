import {createUtilityLayer,registerUtilityLayer,disposeUtilityLayer,createPositionGizmo,attachPositionGizmoToNode,disposePositionGizmo,
  createTransformNode,onBeforeRender,setMeshVisible,type EngineContext,type SceneContext} from '@babylonjs/lite';
import {adjustSceneLight,defaultLightAdjustment,lightAdjustment,validLightAdjustment,type SceneLight} from './scene-light-controls';
import {installGizmoPointer} from './gizmo-pointer';
import type {OutdoorLightingControl} from './outdoor-lighting';
import {LIGHTING_STORAGE,lightingJSON} from './lighting-settings';

const STORAGE='installation-scene-lights';
const labels:Record<string,string>={'outdoor-sun':'Sun','outdoor-moon':'Moon','outdoor-ambient':'Ambient sky / ground','bonfire-warm-light':'Bonfire','cabin-wall-lamp-pointlight':'Cabin wall lamp','cabin-interior-pointlight':'Cabin interior','street-lamp-pointlight':'Street lamp'};
export async function createLightsPanel(engine:EngineContext,scene:SceneContext,pause:()=>void,setMoving:(enabled:boolean)=>void,signal:AbortSignal,lighting:OutdoorLightingControl){
  const app=document.getElementById('app')!,button=document.createElement('button');
  button.id='lights-toggle';button.className='explore-button';button.textContent='Lights';button.setAttribute('aria-expanded','false');
  app.querySelector('.topbar')!.insertBefore(button,document.getElementById('parallax-toggle'));
  const panel=document.createElement('aside');panel.id='lights-panel';panel.className='grass-panel panel';panel.hidden=true;
  panel.innerHTML=`<div class="eyebrow"><span>SCENE LIGHTS</span><button id="lights-close" aria-label="Close lights panel">Close</button></div>
    <div class="lighting-presets">${[['dawn','Dawn'],['day','Day'],['dusk','Dusk'],['night','Night']].map(([id,label])=>`<button id="lights-${id}">${label}</button>`).join('')}</div>
    <label class="lights-picker">Time of day (hours)<input id="lights-hour" aria-label="Lights time of day" type="number" min="0" max="24" step=".1"></label>
    <label class="lights-picker">Light<select id="lights-selection" aria-label="Scene light"></select></label>
    <p id="lights-details"></p>
    <label class="parallax-enabled"><input id="lights-enabled" type="checkbox"> Enable selected light</label>
    <label id="lights-shadows-label" class="parallax-enabled" hidden><input id="lights-shadows" type="checkbox"> Cast shadows</label>
    <div class="grass-controls">
      <label>Brightness multiplier<input id="lights-strength" aria-label="Light brightness multiplier" type="number" min="0" max="10" step=".1"></label>
      <label>Colour tint<input id="lights-tint" aria-label="Light colour tint" type="color"></label>
      <label id="lights-range-label">Range (m)<input id="lights-range" aria-label="Light range" type="number" min=".1" max="100" step=".5"></label>
    </div>
    <p id="lights-live"></p>
    <div class="model-actions"><button id="lights-move" aria-pressed="false">Move light</button><button id="lights-reset-position">Reset position</button></div>
    <p id="lights-move-help" class="model-description">Move uses the arrows and planes. Right-drag to look; WASD moves the camera. Sun and ambient lights have no movable light source.</p>
    <p class="model-description">Brightness and tint adjust each light’s output. The sun follows the clock; the wall lamp runs at night until switched manually with E. The bonfire follows ignition. Model lights follow placement edits. Environment lighting is in Lighting.</p>
    <div class="model-actions"><button id="lights-reset">Reset selected</button><button id="lights-save">Save settings</button></div>
    <div class="model-actions"><button id="lights-copy">Copy JSON</button><button id="lights-export">Export JSON</button></div>
    <p id="lights-status" role="status">Changes apply live.</p>`;
  app.append(panel);
  const get=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>(`#${id}`)!,select=get<HTMLSelectElement>('lights-selection');
  const lights=()=>scene.lights.filter(l=>'intensity' in l) as SceneLight[];
  const selected=()=>lights()[Number(select.value)];
  const layer=createUtilityLayer(scene,{rt:scene.surface.scRT}),gizmo=createPositionGizmo(engine,layer,{planarEnabled:true}),proxy=createTransformNode('light-position-editor');
  const parts=[gizmo.xGizmo,gizmo.yGizmo,gizmo.zGizmo,gizmo.xPlaneGizmo,gizmo.yPlaneGizmo,gizmo.zPlaneGizmo].filter(p=>p!==null);
  const handles=layer.scene.meshes.map(mesh=>({mesh,visible:mesh.visible!==false,pickable:mesh.pickable!==false}));
  const pointer=installGizmoPointer(layer.scene,document.querySelector<HTMLCanvasElement>('#world')!,parts,signal);
  let moving=false;
  const movable=(light:SceneLight|undefined)=>!!light&&(light.lightType==='point'||light.lightType==='spot');
  function attach(){const light=selected(),enabled=moving&&!panel.hidden&&movable(light);
    if(enabled)proxy.position.copyFrom(light.position);
    attachPositionGizmoToNode(gizmo,enabled?proxy:null);
    for(const h of handles){h.mesh.pickable=h.pickable&&enabled;setMeshVisible(h.mesh,h.visible&&enabled);}
    get('lights-move').setAttribute('aria-pressed',String(enabled));get('lights-move').textContent=enabled?'Finish moving':'Move light';
  }
  function stopMoving(){pointer.cancel();if(moving)setMoving(false);moving=false;attach();}
  for(const part of parts)part.onPositionChanged.add(()=>{const light=selected();if(!moving||!movable(light))return;
    const settings=lightAdjustment(light),offset=settings.offset??[0,0,0];
    adjustSceneLight(light,{...settings,offset:[offset[0]+proxy.position.x-light.position.x,offset[1]+proxy.position.y-light.position.y,offset[2]+proxy.position.z-light.position.z]});
    live();get('lights-status').textContent='Light moved. Save to keep this offset.';
  });
  onBeforeRender(scene,()=>{if(moving&&!panel.hidden&&!parts.some(p=>p.drag.dragging)){const light=selected();if(movable(light))proxy.position.copyFrom(light.position);}});
  const key=(light:SceneLight,index:number)=>light.name||`${light.lightType}-${index}`;
  function list(){const value=select.value;select.replaceChildren(...lights().map((light,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=`${labels[light.name]??(light.name||`Light ${i+1}`)} · ${light.lightType}`;return option;}));select.value=value||'0';if(select.selectedIndex<0)select.selectedIndex=0;}
  function live(){const light=selected();if(!light)return;
    if(document.activeElement!==get('lights-hour'))get<HTMLInputElement>('lights-hour').value=lighting.settings.hour.toFixed(2);
    const pos='position' in light?light.position:undefined;
    get('lights-live').textContent=`Current intensity: ${light.intensity.toFixed(3)}${light.range!==undefined?` · Range ${light.range.toFixed(1)} m`:''}`;
    get('lights-details').textContent=`${lights().length} scene lights${pos?` · Position ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)} m`:''}`;
  }
  function refresh(){const light=selected();if(!light)return;const s=lightAdjustment(light);
    if(moving&&!movable(light))stopMoving();
    get<HTMLInputElement>('lights-enabled').checked=s.enabled;get<HTMLInputElement>('lights-strength').value=String(s.strength);
    get('lights-shadows-label').hidden=!['outdoor-sun','outdoor-moon','cabin-wall-lamp-pointlight','street-lamp-pointlight'].includes(light.name);
    get<HTMLInputElement>('lights-shadows').checked=s.shadows!==false;
    get<HTMLInputElement>('lights-tint').value='#'+s.tint.map(v=>Math.round(Math.pow(v,1/2.2)*255).toString(16).padStart(2,'0')).join('');
    get('lights-range-label').hidden=light.range===undefined;
    get<HTMLInputElement>('lights-range').value=String(s.range??light.range??1);live();
    get<HTMLButtonElement>('lights-move').disabled=!movable(light);get<HTMLButtonElement>('lights-reset-position').disabled=!movable(light);
    attach();
  }
  function commit(event:Event){const id=(event.target as HTMLElement).id;
    if(id==='lights-hour'){const hour=get<HTMLInputElement>('lights-hour').valueAsNumber;
      if(!Number.isFinite(hour)||hour<0||hour>24){get('lights-status').textContent='Time must be between 0 and 24 hours.';return;}
      lighting.update({...lighting.settings,hour,autoCycle:false});live();return;
    }
    const light=selected();if(!light)return;const next={...lightAdjustment(light)};
    // An unfinished number in one field must not block every other control.
    if(id==='lights-enabled')next.enabled=get<HTMLInputElement>('lights-enabled').checked;
    else if(id==='lights-shadows')next.shadows=get<HTMLInputElement>('lights-shadows').checked;
    else if(id==='lights-strength')next.strength=get<HTMLInputElement>('lights-strength').valueAsNumber;
    else if(id==='lights-range')next.range=get<HTMLInputElement>('lights-range').valueAsNumber;
    else if(id==='lights-tint'){const hex=get<HTMLInputElement>('lights-tint').value;
      next.tint=[1,3,5].map(i=>Math.pow(parseInt(hex.slice(i,i+2),16)/255,2.2)) as [number,number,number];}
    else return;
    if(!validLightAdjustment(next)){get('lights-status').textContent='Check the parameter ranges.';return;}
    adjustSceneLight(light,next);live();get('lights-status').textContent='Light updated. Save to keep settings.';
  }
  function json(){return JSON.stringify({version:1,lights:Object.fromEntries(lights().map((light,i)=>[key(light,i),lightAdjustment(light)]))},null,2);}
  try{const saved=JSON.parse(localStorage.getItem(STORAGE)??'null'),revision='wall-lamp-teal-v1',migrate=localStorage.getItem(`${STORAGE}-defaults`)!==revision;
    if(saved?.version===1)lights().forEach((light,i)=>{const s=saved.lights?.[key(light,i)]??(light.name==='street-lamp-pointlight'?saved.lights?.['street-lamp-spotlight']:undefined);
      if(migrate&&light.name==='cabin-wall-lamp-pointlight')adjustSceneLight(light,defaultLightAdjustment(light));
      else if(validLightAdjustment(s))adjustSceneLight(light,s);
    });
    if(migrate){if(saved?.version===1)localStorage.setItem(STORAGE,json());localStorage.setItem(`${STORAGE}-defaults`,revision);}
  }catch{/* Defaults. */}
  try{const revision=`${STORAGE}-street-offset-v2`;if(localStorage.getItem(revision)!=='1'){
    const street=lights().find(light=>light.name==='street-lamp-pointlight');
    if(street)adjustSceneLight(street,defaultLightAdjustment(street));
    localStorage.setItem(STORAGE,json());localStorage.setItem(revision,'1');
  }}catch{/* Defaults also contain the street lamp offset. */}
  try{const revision=`${STORAGE}-ambient-disabled-v1`;if(localStorage.getItem(revision)!=='1'){
    const ambient=lights().find(light=>light.name==='outdoor-ambient');if(ambient)adjustSceneLight(ambient,{...lightAdjustment(ambient),enabled:false});
    localStorage.setItem(STORAGE,json());localStorage.setItem(revision,'1');
  }}catch{/* The default also disables ambient light without storage. */}
  try{const revision=`${STORAGE}-moon-cyan-v1`;if(localStorage.getItem(revision)!=='1'){
    const moon=lights().find(light=>light.name==='outdoor-moon');
    if(moon){const current=lightAdjustment(moon),preset=defaultLightAdjustment(moon);adjustSceneLight(moon,{...current,enabled:preset.enabled,strength:preset.strength,tint:preset.tint});}
    localStorage.setItem(STORAGE,json());localStorage.setItem(revision,'1');
  }}catch{/* Defaults include the same moon preset. */}
  try{const revision=`${STORAGE}-street-strength-v3`;if(localStorage.getItem(revision)!=='1'){
    const street=lights().find(light=>light.name==='street-lamp-pointlight');
    if(street)adjustSceneLight(street,{...lightAdjustment(street),enabled:true,strength:.7});
    localStorage.setItem(STORAGE,json());localStorage.setItem(revision,'1');
  }}catch{/* The default uses the same street light strength. */}
  function close(){panel.hidden=true;stopMoving();button.setAttribute('aria-expanded','false');app.classList.remove('lights-tuning');}
  button.addEventListener('click',()=>{if(!panel.hidden){close();return;}pause();
    for(const id of ['models-close','grass-close','trees-close','bushes-close','wind-close','lighting-close','postprocess-close','parallax-close'])document.getElementById(id)?.click();
    list();panel.hidden=false;refresh();button.setAttribute('aria-expanded','true');app.classList.add('lights-tuning');
  },{signal});
  get('lights-close').addEventListener('click',close,{signal});select.addEventListener('change',()=>{pointer.cancel();refresh();},{signal});
  for(const [id,hour] of [['dawn',6.5],['day',12],['dusk',18],['night',0]] as const)get(`lights-${id}`).addEventListener('click',()=>{
    lighting.update({...lighting.settings,hour,autoCycle:false});live();get('lights-status').textContent=`${id[0].toUpperCase()+id.slice(1)} lighting applied.`;
  },{signal});
  get('lights-move').addEventListener('click',()=>{if(moving){stopMoving();return;}pause();moving=true;setMoving(true);attach();},{signal});
  get('lights-reset-position').addEventListener('click',()=>{const light=selected();if(light)adjustSceneLight(light,{...lightAdjustment(light),offset:[0,0,0]});refresh();},{signal});
  panel.addEventListener('pointerdown',pause,{signal});panel.addEventListener('input',event=>{if(event.target!==select)commit(event);},{signal});
  // Delegation also handles panels whose topbar buttons are created later.
  app.querySelector('.topbar')!.addEventListener('click',event=>{const target=(event.target as HTMLElement).closest('button,a');if(target&&target!==button)close();},{signal,capture:true});
  get('lights-reset').addEventListener('click',()=>{const light=selected();if(light)adjustSceneLight(light,defaultLightAdjustment(light));refresh();get('lights-status').textContent='Selected light reset.';},{signal});
  get('lights-save').addEventListener('click',()=>{try{localStorage.setItem(STORAGE,json());localStorage.setItem(LIGHTING_STORAGE,lightingJSON(lighting.settings));get('lights-status').textContent='Light settings and time saved.';}catch{get('lights-status').textContent='Browser storage unavailable.';}},{signal});
  get('lights-copy').addEventListener('click',()=>{void(navigator.clipboard?.writeText(json())??Promise.reject()).then(()=>get('lights-status').textContent='Lights JSON copied.').catch(()=>get('lights-status').textContent='Use Export JSON instead.');},{signal});
  get('lights-export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([json()],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='installation-lights.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},{signal});
  const timer=setInterval(()=>{if(!panel.hidden){if(select.options.length!==lights().length){list();refresh();}live();}},500);
  signal.addEventListener('abort',()=>{clearInterval(timer);pointer.cancel();disposePositionGizmo(gizmo,layer);disposeUtilityLayer(layer);button.remove();panel.remove();},{once:true});list();refresh();
  await registerUtilityLayer(layer);
}
