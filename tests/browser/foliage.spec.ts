import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('fir coverage and matched LODs render through MSAA, resize and gizmos',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.foliageCharacter=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.foliageCharacter');
  const state=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    const lite=await import(url),scene=window.foliageCharacter.world._scene,tasks=lite.getFrameGraph(scene)._tasks;
    const render=tasks.find(t=>t.name==='outdoor-scene'),contacts=tasks.find(t=>t.name==='outdoor-contact-shadows'),taa=tasks.find(t=>t.name==='outdoor-taa');
    const needles=scene.meshes.filter(m=>m.name.startsWith('fir-chunk-')&&m.name.includes('-foliage-'));
    const matched=scene.meshes.filter(m=>m.name.startsWith('fir-chunk-')&&m.name.endsWith('-bark-lod0')).every(bark=>{
      const foliage=scene.meshes.find(m=>m.name===bark.name.replace('-bark-','-foliage-'));
      return JSON.stringify(bark.boundMin)===JSON.stringify(foliage.boundMin)&&JSON.stringify(bark.boundMax)===JSON.stringify(foliage.boundMax)
        &&JSON.stringify(bark.boundMin)===JSON.stringify(bark.thinInstances._lodPartner.boundMin);
    });
    return {coverage:needles.every(m=>lite.getAlphaToCoverage(lite.getMaterialSource(m.material))),cutout:needles.every(m=>!m.material.alphaBlend&&m.material._alphaCutOff===.001),
      low:needles.some(m=>m.name.endsWith('-lod1')),matched,resolve:tasks.some(t=>t.name==='outdoor-depth-resolve'),
      samples:render._config.rt._descriptor.samples,contactSamples:contacts.sourceTexture._descriptor.samples,temporalSamples:taa.samples,
      farSimple:scene.meshes.filter(m=>(m.name.startsWith('fir-chunk-')&&m.name.endsWith('-lod1'))||(m.name.startsWith('lilac-chunk-')&&m.name.endsWith('-lod2'))).every(m=>!m.material.normalTexture&&!m.material.ormTexture&&!m.material.enableSpecularAA),
      barkOpaque:scene.meshes.filter(m=>m.name.startsWith('fir-chunk-')&&m.name.endsWith('-bark-lod1')).every(m=>!lite.getPbrAlphaCutoff(m.material)&&!m.material.alphaBlend)};
  })()`);
  expect(state).toMatchObject({coverage:true,cutout:true,low:true,matched:true,resolve:true,samples:4,contactSamples:1,temporalSamples:1,farSimple:true,barkOpaque:true});
  expect(state.resolve).toBe(true);expect(state.samples).toBe(4);expect(state.contactSamples).toBe(1);
  await page.locator('#wind-toggle').click();await page.locator('#wind-enabled').uncheck();await page.locator('#wind-close').click();
  await page.waitForTimeout(4000);
  const first=PNG.sync.read(await page.screenshot({path:'artifacts/foliage-stability.png'}));
  await page.waitForTimeout(350);const second=PNG.sync.read(await page.screenshot());
  // With a still camera and disabled wind, needle silhouettes must not flicker
  // from a cycling projection offset. Exclude UI and the moving lake below.
  let delta=0,count=0;for(let y=200;y<420;y++)for(let x=250;x<1000;x++){
    const i=(y*first.width+x)*4;for(let c=0;c<3;c++){delta+=Math.abs(first.data[i+c]-second.data[i+c]);count++;}
  }
  expect(delta/count).toBeLessThan(.5);
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(500);
  await page.locator('#models-toggle').click();await expect(page.locator('#model-editor')).toBeVisible();
  await page.screenshot({path:'artifacts/foliage-stability-gizmos.png'});
  expect(errors).toEqual([]);
});
