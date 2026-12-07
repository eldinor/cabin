import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('sunny weather and 3D colour LUT controls preserve HDR, clock and saved settings',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/atmosphere.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,
    body:(await response.text()).replace('export function addOutdoorPipeline(','function buildPipeline(')+
      '\nexport function addOutdoorPipeline(...args){const p=buildPipeline(...args);window.sunPipeline=p;window.sunLighting=args[2];window.sunScene=args[1];return p;}'});});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  await page.evaluate(`(()=>{const c=window.sunScene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-8,y:1.65,z:-3});Object.assign(c.target,{x:-8,y:2,z:-16});})()`);
  await page.locator('#lighting-toggle').click();
  await expect(page.locator('#lighting-cloudCover')).toHaveValue('0.25');await expect(page.locator('#lighting-exposure')).toHaveValue('1.2');
  await page.locator('#lighting-overcast').click();await expect(page.locator('#lighting-cloudCover')).toHaveValue('0.65');
  await page.locator('#lighting-hour').fill('15');await page.locator('#lighting-sunny').click();
  await expect(page.locator('#lighting-hour')).toHaveValue('15');await expect(page.locator('#lighting-exposure')).toHaveValue('1.2');
  await page.locator('#lighting-day').click();await page.locator('#lighting-save').click();
  const box=await page.locator('#lighting-panel').boundingBox();expect(box!.y+box!.height).toBeLessThanOrEqual(900);
  await page.locator('#lighting-close').click();await page.waitForFunction('window.sunLighting.environmentStatus==="Environment light ready"');
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-effect').selectOption('lut');
  await expect(page.locator('#postprocess-preset')).toHaveValue('1');await expect(page.locator('#postprocess-strength')).toHaveValue('0.35');
  await page.locator('#postprocess-strength').fill('1');await page.locator('#postprocess-preset').selectOption('0');
  await page.locator('#postprocess-close').click();await page.waitForTimeout(500);
  const off=PNG.sync.read(await page.screenshot({path:'artifacts/sunny-no-lut.png'}));
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-preset').selectOption('1');
  await page.locator('#postprocess-close').click();await page.waitForTimeout(500);
  const graded=PNG.sync.read(await page.screenshot({path:'artifacts/sunny-northern-lut.png'}));
  let difference=0,count=0;for(let y=200;y<500;y+=3)for(let x=500;x<1000;x+=3){const i=(y*off.width+x)*4;for(let ch=0;ch<3;ch++){difference+=Math.abs(off.data[i+ch]-graded.data[i+ch]);count++;}}
  expect(difference/count).toBeGreaterThan(.2);
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-strength').fill('0.35');await page.locator('#postprocess-save').click();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('installation-postprocess-settings')!).effects.lut)).toEqual({preset:1,strength:.35});
  await page.locator('#postprocess-preset').selectOption('2');await page.locator('#postprocess-close').click();
  await page.locator('#lighting-toggle').click();await page.locator('#lighting-dusk').click();await page.locator('#lighting-close').click();
  await page.waitForFunction('window.sunLighting.environmentStatus==="Environment light ready"');await page.screenshot({path:'artifacts/sunny-lut-dusk.png'});
  await page.locator('#lighting-toggle').click();await page.locator('#lighting-night').click();await page.locator('#lighting-close').click();
  await page.waitForFunction('window.sunLighting.environmentStatus==="Environment light ready"');await page.screenshot({path:'artifacts/sunny-lut-night.png'});
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(300);await page.screenshot();
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-effect').selectOption('lut');await expect(page.locator('#postprocess-preset')).toHaveValue('1');
  await expect(page.locator('#postprocess-strength')).toHaveValue('0.35');
  expect(errors).toEqual([]);
});
