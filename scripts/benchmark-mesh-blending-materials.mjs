import {chromium} from '@playwright/test';
import fs from 'node:fs';

const folder='artifacts/mesh-blending-materials';fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={date:'2026-10-15',browser:browser.version(),viewport:[1440,900],frames:90,
  conditions:'Same solid mesh list, geometry, MSAA4, Medium blending / 8 cm, lighting and postprocessing. Wind frozen, fixed cameras. Baseline uses original materials and albedo; lightweight uses untextured proxies and no albedo. Two rounds, reversed order.',runs:[]};
try{
  for(let round=0;round<2;round++)for(const mode of round?['lightweight','baseline']:['baseline','lightweight']){
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
    let patched=false;
    if(mode==='baseline')await page.route('**/src/mesh-blending.ts*',async route=>{
      const response=await route.fetch(),body=await response.text();
      if(!/const lightweight\s*=\s*true;/.test(body))throw Error('Baseline fixture did not match');
      patched=true;await route.fulfill({response,body:body.replace(/const lightweight\s*=\s*true;/,'const lightweight = false;')});
    });
    await page.goto('http://127.0.0.1:4173/installations.html');
    await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Test ground ready',{timeout:60000});
    if(mode==='baseline'&&!patched)throw Error('Baseline fixture not used');
    await page.evaluate(`(async()=>{
      const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
      window.lite=await import(url);
      const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
      LiteCharacterController.prototype.step=function(...args){window.scene=this.world._scene;return step.apply(this,args);};
      const wu=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/wind-settings.ts').name;
      const {WindState}=await import(wu);WindState.prototype.advance=function(){};
    })()`);
    await page.waitForFunction('window.scene');
    const info=await page.evaluate(async()=>{
      window.engine=window.scene.surface.engine;window.tasks=window.lite.getFrameGraph(window.scene)._tasks;
      window.blend=window.tasks.find(t=>t.name==='outdoor-mesh-blending');
      window.geometry=window.tasks.find(t=>t.name==='outdoor-mesh-blend-geometry');
      window.scene.camera.position.set=()=>{};window.scene.camera.target.set=()=>{};
      window.lite.setGpuTimingEnabled(window.engine,true);await window.lite.setRenderTaskGpuTimingEnabled(window.engine,true);
      const i=window.engine._device.adapterInfo;
      return {adapter:{vendor:i.vendor,architecture:i.architecture,device:i.device,description:i.description},
        albedo:!!window.blend.baseColorTexture,bindings:window.geometry._bound.length,
        proxies:window.geometry._bound.filter(b=>b._mesh.name.startsWith('blend-proxy:')).length};
    });
    if(info.albedo!==(mode==='baseline')||(mode==='lightweight'&&info.proxies===0))throw Error('Unexpected rendering mode');
    for(const view of ['yard','rock']){
      await page.evaluate(view=>{
        const camera=window.scene.camera;
        const position=view==='yard'?[-8,1.65,-3]:[-24.3,1.95,-10.2];
        const target=view==='yard'?[-8,.3,-19]:[-25.89,1.05,-12.04];
        ['x','y','z'].forEach((k,i)=>{camera.position[k]=position[i];camera.target[k]=target[i];});
      },view);
      await page.waitForTimeout(1500);
      const run=await page.evaluate(async()=>{
        const samples=[],raf=[],tasks={};let last=-1,previous=0;
        await new Promise(resolve=>{let n=0;function frame(time){
          if(previous)raf.push(time-previous);previous=time;
          const t=window.lite.getRenderTaskGpuTimings(window.engine);
          if(t.status==='available'&&t.frameIndex!==last){last=t.frameIndex;samples.push(window.engine.gpuFrameTimeMs);
            for(const task of t.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
          if(++n<90)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
        const median=a=>a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)];
        return {gpuMs:median(samples),rafMs:median(raf),samples:samples.length,
          taskMs:Object.fromEntries(Object.entries(tasks).map(([k,v])=>[k,median(v)])),raw:{samples,raf,tasks}};
      });
      report.runs.push({view,round,mode,...info,...run});
      console.log(JSON.stringify({view,round,mode,gpuMs:run.gpuMs,geometryMs:run.taskMs['outdoor-mesh-blend-geometry'],blendMs:run.taskMs['outdoor-mesh-blending'],samples:run.samples}));
      if(round===0){
        // Keep full-quality timings separate from deterministic visual comparisons.
        await page.evaluate(()=>window.tasks.find(t=>t.name==='outdoor-taa').factor=1);
        await page.waitForTimeout(300);await page.screenshot({path:`${folder}/${view}-${mode}.png`});
        await page.evaluate(()=>window.tasks.find(t=>t.name==='outdoor-taa').factor=.15);
      }
    }
    if(errors.length)throw Error(errors.join('\n'));
    await context.close();
  }
  fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
}finally{await browser.close();}
