import {chromium} from '@playwright/test';
import fs from 'node:fs';
import {PNG} from 'pngjs';

const folder='artifacts/pg-grass-benchmark';fs.mkdirSync(folder,{recursive:true});
const frames=Number(process.env.CABIN_BENCH_FRAMES)||120,rounds=Number(process.env.CABIN_BENCH_ROUNDS)||3;
const views={meadow:[0,14,Math.PI,-.15],close:[4,8,Math.PI,-.6]};
const report={date:new Date().toISOString(),viewport:[1440,900],frames,rounds,
  conditions:'Same live Lite scene, both asset sets resident, fixed noon/camera/wind phase. Shared draw 36m and thinning 8-30m to 35%. Ours retains packed near/root/slope shading and native 7m/2m LOD; PG retains full geometry. Grass only; no flowers/clover. Coverage calibrated with rendered white alpha silhouettes, not cluster count. Compilation/loading/replanting excluded.',
  coverage:[],runs:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text()))errors.push(m.text());});
  await page.goto((process.env.CABIN_TEST_URL??'http://127.0.0.1:4173')+'/pg-plants.html?benchmark=1&ground=leafy');
  await page.waitForFunction(()=>document.getElementById('status')?.textContent!=='Loading reference plants',undefined,{timeout:120000});
  if(await page.locator('#status').innerText()!=='Plant test ready')throw Error(await page.locator('#message').innerText());
  await page.waitForFunction(()=>window.pgPlantBench.atmosphere.lighting.environmentStatus==='Environment light ready');
  report.adapter=await page.evaluate(async()=>{
    const p=window.pgPlantBench,url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    window.benchLite=await import(url);const L=window.benchLite;
    p.wind.state.advance=()=>{};Object.assign(p.wind.state.current,{speed:0,gustStrength:0});p.wind.state.time=0;p.wind.state.travel=0;
    p.scene.fixedDeltaMs=16.6667;document.getElementById('app').style.visibility='hidden';
    L.setGpuTimingEnabled(p.engine,true);await L.setRenderTaskGpuTimingEnabled(p.engine,true);
    const a=p.engine._device.adapterInfo;
    return {vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description,
      timestampSupported:L.isGpuTimingSupported(p.engine),taskTimingSupported:L.isRenderTaskGpuTimingSupported(p.engine),canvas:[p.engine.canvas.width,p.engine.canvas.height]};
  });
  if(!report.adapter.timestampSupported||!report.adapter.taskTimingSupported)throw Error('Hardware GPU timestamps unavailable; refuse to infer GPU cost from vsync FPS.');
  console.log(JSON.stringify({adapter:report.adapter}));
  await page.evaluate(async()=>{
    const p=window.pgPlantBench,L=window.benchLite;
    // A temporary white silhouette pass preserves source alpha, geometry and LOD.
    // Removed completely before timing so the probe adds no shader work to samples.
    const cache=new Map(),saved=new Map();p.coverageSaved=saved;
    await L.stopEngine(p.engine);
    for(const c of p.chunks)for(const pair of c.pairs)for(const mesh of [pair.mesh,pair.low]){if(!mesh)continue;
      const source=L.getMaterialSource(mesh.material);saved.set(mesh,mesh.material);
      let material=cache.get(source);if(!material){material=L.createPbrMaterial({...source,plugins:[...(source.plugins??[]),{
        name:'benchmark-white-silhouette',priority:2000,getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:'color=vec3f(1.0);'}:null,
      }]});cache.set(source,material);}mesh.material=material;
    }
    for(const material of cache.values())await L.rebuildMaterial(p.scene,material);
    p.coverageVisibility=new Map(p.scene.meshes.filter(m=>!m.name.startsWith('grass-chunk-')).map(m=>[m,m.visible]));
    p.coverageMode=true;L.onBeforeRender(p.scene,()=>{if(p.coverageMode)for(const mesh of p.coverageVisibility.keys())L.setMeshVisible(mesh,false);
      if(p.noPlants)for(const c of p.chunks)for(const pair of c.pairs){L.setMeshVisible(pair.mesh,false);if(pair.low)L.setMeshVisible(pair.low,false);}
    });
    p.coveragePipeline={bloom:p.pipeline.bloom.weight,contacts:p.pipeline.contacts.intensity,taa:p.pipeline.taa.factor};
    p.pipeline.bloom.weight=0;p.pipeline.contacts.intensity=0;p.pipeline.taa.factor=1;
    await L.startEngine(p.engine);
  });
  let maskThreshold;
  async function coverage(system,density,label,scale=system==='pg'?1.3:1){
    await page.evaluate(({system,density,scale})=>{const p=window.pgPlantBench;p.switchSystem(system);p.configure({density,scale,plant:'mix',drawDistance:36,thinning:.35,wind:0});},{system,density,scale});
    const measurements=[];
    for(const [view,pose] of Object.entries(views)){
      await page.evaluate(pose=>window.pgPlantBench.setView(...pose),pose);await page.waitForTimeout(350);
      const png=PNG.sync.read(await page.screenshot({path:label?`${folder}/mask-${label}-${view}.png`:undefined}));
      // HDR/display grading maps the fixed clear background and white differently
      // from 0/255. Calibrate once from PG, then use that same threshold for all sets.
      if(maskThreshold===undefined){const background=(png.data[0]+png.data[1]+png.data[2])/3;let foreground=0;
        for(let y=430;y<780;y+=2)for(let x=240;x<1200;x+=2){const i=(y*png.width+x)*4;foreground=Math.max(foreground,(png.data[i]+png.data[i+1]+png.data[i+2])/3);}
        if(foreground-background<8)throw Error('Silhouette mask has insufficient contrast');maskThreshold=(background+foreground)/2;report.maskLevels={background,foreground,threshold:maskThreshold};
      }
      let covered=0,total=0;
      for(let y=430;y<780;y+=2)for(let x=240;x<1200;x+=2){const i=(y*png.width+x)*4;covered+=Number((png.data[i]+png.data[i+1]+png.data[i+2])/3>maskThreshold);total++;}
      measurements.push({view,coverage:covered/total});
    }
    const value={system,density,scale,views:measurements,mean:measurements.reduce((s,m)=>s+m.coverage,0)/measurements.length};
    report.coverage.push(value);console.log(JSON.stringify({coverage:value}));return value.mean;
  }
  const target=await coverage('pg',4,'pg-default');
  if(await coverage('ours',0,'empty-mask')>.001)throw Error('Empty field must produce zero plant coverage');
  await coverage('ours',24,'ours-default');
  let matchedScale=1;
  while(await coverage('ours',64,undefined,matchedScale)<target-.01&&matchedScale<2)matchedScale+=.25;
  let lo=0,hi=64,best={density:24,error:Infinity};
  // Rendered alpha occupancy is a reproducible coverage proxy, not a claim of equal blade height/style.
  for(let i=0;i<6;i++){const density=(lo+hi)/2,value=await coverage('ours',density,undefined,matchedScale);if(Math.abs(value-target)<best.error)best={density,error:Math.abs(value-target)};if(value<target)lo=density;else hi=density;}
  const matchedDensity=best.density;await coverage('ours',matchedDensity,'ours-matched',matchedScale);report.matchedDensity=matchedDensity;report.matchedScale=matchedScale;report.coverageTarget=target;
  await page.evaluate(async()=>{
    const p=window.pgPlantBench,L=window.benchLite;await L.stopEngine(p.engine);
    p.coverageMode=false;for(const [mesh,material]of p.coverageSaved)mesh.material=material;
    for(const [mesh,visible]of p.coverageVisibility)L.setMeshVisible(mesh,visible!==false);
    p.pipeline.bloom.weight=p.coveragePipeline.bloom;
    p.pipeline.contacts.intensity=p.coveragePipeline.contacts;p.pipeline.taa.factor=p.coveragePipeline.taa;
    await L.startEngine(p.engine);
  });
  const profiles={pg:{system:'pg',density:4,scale:1.3},'ours-default':{system:'ours',density:24,scale:1},'ours-matched':{system:'ours',density:matchedDensity,scale:matchedScale},empty:{system:'pg',density:0,scale:1.3}};
  for(let round=0;round<rounds;round++)for(const [view,pose] of Object.entries(views))for(const name of round%2?Object.keys(profiles).reverse():Object.keys(profiles)){
    const profile=profiles[name];
    await page.evaluate(({profile,pose})=>{const p=window.pgPlantBench;p.switchSystem(profile.system);p.configure({...profile,plant:'mix',drawDistance:36,thinning:.35,wind:0});p.setView(...pose);},{profile,pose});
    await page.waitForTimeout(1200);
    const block=await page.evaluate(async frames=>{
      const p=window.pgPlantBench,L=window.benchLite,gpu=[],whole=[],raf=[],draws=[],tasks={};let last=-1,previous=0;
      await new Promise(resolve=>{let n=0;function frame(now){if(previous)raf.push(now-previous);previous=now;draws.push(p.engine.drawCallCount);
        const t=L.getRenderTaskGpuTimings(p.engine);if(t.status==='available'&&t.frameIndex!==last){last=t.frameIndex;gpu.push(t.totalDurationMs);whole.push(p.engine.gpuFrameTimeMs);for(const task of t.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
        if(++n<frames)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
      const pct=(values,p)=>values.toSorted((a,b)=>a-b)[Math.floor((values.length-1)*p)]??null;
      return {stats:p.stats,pose:{position:[p.scene.camera.position.x,p.scene.camera.position.y,p.scene.camera.position.z],target:[p.scene.camera.target.x,p.scene.camera.target.y,p.scene.camera.target.z]},
        gpuMs:{median:pct(gpu,.5),p95:pct(gpu,.95)},wholeGpuMs:{median:pct(whole,.5),p95:pct(whole,.95)},rafMs:{median:pct(raf,.5),p95:pct(raf,.95)},
        draws:pct(draws,.5),samples:gpu.length,taskMedians:Object.fromEntries(Object.entries(tasks).map(([name,t])=>[name,pct(t,.5)])),raw:{gpu,whole,raf}};
    },frames);
    if(block.samples<frames*.5)throw Error(`Too few GPU samples in ${name}/${view}: ${block.samples}`);
    report.runs.push({round,view,name,...profile,...block});console.log(JSON.stringify({round,view,name,gpu:block.gpuMs,whole:block.wholeGpuMs,stats:block.stats}));
    if(!round)await page.screenshot({path:`${folder}/${name}-${view}.png`});
    fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
    if(errors.length)throw Error(errors.join('\n'));
  }
  const summaries=[];
  for(const view of Object.keys(views))for(const name of Object.keys(profiles)){
    const runs=report.runs.filter(r=>r.view===view&&r.name===name),median=a=>a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)];
    summaries.push({view,name,density:profiles[name].density,gpuMs:median(runs.map(r=>r.gpuMs.median)),sceneGpuMs:median(runs.map(r=>r.taskMedians['outdoor-scene'])),drawCalls:median(runs.map(r=>r.draws))});
  }
  report.summary=summaries;fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));console.log(JSON.stringify({summary:summaries}));
}finally{await browser.close();}
