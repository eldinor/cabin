import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('moon provides cold night lighting, a sky disk and directional shadows',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/powerPreference/.test(m.text())||/Invalid ShaderModule|Invalid RenderPipeline/.test(m.text())){errors.push(m.text());console.log('Moon GPU:',m.text());}});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.moonProbe={scene,lighting:atmosphere.lighting,wind};${marker}`)});
  });
  await page.goto('/installations.html');await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  const state=await page.evaluate(`(async()=>{
    const p=window.moonProbe,url=performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname==='/src/scene-light-controls.ts').at(-1).name;
    const L=await import(url);window.moonControls=L;
    for(const light of p.scene.lights)if(light.lightType==='point')L.adjustSceneLight(light,{...L.lightAdjustment(light),enabled:false});
    p.wind.update({...p.wind.settings,enabled:false});
    Object.assign(p.wind.state.current,{speed:0,gustStrength:0,grass:0,clover:0,trees:0,bushes:0,flowers:0});
    const moon=p.scene.lights.find(l=>l.name==='outdoor-moon');window.testMoon=moon;
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    p.lighting.update({...p.lighting.settings,hour:12,autoCycle:false});await frame();const day=moon.intensity;
    p.lighting.update({...p.lighting.settings,hour:0,autoCycle:false});await frame();
    const c=p.scene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-4,y:2,z:5});Object.assign(c.target,{x:-7,y:1,z:-15});
    return {day,night:moon.intensity,base:p.lighting.profile.moonIntensity,type:moon.lightType,color:moon.diffuse,shadow:!!moon.shadowGenerator,direction:[moon.direction.x,moon.direction.y,moon.direction.z]};
  })()`);
  expect(state.day).toBe(0);expect(state.night).toBeGreaterThan(0);expect(state.night).toBeCloseTo(state.base*3);
  expect(state.type).toBe('directional');expect(state.shadow).toBe(true);expect(state.color[2]).toBeGreaterThan(state.color[0]);expect(state.direction[1]).toBeLessThan(0);
  await page.waitForFunction(`window.moonProbe.lighting.environmentStatus==='Environment light ready'`);
  expect(await page.evaluate(`window.moonProbe.scene.lights.filter(l=>l.lightType==='point').every(l=>l.intensity===0)`)).toBe(true);
  await page.evaluate(`(async()=>{const L=await import('/node_modules/.vite/deps/@babylonjs_lite.js');L.getFrameGraph(window.moonProbe.scene)._tasks.find(t=>t.name==='outdoor-taa').factor=1;})()`);
  await page.waitForTimeout(250);await page.screenshot({path:'artifacts/moonlit-yard.png'});
  await page.locator('#lights-toggle').click();await page.locator('#lights-selection').selectOption({label:'Moon · directional'});
  await expect(page.locator('#lights-move')).toBeDisabled();await expect(page.locator('#lights-shadows')).toBeChecked();
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lighting-moon-shadows')).toBeChecked();
  await page.locator('#lighting-moon-shadows').uncheck();await page.locator('#lighting-save').click();
  expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-scene-lights')).lights['outdoor-moon'].shadows`)).toBe(false);
  await page.locator('#lights-toggle').click();await expect(page.locator('#lights-shadows')).not.toBeChecked();
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lighting-moon-shadows')).not.toBeChecked();
  await page.locator('#lighting-moon-shadows').check();await page.locator('#lighting-save').click();await page.locator('#lighting-close').click();
  await page.evaluate(`window.moonControls.adjustSceneLight(window.testMoon,{...window.moonControls.lightAdjustment(window.testMoon),shadows:false});`);
  await page.waitForTimeout(300);const off=PNG.sync.read(await page.screenshot({path:'artifacts/moon-shadows-off.png'}));
  await page.evaluate(`window.moonControls.adjustSceneLight(window.testMoon,{...window.moonControls.lightAdjustment(window.testMoon),shadows:true});`);
  await page.waitForTimeout(300);const on=PNG.sync.read(await page.screenshot({path:'artifacts/moon-shadows-on.png'}));
  let darker=0;for(let y=350;y<850;y++)for(let x=150;x<1050;x++){const i=(y*on.width+x)*4;
    if(off.data[i]+off.data[i+1]+off.data[i+2]>on.data[i]+on.data[i+1]+on.data[i+2]+6)darker++;
  }expect(darker).toBeGreaterThan(100);
  await page.evaluate(`(()=>{const p=window.moonProbe,c=p.scene.camera,d=p.lighting.profile.moonDirection;
    Object.assign(c.target,{x:c.position.x+d[0],y:c.position.y+d[1],z:c.position.z+d[2]});})()`);
  await page.waitForTimeout(250);await page.screenshot({path:'artifacts/moon-disk.png'});
  await page.locator('#lights-toggle').click();
  for(const [preset,hour] of [['dawn',6.5],['day',12],['dusk',18],['night',0]] as const){
    await page.locator(`#lights-${preset}`).click();expect(await page.evaluate('window.moonProbe.lighting.settings.hour')).toBe(hour);
  }
  await page.locator('#lights-hour').fill('14');expect(await page.evaluate('window.moonProbe.lighting.settings.hour')).toBe(14);
  await page.locator('#lights-save').click();expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-lighting-settings')).lighting.hour`)).toBe(14);
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lighting-hour')).toHaveValue('14');
  expect(errors).toEqual([]);
});
