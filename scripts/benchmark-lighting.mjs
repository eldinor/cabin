import {chromium} from '@playwright/test';
import fs from 'node:fs';
const label=process.argv[2]??'baseline',folder=`artifacts/lighting-upgrade/${label}`;fs.mkdirSync(folder,{recursive:true});
const views=[
 ['yard',[-8,1.65,-3],[-8,2,-16]],['forest',[-28,3,-22],[-39,4,-35]],
 ['backlit',[-20,2,-30],[-5,9,3]],['shore',[-45,.7,22.3],[-65,.5,42.3]],
 ['water',[2,1,-13],[30,.6,-13]],['island',[-24,85,-78],[-24,0,-11]]
].filter(view=>!process.argv[3]||process.argv[3].split(',').includes(view[0]));
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={label,date:new Date().toISOString(),viewport:[1440,900],frames:60,views,conditions:'Fresh storage; noon defaults; wind disabled; same deterministic placements. Still, yaw turn and 2m/s camera translation. Startup excluded. GPU timestamps, not inferred FPS.',runs:[]};
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/src/outdoor-lighting.ts*',async route=>{const response=await route.fetch();const body=(await response.text()).replace('export function createOutdoorLighting(','function buildOutdoorLighting(')+
  '\nexport function createOutdoorLighting(...args){const result=buildOutdoorLighting(...args);window.benchLighting=result;window.benchScene=args[0];return result;}';await route.fulfill({response,body});});
 await page.goto('http://127.0.0.1:4173/installations.html');await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Test ground ready',{timeout:60000});
 await page.locator('#wind-toggle').click();await page.locator('#wind-enabled').uncheck();await page.locator('#wind-close').click();
 report.adapter=await page.evaluate(`(async()=>{const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
  window.L=await import(url);window.benchEngine=window.benchScene.surface.engine;window.benchScene.camera.position.set=()=>{};window.benchScene.camera.target.set=()=>{};
  window.L.setGpuTimingEnabled(window.benchEngine,true);await window.L.setRenderTaskGpuTimingEnabled(window.benchEngine,true);
  const a=window.benchEngine._device.adapterInfo;return {vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description};})()`);
 console.log(JSON.stringify({label,adapter:report.adapter}));
 report.settings=await page.evaluate(()=>window.benchLighting.settings);
 await page.screenshot();
 for(const [name,p,t] of views){
  for(const motion of ['still','turn','walk']){
   await page.evaluate(({p,t})=>{const c=window.benchScene.camera;Object.assign(c.position,{x:p[0],y:p[1],z:p[2]});Object.assign(c.target,{x:t[0],y:t[1],z:t[2]});},{p,t});
   await page.waitForTimeout(500);
   const run=await page.evaluate(async({motion,p,t})=>{
    const gpu=[],raf=[],tasks={},c=window.benchScene.camera;let last=-1,previous=0,start=0;
    await new Promise(resolve=>{let n=0;const frame=time=>{if(!start)start=time;if(previous)raf.push(time-previous);previous=time;
     const elapsed=(time-start)/1000;
     if(motion==='turn'){const a=elapsed*.12,dx=t[0]-p[0],dz=t[2]-p[2];Object.assign(c.target,{x:p[0]+dx*Math.cos(a)+dz*Math.sin(a),z:p[2]+dz*Math.cos(a)-dx*Math.sin(a)});}
     if(motion==='walk'){const dx=t[0]-p[0],dz=t[2]-p[2],len=Math.hypot(dx,dz),distance=elapsed*2;
      Object.assign(c.position,{x:p[0]+dx/len*distance,z:p[2]+dz/len*distance});Object.assign(c.target,{x:t[0]+dx/len*distance,z:t[2]+dz/len*distance});}
     const timings=window.L.getRenderTaskGpuTimings(window.benchEngine);
     if(timings.status==='available'&&timings.frameIndex!==last){last=timings.frameIndex;gpu.push(window.benchEngine.gpuFrameTimeMs);for(const task of timings.tasks)(tasks[task.name]??=[]).push(task.durationMs);}
     if(++n<60)requestAnimationFrame(frame);else resolve();};requestAnimationFrame(frame);});
    const median=a=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)];
    return {gpuMs:median(gpu),rafMs:median(raf),samples:gpu.length,taskMs:Object.fromEntries(Object.entries(tasks).map(([k,v])=>[k,median(v)])),raw:{gpu,raf,tasks}};
   },{motion,p,t});
   report.runs.push({view:name,motion,...run});console.log(JSON.stringify({label,view:name,motion,gpuMs:run.gpuMs,samples:run.samples}));
   if(motion==='still')await page.screenshot({path:`${folder}/${name}.png`});
   fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();}
