import {chromium} from '@playwright/test';
import fs from 'node:fs';
const folder='artifacts/fir-impostor-benchmark';fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={date:'2026-10-18',viewport:[1440,900],frames:90,browser:browser.version(),conditions:'Same placements, settings, maples, wind disabled, lighting and postprocesses. Baseline retains native fir mesh LODs and their shadow casters. Impostors replace distant fir meshes and their casters across size-dependent 8 m bands: start=max(24,height*4.3,nativeLodDistance+nativeLodBand+8). Two rounds, reversed order. Median GPU/task timings; no FPS inference.',runs:[]};
let placementReference;
try{
  for(let round=0;round<2;round++)for(const mode of round?['impostors','baseline']:['baseline','impostors']){
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!m.text().includes('powerPreference'))errors.push(m.text());});
    let patched=false;
    await page.route('**/src/trees.ts*',async route=>{const response=await route.fetch();let body=await response.text();
      if(!/const FIR_IMPOSTORS_ENABLED\s*=\s*true;/.test(body))throw Error('Fir benchmark flag missing');
      if(mode==='baseline')body=body.replace(/const FIR_IMPOSTORS_ENABLED\s*=\s*true;/,'const FIR_IMPOSTORS_ENABLED = false;');
      body=body.replace('export async function addInstallationTrees(','async function buildTrees(')+
        '\nexport async function addInstallationTrees(...args){const result=await buildTrees(...args);window.benchFirs=result;window.benchWorld=args[2];return result;}';patched=true;await route.fulfill({response,body});
    });
    await page.goto('http://127.0.0.1:4173/installations.html');await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
    if(!patched||await page.locator('#status').textContent()!=='Test ground ready')throw Error('Scene failed: '+errors.join('\n'));
    await page.locator('#wind-toggle').click();await page.locator('#wind-enabled').uncheck();await page.locator('#wind-close').click();
    const info=await page.evaluate(`(async()=>{
      const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;window.L=await import(url);
      window.scene=window.benchWorld._scene;window.engine=window.scene.surface.engine;
      window.scene.camera.position.set=()=>{};window.scene.camera.target.set=()=>{};
      window.L.setGpuTimingEnabled(window.engine,true);await window.L.setRenderTaskGpuTimingEnabled(window.engine,true);
      const a=window.engine._device.adapterInfo;return {adapter:{vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description},treeCount:window.benchFirs.placements.length,placements:window.benchFirs.placements};
    })()`);
    const fingerprint=JSON.stringify(info.placements);if(placementReference&&fingerprint!==placementReference)throw Error('Benchmark fir placements differ');placementReference=fingerprint;
    for(const view of ['yard','woodland']){
      await page.evaluate(view=>{const c=window.scene.camera,p=view==='yard'?[-8,1.65,-3]:[-47,10,21],t=view==='yard'?[-28,6,-40]:[-21,3,-27];['x','y','z'].forEach((k,i)=>{c.position[k]=p[i];c.target[k]=t[i];});},view);
      await page.waitForTimeout(1800);
      const run=await page.evaluate(async()=>{
        const gpu=[],raf=[],tasks={};let last=-1,previous=0;
        await new Promise(resolve=>{let n=0;function frame(time){if(previous)raf.push(time-previous);previous=time;const t=window.L.getRenderTaskGpuTimings(window.engine);
          if(t.status==='available'&&t.frameIndex!==last){last=t.frameIndex;gpu.push(window.engine.gpuFrameTimeMs);for(const task of t.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
          if(++n<90)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
        const median=a=>a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)];return {gpuMs:median(gpu),rafMs:median(raf),taskMs:Object.fromEntries(Object.entries(tasks).map(([k,v])=>[k,median(v)])),samples:gpu.length,stats:window.benchFirs.stats,raw:{gpu,raf,tasks}};
      });
      if(!run.samples)throw Error('GPU timestamps unavailable');report.runs.push({round,mode,view,...info,...run});
      console.log(JSON.stringify({round,mode,view,gpuMs:run.gpuMs,beautyMs:run.taskMs['outdoor-scene'],stats:run.stats,samples:run.samples}));
      if(round===0)await page.screenshot({path:`${folder}/${view}-${mode}.png`});
    }
    if(errors.length)throw Error(errors.slice(0,8).join('\n'));await context.close();
    fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
  }
}finally{await browser.close();}
