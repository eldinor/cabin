import {expect,test} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
import {GRASS_DEFAULTS,GRASS_DENSITY_REVISION,GRASS_BUDGET_REVISION,VEGETATION_STORAGE} from '../../src/vegetation-settings';

test('PG installation changes grass only and keeps its settings isolated from the 1K original',async({page})=>{
  test.setTimeout(150000);const errors:string[]=[],failed:string[]=[],requests=new Set<string>();
  const original={...GRASS_DEFAULTS,density:12,flowerDensity:.2,flowerScale:1.1,cloverDensity:2,cloverScale:1.1};
  await page.addInitScript(({original,revision,budget,key})=>{
    localStorage.setItem(key,JSON.stringify({version:1,grass:original}));localStorage.setItem(`${key}-density-revision`,revision);localStorage.setItem(`${key}-budget-revision`,budget);
  },{original,revision:GRASS_DENSITY_REVISION,budget:GRASS_BUDGET_REVISION,key:VEGETATION_STORAGE});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(errors.length<12&&(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text())))errors.push(m.text());});
  page.on('request',r=>requests.add(new URL(r.url()).pathname));page.on('response',r=>{if(r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    expect(body).toContain(marker);await route.fulfill({response,body:body.replace(marker,`window.newGrassProbe={scene,grass,trees,bushes,greenBushes,groundMaterial};${marker}`)});
  });
  async function snapshot(){return page.evaluate(()=>{
    const p=(window as any).newGrassProbe;
    const placements=(control:any)=>control.placements.map((v:any)=>[v.x,v.y,v.z,v.yaw,v.scale,v.variant]);
    return {flora:p.grass.chunks.map((c:any)=>({x:c.x,z:c.z,pairs:c.pairs.slice(4).map((pair:any)=>Array.from(pair.full.thinInstances.matrices))})),
      trees:placements(p.trees),bushes:placements(p.bushes),green:placements(p.greenBushes),ground:p.groundMaterial.terrainParallax.settings};
  });}
  await page.goto('/inst_1k.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});const before=await snapshot();
  expect(requests.has('/pg-plants/plants.glb')).toBe(false);expect(requests.has('/inst-1k/grass/grass-packed-lods.glb')).toBe(true);
  requests.clear();await page.goto('/newgrass.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
  expect(errors).toEqual([]);await expect(page.locator('.brand small')).toContainText('PG GRASS');
  expect(await snapshot()).toEqual(before);
  expect(requests.has('/pg-plants/plants.glb')).toBe(true);expect(requests.has('/inst-1k/grass/grass-packed-lods.glb')).toBe(false);
  expect(requests.has('/grass/clover-lods.glb')).toBe(true);expect(requests.has('/grass/dandelion-lods.glb')).toBe(true);
  expect([...requests].some(url=>/\/pg-plants\/(terrain|forest-ground|brown-mud)/.test(url))).toBe(false);
  const manifest=JSON.parse(readFileSync('public/inst-1k/manifest.json','utf8'));
  for(const map of manifest.textures.filter((t:any)=>!t.source.includes('#')))expect(requests.has('/'+map.output),map.output).toBe(true);
  const pg=await page.evaluate(()=>{const p=(window as any).newGrassProbe,near=p.grass.chunks.flatMap((c:any)=>c.pairs.slice(0,4).map((pair:any)=>pair.full));
    return {density:p.grass.settings.density,meshes:[...new Set(near.map((m:any)=>m.metadata.pgGrassMesh))],materials:new Set(near.map((m:any)=>m.material)).size,storage:p.grass.storageKey};});
  expect(pg.density).toBe(4);expect(pg.meshes).toEqual(['Grass_A','Grass_B','GrassDry_B','Grass_C']);expect(pg.materials).toBeLessThanOrEqual(4);expect(pg.storage).toBe('installation-pg-vegetation-settings');
  mkdirSync('artifacts/newgrass',{recursive:true});await page.screenshot({path:'artifacts/newgrass/yard.png'});
  await page.locator('#grass-toggle').click();await expect(page.locator('#grass-density')).toHaveValue('4');await expect(page.locator('#grass-flowerDensity')).toHaveValue('0.2');
  await page.locator('#grass-density').fill('3.5');await page.locator('#grass-save').click();
  const saved=await page.evaluate(key=>({original:JSON.parse(localStorage.getItem(key)!),pg:JSON.parse(localStorage.getItem('installation-pg-vegetation-settings')!)}),VEGETATION_STORAGE);
  expect(saved.original.grass).toEqual(original);expect(saved.pg.grass.density).toBe(3.5);
  await page.locator('#grass-reset').click();await expect(page.locator('#grass-density')).toHaveValue('4');await page.locator('#grass-close').click();
  expect(failed).toEqual([]);expect(errors).toEqual([]);
});
