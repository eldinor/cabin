import {expect,test} from '@playwright/test';
import {lootCameraRotation,lootRelativeRotation} from '../../src/loot-orientation';
import {PNG} from 'pngjs';

test('looting lab supports pickup, physical grabbing, containers and grid transfers',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline|Error while parsing WGSL/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/looting-test.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.lootProbe={player,scene,world,items,containers,characterGrid,
      get held(){return session.held;},get heldDistance(){return session.heldDistance;},
      get look(){return {yaw,pitch};},turn(y,p){yaw+=y;pitch+=p;},
      aimAt(id){const t=items.get(id)?.mesh.position??containers.find(c=>c.grid.id===id)?.mesh.position;
        const dx=t.x-camera.position.x,dy=t.y-camera.position.y,dz=t.z-camera.position.z;
        yaw=Math.atan2(dx,dz);pitch=Math.atan2(dy,Math.hypot(dx,dz));}};${marker}`)});
  });
  await page.goto('/looting.html');
  await expect(page.locator('#status')).toHaveText('Looting ready',{timeout:45000});
  await page.waitForFunction('window.lootProbe.player.snapshot().grounded');
  const position=async(x:number,z:number)=>{
    await page.evaluate(({x,z})=>(window as any).lootProbe.player.teleport({x,y:1.1,z}),{x,z});
    await page.waitForFunction('window.lootProbe.player.snapshot().grounded');
  };
  const aim=async(id:string)=>{await page.evaluate(id=>(window as any).lootProbe.aimAt(id),id);await page.waitForTimeout(80);};
  const interact=async()=>{await page.keyboard.press('f');};
  await page.locator('#walk').click();
  await position(1.7,5.3);await aim('ground-battery');await expect(page.locator('#loot-prompt')).toContainText('Battery');
  await expect(page.locator('#crosshair')).toHaveAttribute('data-state','target');
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('ground-battery').mesh.material._emissiveColor[1])).toBeGreaterThan(.2);
  await interact();await expect(page.locator('#item-count')).toHaveText('1');
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('ground-battery').state)).toBe('inventory');
  await page.keyboard.press('Tab');await expect(page.locator('#loot-panel')).toBeVisible();await expect(page.locator('#container-column')).toBeHidden();
  await expect(page.locator('#character-weight')).toHaveText('0.12 kg');
  await page.locator('#character-grid [data-item-id="ground-battery"]').click();await page.locator('#rotate-item').click();
  await expect(page.locator('#character-grid [data-item-id="ground-battery"]')).toContainText('2 × 1');
  await page.keyboard.press('Tab');await expect(page.locator('#loot-panel')).toBeHidden();

  await position(0,3.8);await aim('table-water');await expect(page.locator('#loot-prompt')).toContainText('Water bottle');
  await page.keyboard.press('g');await expect(page.locator('#holding')).toHaveText('Water bottle');
  await expect(page.locator('#loot-prompt')).toHaveAttribute('data-state','grace');
  const before=await page.evaluate(()=>{const p=(window as any).lootProbe,h=p.held.mesh.position,c=p.scene.camera.position;return {distance:Math.hypot(h.x-c.x,h.y-c.y,h.z-c.z),setting:p.heldDistance};});
  await page.mouse.wheel(0,300);await page.waitForTimeout(200);
  const after=await page.evaluate(()=>{const p=(window as any).lootProbe,h=p.held.mesh.position,c=p.scene.camera.position;return {distance:Math.hypot(h.x-c.x,h.y-c.y,h.z-c.z),setting:p.heldDistance};});
  expect(after.setting).toBeLessThan(before.setting-.3);expect(after.distance).toBeLessThan(before.distance-.2);
  const orientation=()=>page.evaluate(()=>{const p=(window as any).lootProbe,q=p.held.mesh.rotationQuaternion;return {look:p.look,q:{x:q.x,y:q.y,z:q.z,w:q.w}};});
  // Compare stable holding after the short pickup-facing animation finishes.
  await page.waitForTimeout(350);const first=await orientation();
  await page.evaluate(()=>(window as any).lootProbe.turn(.5,.2));await page.waitForTimeout(150);
  const turned=await orientation();
  const initialFace=lootRelativeRotation(lootCameraRotation(first.look.yaw),first.q);
  const turnedFace=lootRelativeRotation(lootCameraRotation(turned.look.yaw),turned.q);
  const dot=(a:typeof first.q,b:typeof first.q)=>a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
  expect(Math.abs(dot(initialFace,turnedFace))).toBeGreaterThan(.9999);
  expect(Math.abs(dot(first.q,turned.q))).toBeLessThan(.99);
  expect(turned.q.x).toBeCloseTo(0,5);expect(turned.q.z).toBeCloseTo(0,5);
  await page.evaluate(()=>(window as any).lootProbe.turn(0,.25));await page.waitForTimeout(100);
  const pitched=await orientation();expect(Math.abs(dot(turned.q,pitched.q))).toBeGreaterThan(.9999);
  // Q/E lean even with occupied hands, without adding an item rotation.
  for(const key of ['q','e']){
    await page.keyboard.down(key);await page.waitForTimeout(300);
    await expect(page.locator('#holding')).toHaveText('Water bottle');
    expect(Math.abs(dot(pitched.q,(await orientation()).q))).toBeGreaterThan(.9999);
    await page.keyboard.up(key);await page.waitForTimeout(300);
  }
  // X/Z rotate held loot; four presses restore the starting orientation.
  for(const key of ['x','z']){
    await page.keyboard.press(key);await page.waitForTimeout(300);
    expect(Math.abs(dot(pitched.q,(await orientation()).q))).toBeLessThan(.9);
    for(let i=0;i<3;i++)await page.keyboard.press(key);
    await page.waitForTimeout(700);
    expect(Math.abs(dot(pitched.q,(await orientation()).q))).toBeGreaterThan(.9999);
  }
  await page.keyboard.press('g');await expect(page.locator('#holding')).toHaveText('Nothing');
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('table-water').state)).toBe('world');
  await page.waitForTimeout(900);await aim('table-water');await expect(page.locator('#loot-prompt')).toContainText('Water bottle');
  await interact();await expect(page.locator('#item-count')).toHaveText('2');

  // Lift a ground item clear, then extend it into the floor: contact drops it.
  await position(2.4,4.8);await aim('ground-parts');await page.keyboard.press('g');
  await expect(page.locator('#holding')).toHaveText('Parts case');
  await page.mouse.wheel(0,400);await page.waitForTimeout(150);
  await expect(page.locator('#holding')).toHaveText('Parts case');
  // Keep it clear of the floor while grace expires, then approach without
  // touching. Amber warning should precede the automatic release.
  const wheel=await page.evaluate(()=>{const p=(window as any).lootProbe;p.turn(0,-.3-p.look.pitch);return (p.heldDistance-2)/.0015;});
  await page.mouse.wheel(0,wheel);await page.waitForTimeout(1000);
  await page.evaluate(()=>{const p=(window as any).lootProbe,pitch=Math.asin((.17-p.scene.camera.position.y)/p.heldDistance);p.turn(0,pitch-p.look.pitch);});
  await expect(page.locator('#loot-prompt')).toHaveAttribute('data-state','near');
  await expect(page.locator('#loot-prompt')).toContainText('contact will drop');
  await expect(page.locator('#holding')).toHaveText('Parts case');
  await page.screenshot({path:'artifacts/looting-contact-warning.png'});
  await page.mouse.wheel(0,-1600);
  await expect(page.locator('#holding')).toHaveText('Nothing');
  await expect(page.locator('#loot-prompt')).toHaveAttribute('data-state','dropped');
  await expect(page.locator('#loot-message')).toContainText('dropped on contact');
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('ground-parts').state)).toBe('world');
  await expect(page.locator('#item-count')).toHaveText('2');

  await position(-3,3.5);await aim('supply');await expect(page.locator('#loot-prompt')).toContainText('Supply crate');
  await interact();await expect(page.locator('#loot-panel')).toBeVisible();await expect(page.locator('#container-name')).toContainText('Supply crate');
  await expect(page.locator('#container-grid .loot-item')).toHaveCount(7);
  await expect(page.locator('#character-weight')).toHaveText('1.22 kg');await expect(page.locator('#container-weight')).toHaveText('4.47 kg');
  const grid=page.locator('#character-grid'),rect=(await grid.boundingBox())!,cell=rect.width/8;
  await page.locator('#container-grid [data-item-id="supply-0"]').dragTo(grid,{sourcePosition:{x:10,y:10},targetPosition:{x:4*cell+10,y:10}});
  await expect(page.locator('#character-grid [data-item-id="supply-0"]')).toHaveCount(1);
  await expect(page.locator('#container-grid .loot-item')).toHaveCount(6);
  await expect(page.locator('#character-weight')).toHaveText('1.67 kg');await expect(page.locator('#container-weight')).toHaveText('4.02 kg');
  await page.locator('#container-grid [data-item-id="supply-1"]').dragTo(grid,{sourcePosition:{x:10,y:10},targetPosition:{x:4*cell+10,y:10}});
  await expect(page.locator('#container-grid [data-item-id="supply-1"]')).toHaveCount(1);
  await page.locator('#container-grid [data-item-id="supply-1"]').dblclick();
  await expect(page.locator('#character-grid [data-item-id="supply-1"]')).toHaveCount(1);
  await expect(page.locator('#character-weight')).toHaveText('2.77 kg');
  await page.screenshot({path:'artifacts/looting-inventory.png'});
  // This bottle started hidden inside a crate, so verify an inventory-only
  // item's mesh actually renders after being dropped, not just its state flag.
  await page.locator('#character-grid [data-item-id="supply-1"]').click();await page.locator('#drop-item').click();
  await expect(page.locator('#character-grid [data-item-id="supply-1"]')).toHaveCount(0);
  await expect(page.locator('#character-weight')).toHaveText('1.67 kg');
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('supply-1').state)).toBe('world');
  await page.keyboard.press('Tab');await expect(page.locator('#loot-panel')).toBeHidden();
  await page.waitForTimeout(900);await aim('supply-1');await expect(page.locator('#loot-prompt')).toContainText('Water bottle');
  await page.keyboard.press('Escape');
  const shown=PNG.sync.read(await page.screenshot({path:'artifacts/looting-inventory-drop.png'}));
  await page.evaluate(`(async()=>{const {setMeshVisible}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');setMeshVisible(window.lootProbe.items.get('supply-1').mesh,false);})()`);
  await page.waitForTimeout(100);const hidden=PNG.sync.read(await page.screenshot());
  let changed=0;for(let y=400;y<500;y++)for(let x=670;x<770;x++){const i=(y*shown.width+x)*4;
    if(Math.abs(shown.data[i]-hidden.data[i])+Math.abs(shown.data[i+1]-hidden.data[i+1])+Math.abs(shown.data[i+2]-hidden.data[i+2])>20)changed++;}
  expect(changed).toBeGreaterThan(15);
  await page.evaluate(`(async()=>{const {setMeshVisible}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');setMeshVisible(window.lootProbe.items.get('supply-1').mesh,true);})()`);
  await page.locator('#walk').click();await interact();
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('supply-1').state)).toBe('inventory');
  await page.keyboard.press('Escape');
  // A solid table must block taking an item behind it.
  await position(0,3.8);
  await page.evaluate(`(async()=>{const p=window.lootProbe,{setPhysicsBodyTransform}=await import('/node_modules/.vite/deps/@babylonjs_lite.js');
    setPhysicsBodyTransform(p.world,p.items.get('ground-parts').body,{x:0,y:.1,z:1.8},{x:0,y:0,z:0,w:1});})()`);
  await page.locator('#walk').click();await aim('ground-parts');await interact();
  expect(await page.evaluate(()=>(window as any).lootProbe.items.get('ground-parts').state)).toBe('world');
  await expect(page.locator('#crosshair')).toHaveAttribute('data-state','none');
  await page.keyboard.press('Escape');await page.screenshot({path:'artifacts/looting-world.png'});
  const fall=await page.evaluate(`(async()=>{const p=window.lootProbe,L=await import('/node_modules/.vite/deps/@babylonjs_lite.js'),item=p.items.get('table-bandage');
    L.setPhysicsBodyTransform(p.world,item.body,{x:5,y:4,z:5},{x:0,y:0,z:0,w:1});L.setPhysicsBodyLinearVelocity(p.world,item.body,{x:0,y:0,z:0});
    return new Promise(resolve=>{let count=0,time=0,done=false;L.onPhysicsAfterStep(p.world,dt=>{if(done)return;time+=dt;
      if(++count===12){done=true;resolve({time,vy:L.getPhysicsBodyLinearVelocity(p.world,item.body).y});}});});})()`);
  expect(-fall.vy/fall.time).toBeGreaterThan(8.5);expect(-fall.vy/fall.time).toBeLessThan(11);
  expect(errors).toEqual([]);
});
