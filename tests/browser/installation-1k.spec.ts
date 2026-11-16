import {expect,test} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
import {PNG} from 'pngjs';

test('1K installation uses converted ground, rocks and model PNGs while the original keeps source assets',async({page})=>{
  test.setTimeout(150000);const requests=new Set<string>(),errors:string[]=[],failed:string[]=[];
  const manifest=JSON.parse(readFileSync('public/inst-1k/manifest.json','utf8'));
  const modelManifest=JSON.parse(readFileSync('public/inst-1k/model-webp-manifest.json','utf8'));
  const images=manifest.textures.filter((t:any)=>!t.source.includes('#'));
  page.on('request',r=>requests.add(new URL(r.url()).pathname));
  page.on('response',r=>{if(r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(errors.length<10&&(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text())))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.inst1kProbe={scene,engine,groundMaterial,rocks,boulders};${marker}`)});
  });
  await page.goto('/inst_1k.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
  await expect(page.locator('.brand small')).toContainText('1K WEBP');
  for(const entry of images){expect(requests.has('/'+entry.output),entry.output).toBe(true);expect(requests.has('/'+entry.source),entry.source).toBe(false);}
  expect(requests.has('/inst-1k/glb/pine_wood_stone_1-opt.glb')).toBe(true);expect(requests.has('/glb/pine_wood_stone_1-opt.glb')).toBe(false);
  for(const model of modelManifest.models){expect(requests.has('/'+model.output),model.output).toBe(true);expect(requests.has('/'+model.source),model.source).toBe(false);}
  await expect(page.locator('.installation-info a[href="./installations.html"]')).toBeVisible();
  const state=await page.evaluate(()=>{const p=(window as any).inst1kProbe;return {rockCount:p.rocks.length,boulders:p.boulders.length,relief:p.groundMaterial.terrainParallax.settings.forest.relief};});
  expect(state.rockCount).toBeGreaterThan(0);expect(state.boulders).toBe(3);expect(state.relief).toBe(.06);
  await page.locator('#parallax-toggle').click();await expect(page.locator('#parallax-panel')).toBeVisible();await page.locator('#parallax-close').click();
  await page.waitForTimeout(400);mkdirSync('artifacts/installation-1k',{recursive:true});
  const png=PNG.sync.read(await page.screenshot({path:'artifacts/installation-1k/yard.png'}));let lit=0;
  for(let y=450;y<800;y+=4)for(let x=350;x<1000;x+=4){const i=(y*png.width+x)*4;if(png.data[i]+png.data[i+1]+png.data[i+2]>30)lit++;}expect(lit).toBeGreaterThan(500);
  requests.clear();await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  await expect(page.locator('.brand small')).toHaveText('INSTALLATION TEST');
  expect([...requests].some(url=>url.startsWith('/inst-1k/'))).toBe(false);
  expect(requests.has('/roads/add/forrest_ground_01_2k/textures/forrest_ground_01_diff_2k.png')).toBe(true);
  expect(requests.has('/glb/pine_wood_stone_1-opt.glb')).toBe(true);
  for(const model of modelManifest.models)expect(requests.has('/'+model.source),model.source).toBe(true);
  expect(failed).toEqual([]);expect(errors).toEqual([]);
});
