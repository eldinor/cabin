import {expect,test} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {PNG} from 'pngjs';

test('Lite Playground plants load original meshes/textures and expose isolated controls',async({page})=>{
  test.setTimeout(150000);const errors:string[]=[],failed:string[]=[],textures=new Set<string>();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(errors.length<12&&(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text())))errors.push(m.text());});
  page.on('response',r=>{if(r.status()>=400)failed.push(`${r.status()} ${r.url()}`);if(r.url().includes('/pg-plants/textures/'))textures.add(r.url());});
  await page.goto('/pg-plants.html?benchmark=1');await expect(page.locator('#status')).not.toHaveText('Loading reference plants',{timeout:120000});
  expect(errors,await page.locator('#message').innerText()).toEqual([]);await expect(page.locator('#status')).toHaveText('Plant test ready');
  await expect(page.locator('#plant-stats')).toContainText('submitted');expect(textures.size).toBeGreaterThanOrEqual(12);
  await expect(page.locator('#ground option')).toHaveCount(12);await expect(page.locator('#ground')).toHaveValue('brownleaves');
  const groundInfo=await page.evaluate(()=>{const p=(window as any).pgPlantBench,m=p.scene.meshes.find((mesh:any)=>mesh.name==='pg-plant-ground').material;
    const plugin=m.plugins.find((plugin:any)=>plugin.name==='pg-brown-mud-leaves-01'),heights:any[]=[];plugin.getActiveTextures(heights);
    return {color:m.baseColorTexture.width,normal:m.normalTexture.width,arm:m.ormTexture.width,height:heights[0].width};});
  expect(groundInfo).toEqual({color:2048,normal:2048,arm:2048,height:2048});
  mkdirSync('artifacts/pg-plants',{recursive:true});
  // Exercise all ground shaders, including Grass B's missing mask fallback.
  await page.locator('#density').fill('0');await page.locator('#density').dispatchEvent('input');
  await page.evaluate(()=>(window as any).pgPlantBench.setView(4,8,Math.PI,-.6));
  for(const layer of ['Grass_A','Grass_B','Grass_Soil_A','Pebbles_B','Cliff_Mossy_E','Tidal_Pools_B','Heather_A','Grass_Moss_A','leafy','blend','forest06','brownleaves']){
    await page.locator('#ground').selectOption(layer);await expect(page.locator('#ground')).toBeEnabled();
    expect(await page.evaluate(()=>(window as any).pgPlantBench.ground)).toBe(layer);await page.waitForTimeout(120);
    if(['blend','leafy','forest06','brownleaves'].includes(layer))await page.screenshot({path:`artifacts/pg-plants/ground-${layer}.png`});
  }
  await page.evaluate(()=>(window as any).pgPlantBench.setView(0,14,Math.PI,-.15));
  await expect(page.locator('#plant option')).toHaveCount(7);
  await page.locator('#density').fill('6');await page.locator('#density').dispatchEvent('input');await expect(page.locator('#density-value')).toHaveText('6');
  await page.locator('#plant').selectOption('Grass_C');await page.locator('#scale').fill('1.5');await page.locator('#scale').dispatchEvent('input');
  await page.locator('#wind').fill('6');await page.locator('#wind').dispatchEvent('input');await expect(page.locator('#wind-value')).toHaveText('6');
  await page.waitForTimeout(1200);mkdirSync('artifacts/pg-plants',{recursive:true});
  const png=PNG.sync.read(await page.screenshot({path:'artifacts/pg-plants/grass-c.png'}));let green=0;
  for(let y=480;y<820;y+=3)for(let x=370;x<1200;x+=3){const i=(y*png.width+x)*4;if(png.data[i+1]>png.data[i]*1.03&&png.data[i+1]>png.data[i+2]*1.05)green++;}
  expect(green,'Plant field should render rather than an empty/black scene').toBeGreaterThan(500);
  await page.locator('#plant').selectOption('mix');await page.locator('#density').fill('4');await page.locator('#density').dispatchEvent('input');
  const pose=await page.evaluate(()=>{const p=(window as any).pgPlantBench;return {x:p.scene.camera.position.x,z:p.scene.camera.position.z};});
  await page.locator('#system').selectOption('ours');await expect(page.locator('#density-value')).toHaveText('24');await expect(page.locator('#plant option')).toHaveCount(5);
  await expect(page.locator('#plant-stats')).toContainText('Installation');
  const ours=await page.evaluate(()=>{const p=(window as any).pgPlantBench;return {stats:p.stats,pgVisible:p.chunks.filter((c:any)=>c.system==='pg').some((c:any)=>c.pairs.some((pair:any)=>pair.mesh.visible!==false)),position:{x:p.scene.camera.position.x,z:p.scene.camera.position.z}};});
  expect(ours.stats.submitted).toBeGreaterThan(0);expect(ours.stats.lod0TriangleBudget).toBeGreaterThan(0);expect(ours.pgVisible).toBe(false);expect(ours.position).toEqual(pose);
  await page.screenshot({path:'artifacts/pg-plants/our-grass.png'});
  await page.locator('#match-coverage').click();await expect(page.locator('#density-value')).toHaveText('56');await expect(page.locator('#scale-value')).toHaveText('1.25');await expect(page.locator('#wind-value')).toHaveText('0');
  await page.locator('#system').selectOption('pg');await expect(page.locator('#density-value')).toHaveText('4');
  await page.locator('#panels').click();await expect(page.locator('#plant-controls')).toBeHidden();
  await page.screenshot({path:'artifacts/pg-plants/meadow.png'});
  const position=await page.locator('#position').innerText();
  await page.locator('#walk').click();await page.keyboard.down('KeyW');await page.waitForTimeout(1500);await page.keyboard.up('KeyW');await page.keyboard.press('Escape');
  await expect(page.locator('#position')).not.toHaveText(position);
  await expect(page.locator('#walk')).toHaveText('Walk');expect(failed).toEqual([]);expect(errors).toEqual([]);
});
