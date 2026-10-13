import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('time of day coordinates visible sky, lights, contact shadows and environment, and persists settings',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.lightCharacter=this;return step.apply(this,args);};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.lightCopied=text;}}});})()`);
  await page.waitForFunction('window.lightCharacter');
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lighting-panel')).toBeVisible();
  await page.locator('#lighting-day').click();await expect(page.locator('#lighting-environment')).toHaveText('Environment light ready',{timeout:15000});
  await page.waitForTimeout(800);const day=PNG.sync.read(await page.screenshot({path:'artifacts/lighting-day.png'}));
  const alignment=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name,lite=await import(url),scene=window.lightCharacter.world._scene;
    const sun=scene.lights.find(l=>l.lightType==='directional'),sky=scene.meshes.find(m=>m.name==='atmospheric-sky'),v=lite.getShaderUniform(sky.material,'skySun'),contact=lite.getFrameGraph(scene)._tasks.find(t=>t.name==='outdoor-contact-shadows');
    return {sun:[sun.direction.x,sun.direction.y,sun.direction.z],sky:Array.from(v).slice(0,3),contact:Object.values(contact.lightDirection),exposure:scene.imageProcessing.exposure};
  })()`);
  alignment.sun.forEach((v,i)=>expect(v).toBeCloseTo(-alignment.sky[i],5));expect(alignment.contact).toEqual(alignment.sun);
  await page.locator('#lighting-night').click();await expect(page.locator('#lighting-environment')).toHaveText('Environment light ready',{timeout:15000});
  await page.waitForTimeout(800);const night=PNG.sync.read(await page.screenshot({path:'artifacts/lighting-night.png'}));
  const brightness=(png:PNG)=>{let sum=0,n=0;for(let y=160;y<800;y+=4)for(let x=350;x<1000;x+=4){const i=(y*png.width+x)*4;sum+=(png.data[i]+png.data[i+1]+png.data[i+2])/3;n++;}return sum/n;};
  expect(brightness(night)).toBeLessThan(brightness(day)*.65);
  const dark=await page.evaluate(`(()=>{const scene=window.lightCharacter.world._scene;return {sun:scene.lights.find(l=>l.lightType==='directional').intensity,environment:scene.meshes.find(m=>m.name==='installation-ground').material.environmentIntensity};})()`);
  expect(dark.sun).toBe(0);expect(dark.environment).toBeGreaterThan(.1);expect(dark.environment).toBeLessThan(.25);
  await page.locator('#lighting-save').click();await page.locator('#lighting-copy').click();await expect(page.locator('#lighting-status')).toHaveText('Lighting JSON copied.');
  expect(await page.evaluate('JSON.parse(window.lightCopied).lighting.hour')).toBe(0);
  await page.locator('#lighting-cycleMinutes').fill('1');await page.locator('#lighting-autoCycle').check();
  await expect.poll(async()=>Number(await page.locator('#lighting-hour').inputValue())).toBeGreaterThan(.2);
  await page.locator('#wind-toggle').click();await expect(page.locator('#lighting-panel')).toBeHidden();
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lighting-hour')).toHaveValue('0');
  expect(errors).toEqual([]);
});
