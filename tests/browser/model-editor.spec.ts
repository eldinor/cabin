import { test, expect } from '@playwright/test';
import {PNG} from 'pngjs';

function cubeGlb() {
  const positions = new Float32Array([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1]);
  const normals = positions.map(v=>v/Math.sqrt(3));
  const indices = new Uint16Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,3,7,6,3,6,2,0,4,7,0,7,3,1,2,6,1,6,5]);
  const bin=Buffer.concat([Buffer.from(positions.buffer),Buffer.from(normals.buffer),Buffer.from(indices.buffer)]);
  const json=Buffer.from(JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[.8,.3,.1,1],metallicFactor:0,roughnessFactor:.8}}],
    buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:96},{buffer:0,byteOffset:96,byteLength:96},{buffer:0,byteOffset:192,byteLength:72}],
    accessors:[{bufferView:0,componentType:5126,count:8,type:'VEC3',min:[-1,-1,-1],max:[1,1,1]},
      {bufferView:1,componentType:5126,count:8,type:'VEC3'},{bufferView:2,componentType:5123,count:36,type:'SCALAR'}]}));
  const padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),header=Buffer.alloc(20),binHeader=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+padded.length+bin.length,8);
  header.writeUInt32LE(padded.length,12);header.writeUInt32LE(0x4e4f534a,16);
  binHeader.writeUInt32LE(bin.length,0);binHeader.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,padded,binHeader,bin]);
}

