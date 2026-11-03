import {expect,test} from '@playwright/test';
import {PNG} from 'pngjs';

test('fir bark stays opaque and two-sided at both geometry LODs while needles remain cutout',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('installation-wind-settings',JSON.stringify({version:1,wind:{enabled:false,speed:3,direction:90,gustStrength:2,gustInterval:8,gustSize:20,turbulence:.2,seed:62419,grass:1,clover:1,flowers:1,bushes:1,trees:1}})));
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.barkProbe={scene,trees};${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  const result=await page.evaluate(async()=>{
    const p=(window as any).barkProbe;
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js'))!.name;
    const L=await import(/* @vite-ignore */url);
    const bark=p.scene.meshes.filter((m:any)=>m.name.startsWith('fir-chunk-')&&m.name.includes('-bark-lod'));
    const leaves=p.scene.meshes.filter((m:any)=>m.name.startsWith('fir-chunk-')&&m.name.includes('-foliage-lod'));
    const result={bark:bark.length,opaque:bark.every((m:any)=>m.material.alpha===1&&!m.material.alphaBlend&&m.material.baseColorFactor[3]===1&&L.getPbrAlphaCutoff(m.material)===0),
      twoSided:bark.every((m:any)=>m.material.doubleSided===true),
      foliageCutout:leaves.every((m:any)=>L.getPbrAlphaCutoff(m.material)>0&&!m.material.alphaBlend&&!m.material.plugins.some((p:any)=>p.name==='fir-solid-bark'))};
    const tree=p.trees.placements.find((t:any)=>t.variant===0),c=p.scene.camera;
    c.position.set=()=>{};c.target.set=()=>{};Object.assign(c.position,{x:tree.x+1.2,y:tree.y+1,z:tree.z});Object.assign(c.target,{x:tree.x,y:tree.y+1,z:tree.z});
    document.querySelector<HTMLElement>('#app')!.style.visibility='hidden';return result;
  });
  expect(result.bark).toBeGreaterThan(0);expect(result.opaque).toBe(true);expect(result.twoSided).toBe(true);expect(result.foliageCutout).toBe(true);
  await page.waitForTimeout(500);const shown=PNG.sync.read(await page.screenshot({path:'artifacts/fir-bark-after.png'}));
  await page.evaluate(async()=>{
    const p=(window as any).barkProbe,url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js'))!.name;
    const L=await import(/* @vite-ignore */url),meshes=p.scene.meshes.filter((m:any)=>m.name.startsWith('fir-chunk-')&&m.name.includes('-bark-lod'));
    L.onBeforeRender(p.scene,()=>meshes.forEach((m:any)=>L.setMeshVisible(m,false)));
  });
  await page.waitForTimeout(150);const hidden=PNG.sync.read(await page.screenshot());
  let changed=0;for(let y=Math.floor(shown.height*.2);y<shown.height*.8;y++)for(let x=Math.floor(shown.width/2-70);x<shown.width/2+70;x++){
    const i=(y*shown.width+x)*4;if(Math.abs(shown.data[i]-hidden.data[i])+Math.abs(shown.data[i+1]-hidden.data[i+1])+Math.abs(shown.data[i+2]-hidden.data[i+2])>30)changed++;
  }
  expect(changed,'Close bark must actually render, rather than just report opaque properties').toBeGreaterThan(1500);expect(errors).toEqual([]);
});
