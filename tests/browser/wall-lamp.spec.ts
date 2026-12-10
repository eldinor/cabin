import {expect,test} from '@playwright/test';

test('wall lamp follows placement and automatically lights the night',async({page})=>{
  const errors:string[]=[];
  await page.route('**/src/lights-panel.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerUtilityLayer(layer);';
    expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.lightGizmoProbe={gizmo,proxy,layer};${marker}`)});
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline|Error while parsing WGSL/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.lampProbe={scene,lighting:atmosphere.lighting,root:wallLight.root,aimLamp(){
      const p=wallLight.root.position;active=true;placement=false;keys.clear();
      character.teleport({x:p.x,y:.85,z:p.z+2});snapshot=character.snapshot();yaw=Math.PI;pitch=Math.atan2(p.y+.15-1.5,2);
      Object.assign(camera.position,{x:p.x,y:1.5,z:p.z+2});Object.assign(camera.target,{x:p.x,y:p.y+.15,z:p.z});
    }};${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  const states=await page.evaluate(`(async()=>{
    const {scene,lighting,root}=window.lampProbe,light=scene.lights.find(l=>l.name==='cabin-wall-lamp-pointlight');
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const intensities=[];
    for(const hour of [12,20,0,4,12]){lighting.update({...lighting.settings,hour,autoCycle:false});await frame();intensities.push(light.intensity);}
    const original={x:root.position.x,y:root.position.y,z:root.position.z},before={x:light.position.x,y:light.position.y,z:light.position.z};
    root.position.x+=1;await frame();const dx=light.position.x-before.x;root.position.set(original.x,original.y,original.z);
    lighting.update({...lighting.settings,hour:0,autoCycle:false});await frame();
    const materials=[];const visit=n=>{if(n.material)materials.push(n.material.name);n.children.forEach(visit);};visit(root);
    const c=scene.camera;c.position.set=()=>{};c.target.set=()=>{};
    Object.assign(c.position,{x:-7,y:1.65,z:-6});Object.assign(c.target,{x:-8,y:2,z:-13});
    return {intensities,dx,type:light.lightType,materials};
  })()`);
  states.intensities.forEach((value:number,i:number)=>expect(value).toBeCloseTo([0,3.6,3.6,3.6,0][i]));expect(states.dx).toBeCloseTo(1);
  expect(states.type).toBe('point');
  expect(states.materials).toContain('blinn2SG');
  await page.waitForTimeout(700);await page.screenshot({path:'artifacts/wall-lamp-night.png'});
  await page.locator('#lights-toggle').click();await expect(page.locator('#lights-panel')).toBeVisible();
  await expect(page.locator('#lights-selection option')).toHaveCount(7);
  await page.locator('#lights-selection').selectOption({label:'Ambient sky / ground · hemispheric'});
  await expect(page.locator('#lights-enabled')).not.toBeChecked();await expect(page.locator('#lights-move')).toBeDisabled();
  expect(await page.evaluate(`window.lampProbe.scene.lights.find(l=>l.name==='outdoor-ambient').intensity`)).toBe(0);
  await page.locator('#lights-selection').selectOption({label:'Cabin wall lamp · point'});
  await page.locator('#lights-move').click();await expect(page.locator('#lights-move')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.pointerLockElement)).toBeNull();
  await page.waitForTimeout(250);
  const handle=await page.evaluate(`(async()=>{
    const {gizmo}=window.lightGizmoProbe,{getViewProjectionMatrix}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    const mesh=gizmo.yGizmo.drag._colliders[0],m=mesh.worldMatrix;
    const p=mesh.boundMin.map((v,i)=>(v+mesh.boundMax[i])*.5),[x,y,z]=p;
    const world=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
    const v=getViewProjectionMatrix(window.lampProbe.scene.camera,1440/900),w=v[3]*world[0]+v[7]*world[1]+v[11]*world[2]+v[15];
    return {x:(1+(v[0]*world[0]+v[4]*world[1]+v[8]*world[2]+v[12])/w)*720,
      y:(1-(v[1]*world[0]+v[5]*world[1]+v[9]*world[2]+v[13])/w)*450,originalY:window.lightGizmoProbe.proxy.position.y};
  })()`);
  await page.mouse.move(handle.x,handle.y);await page.mouse.down();await page.mouse.move(handle.x,handle.y-35,{steps:8});await page.mouse.up();
  await expect.poll(async()=>page.evaluate(`window.lampProbe.scene.lights.find(l=>l.name==='cabin-wall-lamp-pointlight').position.y`)).toBeGreaterThan(handle.originalY+.05);
  await page.waitForTimeout(300);await page.locator('#lights-save').click();
  expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-scene-lights')).lights['cabin-wall-lamp-pointlight'].offset[1]`)).toBeGreaterThan(.05);
  await page.screenshot({path:'artifacts/lights-move-gizmo.png'});
  await page.locator('#lights-reset-position').click();
  expect(await page.evaluate(`window.lampProbe.scene.lights.find(l=>l.name==='cabin-wall-lamp-pointlight').position.y`)).toBeCloseTo(handle.originalY);
  await page.locator('#lights-move').click();await expect(page.locator('#lights-move')).toHaveAttribute('aria-pressed','false');
  await page.locator('#lights-strength').fill('2');await page.locator('#lights-range').fill('6');
  const output=()=>page.evaluate(`(()=>{const light=window.lampProbe.scene.lights.find(l=>l.name==='cabin-wall-lamp-pointlight');return {intensity:light.intensity,range:light.range};})()`);
  expect(await output()).toEqual({intensity:24,range:6});
  await page.locator('#lights-enabled').uncheck();expect((await output()).intensity).toBe(0);
  await page.locator('#lights-enabled').check();expect((await output()).intensity).toBe(24);
  await page.evaluate(`window.lampProbe.lighting.update({...window.lampProbe.lighting.settings,hour:12});`);
  await expect.poll(async()=>(await output()).intensity).toBe(0);
  await page.evaluate(`window.lampProbe.lighting.update({...window.lampProbe.lighting.settings,hour:0});`);
  await expect.poll(async()=>(await output()).intensity).toBe(24);
  await page.locator('#lights-save').click();
  expect(await page.evaluate(`JSON.parse(localStorage.getItem('installation-scene-lights')).lights['cabin-wall-lamp-pointlight'].strength`)).toBe(2);
  await page.screenshot({path:'artifacts/lights-panel.png'});
  await page.locator('#lighting-toggle').click();await expect(page.locator('#lights-panel')).toBeHidden();
  await page.locator('#lights-toggle').click();await expect(page.locator('#lighting-panel')).toBeHidden();
  await page.locator('#lights-reset').click();expect((await output()).intensity).toBeCloseTo(3.6);
  await page.locator('#lights-strength').fill('1');
  // Repeated picker edits must recover every channel, even after pure black.
  for(const colour of ['#ff0000','#00ff00','#0000ff','#000000','#ffc080','#ffffff']){
    await page.locator('#lights-tint').fill(colour);
    const diffuse=await page.evaluate(`window.lampProbe.scene.lights.find(l=>l.name==='cabin-wall-lamp-pointlight').diffuse`);
    const tint=[1,3,5].map(i=>Math.pow(parseInt(colour.slice(i,i+2),16)/255,2.2));
    [1,.72,.43].forEach((v,i)=>expect(diffuse[i]).toBeCloseTo(v*tint[i],5));
  }
  await page.locator('#lights-strength').fill('');
  await page.locator('#lights-enabled').uncheck();expect((await output()).intensity).toBe(0);
  await page.locator('#lights-enabled').check();expect((await output()).intensity).toBe(12);
  await page.locator('#lights-strength').fill('1.5');await page.locator('#lights-range').fill('7');
  expect(await output()).toEqual({intensity:18,range:7});
  await page.locator('#lights-close').click();
  await page.evaluate(`window.lampProbe.lighting.update({...window.lampProbe.lighting.settings,hour:12});window.lampProbe.aimLamp();`);
  await expect(page.locator('#door-prompt')).toBeVisible();await expect(page.locator('#door-prompt')).toHaveAttribute('data-target','cabin-light');
  await expect.poll(async()=>(await output()).intensity).toBe(0);
  await page.keyboard.press('f');await expect.poll(async()=>(await output()).intensity).toBe(18);
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-state','on');
  await page.keyboard.press('f');await expect.poll(async()=>(await output()).intensity).toBe(0);
  await page.evaluate(`window.lampProbe.lighting.update({...window.lampProbe.lighting.settings,hour:0});`);
  await page.waitForTimeout(200);expect((await output()).intensity).toBe(0);
  await page.keyboard.press('f');await expect.poll(async()=>(await output()).intensity).toBe(18);
  const interior=await page.evaluate(`(async()=>{
    const {scene,lighting}=window.lampProbe,lamp=scene.lights.find(l=>l.name==='cabin-interior-pointlight');
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const intensities=[];for(const hour of [0,12,0]){lighting.update({...lighting.settings,hour});await frame();intensities.push(lamp.intensity);}
    const c=scene.camera;Object.assign(c.position,{x:lamp.position.x,y:lamp.position.y-.45,z:lamp.position.z+.8});
    Object.assign(c.target,{x:lamp.position.x-1,y:lamp.position.y-.8,z:lamp.position.z-.8});
    return {intensities,colour:lamp.diffuse,receivers:lamp.includedOnlyMeshIds.size,position:[lamp.position.x,lamp.position.y,lamp.position.z]};
  })()`);
  expect(interior.intensities).toEqual([6,0,6]);expect(interior.colour).toEqual([1,.55,.15]);expect(interior.receivers).toBeGreaterThan(0);
  expect(interior.position.every(Number.isFinite)).toBe(true);
  const street=await page.evaluate(`(async()=>{
    const {scene,lighting}=window.lampProbe,lamp=scene.lights.find(l=>l.name==='street-lamp-pointlight');
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const intensities=[];for(const hour of [0,12,0]){lighting.update({...lighting.settings,hour});await frame();intensities.push(lamp.intensity);}
    return {intensities,type:lamp.lightType,y:lamp.position.y};
  })()`);
  street.intensities.forEach((value:number,i:number)=>expect(value).toBeCloseTo([12.6,0,12.6][i]));expect(street.type).toBe('point');
  expect(street.y).toBeGreaterThan(3.7);expect(street.y).toBeLessThan(4.1);
  await page.waitForTimeout(500);await page.screenshot({path:'artifacts/cabin-interior-night.png'});
  expect(errors).toEqual([]);
});
