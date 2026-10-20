import {test,expect} from '@playwright/test';

test('grass density thinning uses fixed GPU pools and restores the foreground',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.thinCharacter=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.thinCharacter');
  const materials=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name,lite=await import(url);
    const meshes=window.thinCharacter.world._scene.meshes.filter(m=>m.name.startsWith('grass-chunk-'));
    const near=meshes.filter(m=>m.name.endsWith('-lod0')),far=meshes.filter(m=>m.name.endsWith('-lod1'));
    return {nearDetail:near.every(m=>m.material.normalTexture&&m.material.ormTexture),
      farSimple:far.every(m=>m.material.baseColorTexture&&!m.material.normalTexture&&!m.material.ormTexture&&!m.material.enableSpecularAA),
      cutout:far.every(m=>!m.material.alphaBlend&&lite.getPbrAlphaCutoff(m.material)===.45),
      wind:far.every(m=>m.material.plugins.some(p=>p.name==='world-wind')),
      roots:far.filter(m=>!m.name.includes('-clover-')).every(m=>m.material.plugins.some(p=>p.name==='plant-root-shading')),
      slope:far.filter(m=>!m.name.includes('-clover-')).every(m=>m.material.plugins.some(p=>p.name==='grass-slope-normals'))};
  })()`);
  expect(materials).toEqual({nearDetail:true,farSimple:true,cutout:true,wind:true,roots:true,slope:true});
  await page.evaluate(`(()=>{window.grassMeshes=window.thinCharacter.world._scene.meshes.filter(m=>m.name.startsWith('grass-chunk-')&&m.name.endsWith('-lod0'));
    window.grassBuffers=window.grassMeshes.map(m=>m.thinInstances._gpuBuffer);window.grassMatrices=window.grassMeshes.map(m=>m.thinInstances.matrices);
    window.grassIndices=window.grassMeshes.map(m=>Array.from(m.thinInstances.matrices));})()`);
  await page.locator('#grass-toggle').click();
  await page.locator('#grass-thinningStart').fill('0');await page.locator('#grass-thinningEnd').fill('1');
  await page.locator('#grass-farDensity').fill('30');await page.waitForTimeout(600);
  const thin=await page.evaluate(`(()=>{const pairs=window.grassMeshes.filter(m=>m.thinInstances._capacity>30),ti=pairs[0].thinInstances;
    return {count:pairs.reduce((s,m)=>s+m.thinInstances.count,0),capacity:pairs.reduce((s,m)=>s+m.thinInstances._capacity,0),
      partial:pairs.some(m=>m.thinInstances.count<m.thinInstances._capacity),
      buffers:window.grassMeshes.every((m,i)=>m.thinInstances._gpuBuffer===window.grassBuffers[i]),
      matrices:window.grassMeshes.every((m,i)=>m.thinInstances.matrices===window.grassMatrices[i]&&JSON.stringify(Array.from(m.thinInstances.matrices))===JSON.stringify(window.grassIndices[i]))};})()`);
  expect(thin.partial).toBe(true);expect(thin.count).toBeLessThan(thin.capacity*.7);expect(thin.buffers).toBe(true);expect(thin.matrices).toBe(true);
  await page.locator('#grass-farDensity').fill('100');await page.waitForTimeout(600);
  expect(await page.evaluate('window.grassMeshes.every(m=>m.thinInstances.count===m.thinInstances._capacity)')).toBe(true);
  await page.locator('#grass-save').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('installation-vegetation-settings')!).grass);
  expect(saved).toMatchObject({thinningStart:0,thinningEnd:1,farDensity:1});
  await page.setViewportSize({width:1200,height:800});await page.screenshot({path:'artifacts/grass-thinning-panel.png'});
  const panel=await page.locator('#grass-panel').boundingBox();expect(panel!.y+panel!.height).toBeLessThan(800);
  expect(errors).toEqual([]);
});
