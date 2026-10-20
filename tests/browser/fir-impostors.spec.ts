import {test,expect} from '@playwright/test';

test('fir impostors switch per tree, retain collision and follow live scale/visibility settings',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!m.text().includes('powerPreference'))errors.push(m.text());});
  await page.route('**/src/trees.ts*',async route=>{const response=await route.fetch(),source=await response.text();await route.fulfill({response,body:source.replace('export async function addInstallationTrees(','async function buildFirs(')+
    '\nexport async function addInstallationTrees(...args){const result=await buildFirs(...args);window.testFirs=result;window.firWorld=args[2];return result;}'});});
  await page.goto('/installations.html');await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  const state=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name,L=await import(url),s=window.firWorld._scene,c=s.camera;
    window.firL=L;window.firScene=s;window.firTarget=window.testFirs.placements.find(t=>t.variant===0);c.position.set=()=>{};c.target.set=()=>{};
    const far=s.meshes.filter(m=>m.name.startsWith('fir-impostor-'));
    return {stats:window.testFirs.stats,meshes:far.length,stable:far.every(m=>!m.material.alphaBlend&&L.getAlphaToCoverage(L.getMaterialSource(m.material))),
      simple:far.every(m=>!m.material.normalTexture&&!m.material.ormTexture&&!m.material.plugins.some(p=>p.name==='world-wind'))};
  })()`);
  expect(state.meshes).toBe(9);expect(state.stable).toBe(true);expect(state.simple).toBe(true);expect(state.stats.colliders).toBe(state.stats.trees);
  await page.screenshot();
  for(const distance of [55,8]){
    await page.evaluate(`(()=>{const t=window.firTarget,c=window.firScene.camera;Object.assign(c.position,{x:t.x+${distance},y:t.y+2,z:t.z});Object.assign(c.target,{x:t.x,y:t.y+4,z:t.z});})()`);
    await page.waitForFunction(`(()=>{const t=window.firTarget;const far=window.firScene.meshes.filter(m=>m.name.startsWith('${distance===55?'fir-impostor-':'fir-chunk-'}'));return far.some(m=>{const b=m.thinInstances;if(!b)return false;for(let i=0;i<b.count;i++)if(Math.abs(b.matrices[i*16+12]-t.x)<.01&&Math.abs(b.matrices[i*16+14]-t.z)<.01)return true;return false;});})()`);
    await page.waitForTimeout(200);
    const result=await page.evaluate(`(()=>{const t=window.firTarget,s=window.firScene;
      const contains=prefix=>s.meshes.filter(m=>m.name.startsWith(prefix)).some(m=>{const b=m.thinInstances;if(!b)return false;for(let i=0;i<b.count;i++)if(Math.abs(b.matrices[i*16+12]-t.x)<.01&&Math.abs(b.matrices[i*16+14]-t.z)<.01)return true;return false;});
      const h=window.firL.physicsRaycast(window.firWorld,{x:t.x-1,y:t.y+.4,z:t.z},{x:t.x+1,y:t.y+.4,z:t.z});
      return {mesh:contains('fir-chunk-'),impostor:contains('fir-impostor-'),collision:h.hasHit};
    })()`);
    expect(result).toEqual({mesh:distance===8,impostor:distance===55,collision:true});
  }
  // Scale changes must upload new matrices even where X/Z membership is identical.
  expect(await page.evaluate(`(()=>{const c=window.testFirs;c.update({...c.settings,scaleMin:1.2,scaleMax:1.2});return window.firScene.meshes.filter(m=>m.name.startsWith('fir-impostor-')).every(m=>{const b=m.thinInstances;for(let i=0;i<b.count;i++)if(Math.abs(Math.hypot(...b.matrices.slice(i*16,i*16+3))-1.2)>.001)return false;return true;});})()`)).toBe(true);
  expect(await page.evaluate(`(()=>{const c=window.testFirs;c.update({...c.settings,enabled:false});return c.stats;})()`)).toMatchObject({trees:0,colliders:0,impostors:0});
  await page.waitForTimeout(500);expect(errors).toEqual([]);
});
