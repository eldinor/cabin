import {test,expect} from '@playwright/test';

test('green bushes render three LODs and have independent live UI settings',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!m.text().includes('powerPreference'))errors.push(m.text());});
  await page.route('**/src/green-bushes.ts*',async route=>{const response=await route.fetch(),source=await response.text();await route.fulfill({response,body:source.replace('export async function addInstallationGreenBushes(','async function buildGreenBushes(')+
    '\nexport async function addInstallationGreenBushes(...args){const result=await buildGreenBushes(...args);window.testGreen=result;window.greenScene=args[1];window.greenLilacs=args[4];return result;}'});});
  await page.goto('/installations.html');await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');await page.screenshot();
  const initial=await page.evaluate(`(()=>{const c=window.testGreen,s=window.greenScene,meshes=s.meshes.filter(m=>m.name.startsWith('green-bush-chunk-'));window.greenTarget=c.placements.find(p=>p.variant===0&&p.priority<.4)||c.placements.find(p=>p.priority<.4);s.camera.position.set=()=>{};s.camera.target.set=()=>{};
    return {stats:c.stats,variants:new Set(c.placements.map(p=>p.variant)).size,farDraws:meshes.filter(m=>m.name.endsWith('-lod3')).length,
      cutout:meshes.filter(m=>!m.name.includes('-bark-')).every(m=>!m.material.alphaBlend),farSimple:meshes.filter(m=>m.name.endsWith('-lod3')).every(m=>!m.material.normalTexture&&!m.material.ormTexture&&!m.material.plugins.some(p=>p.name==='world-wind')),lilacs:window.greenLilacs.stats.bushes};})()`);
  expect(initial.stats.bushes).toBeGreaterThan(20);expect(initial.variants).toBe(4);expect(initial.farDraws).toBe(4);expect(initial.cutout).toBe(true);expect(initial.farSimple).toBe(true);
  for(const [distance,lod]of [[3,0],[12,2],[30,3]]){
    await page.evaluate(`(()=>{const p=window.greenTarget,c=window.greenScene.camera;Object.assign(c.position,{x:p.x+${distance},y:p.y+${distance>=20?8:1},z:p.z});Object.assign(c.target,{x:p.x,y:p.y+.6,z:p.z});})()`);
    await page.waitForFunction(`(()=>{const p=window.greenTarget;return window.greenScene.meshes.filter(m=>m.name.startsWith('green-bush-chunk-')&&m.name.endsWith('-lod${lod}')).some(m=>{const t=m.thinInstances;for(let i=0;i<(t?.count||0);i++)if(Math.abs(t.matrices[i*16+12]-p.x)<.01&&Math.abs(t.matrices[i*16+14]-p.z)<.01)return true;return false;});})()`);
    await page.waitForTimeout(250);await page.screenshot({path:`artifacts/green-bushes-lod${lod}.png`});
  }
  await page.locator('#bushes-toggle').click();await page.locator('#bushes-species').selectOption('green');
  await expect(page.locator('#bushes-heading')).toHaveText('GREEN BUSH TUNING');await expect(page.locator('#bushes-density')).toHaveValue('3');
  await page.locator('#bushes-density').fill('6');await page.waitForTimeout(400);
  expect(await page.evaluate('window.testGreen.stats.bushes')).toBeGreaterThan(initial.stats.bushes);
  expect(await page.evaluate('window.greenLilacs.stats.bushes')).toBe(initial.lilacs);
  await page.locator('#bushes-save').click();expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-green-bush-settings')).bushes.density`)).toBe(6);
  expect(await page.locator('#bushes-panel').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight)).toBe(true);
  await page.screenshot({path:'artifacts/green-bushes-panel.png'});
  await page.locator('#bushes-enabled').uncheck();expect(await page.evaluate('window.testGreen.stats.active')).toBe(0);
  await page.locator('#bushes-species').selectOption('lilac');await expect(page.locator('#bushes-heading')).toHaveText('LILAC BUSH TUNING');
  expect(await page.evaluate('window.greenLilacs.stats.bushes')).toBe(initial.lilacs);
  await page.waitForTimeout(400);expect(errors).toEqual([]);console.log('Green bush first pass:',JSON.stringify(initial));
});
