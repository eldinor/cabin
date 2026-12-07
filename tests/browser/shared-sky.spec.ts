import {test,expect} from '@playwright/test';

test('shared sky updates live without replacing GPU resources or rebaking exposure',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/outdoor-lighting.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('export function createOutdoorLighting(','function buildLighting(')+
    '\nexport function createOutdoorLighting(...args){const result=buildLighting(...args);window.skyTest=result;window.skyScene=args[0];return result;}'});});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});await page.screenshot();
  await page.evaluate(`(()=>{const c=window.skyScene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-8,y:1.65,z:-3});Object.assign(c.target,{x:-8,y:2,z:-16});
    window.originalCube=window.skyTest.sky.environment.specularCube;window.originalPanorama=window.skyTest.sky.panorama.texture;window.originalRevision=window.skyTest.sky.revision;})()`);
  await page.evaluate(`window.skyTest.update({...window.skyTest.settings,exposure:1.6})`);await page.waitForTimeout(700);
  expect(await page.evaluate(`window.skyTest.sky.revision===window.originalRevision`)).toBe(true);
  await page.evaluate(`window.skyTest.update({...window.skyTest.settings,exposure:1.2})`);
  for(const hour of [12,18,0]){
    await page.evaluate(`(()=>{window.oldRevision=window.skyTest.sky.revision;
      window.skyTest.update({...window.skyTest.settings,hour:${hour},cloudCover:.2});
      window.skyTest.update({...window.skyTest.settings,hour:${hour},cloudCover:.65});
    })()`);
    if(hour!==12)await page.waitForFunction('window.skyTest.sky.revision>window.oldRevision');
    await page.waitForTimeout(700);
    await page.screenshot({path:`artifacts/shared-sky-${hour}.png`});
    const state=await page.evaluate(`(()=>{const s=window.skyTest.sky;return {sameCube:s.environment.specularCube===window.originalCube,samePanorama:s.panorama.texture===window.originalPanorama,
      finite:[...s.environment.sphericalHarmonics].every(Number.isFinite),status:window.skyTest.environmentStatus,hour:window.skyTest.settings.hour};})()`);
    expect(state).toMatchObject({sameCube:true,samePanorama:true,finite:true,status:'Environment light ready',hour});
  }
  expect(errors).toEqual([]);
});
