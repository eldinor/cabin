import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('water ripples share wind and lighting, refract the shore and survive resize',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#test-lake').click();
  await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;window.waterLite=await import(url);
    const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.waterCharacter=this;return step.apply(this,args);};
  })()`);
  await page.waitForFunction('window.waterCharacter');
  const initial=await page.evaluate(`(()=>{
    const scene=window.waterCharacter.world._scene,water=scene.meshes.find(m=>m.name==='installation-lake-water');window.waterMaterial=water.material;
    const wind=Array.from(window.waterLite.getShaderUniform(water.material,'waterWind')),texture=window.waterLite.getShaderTexture(water.material,'opaqueScene');window.waterGrab=texture;
    return {wind,transmissive:water.material.transmissive,depthWrite:water.material.depthWrite,pickable:water.pickable,width:texture.width,canvas:document.getElementById('world').width,
      clock:window.waterLite.getShaderUniform(water.material,'waterClock')[0]};
  })()`);
  expect(initial.transmissive).toBe(true);expect(initial.depthWrite).toBe(false);expect(initial.pickable).toBe(false);expect(initial.width).toBe(1024);
  await page.waitForTimeout(1000);
  expect(await page.evaluate('window.waterLite.getShaderUniform(window.waterMaterial,"waterClock")[0]')).toBeGreaterThan(initial.clock);
  await page.locator('#wind-toggle').click();await page.locator('#wind-speed').fill('8');await page.locator('#wind-direction').fill('180');
  await expect.poll(async()=>page.evaluate('window.waterLite.getShaderUniform(window.waterMaterial,"waterWind")[2]'),{timeout:10000}).toBeGreaterThan(initial.wind[2]+.4);
  await expect.poll(async()=>page.evaluate('window.waterLite.getShaderUniform(window.waterMaterial,"waterWind")[1]'),{timeout:10000}).toBeLessThan(-.2);
  await page.locator('#wind-close').click();await page.waitForTimeout(500);const day=PNG.sync.read(await page.screenshot({path:'artifacts/lake-water-day.png'}));
  await page.locator('#lighting-toggle').click();await page.locator('#lighting-night').click();await expect(page.locator('#lighting-environment')).toHaveText('Environment light ready',{timeout:15000});
  await page.locator('#lighting-close').click();await page.waitForTimeout(800);const night=PNG.sync.read(await page.screenshot({path:'artifacts/lake-water-night.png'}));
  const brightness=(p:PNG)=>{let sum=0,n=0;for(let y=420;y<620;y+=4)for(let x=350;x<1000;x+=4){const i=(y*p.width+x)*4;sum+=p.data[i]+p.data[i+1]+p.data[i+2];n++;}return sum/n;};
  expect(brightness(night)).toBeLessThan(brightness(day)*.7);
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(500);
  const resized=await page.evaluate('({texture:window.waterLite.getShaderTexture(window.waterMaterial,"opaqueScene").width,canvas:document.getElementById("world").width,changed:window.waterLite.getShaderTexture(window.waterMaterial,"opaqueScene")!==window.waterGrab})');
  expect(resized.texture).toBe(1024);expect(resized.canvas).not.toBe(initial.canvas);expect(resized.changed).toBe(true);
  expect(errors).toEqual([]);
});
