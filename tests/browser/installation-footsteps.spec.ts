import {expect,test} from '@playwright/test';

test('installation footsteps follow surfaces and bush contact, and stop in placement mode',async({page})=>{
  test.setTimeout(120000);const errors:string[]=[],clips=new Set<string>();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('/footsteps/')&&r.url().endsWith('.wav'))clips.add(r.url());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.installationAudioProbe={footsteps,character,cabin,greenBushes,bushes,terrain,decals,world,
      warp(x,y,z){footsteps.reset();character.teleport({x,y,z});snapshot=character.snapshot();},
      groundY(x,z){return sampleHeight(terrain,x,z);},
      rampPoint(){const d=cabin.door.closedPlane(),x=d.center.x-d.normal.x*2,z=d.center.z-d.normal.z*2;
        const hit=physicsRaycast(world,{x,y:d.center.y,z},{x,y:-2,z},{membership:1,collideWith:~4});return {x,y:hit.hitPoint.y,z};}
    };${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
  await expect(page.locator('#sounds-toggle')).toBeVisible();expect(clips.size).toBe(51);
  expect(await page.evaluate(()=>(window as any).installationAudioProbe.footsteps.stats.clips)).toBe(51);
  await page.locator('#enter').click();
  await page.waitForFunction(()=>(window as any).installationAudioProbe.character.snapshot().grounded);
  const steps=()=>page.evaluate(()=>(window as any).installationAudioProbe.footsteps.stats.steps);
  const start=await steps();await page.keyboard.down('KeyW');await page.waitForTimeout(1100);await page.keyboard.up('KeyW');
  await expect.poll(steps).toBeGreaterThan(start);
  expect(await page.evaluate(()=>(window as any).installationAudioProbe.footsteps.stats.state)).toBe('running');
  await page.keyboard.press('Escape');const paused=await steps();await page.waitForTimeout(300);expect(await steps()).toBe(paused);
  // Invisible stair ramp has wood audio, rather than the terrain beneath it.
  const wood=await page.evaluate(()=>{const p=(window as any).installationAudioProbe,v=p.rampPoint();p.warp(v.x,v.y+.825,v.z);return p.footsteps.resolveSurface();});
  expect(wood).toBe('wood');
  // A low green bush is guaranteed to overlap a standing body from its ground level.
  await page.evaluate(()=>{const p=(window as any).installationAudioProbe,b=p.greenBushes.placements.find((b:any)=>b.variant===3)??p.greenBushes.placements[0];p.warp(b.x,p.groundY(b.x,b.z)+.85,b.z);});
  await page.locator('#enter').click();await page.waitForFunction(()=>(window as any).installationAudioProbe.character.snapshot().grounded);
  const rustles=()=>page.evaluate(()=>(window as any).installationAudioProbe.footsteps.stats.rustles),beforeRustle=await rustles();
  await page.keyboard.down('KeyW');await expect.poll(rustles,{timeout:3000}).toBeGreaterThan(beforeRustle);await page.keyboard.up('KeyW');
  await page.keyboard.press('Escape');await page.locator('#sounds-toggle').click();await expect(page.locator('#sounds-panel')).toBeVisible();
  await page.locator('#sounds-bushEnabled').uncheck();await page.locator('#sounds-close').click();
  await page.locator('#models-toggle').click();const beforePlacement=await steps(),beforeFoliage=await rustles();
  await page.keyboard.down('KeyW');await page.waitForTimeout(600);await page.keyboard.up('KeyW');
  expect(await steps()).toBe(beforePlacement);expect(await rustles()).toBe(beforeFoliage);
  expect(errors).toEqual([]);
});
