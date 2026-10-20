import {test,expect} from '@playwright/test';

test('island renders a closed coast and surrounding water without GPU errors',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds the maximum/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');
  await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.screenshot();
  await page.evaluate(`(async()=>{
    const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts');
    const step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.islandCharacter=this;return step.apply(this,args);};
  })()`);
  await page.waitForFunction('window.islandCharacter');
  const state=await page.evaluate(`(()=>{
    const s=window.islandCharacter.world._scene,c=s.camera;
    const water=s.meshes.find(m=>m.name==='installation-lake-water');
    c.position.set=()=>{};c.target.set=()=>{};c.farPlane=500;
    Object.assign(c.position,{x:-24,y:100,z:-78});Object.assign(c.target,{x:-24,y:-.8,z:-11});
    return {water:!!water,y:water.position.y,minX:water.boundMin[0],maxX:water.boundMax[0]};
  })()`);
  expect(state).toMatchObject({water:true,y:-.8});expect(state.minX).toBeLessThan(-100);expect(state.maxX).toBeGreaterThan(100);
  await page.addStyleTag({content:'.installation-info {display:none!important}'});
  await page.waitForTimeout(700);
  await page.screenshot({path:'artifacts/installation-island-overview.png'});
  // Low northwest shoreline view previously revealed straight seabed edges
  // through refracted pixels, even with a perfectly flat water surface.
  await page.evaluate(`(()=>{const c=window.islandCharacter.world._scene.camera;c.farPlane=200;
    Object.assign(c.position,{x:-45,y:.7,z:22.3});Object.assign(c.target,{x:-65,y:.5,z:42.3});})()`);
  await page.waitForTimeout(700);
  await page.screenshot({path:'artifacts/installation-island-low-shore.png'});
  expect(errors).toEqual([]);
});
