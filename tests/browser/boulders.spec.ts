import {expect,test} from '@playwright/test';

test('generated boulders render on rocky ground with collision and two LODs',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline|Error while parsing WGSL/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.boulderProbe={boulders,scene,world,terrain};${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  const data=await page.evaluate(`(async()=>{const p=window.boulderProbe,{physicsRaycast}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    return p.boulders.map(b=>{const r=b.root.position,hit=physicsRaycast(p.world,{x:r.x,y:r.y+5,z:r.z},{x:r.x,y:r.y-1,z:r.z});
      return {id:b.id,generated:b.root.metadata.generatedBoulder,hit:hit.hasHit&&hit.body===b.body,height:hit.hitPoint.y-r.y,levels:b.levels.map(m=>m.name),blend:b.levels[0].meshBlendingTag};});})()`);
  expect(data).toHaveLength(3);for(const b of data){expect(b.generated).toBe(true);expect(b.hit).toBe(true);expect(b.height).toBeGreaterThan(1);expect(b.levels).toHaveLength(2);expect(b.blend).toBeGreaterThan(0);}
  const textureSizes=await page.evaluate(`(()=>{const b=window.boulderProbe.boulders[0];return b.levels.map(m=>{
    const textures=[];m.material.plugins.find(p=>p.name.startsWith('rock-face-boulder')).getActiveTextures(textures);
    return textures.map(t=>[t.width,t.height]);});})()`);
  expect(textureSizes).toEqual([[[2048,2048],[2048,2048],[2048,2048]],[[2048,2048]]]);
  await page.locator('#test-boulders').click();await page.waitForTimeout(400);
  await page.screenshot({path:'artifacts/boulder-slab.png'});
  await page.locator('#test-boulders').click();await page.waitForTimeout(400);await page.screenshot({path:'artifacts/boulder-shoulder.png'});
  await page.locator('#test-boulders').click();await page.waitForTimeout(400);await page.screenshot({path:'artifacts/boulder-long.png'});
  const lods=await page.evaluate(`(async()=>{const p=window.boulderProbe,c=p.scene.camera,b=p.boulders[0];c.position.set=()=>{};c.target.set=()=>{};
    const view=distance=>{Object.assign(c.position,{x:b.root.position.x+distance,y:b.root.position.y+2,z:b.root.position.z});
      Object.assign(c.target,{x:b.root.position.x,y:b.root.position.y+1,z:b.root.position.z});};
    view(42);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const far=b.levels.map(m=>m.visible);
    view(8);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return {far,near:b.levels.map(m=>m.visible)};})()`);
  expect(lods.far).toEqual([false,true]);expect(lods.near).toEqual([true,false]);expect(errors).toEqual([]);
  await page.evaluate(`(()=>{const p=window.boulderProbe,c=p.scene.camera,b=p.boulders[0].root,a=b.rotation.y;
    Object.assign(c.position,{x:b.position.x+Math.sin(a)*2.9,y:b.position.y+1.15,z:b.position.z+Math.cos(a)*2.9});
    Object.assign(c.target,{x:b.position.x,y:b.position.y+1.0,z:b.position.z});})()`);
  await page.waitForTimeout(300);await page.screenshot({path:'artifacts/boulder-close.png'});
});
