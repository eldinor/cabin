import {chromium} from '@playwright/test';
import fs from 'node:fs';

const candidate=process.argv[2]??'compact-shadows';
if(!['compact-shadows','matte-distant','packed-near'].includes(candidate))throw Error('Unknown grass candidate');
const folder=`artifacts/grass-${candidate}-benchmark`;fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={date:new Date().toISOString(),viewport:[1440,900],frames:45,rounds:2,
  candidate,conditions:`Original versus ${candidate} on ordinary grass ${candidate==='packed-near'?'LOD0':'LOD1'}. Fresh scenes, same adapter/settings/placements/LOD, fixed wind phase. AB/BA. Raw fresh GPU snapshots; startup excluded.`,runs:[]};
try{
  for(let round=0;round<2;round++)for(const compact of round?[true,false]:[false,true]){
    const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    if(!compact)await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text();
      if(!body.includes('atmosphere.grassShadowFilter'))throw Error('Original shader fixture did not apply');
      await route.fulfill({response,body:body.replace('atmosphere.grassShadowFilter','undefined')});});
    await page.route('**/src/grass-material-variants.ts*',async route=>{const response=await route.fetch(),body=await response.text();
      if(!/(GRASS_MATERIAL_MODE\s*=\s*)["'][^"']+["']/.test(body))throw Error('Candidate fixture did not apply');
      const patched=body.replace(/(GRASS_MATERIAL_MODE\s*=\s*)["'][^"']+["']/,`$1"${compact?candidate:'original'}"`);await route.fulfill({response,body:patched});});
    await page.route('**/src/grass.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,
      body:(await response.text()).replace('export async function addInstallationGrass(','async function buildGrass(')+
        '\nexport async function addInstallationGrass(...args){const c=await buildGrass(...args);window.g=c;window.s=args[1];window.e=args[0];return c;}'});});
    await page.goto('http://127.0.0.1:4173/installations.html');await page.locator('#status').filter({hasText:'Test ground ready'}).waitFor({timeout:60000});
    const adapter=await page.evaluate(`(async()=>{const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
      window.L=await import(url);await window.L.setRenderTaskGpuTimingEnabled(window.e,true);
      const {WindState}=await import('/src/wind-settings.ts');WindState.prototype.advance=function(){this.time=0;this.travel=0;};
      const c=window.s.camera;c.position.set=()=>{};c.target.set=()=>{};
      const a=window.e._device.adapterInfo;return {vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description};})()`);
    if(report.adapter&&JSON.stringify(report.adapter)!==JSON.stringify(adapter))throw Error('Adapter changed; comparison invalid');
    report.adapter=adapter;console.log(JSON.stringify({round,compact,adapter}));await page.screenshot();
    for(const view of ['yard','clearing'])for(const motion of ['still','turn','walk']){
      await page.evaluate(view=>{const c=window.s.camera;
        const p=view==='yard'?{x:-8,y:1.65,z:-3}:{x:-3,y:1.1,z:-4},t=view==='yard'?{x:-8,y:.3,z:-19}:{x:-3,y:.1,z:-16};
        window.pose={p,t};Object.assign(c.position,p);Object.assign(c.target,t);},view);
      await page.waitForTimeout(700);
      const data=await page.evaluate(async motion=>{const gpu=[],scene=[],cadence=[],draws=[];let previous=-1,last=0;
        await new Promise(resolve=>{let n=0;function frame(time){if(last)cadence.push(time-last);last=time;
          const t=window.L.getRenderTaskGpuTimings(window.e);if(t.status==='error')throw Error(t.error);
          if(t.status==='available'&&t.frameIndex!==previous){previous=t.frameIndex;gpu.push(t.totalDurationMs);const s=t.tasks.find(x=>x.name==='outdoor-scene');
            if(s)scene.push(s.durationMs);draws.push(window.e.drawCallCount);}
          const c=window.s.camera,p=window.pose.p,target=window.pose.t;
          if(motion==='walk'){Object.assign(c.position,{x:p.x+n*.02});Object.assign(c.target,{x:target.x+n*.02});}
          if(motion==='turn'){const angle=n*.002,dx=target.x-p.x,dz=target.z-p.z;
            Object.assign(c.target,{x:p.x+dx*Math.cos(angle)+dz*Math.sin(angle),z:p.z+dz*Math.cos(angle)-dx*Math.sin(angle)});}
          if(++n<45)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
        const median=a=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)];
        return {gpuMs:median(gpu),sceneMs:median(scene),rafMs:median(cadence),draws:median(draws),samples:gpu.length,
          uniqueTimings:new Set(gpu).size,stats:window.g.stats,raw:{gpu,scene,cadence}};},motion);
      if(data.samples<10||data.uniqueTimings<5)throw Error('Insufficient fresh GPU samples');
      report.runs.push({round,view,motion,compact,...data});console.log(JSON.stringify({...report.runs.at(-1),raw:undefined}));
      if(!round&&motion==='still')await page.screenshot({path:`${folder}/${view}-${compact?'compact':'original'}.png`});
      fs.writeFileSync(`${folder}/results.json`,JSON.stringify(report,null,2));
    }
    if(errors.length)throw Error(errors.join('\n'));await context.close();
  }
}finally{await browser.close();}
