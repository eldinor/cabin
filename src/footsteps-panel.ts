import type {createInstallationFootsteps} from './installation-footsteps';
export function createFootstepsPanel(control:Awaited<ReturnType<typeof createInstallationFootsteps>>,pause:()=>void,signal:AbortSignal){
  const app=document.getElementById('app')!,button=document.createElement('button');
  button.id='sounds-toggle';button.className='explore-button';button.textContent='Sounds';button.setAttribute('aria-expanded','false');
  app.querySelector('.topbar')!.insertBefore(button,document.getElementById('enter'));
  const panel=document.createElement('aside');panel.id='sounds-panel';panel.className='grass-panel panel';panel.hidden=true;
  panel.innerHTML=`<div class="eyebrow"><span>FOOTSTEPS &amp; FOLIAGE</span><button id="sounds-close">Close</button></div>
    <label class="parallax-enabled"><input id="sounds-enabled" type="checkbox" checked> Enable movement sounds</label>
    <label class="parallax-enabled"><input id="sounds-landings" type="checkbox" checked> Landing sounds</label>
    <label class="parallax-enabled"><input id="sounds-bushEnabled" type="checkbox" checked> Bush and fir rustling</label>
    <div class="grass-controls"><label>Master volume<input id="sounds-volume" type="range" min="0" max="1" step=".05" value="1"></label>
    <label>Foliage volume<input id="sounds-bushVolume" type="range" min="0" max="2" step=".05" value=".65"></label></div>
    <p class="model-description">Ground, props and worn paths choose footsteps. Bushes and low fir foliage add a contact rustle. Settings apply for this session.</p>
    <p id="sounds-stats" role="status"></p>`;
  app.append(panel);
  function close(){panel.hidden=true;button.setAttribute('aria-expanded','false');app.classList.remove('sounds-tuning');}
  button.addEventListener('click',()=>{
    if(!panel.hidden){close();return;}pause();
    for(const id of ['grass-close','trees-close','bushes-close','wind-close','lighting-close','postprocess-close','lights-close','parallax-close'])document.getElementById(id)?.click();
    panel.hidden=false;button.setAttribute('aria-expanded','true');app.classList.add('sounds-tuning');
    const stats=control.stats;panel.querySelector('#sounds-stats')!.textContent=`${stats.clips} clips ready · Surface: ${stats.surface} · Steps/landings: ${stats.steps} · Rustles: ${stats.rustles}`;
  },{signal});
  panel.querySelector('#sounds-close')!.addEventListener('click',close,{signal});
  panel.addEventListener('pointerdown',pause,{signal});
  panel.addEventListener('input',()=>{
    const get=(key:string)=>panel.querySelector<HTMLInputElement>(`#sounds-${key}`)!;
    control.update({enabled:get('enabled').checked,landings:get('landings').checked,bushEnabled:get('bushEnabled').checked,
      volume:get('volume').valueAsNumber,bushVolume:get('bushVolume').valueAsNumber});
  },{signal});
  // Delegation also covers panels whose buttons are created after Sounds.
  app.querySelector('.topbar')!.addEventListener('click',event=>{if(event.target instanceof Element&&event.target.closest('button')!==button)close();},{signal});
  signal.addEventListener('abort',()=>{button.remove();panel.remove();},{once:true});
}
