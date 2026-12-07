import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('HDR survives composition, tone mapping switches live and settings migrate/save/resize',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/atmosphere.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('export function addOutdoorPipeline(','function buildPipeline(')+
    '\nexport function addOutdoorPipeline(...args){const result=buildPipeline(...args);window.hdrPipeline=result;window.hdrScene=args[1];window.hdrEngine=args[0];return result;}'});});
  await page.addInitScript(()=>{if(!localStorage.getItem('installation-postprocess-settings'))localStorage.setItem('installation-postprocess-settings',JSON.stringify({version:1,effects:{aces:{exposure:1.4,contrast:1.06},bloom:{weight:.04,kernel:32,threshold:.9,exposure:2}}}));});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});await page.screenshot();
  const state=await page.evaluate(`(async()=>{
    const p=window.hdrPipeline,c=window.hdrScene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-8,y:1.65,z:-3});Object.assign(c.target,{x:-8,y:2,z:-16});
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;window.hdrLite=await import(url);
    return {scene:p.render._config.rt._descriptor.format,resolve:p.render._config.rst._descriptor.format,samples:p.render._config.rt._descriptor.samples,
      bloom:p.bloom.outputTexture._descriptor.format,blend:p.meshBlending.blend.outputTexture._descriptor.format,
      display:p.grading.output._descriptor.format,materialExposure:window.hdrScene.imageProcessing.exposure,
      threshold:p.bloomControls.threshold,extraction:p.bloomControls.exposure};})()`);
  expect(state).toMatchObject({scene:'rgba16float',resolve:'rgba16float',samples:4,bloom:'rgba16float',blend:'rgba16float',materialExposure:1,threshold:1.05,extraction:1});
  expect(state.display).not.toBe('rgba16float');
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-effect').selectOption('tonemapping');
  await expect(page.locator('#postprocess-exposure')).toHaveValue('1.4');await expect(page.locator('#postprocess-operator')).toHaveValue('0');
  await page.locator('#postprocess-close').click();await page.waitForTimeout(300);
  const agx=PNG.sync.read(await page.screenshot({path:'artifacts/hdr-agx.png'}));
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-operator').selectOption('1');await page.locator('#postprocess-close').click();await page.waitForTimeout(300);
  const aces=PNG.sync.read(await page.screenshot({path:'artifacts/hdr-aces.png'}));
  let difference=0,count=0;for(let y=200;y<800;y+=4)for(let x=350;x<1000;x+=4){const i=(y*agx.width+x)*4;for(let ch=0;ch<3;ch++){difference+=Math.abs(agx.data[i+ch]-aces.data[i+ch]);count++;}}
  expect(difference/count).toBeGreaterThan(1);
  // Probe actual rendered PBR radiance, not a synthetic colour buffer. A bright
  // ground emission must survive the opaque, blend/contact and bloom targets.
  await page.evaluate(`(async()=>{const m=window.hdrScene.meshes.find(m=>m.name==='installation-ground').material;
    window.hdrGround=m;window.oldEmission=window.hdrLite.getPbrEmissiveColor(m);window.hdrLite.setPbrEmissive(m,[8,2,.5]);
    // This surface had no emissive feature at build time: compile that feature
    // before probing its radiance, as required by Lite's public setter contract.
    await window.hdrLite.rebuildMaterial(window.hdrScene,m);window.hdrLite.markMaterialUboDirty(m);})()`);
  await page.waitForTimeout(200);
  const peak=await page.evaluate(`(async()=>{
    const device=window.hdrEngine._device,texture=window.hdrPipeline.bloom.outputTexture._colorTexture;
    const output=device.createBuffer({size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const read=device.createBuffer({size:4,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const module=device.createShaderModule({code:'@group(0)@binding(0)var source:texture_2d<f32>;@group(0)@binding(1)var<storage,read_write> peak:atomic<u32>;@compute @workgroup_size(8,8)fn main(@builtin(global_invocation_id)p:vec3u){let xy=p.xy*4u;if(any(xy>=textureDimensions(source))){return;}let c=textureLoad(source,vec2i(xy),0).rgb;atomicMax(&peak,bitcast<u32>(max(c.x,max(c.y,c.z))));}'});
    const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}}),encoder=device.createCommandEncoder();
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:texture.createView()},{binding:1,resource:{buffer:output}}]});
    const pass=encoder.beginComputePass();pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(texture.width/32),Math.ceil(texture.height/32));pass.end();
    encoder.copyBufferToBuffer(output,0,read,0,4);device.queue.submit([encoder.finish()]);await read.mapAsync(GPUMapMode.READ);
    const value=new Float32Array(read.getMappedRange().slice(0))[0];read.unmap();read.destroy();output.destroy();
    window.hdrLite.setPbrEmissive(window.hdrGround,window.oldEmission);await window.hdrLite.rebuildMaterial(window.hdrScene,window.hdrGround);window.hdrLite.markMaterialUboDirty(window.hdrGround);return value;
  })()`);
  expect(peak).toBeGreaterThan(5);
  console.log('Rendered PBR radiance after HDR composition:',peak);
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-save').click();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('installation-postprocess-settings')!));
  expect(saved).toMatchObject({version:2,colorPipeline:'linear-hdr',effects:{tonemapping:{operator:1,exposure:1.4}}});
  await page.setViewportSize({width:1200,height:800});await page.waitForTimeout(400);await page.screenshot({path:'artifacts/hdr-resize.png'});
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#postprocess-toggle').click();await page.locator('#postprocess-effect').selectOption('tonemapping');await expect(page.locator('#postprocess-operator')).toHaveValue('1');
  expect(errors).toEqual([]);
});
