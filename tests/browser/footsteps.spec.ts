import {expect,test} from '@playwright/test';

test('footsteps demo decodes its small sound set and follows walked surfaces, stance and pause',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[],requested=new Set<string>();
  page.on('pageerror',error=>errors.push(error.message));page.on('console',event=>{if(event.type()==='error')errors.push(event.text());});
  page.on('request',request=>{if(request.url().includes('/footsteps/')&&request.url().endsWith('.wav'))requested.add(request.url());});
  await page.route('**/src/footsteps-test.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.footstepsProbe={character,world,gait,audio,soundEngine,scene,resolveSurface,goTo,get lastSound(){return lastSound;},get count(){return soundCount;},face(angle){yaw=angle;}};${marker}`)});
  });
  await page.goto('/footsteps.html');await expect(page.locator('#status')).toHaveText('Footsteps ready',{timeout:45000});
  expect(requested.size).toBe(57);await expect(page.locator('[data-surface]')).toHaveCount(9);
  expect(await page.evaluate(()=>(window as any).footstepsProbe.audio.loadedCount)).toBe(54);
  await page.screenshot({path:'artifacts/footsteps-lab.png'});
  const count=()=>page.evaluate(()=>(window as any).footstepsProbe.count);
  for(const surface of ['dirt','grass','leaves','gravel','rock','mud','wood','metal','water']){
    await page.keyboard.press('Escape');await page.locator(`[data-surface="${surface}"]`).click();
    await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
    expect(await page.evaluate(()=>(window as any).footstepsProbe.soundEngine.state)).toBe('running');
    const before=await count();await page.keyboard.down('KeyW');await page.waitForTimeout(900);await page.keyboard.up('KeyW');
    await expect.poll(count).toBeGreaterThan(before);
    expect(await page.evaluate(()=>(window as any).footstepsProbe.lastSound.surface)).toBe(surface);
  }
  // Turning/standing has no footstep cadence.
  await page.waitForTimeout(300);const still=await count();await page.mouse.move(900,450);await page.waitForTimeout(400);expect(await count()).toBe(still);
  await page.keyboard.press('Escape');await page.locator('[data-surface="grass"]').click();await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');await page.waitForTimeout(900);await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');
  expect(await page.evaluate(()=>(window as any).footstepsProbe.lastSound.kind)).toBe('run');
  await page.keyboard.press('Escape');await page.locator('[data-surface="grass"]').click();await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  const beforeJump=await count();await page.keyboard.press('Space');
  await page.waitForFunction(()=>!(window as any).footstepsProbe.character.snapshot().grounded);
  await page.waitForTimeout(250);expect(await count()).toBe(beforeJump);
  await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  await expect.poll(count).toBe(beforeJump+1);expect(await page.evaluate(()=>(window as any).footstepsProbe.lastSound.kind)).toBe('land');
  await page.keyboard.press('Escape');await page.locator('[data-surface="grass"]').click();await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  await page.keyboard.press('KeyC');await page.keyboard.down('KeyW');await page.waitForTimeout(1100);await page.keyboard.up('KeyW');
  expect(await page.evaluate(()=>(window as any).footstepsProbe.lastSound.kind)).toBe('walk');
  expect(await page.evaluate(()=>(window as any).footstepsProbe.lastSound.volume)).toBeLessThan(.8);
  await page.keyboard.press('KeyZ');await page.waitForTimeout(300);const crawlCount=await count();await page.keyboard.down('KeyW');await page.waitForTimeout(800);await page.keyboard.up('KeyW');expect(await count()).toBe(crawlCount);
  // A supporting prop overrides the surface lane beneath it.
  await page.keyboard.press('Escape');await page.evaluate(()=>{const p=(window as any).footstepsProbe;p.goTo('rock');p.character.teleport({x:2,y:1.05,z:-2});});
  await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  expect(await page.evaluate(()=>(window as any).footstepsProbe.resolveSurface())).toBe('wood');
  await expect(page.locator('#surface-name')).toHaveText('Wood');
  const paused=await count();await page.waitForTimeout(350);expect(await count()).toBe(paused);
  // Independent foliage layer: walking through a non-collidable bush, then stopping.
  await page.locator('#bush-test').click();
  await page.waitForFunction(()=>(window as any).footstepsProbe.character.snapshot().grounded);
  await page.keyboard.down('KeyW');await expect(page.locator('#foliage-state')).toContainText('Rustles:',{timeout:3000});await page.keyboard.up('KeyW');
  await page.waitForTimeout(150);const rustleState=await page.locator('#foliage-state').textContent();await page.waitForTimeout(650);await expect(page.locator('#foliage-state')).toHaveText(rustleState!);
  await page.keyboard.press('Escape');
  // Decode/render a selected real WAV through the same adapter offline: checks actual nonzero audio.
  const rendered=await page.evaluate(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js'))!.name,L=await import(/* @vite-ignore */url);
    const adapter=await import('/src/footsteps/babylon-audio.ts'),context=new OfflineAudioContext(1,48000,48000),engine=await L.createAudioEngineAsync({audioContext:context});
    const audio=adapter.createFootstepAudio(engine),sample='/footsteps/Footsteps_DirtyGround/Footsteps_DirtyGround_Walk/Footsteps_DirtyGround_Walk_01.wav';
    await audio.preload({check:{walk:[sample]}});const played=audio.play({kind:'walk',surface:'check',sample,side:'left',volume:.8,playbackRate:1});
    const buffer=await context.startRendering(),peak=buffer.getChannelData(0).reduce((max,v)=>Math.max(max,Math.abs(v)),0);
    audio.dispose();L.disposeAudioEngine(engine);return {played,peak};
  });
  expect(rendered.played).toBe(true);expect(rendered.peak).toBeGreaterThan(.01);expect(errors).toEqual([]);
});
