import { test,expect } from '@playwright/test';
import {PNG} from 'pngjs';

test('installation page has a flat yard and 50 m surroundings with isolated saves',async({page})=>{
  const errors:string[]=[],assets:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  page.on('console',message=>{if(message.type()==='warning'&&/Error while parsing WGSL|Invalid ShaderModule|Invalid RenderPipeline/.test(message.text()))errors.push(message.text());});
  page.on('request',request=>{if(request.url().endsWith('.glb'))assets.push(request.url());});
  await page.goto('/installations.html');
  await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await expect(page.locator('#model-editor')).toBeHidden();
  await expect(page.locator('#app')).not.toHaveClass(/placement-mode/);
  await page.locator('#models-toggle').click();
  await expect(page.locator('.installation-info')).toContainText('15 × 18 m');
  await expect(page.locator('.installation-info')).toContainText('115 × 118 m');
  await expect(page.locator('#model-list option')).toHaveCount(8);
  await expect(page.locator('#model-list option').first()).toHaveText('Cabin');
  await expect(page.locator('#model-list option').nth(5)).toHaveText('old_wooden_shed.glb');
  await expect(page.locator('#model-list option').nth(6)).toHaveText('log_pile_game_ready__2k_pbr.glb');
  await expect(page.locator('#model-list option').last()).toHaveText('rusty_wheelbarrow.glb');
  const calibration=await page.request.get('/installations/biomes/biomes.json');
  const map=await calibration.json();
  expect(map.measuredDominantYardCoverage.grass).toBeCloseTo(.5,2);
  expect(map.measuredDominantYardCoverage.forest).toBeCloseTo(.5,2);
  expect(map.measuredDominantYardCoverage.rock).toBeCloseTo(0,2);
  const depth=Number((await page.locator('#cabin-size').textContent())?.split('×')[1]?.match(/[\d.]+/)?.[0]);
  expect(20-13-depth/2).toBeGreaterThan(4);
  expect(assets.some(url=>url.endsWith('/worn_shed_pbr_game-ready.glb'))).toBe(true);
  expect(assets.some(url=>url.includes('fence')||url.includes('pier'))).toBe(false);
  expect(assets.some(url=>url.endsWith('/pine_wood_stone_1-opt.glb'))).toBe(true);
  expect(assets.some(url=>url.includes('pine_wood_stone_3')||url.includes('forest-rock-kit'))).toBe(false);
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts');const step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.installationProbe=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.installationProbe');
  const pipeline=await page.evaluate(`(async()=>{const {getFrameGraph}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    const scene=window.installationProbe.world._scene,tasks=getFrameGraph(scene)._tasks,taa=tasks.find(t=>t.name==='outdoor-taa');
    return {names:tasks.map(t=>t.name),samples:taa.samples,resetOnMove:taa.disableOnCameraMove,
      exposure:scene.imageProcessing.exposure,aces:scene.imageProcessing.toneMapping.id,
      fog:scene.fog.density,shadows:scene.lights.filter(l=>l.shadowGenerator).length};})()`);
  expect(pipeline.names).toEqual(['shadow','outdoor-scene','outdoor-contact-shadows','outdoor-color-grade','outdoor-smaa','outdoor-bloom','outdoor-taa']);
  expect(pipeline.samples).toBe(8);expect(pipeline.resetOnMove).toBe(true);expect(pipeline.shadows).toBe(1);
  expect(pipeline.fog).toBeGreaterThan(0);
  const gizmoPixels=(png:PNG)=>{let count=0;
    for(let y=120;y<820;y++)for(let x=330;x<1150;x++){
      const i=(y*png.width+x)*4,[r,g,b]=png.data.subarray(i,i+3);
      if(r>150&&g<80&&b<80||g>150&&r<80&&b<80||b>150&&r<80&&g<80)count++;
    }return count;};
  expect(gizmoPixels(PNG.sync.read(await page.screenshot({path:'artifacts/installation-move-gizmo.png'})))).toBeGreaterThan(10);
  await page.locator('#model-rotate').click();
  expect(gizmoPixels(PNG.sync.read(await page.screenshot({path:'artifacts/installation-rotate-gizmo.png'})))).toBeGreaterThan(10);
  await page.locator('#model-move').click();
  const decalState=await page.evaluate<{soil:number;weather:number;pickable:boolean}>(`(()=>{const meshes=window.installationProbe.world._scene.meshes.filter(mesh=>mesh.name.endsWith('mesh-decal'));
    return {soil:meshes.filter(mesh=>mesh.name==='soil-mesh-decal').length,weather:meshes.filter(mesh=>mesh.name==='weathering-mesh-decal').length,pickable:meshes.some(mesh=>mesh.pickable!==false)};})()`);
  expect(decalState.soil).toBe(2);expect(decalState.weather).toBe(0);expect(decalState.pickable).toBe(false);
  const rocks=await page.evaluate<Array<{hit:boolean;aboveBase:number;prototype:number}>>(`(async()=>{
    const {physicsRaycast}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    const roots=new Map();for(const mesh of window.installationProbe.world._scene.meshes){let node=mesh;
      while(node){if(node.metadata?.forestRock)roots.set(node.name,node);node=node.parent;}}
    return [...roots.values()].map(root=>{const p=root.position,hit=physicsRaycast(window.installationProbe.world,{x:p.x,y:p.y+5,z:p.z},{x:p.x,y:p.y-1,z:p.z});
      return {hit:hit.hasHit,aboveBase:hit.hitPoint.y-p.y,prototype:root.metadata.prototype};});
  })()`);
  expect(rocks).toHaveLength(4);expect(rocks.every(rock=>rock.prototype===0)).toBe(true);
  for(const rock of rocks){expect(rock.hit).toBe(true);expect(rock.aboveBase).toBeGreaterThan(.1);}
  const pineMaterials=await page.evaluate<Array<{blend:boolean;cutoff:number;doubleSided:boolean}>>(`(()=>{
    const materials=new Set();for(const mesh of window.installationProbe.world._scene.meshes){let root=mesh;
      while(root&&!root.metadata?.forestRock)root=root.parent;
      if(root?.metadata.prototype<2)materials.add(mesh.material);}
    return [...materials].map(m=>({blend:m.alphaBlend,cutoff:m._alphaCutOff??0,doubleSided:m.doubleSided}));
  })()`);
  expect(pineMaterials).toHaveLength(1);
  for(const material of pineMaterials){expect(material.blend).toBe(false);expect(material.cutoff).toBe(0);expect(material.doubleSided).toBe(false);}
  const grassState=await page.evaluate<{pairs:number;instances:number;cutout:boolean}>(`(()=>{
    const meshes=window.installationProbe.world._scene.meshes.filter(m=>m.name.startsWith('grass-chunk-')&&m.name.endsWith('-lod0'));
    return {pairs:meshes.filter(m=>m.thinInstances?._lodPartner).length,instances:meshes.reduce((sum,m)=>sum+m.thinInstances.count,0),
      cutout:meshes.every(m=>m.material._alphaCutOff===.45&&m.material.doubleSided&&!m.material.alphaBlend)};
  })()`);
  expect(grassState.pairs).toBeGreaterThan(0);expect(grassState.instances).toBeGreaterThan(500);expect(grassState.cutout).toBe(true);
  await expect(page.locator('#trees-toggle')).toBeVisible();
  await page.locator('#trees-toggle').click();await expect(page.locator('#trees-stats')).toContainText('trunk colliders');
  const treeState=await page.evaluate<{pairs:number;trees:number}>(`(()=>{const meshes=window.installationProbe.world._scene.meshes.filter(m=>m.name.startsWith('fir-chunk-')&&m.name.endsWith('-bark-lod0'));
    return {pairs:meshes.filter(m=>m.thinInstances?._lodPartner).length,trees:meshes.reduce((sum,m)=>sum+m.thinInstances.count,0)};})()`);
  expect(treeState.pairs).toBe(225);expect(treeState.trees).toBeGreaterThan(20);
  await page.locator('#bushes-toggle').click();await expect(page.locator('#bushes-stats')).toContainText('no collision');
  await expect(page.locator('#trees-panel')).toBeHidden();
  const bushState=await page.evaluate(`(()=>{const meshes=window.installationProbe.world._scene.meshes.filter(m=>m.name.startsWith('lilac-chunk-')&&m.name.endsWith('-bark-lod0'));
    return {pairs:meshes.filter(m=>m.thinInstances?._lodPartner).length,bushes:meshes.reduce((sum,m)=>sum+m.thinInstances.count,0)};})()`);
  expect(bushState.pairs).toBe(36);expect(bushState.bushes).toBeGreaterThanOrEqual(16);expect(bushState.bushes).toBeLessThanOrEqual(48);
  await page.locator('#bushes-close').click();
  await page.locator('#models-toggle').click();
  const ground=await page.evaluate<Array<{hit:boolean;y:number}>>(`(async()=>{
    const {physicsRaycast}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    return [[-15,-19],[-1,-19],[-15,-10],[-1,-3],[-65,-69],[49,47],[51,-30]].map(([x,z])=>{
      const hit=physicsRaycast(window.installationProbe.world,{x,y:20,z},{x,y:-5,z});return {hit:hit.hasHit,y:hit.hitPoint.y};});
  })()`);
  for(const hit of ground.slice(0,4)){expect(hit.hit).toBe(true);expect(hit.y).toBeCloseTo(0,4);}
  expect(ground[4].hit).toBe(true);expect(ground[4].y).toBeGreaterThan(.5);
  expect(ground[5].hit).toBe(true);expect(ground[5].y).toBeLessThan(-2.7);
  expect(ground.at(-1)!.hit).toBe(false);
  expect(errors).toEqual([]);
  const rendered=PNG.sync.read(await page.screenshot({path:'artifacts/installation-test.png'}));
  const pixel=(700*rendered.width+400)*4;expect(rendered.data[pixel]+rendered.data[pixel+1]+rendered.data[pixel+2]).toBeGreaterThan(40);
  const originalX=Number(await page.getByRole('spinbutton',{name:'position X',exact:true}).inputValue());
  expect(Number(await page.getByRole('spinbutton',{name:'position Z',exact:true}).inputValue())).toBeLessThan(-13);
  await page.getByRole('spinbutton',{name:'position X',exact:true}).fill(String(originalX+1));
  await page.getByRole('spinbutton',{name:'rotation Y',exact:true}).fill('45');await page.locator('#model-apply').click();
  const rotated=await page.evaluate<number>(`window.installationProbe.world._scene.meshes.filter(mesh=>mesh.name==='weathering-mesh-decal').length`);
  expect(rotated).toBe(0);
  await page.getByRole('spinbutton',{name:'rotation Y',exact:true}).fill('0');
  await page.locator('#models-save').click();await expect(page.locator('#model-status')).toHaveText('Saved 1 model.');
  const download=page.waitForEvent('download');await page.locator('#models-export').click();
  expect((await download).suggestedFilename()).toBe('installation-model-placements.json');
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await expect(page.locator('#model-editor')).toBeHidden();await page.locator('#models-toggle').click();
  await expect(page.getByRole('spinbutton',{name:'position X',exact:true})).toHaveValue(String(originalX+1));
  await page.locator('#enter').click();await expect(page.locator('#enter-label')).toHaveText('Pause');
  await expect(page.locator('#app')).not.toHaveClass(/placement-mode/);
  const before=await page.locator('#position').textContent();
  await page.keyboard.down('KeyD');await page.waitForTimeout(350);await page.keyboard.up('KeyD');
  await expect(page.locator('#position')).not.toHaveText(before!);
  await page.keyboard.press('Escape');
  await page.goto('/terrain.html');await expect(page.locator('#status')).toHaveText('Terrain ready',{timeout:45000});
  await page.locator('#models-toggle').click();await page.locator('#model-list').selectOption({label:'Cabin'});
  await expect(page.getByRole('spinbutton',{name:'position X',exact:true})).toHaveValue(String(originalX));
  expect(errors).toEqual([]);
});
