import {test,expect} from '@playwright/test';

test('maples fill fir-free forest gaps with three working LODs and trunk collisions',async({page})=>{
  // Cover the parked maple renderer without changing the default fir-only scene.
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text();
    await route.fulfill({response,body:body.replace(/const FIR_ONLY_FOREST\s*=\s*(?:true|false);/,'const FIR_ONLY_FOREST = false;')});
  });
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!m.text().includes('powerPreference'))errors.push(m.text());});
  await page.route('**/src/maples.ts*',async route=>{const response=await route.fetch(),body=await response.text();
    expect(body).toContain('export async function addInstallationMaples(');
    await route.fulfill({response,body:body.replace('export async function addInstallationMaples(','async function buildMaples(')+
      '\nexport async function addInstallationMaples(...args){const result=await buildMaples(...args);window.testMaples=result;window.testMapleWorld=args[2];window.testFirControl=args[5];return result;}'});
  });
  await page.goto('/installations.html');
  await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  const result=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name,L=await import(url);
    const control=window.testMaples,scene=window.testMapleWorld._scene;
    window.mapleScene=scene;
    const trees=control.placements,firs=window.testFirControl.placements;
    const clearance=trees.every(t=>firs.every(f=>Math.hypot(t.x-f.x,t.z-f.z)>=3.5*f.scale+t.radius*.65));
    let hits=0;for(const t of trees){const h=L.physicsRaycast(window.testMapleWorld,{x:t.x-1.3,y:t.y+.5,z:t.z},{x:t.x+1.3,y:t.y+.5,z:t.z});if(h.hasHit)hits++;}
    const all=scene.meshes.filter(m=>m.name.startsWith('maple-chunk-'));
    const camera=scene.camera;camera.position.set=()=>{};camera.target.set=()=>{};
    window.mapleTree=trees.find(t=>t.variant===1)||trees[0];
    return {stats:control.stats,clearance,hits,cutout:all.filter(m=>!/bark/.test(m.name)).every(m=>!m.material.alphaBlend),
      unmaskedImpostors:all.filter(m=>m.name.endsWith('lod3')).every(m=>!m.material.normalTexture&&!m.material.plugins.some(p=>p.name==='world-wind'))};
  })()`);
  expect(result.stats.trees).toBeGreaterThan(0);expect(result.stats.colliders).toBe(result.stats.trees);
  expect(result.stats.variants.every((n:number)=>n>0)).toBe(true);expect(result.clearance).toBe(true);expect(result.hits).toBe(result.stats.trees);
  expect(result.cutout).toBe(true);expect(result.unmaskedImpostors).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({path:'artifacts/maples-initial.png'});
  for(const [distance,lod]of [[3,0],[16,2],[55,3]]){
    await page.evaluate(`(()=>{const t=window.mapleTree,c=window.mapleScene.camera;Object.assign(c.position,{x:t.x,y:t.y+${distance>40?14:2},z:t.z+${distance}});Object.assign(c.target,{x:t.x,y:t.y+4,z:t.z});})()`);
    await page.waitForTimeout(600);
    expect(await page.evaluate(`(()=>{const t=window.mapleTree;return window.mapleScene.meshes.some(m=>m.name.startsWith('maple-chunk-')&&m.name.endsWith('-lod${lod}')&&m.thinInstances&&Array.from({length:m.thinInstances.count},(_,i)=>i).some(i=>Math.abs(m.thinInstances.matrices[i*16+12]-t.x)<.01&&Math.abs(m.thinInstances.matrices[i*16+14]-t.z)<.01));})()`)).toBe(true);
    await page.screenshot({path:`artifacts/maples-lod${lod}.png`});
  }
  // A fir density edit must refresh gaps automatically, retaining exclusions.
  expect(await page.evaluate(`(()=>{const before=window.testMaples.placements;window.testFirControl.update({...window.testFirControl.settings,density:0});return before!==window.testMaples.placements;})()`)).toBe(true);
  await page.waitForTimeout(300);expect(errors).toEqual([]);
  console.log('Maple first pass:',JSON.stringify(result));
});
