import {expect,test} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {PNG} from 'pngjs';

test('texture ground compares real 2K/mixed/1K maps with matched first-person views',async({page})=>{
  test.setTimeout(90000);const errors:string[]=[],requests=new Set<string>();
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(errors.length<10&&(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text())))errors.push(m.text());});
  page.on('request',r=>{if(r.url().includes('/texture-lab/')&&r.url().endsWith('.png'))requests.add(r.url());});
  await page.route('**/src/texture-test.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.textureProbe={pool,player,scene,engine,settings,moveLane,focusBiome,get look(){return {yaw,pitch};}};${marker}`)});
  });
  await page.goto('/texture-test.html');await expect(page.locator('#status')).toHaveText('Texture ground ready',{timeout:60000});
  expect(requests.size).toBe(16);await expect(page.locator('[data-lane]')).toHaveCount(3);
  const maps=await page.evaluate(()=>{const p=(window as any).textureProbe;return {panels:p.scene.meshes.filter((m:any)=>/^texture-(forest|grass)-\d/.test(m.name)).length,
    sameBase:p.pool.materials[0][0].baseColorTexture===p.pool.materials[0][1].baseColorTexture,
    sameDetail:p.pool.materials[0][1].normalTexture===p.pool.materials[0][2].normalTexture};});
  expect(maps).toEqual({panels:6,sameBase:true,sameDetail:true});
  await page.locator('#focus-forest').click();
  await page.waitForFunction(()=>(window as any).textureProbe.player.snapshot().grounded);
  const before=await page.evaluate(()=>{const p=(window as any).textureProbe;return {position:p.player.snapshot().position,look:p.look};});
  await page.locator('[data-lane="2"]').click();await page.waitForTimeout(120);
  const after=await page.evaluate(()=>{const p=(window as any).textureProbe;return {position:p.player.snapshot().position,look:p.look};});
  expect(after.position.x-before.position.x).toBeCloseTo(6,2);expect(after.position.z).toBeCloseTo(before.position.z,2);expect(after.look).toEqual(before.look);
  await page.locator('#parallax').uncheck();expect(await page.evaluate(()=>(window as any).textureProbe.settings.parallax)).toBe(false);await page.locator('#parallax').check();
  await page.locator('#focus-grass').click();await expect(page.locator('#position')).toContainText('GRASS');
  await page.locator('#walk').click();const start=await page.evaluate(()=>(window as any).textureProbe.player.snapshot().position.z);
  await page.keyboard.down('KeyW');await page.waitForTimeout(600);await page.keyboard.up('KeyW');
  expect(await page.evaluate(()=>(window as any).textureProbe.player.snapshot().position.z)).toBeLessThan(start-1);
  await page.keyboard.press('Escape');await page.locator('#focus-forest').click();await page.locator('[data-lane="1"]').click();await page.waitForTimeout(250);
  mkdirSync('artifacts/texture-lab',{recursive:true});await page.screenshot({path:'artifacts/texture-lab/forest.png'});
  const png=PNG.sync.read(await page.screenshot());let lit=0;
  for(let y=500;y<800;y+=4)for(let x=350;x<1050;x+=4){const i=(y*png.width+x)*4;if(png.data[i]+png.data[i+1]+png.data[i+2]>30)lit++;}
  expect(lit).toBeGreaterThan(500);
  await page.locator('#focus-grass').click();await page.waitForTimeout(250);await page.screenshot({path:'artifacts/texture-lab/grass.png'});
  expect(errors).toEqual([]);
});
