import {chromium} from '@playwright/test';
import fs from 'node:fs';

// Diagnostic-only task inspection: never changes production rendering internals.
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={viewport:[1440,900],frames:75,runs:[]};
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/installations.html');
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Test ground ready',{timeout:60000});
  await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    window.lite=await import(url);
    const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.scene=this.world._scene;return step.apply(this,args);};
    const wu=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/wind-settings.ts').name;
    const {WindState}=await import(wu);WindState.prototype.advance=function(){};
  })()`);
  await page.waitForFunction('window.scene');
  report.adapter=await page.evaluate(async()=>{
    window.engine=window.scene.surface.engine;window.tasks=window.lite.getFrameGraph(window.scene)._tasks;
    window.blend=window.tasks.find(t=>t.name==='outdoor-mesh-blending');
    window.geometry=window.tasks.find(t=>t.name==='outdoor-mesh-blend-geometry');
    window.allBindings=[...window.geometry._bound];
    window.scene.camera.position.set=()=>{};window.scene.camera.target.set=()=>{};
    window.lite.setGpuTimingEnabled(window.engine,true);await window.lite.setRenderTaskGpuTimingEnabled(window.engine,true);
    return {...window.engine._device.adapterInfo};
  });
  for(const view of ['yard','rock']){
    await page.evaluate(view=>{
      const camera=window.scene.camera;
      const position=view==='yard'?[-8,1.65,-3]:[-22.8,2.5,-8.9];
      const target=view==='yard'?[-8,.3,-19]:[-25.89,1.1,-12.04];
      ['x','y','z'].forEach((k,i)=>{camera.position[k]=position[i];camera.target[k]=target[i];});
    },view);
    for(let round=0;round<2;round++)for(const mode of round?['solids','all','off']:['off','all','solids']){
      await page.evaluate(mode=>{
        window.blend.enabled=mode!=='off';window.geometry.executionEnabled=mode!=='off';
        window.geometry._bound=mode==='solids'?window.allBindings.filter(b=>!['grass-chunk-','fir-chunk-','lilac-chunk-'].some(p=>b._mesh.name.startsWith(p))):window.allBindings;
      },mode);
      await page.waitForTimeout(700);
      const run=await page.evaluate(async()=>{
        const samples=[],tasks={};let last=-1;
        await new Promise(resolve=>{let n=0;function frame(){
          const t=window.lite.getRenderTaskGpuTimings(window.engine);
          if(t.status==='available'&&t.frameIndex!==last){last=t.frameIndex;samples.push(window.engine.gpuFrameTimeMs);
            for(const task of t.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
          if(++n<75)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
        const median=a=>a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)];
        return {gpuMs:median(samples),samples:samples.length,taskMs:Object.fromEntries(Object.entries(tasks).map(([k,v])=>[k,median(v)])),geometryDraws:window.geometry._bound.length};
      });
      report.runs.push({view,round,mode,...run});console.log(JSON.stringify({view,round,mode,...run}));
    }
  }
  if(errors.length)throw Error(errors.join('\n'));
  fs.mkdirSync('artifacts/mesh-blending-benchmark',{recursive:true});
  fs.writeFileSync('artifacts/mesh-blending-benchmark/results.json',JSON.stringify(report,null,2));
}finally{await browser.close();}
