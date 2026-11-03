import {expect,test} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';

test('entrance detail pass renders in bounded batches, follows the cabin and culls at distance',async({page})=>{
  test.setTimeout(180000);mkdirSync('artifacts/entrance-details',{recursive:true});
  let enabled=false;const errors:string[]=[],runs:unknown[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addInitScript(()=>localStorage.setItem('installation-wind-settings',JSON.stringify({version:1,wind:{enabled:false,speed:3,direction:90,gustStrength:2,gustInterval:8,gustSize:20,turbulence:.2,seed:62419,grass:1,clover:1,flowers:1,bushes:1,trees:1}})));
  await page.route('**/src/entrance-detail-layout.ts*',async route=>{const response=await route.fetch(),body=await response.text();await route.fulfill({response,body:body.replace(/const ENTRANCE_DETAILS_ENABLED\s*=\s*true/,`const ENTRANCE_DETAILS_ENABLED = ${enabled}`)});});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.entranceProbe={scene,engine,cabin,entranceDetails,decals,atmosphere};${marker}`)});
  });
  for(const mode of process.env.CABIN_DETAIL_VISUAL_ONLY?['after']:['before','after','before-repeat']){
    enabled=mode==='after';await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
    await page.waitForFunction(()=>(window as any).entranceProbe.atmosphere.lighting.environmentStatus==='Environment light ready',{timeout:30000});
    const info=await page.evaluate(async()=>{
      const p=(window as any).entranceProbe,url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js'))!.name;
      p.L=await import(/* @vite-ignore */url);p.scene.fixedDeltaMs=1000/60;
      const c=p.scene.camera,d=p.cabin.door.closedPlane();c.position.set=()=>{};c.target.set=()=>{};
      Object.assign(c.position,{x:d.center.x-d.normal.x*6.5+d.right.x*2.7,y:1.8,z:d.center.z-d.normal.z*6.5+d.right.z*2.7});
      Object.assign(c.target,{x:d.center.x-d.normal.x*2.8,y:.12,z:d.center.z-d.normal.z*2.8});
      document.getElementById('app')!.style.visibility='hidden';p.L.setGpuTimingEnabled(p.engine,true);await p.L.setRenderTaskGpuTimingEnabled(p.engine,true);
      const a=p.engine._device.adapterInfo;
      return {adapter:{vendor:a.vendor,architecture:a.architecture,device:a.device,description:a.description},stats:p.entranceDetails.stats,decals:p.decals.meshes.length};
    });
    expect(info.stats.instances).toBe(enabled?137:0);expect(info.stats.batches).toBe(enabled?4:0);
    await page.waitForTimeout(900);
    if(mode!=='before-repeat')await page.screenshot({path:`artifacts/entrance-details/${mode}.png`});
    const timings=await page.evaluate(async()=>{
      const p=(window as any).entranceProbe,gpu:number[]=[],draws:number[]=[];let last=-1;
      await new Promise<void>(resolve=>{let frames=0;function sample(){const t=p.L.getRenderTaskGpuTimings(p.engine);
        if(t.status==='available'&&t.frameIndex!==last){last=t.frameIndex;gpu.push(t.totalDurationMs);}
        draws.push(p.engine.drawCallCount);if(++frames<100)requestAnimationFrame(sample);else resolve();}requestAnimationFrame(sample);});
      const median=(a:number[])=>a.toSorted((a,b)=>a-b)[Math.floor(a.length/2)]??null;
      return {gpuMs:median(gpu),samples:gpu.length,draws:median(draws)};
    });
    runs.push({mode,...info,...timings});console.log(JSON.stringify({mode,...timings}));
    if(enabled){
      const moved=await page.evaluate(()=>{const p=(window as any).entranceProbe,batch=p.scene.meshes.find((m:any)=>m.name==='entrance-debris-wood'),beforeX=batch.thinInstances.matrices[12];
        p.cabin.placement.position.x+=1;p.cabin.refreshCollision();p.decals.refresh();p.entranceDetails.refresh();
        p.scene.camera.position.x+=40;return {movementX:batch.thinInstances.matrices[12]-beforeX,stats:p.entranceDetails.stats};});
      expect(moved.stats.instances).toBe(137);
      expect(moved.movementX).toBeCloseTo(1,4);
      await page.waitForTimeout(200);expect(await page.evaluate(()=>(window as any).entranceProbe.entranceDetails.stats.active)).toBe(0);
    }
  }
  writeFileSync(`artifacts/entrance-details/${process.env.CABIN_DETAIL_VISUAL_ONLY?'visual-review':'comparison'}.json`,JSON.stringify({conditions:'1440x900, noon, wind disabled, fixed camera, 100 warmed frames per run; use A/B/A for comparisons',runs},null,2));
  expect(errors).toEqual([]);
});
