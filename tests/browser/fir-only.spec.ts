import {expect,test} from '@playwright/test';

test('installation replaces maple roots with fir batches and preserves live tree controls',async({page})=>{
  const errors:string[]=[],mapleRequests:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',event=>{if(event.type()==='error')errors.push(event.text());});
  page.on('request',request=>{if(request.url().endsWith('/trees/maples.glb'))mapleRequests.push(request.url());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    expect(body).toContain(marker);
    const firOnly=body.replace(/const FIR_ONLY_FOREST\s*=\s*(?:true|false);/,'const FIR_ONLY_FOREST = true;');
    await route.fulfill({response,body:firOnly.replace(marker,`window.firOnlyProbe={scene,world,trees,greenBushes};${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
  const result=await page.evaluate(()=>{
    const p=(window as any).firOnlyProbe,control=p.trees,settings={...control.settings},before=JSON.stringify(control.placements);
    const stats=control.stats,mapleMeshes=p.scene.meshes.filter((m:any)=>m.name.startsWith('maple-chunk-')).length;
    const validChunks=control.placements.every((t:any)=>p.scene.meshes.some((m:any)=>m.name===`fir-chunk-${t.chunkX}-${t.chunkZ}-${t.variant}-bark-lod0`));
    const roots=control.vegetationRoots,rootsPreserved=control.replacedMaplePlacements.every((t:any)=>roots.some((r:any)=>r.x===t.x&&r.z===t.z&&r.scale===t.scale));
    control.update({...settings,enabled:false});const hiddenStats=control.stats;
    control.update(settings);
    return {stats,mapleMeshes,validChunks,rootsPreserved,hiddenStats,restored:JSON.stringify(control.placements)===before,restoredColliders:control.stats.colliders};
  });
  expect(result.stats.replacedMaples).toBeGreaterThan(0);expect(result.stats.trees).toBe(result.stats.baseFirs+result.stats.replacedMaples);
  expect(result.stats.colliders).toBe(result.stats.trees);expect(result.mapleMeshes).toBe(0);expect(mapleRequests).toEqual([]);
  expect(result.validChunks).toBe(true);expect(result.rootsPreserved).toBe(true);expect(result.hiddenStats.trees).toBe(0);expect(result.hiddenStats.colliders).toBe(0);
  expect(result.restored).toBe(true);expect(result.restoredColliders).toBe(result.stats.trees);
  await page.waitForTimeout(500);expect(errors).toEqual([]);
});
