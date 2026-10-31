import {test,expect} from '@playwright/test';
test('aerial controls update all PBR layers and water, preserve old saves and fit the panel',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/outdoor-lighting.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('export function createOutdoorLighting(','function buildLighting(')+
    '\nexport function createOutdoorLighting(...args){const result=buildLighting(...args);window.aerialControl=result;window.aerialScene=args[0];return result;}'});});
  await page.addInitScript(()=>localStorage.setItem('installation-lighting-settings',JSON.stringify({version:1,lighting:{hour:12,autoCycle:false,cycleMinutes:10,cloudCover:.65,haze:.4,sunStrength:1,ambientStrength:1,environmentStrength:1,exposure:1.2,contrast:1.04,fogDensity:.0035,sunElevation:55,northRotation:0}})));
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});await page.screenshot();
  const state=await page.evaluate(`(()=>{const c=window.aerialControl,s=window.aerialScene;return {fog:s.fog.mode,settings:c.settings,
    materials:s.meshes.filter(m=>m.material?.plugins).filter(m=>m.material.plugins.some(p=>p.name==='island-aerial-perspective')).length};})()`);
  expect(state.fog).toBe(0);expect(state.materials).toBeGreaterThan(30);expect(state.settings).toMatchObject({hour:12,exposure:1.2,fogStart:12,fogHeightFalloff:.065,aerialStrength:1});
  await page.locator('#lighting-toggle').click();
  for(const name of ['fogStart','fogHeightFalloff','aerialStrength'])await expect(page.locator(`#lighting-${name}`)).toBeVisible();
  const bottom=await page.locator('#lighting-panel').evaluate(e=>e.getBoundingClientRect().bottom);expect(bottom).toBeLessThanOrEqual(900);
  await page.locator('#lighting-aerialStrength').fill('0');expect(await page.evaluate('window.aerialControl.settings.aerialStrength')).toBe(0);
  await page.locator('#lighting-aerialStrength').fill('1.5');await page.locator('#lighting-fogStart').fill('8');await page.locator('#lighting-fogHeightFalloff').fill('0');
  await page.locator('#lighting-save').click();
  expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-lighting-settings')).lighting`)).toMatchObject({aerialStrength:1.5,fogStart:8,fogHeightFalloff:0});
  await page.screenshot({path:'artifacts/aerial-lighting-panel.png'});
  await page.locator('#lighting-reset').click();await page.locator('#lighting-close').click();
  await page.locator('#test-lake').click();await page.waitForTimeout(400);await page.screenshot({path:'artifacts/aerial-shore.png'});
  expect(errors).toEqual([]);
});