test('uploads, transforms, collides, saves, restores and removes a GLB model', async ({ page }) => {
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto('/terrain.html');
  await expect(page.locator('#status')).toHaveText('Terrain ready',{timeout:45000});
  await page.locator('#models-toggle').click();
  await expect(page.locator('#app')).toHaveClass(/placement-mode/);
  await page.locator('#world').click({position:{x:1050,y:400}});
  expect(await page.evaluate(()=>document.pointerLockElement)).toBeNull();
  await page.locator('#model-upload').setInputFiles({name:'placement-cube.glb',mimeType:'model/gltf-binary',buffer:cubeGlb()});
  await expect(page.locator('#model-list option:checked')).toHaveText('placement-cube.glb');
  await page.waitForTimeout(300);
  await page.screenshot({path:'artifacts/placement-gizmo.png'});
  const originalY=Number(await page.getByRole('spinbutton',{name:'position Y',exact:true}).inputValue());
  await page.mouse.move(720,535);await page.mouse.down();await page.waitForTimeout(200);
  await page.mouse.move(720,490,{steps:8});await page.waitForTimeout(150);await page.mouse.up();
  await expect.poll(async()=>Number(await page.getByRole('spinbutton',{name:'position Y',exact:true}).inputValue())).toBeGreaterThan(originalY+.1);
  await page.locator('#model-rotate').click();await page.waitForTimeout(200);
  await expect(page.locator('#model-rotate')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:'artifacts/placement-rotation-gizmo.png'});
  // Pick the rendered ring: Lite upgrades can change its screen-space bounds.
  const image=PNG.sync.read(await page.screenshot()),red:Array<{x:number;y:number}>=[];
  for(let y=200;y<800;y++)for(let x=400;x<1100;x++){
    const i=(y*image.width+x)*4;
    if(image.data[i]>150&&image.data[i+1]<80&&image.data[i+2]<80)red.push({x,y});
  }
  expect(red.length).toBeGreaterThan(10);
  const right=Math.max(...red.map(p=>p.x)),column=red.filter(p=>p.x===right-2),ring=column[Math.floor(column.length/2)];
  await page.mouse.move(ring.x,ring.y);await page.mouse.down();await page.waitForTimeout(200);
  await page.mouse.move(ring.x-12,ring.y-28,{steps:8});await page.waitForTimeout(150);await page.mouse.up();
  await expect.poll(async()=>Math.max(...await page.locator('[data-trs="rotation"]').evaluateAll(inputs=>inputs.map(input=>Math.abs(Number((input as HTMLInputElement).value)))))).toBeGreaterThan(5);
  for(const axis of ['X','Y','Z'])await page.getByRole('spinbutton',{name:`rotation ${axis}`,exact:true}).fill('0');
  await page.locator('#model-apply').click();
  const firstX=Number(await page.getByRole('spinbutton',{name:'position X',exact:true}).inputValue());
  await page.locator('#model-upload').setInputFiles({name:'placement-cube-2.glb',mimeType:'model/gltf-binary',buffer:cubeGlb()});
  await expect(page.locator('#model-list option')).toHaveCount(4);
  await page.getByRole('spinbutton',{name:'position X',exact:true}).fill(String(firstX+5));
  await page.locator('#model-apply').click();await page.waitForTimeout(200);
  await page.mouse.click(720,400);
  await expect(page.locator('#model-list option:checked')).toHaveText('placement-cube.glb');
  await expect(page.getByRole('spinbutton',{name:'position X',exact:true})).toHaveValue(String(firstX));
  await page.locator('#model-list').selectOption({label:'placement-cube-2.glb'});
  await expect(page.getByRole('spinbutton',{name:'position X',exact:true})).toHaveValue(String(firstX+5));
  await page.locator('#model-remove').click();
  await page.locator('#model-list').selectOption({label:'placement-cube.glb'});
  await expect(page.locator('#model-list option:checked')).toHaveText('placement-cube.glb');
  await page.getByRole('spinbutton',{name:'position X',exact:true}).fill('5');
  await page.getByRole('spinbutton',{name:'position Y',exact:true}).fill('12');
  await page.getByRole('spinbutton',{name:'position Z',exact:true}).fill('5');
  await page.getByRole('spinbutton',{name:'rotation Y',exact:true}).fill('90');
  await page.getByRole('spinbutton',{name:'Proportional scale',exact:true}).fill('2');
  await page.locator('#model-apply').click();
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts');const step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.modelProbe=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.modelProbe');
  const hit = await page.evaluate<{hasHit:boolean;y:number}>(`(async()=>{const {physicsRaycast}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    const hit=physicsRaycast(window.modelProbe.world,{x:5,y:20,z:5},{x:5,y:0,z:5});return {hasHit:hit.hasHit,y:hit.hitPoint.y};})()`);
  expect(hit.hasHit).toBe(true);expect(hit.y).toBeCloseTo(16,2);
  // The single scale value doubles the model's height and both horizontal axes.
  const sideHit = await page.evaluate<{y:number}>(`(async()=>{const {physicsRaycast}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    return {y:physicsRaycast(window.modelProbe.world,{x:5,y:20,z:6.5},{x:5,y:0,z:6.5}).hitPoint.y};})()`);
  expect(sideHit.y).toBeCloseTo(16,2);
  await page.locator('#models-save').click();
  await expect(page.locator('#model-status')).toHaveText('Saved 1 model.');
  const download=page.waitForEvent('download');await page.locator('#models-export').click();
  expect((await download).suggestedFilename()).toBe('world-model-placements.json');
  await page.screenshot({path:'artifacts/model-editor.png'});
  await page.reload();await expect(page.locator('#status')).toHaveText('Terrain ready',{timeout:45000});
  await page.locator('#models-toggle').click();
  await expect(page.getByRole('spinbutton',{name:'position Y',exact:true})).toHaveValue('12');
  await expect(page.getByRole('spinbutton',{name:'rotation Y',exact:true})).toHaveValue('90');
  await expect(page.getByRole('spinbutton',{name:'Proportional scale',exact:true})).toHaveValue('2');
  await page.locator('#model-ground').click();
  await expect(page.getByRole('spinbutton',{name:'position Y',exact:true})).not.toHaveValue('12');
  await page.locator('#model-remove').click();await page.locator('#models-save').click();
  await expect(page.locator('#model-status')).toHaveText('Saved 0 models.');
  await page.reload();await expect(page.locator('#status')).toHaveText('Terrain ready',{timeout:45000});
  await page.locator('#models-toggle').click();await expect(page.locator('#model-list option')).toHaveCount(2);
  for(const viewport of [{width:1440,height:900},{width:1280,height:720},{width:1024,height:600}]) {
    await page.setViewportSize(viewport);
    const layout=await page.locator('#model-editor').evaluate(panel=>({height:panel.clientHeight,scroll:panel.scrollHeight,bottom:panel.getBoundingClientRect().bottom}));
    expect(layout.scroll).toBeLessThanOrEqual(layout.height+1);
    expect(layout.bottom).toBeLessThan(viewport.height-20);
    await expect(page.locator('#models-save')).toBeInViewport();await expect(page.locator('#models-export')).toBeInViewport();
  }
  expect(errors).toEqual([]);
});
