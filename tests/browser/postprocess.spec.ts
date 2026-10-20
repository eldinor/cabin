import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('postprocess panel tunes live tasks, saves and restores without stale outputs',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#postprocess-toggle').click();await expect(page.locator('#postprocess-panel')).toBeVisible();
  await page.locator('#postprocess-effect').selectOption('contacts');
  await page.locator('#postprocess-intensity').fill('0.35');
  await page.locator('#postprocess-effect').selectOption('bloom');await page.locator('#postprocess-weight').fill('0.12');
  await page.locator('#postprocess-effect').selectOption('grading');await page.locator('#postprocess-saturation').fill('0.5');
  await page.locator('#postprocess-effect').selectOption('smaa');await page.locator('#postprocess-threshold').fill('0.08');
  await page.locator('#postprocess-effect').selectOption('taa');await page.locator('#postprocess-factor').fill('0.3');
  await page.locator('#postprocess-save').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('installation-postprocess-settings')!));
  expect(saved.effects).toMatchObject({contacts:{intensity:.35},grading:{saturation:.5},smaa:{threshold:.08},bloom:{weight:.12},taa:{factor:.3}});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.panelCharacter=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.panelCharacter');
  const live=await page.evaluate(`(async()=>{const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    const lite=await import(url),tasks=lite.getFrameGraph(window.panelCharacter.world._scene)._tasks;
    return {bloom:tasks.find(t=>t.name==='outdoor-bloom').weight,smaa:tasks.find(t=>t.name==='outdoor-smaa').threshold,
      taa:tasks.find(t=>t.name==='outdoor-taa').factor,contacts:tasks.find(t=>t.name==='outdoor-contact-shadows').intensity};})()`);
  expect(live).toEqual({bloom:.12,smaa:.08,taa:.3,contacts:.35});
  await page.locator('#lighting-toggle').click();await expect(page.locator('#postprocess-panel')).toBeHidden();
  await page.locator('#lighting-hour').fill('12');
  await page.locator('#postprocess-toggle').click();await expect(page.locator('#lighting-panel')).toBeHidden();
  await page.locator('#postprocess-effect').selectOption('contacts');await expect(page.locator('#postprocess-intensity')).toHaveValue('0.35');
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(300);
  const bounds=await page.locator('#postprocess-panel').boundingBox();expect(bounds!.y+bounds!.height).toBeLessThan(800);
  const button=await page.locator('#postprocess-toggle').boundingBox();expect(button!.x+button!.width).toBeLessThan(1200);
  await page.screenshot({path:'artifacts/postprocess-panel.png'});
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-effect').selectOption('bloom');
  await expect(page.locator('#postprocess-weight')).toHaveValue('0.12');
  await page.locator('#postprocess-reset').click();await expect(page.locator('#postprocess-weight')).toHaveValue('0.035');
  await page.locator('#models-toggle').click();await expect(page.locator('#postprocess-panel')).toBeHidden();
  await expect(page.locator('#model-editor')).toBeVisible();expect(errors).toEqual([]);
});

test('contact shadows and grading affect the image and survive resize',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning'&&/Invalid|Error while parsing/.test(message.text()))errors.push(message.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts');const step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.fxProbe=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.fxProbe');
  const state=await page.evaluate(`(async()=>{const lite=await import('/node_modules/.vite/deps/@babylonjs_lite.js'),scene=window.fxProbe.world._scene;
    window.fxTasks=lite.getFrameGraph(scene)._tasks;window.fxLite=lite;
    lite.onBeforeRender(scene,()=>{scene.camera.position.set(-5.76,1.6,-3);scene.camera.target.set(-5.76,1.2,-10);});
    const contacts=window.fxTasks.find(t=>t.name==='outdoor-contact-shadows');
    return {scale:contacts.shadowTexture._width/contacts.sourceTexture._width,steps:contacts.stepCount,distance:contacts.maxDistance,intensity:contacts.intensity};})()`);
  expect(state.scale).toBe(.5);expect(state.steps).toBe(6);expect(state.distance).toBe(.2);expect(state.intensity).toBe(.2);
  await page.waitForTimeout(500);const full=PNG.sync.read(await page.screenshot({path:'artifacts/contact-and-grade.png'}));
  await page.evaluate(`window.fxLite.setEffectUniforms(window.fxTasks.find(t=>t.name==='outdoor-color-grade')._config.effect,new Float32Array([.94,0,0,0]));`);
  await page.waitForTimeout(300);const noGrade=PNG.sync.read(await page.screenshot());
  function difference(a:PNG,b:PNG){let total=0,count=0;for(let y=160;y<800;y+=2)for(let x=350;x<1100;x+=2){const i=(y*a.width+x)*4;for(let c=0;c<3;c++){total+=Math.abs(a.data[i+c]-b.data[i+c]);count++;}}return total/count;}
  expect(difference(full,noGrade)).toBeGreaterThan(.1);
  await page.evaluate(`window.fxTasks.find(t=>t.name==='outdoor-contact-shadows').enabled=false;`);
  await page.waitForTimeout(300);const neither=PNG.sync.read(await page.screenshot());
  expect(difference(noGrade,neither)).toBeGreaterThan(.01);
  await page.evaluate(`window.fxTasks.find(t=>t.name==='outdoor-contact-shadows').enabled=true;window.fxLite.setEffectUniforms(window.fxTasks.find(t=>t.name==='outdoor-color-grade')._config.effect,new Float32Array([.94,.65,0,0]));`);
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(300);
  const resized=PNG.sync.read(await page.screenshot({path:'artifacts/contact-grade-resized.png'}));
  const i=(700*resized.width+400)*4;expect(resized.data[i]+resized.data[i+1]+resized.data[i+2]).toBeGreaterThan(40);
  await page.locator('#models-toggle').click();await expect(page.locator('#model-editor')).toBeVisible();
  expect(errors).toEqual([]);
});
