import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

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
