import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('F toggles unmasked fire-pit flames, smoke, embers and warm light; distance LOD restores',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  // Expose only through the test response; production has no debug globals.
  await page.route('**/src/bonfire-effect.ts*',async route=>{
    const response=await route.fetch(),source=await response.text();
    expect(source).toContain('export function createBonfireEffect(');
    await route.fulfill({response,body:source.replace('export function createBonfireEffect(','function buildBonfireEffect(')+
      '\nexport function createBonfireEffect(...args){const effect=buildBonfireEffect(...args),update=effect.update;effect.update=(dt,intensity)=>{effect.testIntensity=intensity;update(dt,intensity);};window.testBonfire=effect;return effect;}'});
  });
  await page.goto('/installations.html');
  await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.fireCC=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.fireCC');
  const initial=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    window.fireLite=await import(url);const scene=window.fireCC.world._scene;
    const root=scene.meshes.map(m=>{for(let n=m;n;n=n.parent)if(n.name==='76b2bce5-418d-463e-b120-6f1b476189e7')return n;}).find(Boolean);
    window.fireMaterials=[];function collect(n){if(n.material?.emissiveTexture&&!window.fireMaterials.includes(n.material))window.fireMaterials.push(n.material);n.children.forEach(collect);}collect(root);
    window.fireTarget={x:root.position.x,y:.08,z:root.position.z};
    window.fireCC.teleport({x:root.position.x,y:.9,z:root.position.z+1.65});
    return window.fireMaterials.map(m=>window.fireLite.getPbrEmissiveColor(m));
  })()`);
  // This asset has no emissive map: avoid making its entire stone ring glow.
  expect(initial).toEqual([]);
  expect(await page.evaluate('window.testBonfire.testIntensity')).toBe(0);
  await page.locator('#enter').click();
  await page.waitForTimeout(200);
  await page.evaluate(`(()=>{const eye=window.fireCC.world._scene.camera.position,target=window.fireTarget;
    const pitch=Math.atan2(target.y-eye.y,Math.hypot(target.x-eye.x,target.z-eye.z));
    window.dispatchEvent(new MouseEvent('mousemove',{movementY:(-.25-pitch)/.002}));})()`);
  await expect(page.locator('#door-prompt')).toBeVisible();
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-target','bonfire');
  await expect(page.locator('#door-prompt')).toHaveText('Press F');
  await page.keyboard.press('KeyE');
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-state','unlit');
  await page.keyboard.press('KeyF');
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-state','lit');
  await page.waitForTimeout(500);
  const middle=await page.evaluate('window.testBonfire.testIntensity');
  expect(middle).toBeGreaterThan(0);expect(middle).toBeLessThan(1);
  await page.waitForTimeout(2200);
  expect(await page.evaluate('window.testBonfire.testIntensity')).toBe(1);
  expect(await page.evaluate(`window.fireCC.world._scene.lights.find(l=>l.name==='bonfire-warm-light').intensity`)).toBeGreaterThan(0);
  const lit=PNG.sync.read(await page.screenshot({path:'artifacts/bonfire-lit.png'}));
  const detail=await page.evaluate(`(()=>{
    const fire=window.testBonfire,camera=window.fireCC.world._scene.camera;
    const saved=[camera.position.x,camera.position.y,camera.position.z];
    const origin=Array.from(fire.flames._instanceData.slice(0,3));
    const counts=()=>[fire.flames,fire.smoke,fire.embers].map(s=>{
      let count=0;if(s.visible)for(let i=0;i<s.count;i++)if(s._instanceData[i*16+3]>0)count++;return count;});
    const at=d=>{camera.position.set(origin[0]+d,origin[1],origin[2]);fire.update(0,1);return counts();};
    const near=at(3);at(12);const transition=fire.flames._instanceData[31];
    const distant=at(18),far=at(42);
    const before=Array.from(fire.flames._instanceData);fire.update(.1,1);
    const skipped=before.every((v,i)=>v===fire.flames._instanceData[i]);
    const returned=at(3);
    // CPU-only microbenchmark of the real update function/native sprite writes.
    // It does not measure GPU frame time or predict whole-scene FPS.
    const samples={near:[],distant:[],culled:[]};
    for(let round=0;round<3;round++)for(const [name,d]of (round%2?[['culled',42],['distant',18],['near',3]]:[['near',3],['distant',18],['culled',42]])){
      at(d);for(let i=0;i<1000;i++)fire.update(0,1);
      const start=performance.now();for(let i=0;i<8000;i++)fire.update(0,1);
      samples[name].push((performance.now()-start)/8000);
    }
    camera.position.set(...saved);fire.update(0,1);
    return {near,transition,distant,far,skipped,returned,cpuMillisecondsPerUpdate:samples};
  })()`);
  expect(detail.near).toEqual([7,5,14]);expect(detail.distant).toEqual([3,2,0]);
  expect(detail.transition).toBeGreaterThan(0);expect(detail.transition).toBeLessThan(1);
  expect(detail.far).toEqual([0,0,0]);expect(detail.skipped).toBe(true);expect(detail.returned).toEqual([7,5,14]);
  console.log('Bonfire LOD / CPU microbenchmark:',JSON.stringify(detail));
  await test.info().attach('bonfire-lod-benchmark.json',{body:JSON.stringify(detail,null,2),contentType:'application/json'});
  await page.keyboard.press('KeyF');await expect(page.locator('#door-prompt')).toHaveAttribute('data-state','unlit');
  await page.waitForTimeout(2400);
  const off=await page.evaluate(`({intensity:window.testBonfire.testIntensity,light:window.fireCC.world._scene.lights.find(l=>l.name==='bonfire-warm-light').intensity})`);
  expect(off.intensity).toBeCloseTo(0);expect(off.light).toBe(0);
  const unlit=PNG.sync.read(await page.screenshot());
  // Flames must actually rise above the logs / pot, not render below the ground.
  function orangePixels(png:PNG){let count=0;for(let y=Math.floor(png.height*.23);y<png.height*.4;y++)for(let x=Math.floor(png.width*.42);x<png.width*.54;x++){
    const i=(y*png.width+x)*4;if(png.data[i]>210&&png.data[i+1]>75&&png.data[i+2]<150)count++;
  }return count;}
  expect(orangePixels(lit)).toBeGreaterThan(orangePixels(unlit)+50);
  expect(errors).toEqual([]);
});
