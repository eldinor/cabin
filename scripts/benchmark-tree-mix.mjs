import {chromium} from '@playwright/test';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const folder='artifacts/tree-mix-benchmark';fs.mkdirSync(folder,{recursive:true});
const frames=120,views=[
  {name:'yard',position:[-8,1.65,-3],target:[-22,6,-35]},
  {name:'woodland',position:[-38,5,-22],target:[-21,8,-40]},
  {name:'edge',position:[-47,10,21],target:[-21,3,-27]},
];
const report={date:new Date().toISOString(),viewport:[1440,900],frames,views,conditions:'Fresh isolated storage; noon defaults, wind disabled, fixed 60Hz simulation. Same tree roots/count/headings and approximate heights; same other plant placements. Each run warms up before sampling. Static views and deterministic 120-frame walk+turn path at the same sample indices, independent of rendering speed. Two counterbalanced rounds. GPU timestamps and RAF intervals; no inferred FPS. Existing fir/maple LOD and draw-distance policies retained, so results describe the complete replacement rather than pure species cost.',runs:[]};
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
report.browser=browser.version();let reference;
const median=values=>{const a=values.toSorted((x,y)=>x-y),middle=Math.floor(a.length/2);return a.length%2?a[middle]:(a[middle-1]+a[middle])/2;};
try{
  for(let round=0;round<2;round++)for(const mode of round?['fir-only','mixed']:['mixed','fir-only']){
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
    await context.addInitScript(()=>localStorage.setItem('installation-wind-settings',JSON.stringify({version:1,wind:{enabled:false,speed:3,direction:90,gustStrength:2,gustInterval:8,gustSize:20,turbulence:.2,seed:62419,grass:1,clover:1,flowers:1,bushes:1,trees:1}})));
    const page=await context.newPage(),errors=[],resources=[];let patched=false;
    page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    page.on('request',request=>{if(/\/trees\//.test(request.url()))resources.push(new URL(request.url()).pathname);});
    await page.route('**/src/installations.ts*',async route=>{
      const response=await route.fetch();let body=await response.text();
      if(!/const FIR_ONLY_FOREST\s*=\s*(?:true|false);/.test(body))throw Error('Forest benchmark switch missing');
      body=body.replace(/const FIR_ONLY_FOREST\s*=\s*(?:true|false);/,`const FIR_ONLY_FOREST = ${mode==='fir-only'};`);
      const marker='await registerSceneWithShadowSupport(scene);';if(!body.includes(marker))throw Error('Benchmark scene marker missing');
      body=body.replace(marker,`window.treeBench={scene,engine,trees,maples,greenBushes,bushes,grass,wind,atmosphere,terrain};${marker}`);patched=true;
      await route.fulfill({response,body});
    });
    await page.goto('http://127.0.0.1:4173/installations.html');
    await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:90000});
    if(!patched||await page.locator('#status').textContent()!=='Test ground ready')throw Error('Scene failed: '+errors.join('\n'));
    await page.waitForFunction(()=>window.treeBench.atmosphere.lighting.environmentStatus==='Environment light ready',{timeout:30000});
    const info=await page.evaluate(`(async()=>{
      const b=window.treeBench,url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
      const L=await import(url);b.L=L;b.scene.fixedDeltaMs=1000/60;
      b.scene.camera.position.set=()=>{};b.scene.camera.target.set=()=>{};
      document.querySelector('#app').style.visibility='hidden';
      L.setGpuTimingEnabled(b.engine,true);await L.setRenderTaskGpuTimingEnabled(b.engine,true);
      const adapter=b.engine._device.adapterInfo;
      return {adapter:{vendor:adapter.vendor,architecture:adapter.architecture,device:adapter.device,description:adapter.description},
        trees:b.trees.stats,originalFirs:b.trees.basePlacements,originalMaples:b.maples?.placements??b.trees.replacedMaplePlacements,
        greenBushes:b.greenBushes.placements,bushes:b.bushes.placements,grass:b.grass.stats,lighting:b.atmosphere.lighting.settings,
        mapleMeshes:b.scene.meshes.filter(m=>m.name.startsWith('maple-chunk-')).length,
        treeCount:b.trees.placements.length+(b.maples?.placements.length??0),canvas:[b.engine.canvas.width,b.engine.canvas.height]};
    })()`);
    if(/swiftshader|software/i.test(JSON.stringify(info.adapter)))throw Error('Software GPU detected; hardware comparison required');
    const fingerprint=createHash('sha256').update(JSON.stringify([info.originalFirs,info.originalMaples,info.greenBushes,info.bushes,info.treeCount])).digest('hex');
    if(reference&&reference!==fingerprint)throw Error('Tree roots/count or surrounding plant placements changed between modes');reference=fingerprint;
    info.placementFingerprint=fingerprint;info.mapleAssetRequested=resources.some(path=>path.endsWith('/maples.glb'));
    if(info.mapleAssetRequested!==(mode==='mixed'))throw Error('Unexpected maple asset load');
    console.log(JSON.stringify({round,mode,treeCount:info.treeCount,replacedMaples:info.originalMaples.length,adapter:info.adapter}));
    for(const view of views)for(const motion of ['still','walk-turn']){
      const pose=()=>page.evaluate(({view})=>{const c=window.treeBench.scene.camera;['x','y','z'].forEach((key,i)=>{c.position[key]=view.position[i];c.target[key]=view.target[i];});},{view});
      await pose();await page.waitForTimeout(1200);
      const sample=await page.evaluate(async({view,motion,frames})=>{
        const b=window.treeBench,c=b.scene.camera,gpu=[],whole=[],raf=[],draws=[],tasks={};let last=-1,previous=0;
        const setPose=index=>{
          const phase=index/(frames-1),angle=motion==='still'?0:phase*.3,distance=motion==='still'?0:phase*2;
          const dx=view.target[0]-view.position[0],dz=view.target[2]-view.position[2],length=Math.hypot(dx,dz);
          c.position.x=view.position[0]+dx/length*distance;c.position.z=view.position[2]+dz/length*distance;c.position.y=view.position[1];
          c.target.x=c.position.x+dx*Math.cos(angle)+dz*Math.sin(angle);c.target.z=c.position.z+dz*Math.cos(angle)-dx*Math.sin(angle);c.target.y=view.target[1];
        };
        // Warm the same path before measurement so LOD pipeline compilation is excluded.
        await new Promise(resolve=>{let i=0;function warm(){setPose(i);if(++i<frames)requestAnimationFrame(warm);else resolve();}requestAnimationFrame(warm);});
        setPose(0);await new Promise(resolve=>setTimeout(resolve,300));
        await new Promise(resolve=>{let i=0;function frame(time){
          if(previous)raf.push(time-previous);previous=time;draws.push(b.engine.drawCallCount);
          const timing=b.L.getRenderTaskGpuTimings(b.engine);
          if(timing.status==='error')throw Error(timing.error);
          if(timing.status==='available'&&timing.frameIndex!==last){last=timing.frameIndex;gpu.push(timing.totalDurationMs);whole.push(b.engine.gpuFrameTimeMs);for(const task of timing.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
          setPose(i);if(++i<frames)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
        const percentile=(array,p)=>array.toSorted((a,b)=>a-b)[Math.floor((array.length-1)*p)]??null;
        return {gpuMs:percentile(gpu,.5),gpuP95:percentile(gpu,.95),wholeGpuMs:percentile(whole,.5),rafMs:percentile(raf,.5),rafP95:percentile(raf,.95),drawCalls:percentile(draws,.5),
          samples:gpu.length,taskMs:Object.fromEntries(Object.entries(tasks).map(([key,value])=>[key,percentile(value,.5)])),raw:{gpu,whole,raf,draws,tasks}};
      },{view,motion,frames});
      if(sample.samples<frames*.8)throw Error('Too few GPU timestamp samples');
      report.runs.push({round,mode,view:view.name,motion,...info,...sample});
      fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
      console.log(JSON.stringify({round,mode,view:view.name,motion,gpuMs:sample.gpuMs,rafMs:sample.rafMs,drawCalls:sample.drawCalls,samples:sample.samples}));
      if(round===0&&motion==='still'){await pose();await page.waitForTimeout(400);await page.screenshot({path:`${folder}/${view.name}-${mode}.png`});}
    }
    if(errors.length)throw Error(errors.slice(0,10).join('\n'));await context.close();
  }
  report.summary=views.flatMap(view=>['still','walk-turn'].map(motion=>{
    const selected=report.runs.filter(run=>run.view===view.name&&run.motion===motion),a=selected.filter(r=>r.mode==='mixed'),b=selected.filter(r=>r.mode==='fir-only');
    const mixedMs=median(a.map(r=>r.gpuMs)),firOnlyMs=median(b.map(r=>r.gpuMs));
    return {view:view.name,motion,mixedMs,firOnlyMs,changePercent:(firOnlyMs/mixedMs-1)*100,mixedDraws:median(a.map(r=>r.drawCalls)),firOnlyDraws:median(b.map(r=>r.drawCalls))};
  }));
  fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));console.log('SUMMARY '+JSON.stringify(report.summary));
}finally{await browser.close();}
