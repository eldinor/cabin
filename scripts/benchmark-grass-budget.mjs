import {chromium} from '@playwright/test';
import fs from 'node:fs';

// Compare budgets in the same live scene and reverse order on the second round.
// Both budgets use the current fixed candidate grid and the same renderer/assets.
const folder='artifacts/grass-budget';fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={date:new Date().toISOString(),viewport:[1440,900],frames:90,rounds:2,
  conditions:'Same live scene/adapter, noon, wind disabled, current candidate grid. Reversed budget order. GPU medians; startup/replanting excluded.',runs:[]};
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('**/src/grass.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,
    body:(await response.text()).replace('export async function addInstallationGrass(','async function buildGrass(')+
      '\nexport async function addInstallationGrass(...args){const c=await buildGrass(...args);window.grassBench=c;window.grassScene=args[1];window.grassEngine=args[0];return c;}'});});
  await page.goto('http://127.0.0.1:4173/installations.html');await page.locator('#status').filter({hasText:'Test ground ready'}).waitFor({timeout:60000});
  await page.locator('#wind-toggle').click();await page.locator('#wind-enabled').uncheck();await page.locator('#wind-close').click();
  report.adapter=await page.evaluate(`(async()=>{const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    window.L=await import(url);window.L.setGpuTimingEnabled(window.grassEngine,true);await window.L.setRenderTaskGpuTimingEnabled(window.grassEngine,true);
    const camera=window.grassScene.camera;camera.position.set=()=>{};camera.target.set=()=>{};
    window.newGrass={...window.grassBench.settings};window.oldGrass={...window.newGrass,density:20,lodDistance:12,lodBand:3,drawDistance:35,thinningStart:8,thinningEnd:28,farDensity:.3};
    const a=window.grassEngine._device.adapterInfo;return {vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description};})()`);
  console.log(JSON.stringify({adapter:report.adapter}));
  for(let round=0;round<2;round++)for(const view of ['yard','meadow'])for(const budget of round?['new','old']:['old','new']){
    await page.evaluate(({view,budget})=>{const c=window.grassScene.camera;
      Object.assign(c.position,view==='yard'?{x:-8,y:1.65,z:-3}:{x:-18,y:1.65,z:-5});
      Object.assign(c.target,view==='yard'?{x:-8,y:.3,z:-19}:{x:-20,y:.3,z:-27});
      window.grassBench.update(window[budget+'Grass']);},{view,budget});
    await page.waitForTimeout(1200);
    const data=await page.evaluate(async()=>{const samples=[];let previous=-1;
      await new Promise(resolve=>{let n=0;function frame(){const t=window.L.getRenderTaskGpuTimings(window.grassEngine);
        if(t.status==='available'&&t.frameIndex!==previous){previous=t.frameIndex;samples.push(window.grassEngine.gpuFrameTimeMs);}
        if(++n<90)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
      return {gpuMs:samples.toSorted((a,b)=>a-b)[Math.floor(samples.length/2)],samples:samples.length,stats:window.grassBench.stats};});
    report.runs.push({round,view,budget,...data});console.log(JSON.stringify(report.runs.at(-1)));
    if(!round)await page.screenshot({path:`${folder}/${view}-${budget}.png`});
    fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
  }
  if(errors.length)throw Error(errors.join('\n'));
}finally{await browser.close();}
