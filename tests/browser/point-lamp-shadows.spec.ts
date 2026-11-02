import {expect,test} from '@playwright/test';
import {PNG} from 'pngjs';
import fs from 'node:fs';

test('point lamps cast cached omnidirectional shadows without camera-driven redraws',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline|Error while parsing WGSL/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.shadowProbe={scene,engine,lighting:atmosphere.lighting,wind,lampShadows,cabin,streetLight,cabinLamp};${marker}`)});
  });
  await page.goto('/installations.html');await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  await page.evaluate(`(async()=>{
    const p=window.shadowProbe,{setMeshVisible,getFrameGraph}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    p.lighting.update({...p.lighting.settings,hour:0,autoCycle:false});p.wind.update({...p.wind.settings,enabled:false});
    for(const mesh of p.scene.meshes)if(/grass-chunk|lilac-chunk|green-bush-chunk|fir-|maple-/.test(mesh.name))setMeshVisible(mesh,false);
    const c=p.scene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-3,y:2.5,z:5});Object.assign(c.target,{x:-3,y:.7,z:-4});
    const taa=getFrameGraph(p.scene)._tasks.find(t=>t.name==='outdoor-taa');taa.factor=1;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  })()`);
  await page.waitForTimeout(1500);
  const stats=()=>page.evaluate(`({renders:window.shadowProbe.lampShadows.faceRenders,size:window.shadowProbe.lampShadows.mapSize,casters:window.shadowProbe.lampShadows.groups.map(g=>g.casters.size),valid:window.shadowProbe.lampShadows.groups.map(g=>g.valid)})`);
  const initial=await stats();expect(initial.size).toBe(256);expect(initial.valid).toEqual([true,true]);expect(initial.casters.every((n:number)=>n>0)).toBe(true);
  await page.evaluate('window.shadowProbe.lampShadows.setEnabled(false)');await page.waitForTimeout(250);
  const before=PNG.sync.read(await page.screenshot({path:'artifacts/point-shadows-off.png'}));
  await page.evaluate('window.shadowProbe.lampShadows.setEnabled(true)');await page.waitForTimeout(250);
  const after=PNG.sync.read(await page.screenshot({path:'artifacts/point-shadows-on.png'}));
  let darker=0,delta=0;for(let y=250;y<850;y++)for(let x=200;x<1050;x++){
    const i=(y*before.width+x)*4,d=(before.data[i]+before.data[i+1]+before.data[i+2])-(after.data[i]+after.data[i+1]+after.data[i+2]);if(d>12)darker++;delta+=Math.max(0,d);
  }
  console.log(JSON.stringify({initial,darker,meanDarkening:delta/(600*850*3)}));expect(darker).toBeGreaterThan(150);
  if(process.env.CABIN_BENCHMARK_POINT_SHADOWS==='1'){
  const benchmark=await page.evaluate(`(async()=>{
    const p=window.shadowProbe,L=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    L.setGpuTimingEnabled(p.engine,true);await L.setRenderTaskGpuTimingEnabled(p.engine,true);
    const runs=[];
    for(const enabled of [false,true,true,false]){
      p.lampShadows.setEnabled(enabled);
      await new Promise(resolve=>{let n=0;function tick(){if(++n<20)requestAnimationFrame(tick);else resolve();}requestAnimationFrame(tick);});
      const gpu=[],beauty=[],raf=[];let previous=0,last=-1;
      await new Promise(resolve=>{let n=0;function tick(time){
        if(previous)raf.push(time-previous);previous=time;
        const timings=L.getRenderTaskGpuTimings(p.engine);
        if(timings.status==='available'&&timings.frameIndex!==last){last=timings.frameIndex;gpu.push(p.engine.gpuFrameTimeMs);
          const main=timings.tasks.find(t=>t.name==='outdoor-scene');if(main)beauty.push(main.durationMs);}
        if(++n<60)requestAnimationFrame(tick);else resolve();
      }requestAnimationFrame(tick);});
      const median=a=>a.length?a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)]:null;
      runs.push({enabled,gpuMs:median(gpu),beautyMs:median(beauty),rafMs:median(raf),samples:gpu.length,raw:{gpu,beauty,raf}});
    }
    p.lampShadows.setEnabled(true);return {adapter:p.engine._device.adapterInfo,runs};
  })()`);
  fs.writeFileSync('artifacts/point-lamp-shadows-benchmark.json',JSON.stringify({viewport:[1440,900],conditions:'Night, same scene and camera, 256px cube faces, cached solid-object shadows; four runs in off/on/on/off order. GPU medians are hardware-specific; refresh cost excluded.',...benchmark},null,2));
  console.log('Point shadow benchmark',JSON.stringify(benchmark.runs.map((r:{enabled:boolean;gpuMs:number;beautyMs:number;samples:number})=>({enabled:r.enabled,gpuMs:r.gpuMs,beautyMs:r.beautyMs,samples:r.samples}))));
  }
  await page.evaluate(`window.shadowProbe.scene.camera.position.x+=.5;`);await page.waitForTimeout(250);
  expect((await stats()).renders).toBe(initial.renders);
  await page.evaluate(`window.shadowProbe.cabin.placement.position.x+=.1;`);await page.waitForTimeout(250);
  expect((await stats()).renders).toBeGreaterThan(initial.renders);
  await page.locator('#lights-toggle').click();await page.locator('#lights-selection').selectOption({label:'Street lamp · point'});
  await expect(page.locator('#lights-shadows')).toBeChecked();await page.locator('#lights-shadows').uncheck();
  await expect.poll(async()=>page.evaluate('window.shadowProbe.lampShadows.groups[1].valid')).toBe(false);
  await page.locator('#lights-shadows').check();await expect.poll(async()=>page.evaluate('window.shadowProbe.lampShadows.groups[1].valid')).toBe(true);
  expect(errors).toEqual([]);
});
