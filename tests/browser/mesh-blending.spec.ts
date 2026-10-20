import {test,expect} from '@playwright/test';

test('rock mesh blending preserves MSAA, exposes controls and survives resize / reload',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');
  await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.blendScene=this.world._scene;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.blendScene');
  const state=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    const lite=await import(url),scene=window.blendScene,tasks=lite.getFrameGraph(scene)._tasks;
    window.blendTasks=tasks;
    const blend=tasks.find(t=>t.name==='outdoor-mesh-blending');
    return {samples:tasks.find(t=>t.name==='outdoor-scene')._config.rt._descriptor.samples,
      tagFormat:blend.meshBlendTagTexture._descriptor.format,enabled:blend.enabled,quality:blend.quality,
      radius:blend.radiusClasses[0].worldRadius,ground:scene.meshes.find(m=>m.name==='installation-ground').meshBlendingTag,
      rocks:scene.meshes.filter(m=>m.meshBlendingTag===2).length,
      cabin:scene.meshes.filter(m=>m.meshBlendingTag===3).length,
      well:scene.meshes.filter(m=>m.meshBlendingTag===4).length,
      noAlbedo:blend.baseColorTexture===null,
      proxies:tasks.find(t=>t.name==='outdoor-mesh-blend-geometry')._bound.filter(b=>b._mesh.name.startsWith('blend-proxy:')).length,
      proxyTransforms:tasks.find(t=>t.name==='outdoor-mesh-blend-geometry')._bound.filter(b=>b._mesh.name.startsWith('blend-proxy:')).every(b=>{
        return scene.meshes.some(original=>original.name===b._mesh.name.slice(12)&&b._mesh._gpu===original._gpu
          &&b._mesh.worldMatrix.every((v,i)=>Math.abs(v-original.worldMatrix[i])<.00001))
          &&!scene.meshes.includes(b._mesh)&&!b._mesh.material.plugins?.length;
      }),
      foliageExcluded:tasks.find(t=>t.name==='outdoor-mesh-blend-geometry')._bound.every(b=>!['grass-chunk-','fir-chunk-','lilac-chunk-'].some(p=>b._mesh.name.startsWith(p))),
      tags:scene.meshes.filter(m=>m.meshBlendingTag).map(m=>m.meshBlendingTag),
      contactDepth:tasks.find(t=>t.name==='outdoor-contact-shadows').depthTexture===tasks.find(t=>t.name==='outdoor-scene')._config.rst};
  })()`);
  expect(state).toMatchObject({samples:4,tagFormat:'r8uint',enabled:true,quality:1,radius:.08,ground:1,contactDepth:true,noAlbedo:true,proxyTransforms:true});
  expect(state.proxies).toBeGreaterThan(4);
  expect(state.rocks).toBeGreaterThanOrEqual(4);expect(state.cabin).toBeGreaterThan(0);expect(state.foliageExcluded).toBe(true);
  expect(state.well).toBeGreaterThan(0);
  expect(state.tags.every((t:number)=>t>=1&&t<=4)).toBe(true);
  await page.locator('#postprocess-toggle').click();
  await page.locator('#postprocess-effect').selectOption('meshBlending');
  await page.locator('#postprocess-radius').fill('0.1');
  await page.locator('#postprocess-quality').selectOption('0');
  await page.locator('#postprocess-enabled').uncheck();
  expect(await page.evaluate(`window.blendTasks.find(t=>t.name==='outdoor-mesh-blend-geometry').executionEnabled`)).toBe(false);
  await page.locator('#postprocess-enabled').check();
  await page.locator('#postprocess-save').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('installation-postprocess-settings')!));
  expect(saved.effects.meshBlending).toMatchObject({enabled:true,radius:.1,quality:0});
  await page.setViewportSize({width:1200,height:800});
  await page.waitForTimeout(500);
  await page.screenshot({path:'artifacts/mesh-blending-ui.png'});
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  await page.locator('#postprocess-toggle').click();
  await page.locator('#postprocess-effect').selectOption('meshBlending');
  await expect(page.locator('#postprocess-radius')).toHaveValue('0.1');
  await expect(page.locator('#postprocess-quality')).toHaveValue('0');
  expect(errors).toEqual([]);
});
