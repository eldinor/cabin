import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('shared wind animates PBR thin instances and the panel saves and copies settings',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.evaluate(`(async()=>{
    // Vite may serve a timestamped module after HMR; patch the actual loaded class.
    const url=performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname==='/src/wind-settings.ts').at(-1).name;
    const {WindState}=await import(url),advance=WindState.prototype.advance;
    WindState.prototype.advance=function(dt){window.windProbe=this;if(!window.freezeWind)advance.call(this,dt);};
    const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.windCharacter=this;return step.apply(this,args);};
  })()`);
  await page.waitForFunction('window.windProbe && window.windCharacter');
  const profiles=await page.evaluate(`(async()=>{
    const lite=await import('/node_modules/.vite/deps/@babylonjs_lite.js'),scene=window.windCharacter.world._scene;
    const {createInstallationTerrain}=await import('/src/installation-terrain.ts'),{sampleHeight}=await import('/src/terrain.ts');
    const h=sampleHeight(createInstallationTerrain(),-20,-7);
    // This test measures plant deformation; water has its own slower wind test.
    lite.setMeshVisible(scene.meshes.find(m=>m.name==='installation-lake-water'),false);
    const taa=lite.getFrameGraph(scene)._tasks.find(t=>t.name==='outdoor-taa');taa._halton.fill(0);taa.factor=1;
    lite.onBeforeRender(scene,()=>{scene.camera.position.set(-20,h+1.65,-7);scene.camera.target.set(-24,h+.8,-15);});
    window.freezeWind=true;window.windProbe.current.speed=8;window.windProbe.current.gustStrength=3;window.windProbe.time=1;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedWind=text;}}});
    return ['grass-chunk-','lilac-chunk-','fir-chunk-'].map(prefix=>scene.meshes.filter(m=>m.name.startsWith(prefix)).every(m=>m.material.plugins?.some(p=>p.name==='world-wind')));
  })()`);
  expect(profiles).toEqual([true,true,true]);
  await page.waitForTimeout(700);const a=PNG.sync.read(await page.screenshot());
  await page.evaluate('window.windProbe.time=4;window.windProbe.travel=12;');
  await page.waitForTimeout(700);const b=PNG.sync.read(await page.screenshot({path:'artifacts/wind-vegetation.png'}));
  function difference(a:PNG,b:PNG){let difference=0,n=0;for(let y=250;y<850;y+=2)for(let x=150;x<1000;x+=2){const p=(y*a.width+x)*4;for(let c=0;c<3;c++){difference+=Math.abs(a.data[p+c]-b.data[p+c]);n++;}}return difference/n;}
  expect(difference(a,b)).toBeGreaterThan(.15);
  await page.locator('#wind-toggle').click();await expect(page.locator('#wind-panel')).toBeVisible();
  await page.locator('#wind-speed').fill('4');await page.locator('#wind-direction').fill('45');await page.locator('#wind-save').click();
  expect(await page.evaluate('JSON.parse(localStorage.getItem("installation-wind-settings")).wind.speed')).toBe(4);
  await page.locator('#wind-copy').click();await expect(page.locator('#wind-status')).toHaveText('Wind JSON copied.');
  expect(await page.evaluate('JSON.parse(window.copiedWind).wind.direction')).toBe(45);
  // Verify actual shader animation from UI speed, against the calm AA baseline.
  await page.evaluate('window.freezeWind=false;');
  await page.locator('#wind-speed').fill('0');await page.locator('#wind-gustStrength').fill('0');
  await page.waitForFunction('window.windProbe.current.speed<.01 && window.windProbe.current.gustStrength<.01');
  await page.evaluate('window.freezeWind=true;window.windProbe.time=10;window.windProbe.travel=30;');
  await page.waitForTimeout(700);const calmA=PNG.sync.read(await page.screenshot());
  await page.evaluate('window.windProbe.time=12;');await page.waitForTimeout(700);const calmB=PNG.sync.read(await page.screenshot());
  await page.evaluate('window.freezeWind=false;');await page.locator('#wind-speed').fill('8');
  await page.waitForFunction('window.windProbe.current.speed>7.99');
  await page.evaluate('window.freezeWind=true;window.windProbe.time=10;window.windProbe.travel=30;');
  await page.waitForTimeout(700);const strongA=PNG.sync.read(await page.screenshot());
  await page.evaluate('window.windProbe.time=12;');await page.waitForTimeout(700);const strongB=PNG.sync.read(await page.screenshot());
  expect(difference(calmA,strongA)).toBeGreaterThan(.5);
  expect(difference(strongA,strongB)).toBeGreaterThan(difference(calmA,calmB)+.15);
  const fadeFlags=await page.evaluate(`(()=>{
    window.windProbe.current.bushes=0;window.windProbe.current.trees=0;window.windProbe.current.flowers=0;
    const scene=window.windCharacter.world._scene,materials=new Set(scene.meshes.filter(m=>m.name.startsWith('grass-chunk-')||m.name.startsWith('fir-chunk-')).map(m=>m.material));
    // Trees must now share the distance fade, while bush wind stays independent.
    for(const prefix of ['fir-chunk-','lilac-chunk-'])for(const material of new Set(scene.meshes.filter(m=>m.name.startsWith(prefix)).map(m=>m.material))){
      const plugin=material.plugins.find(p=>p.name==='world-wind'),data=new Float32Array(4);plugin.writeUbo(data,new Map([['windView',0]]));
      if(data[3]!==Number(prefix==='fir-chunk-'))throw new Error('Incorrect tree/bush wind fade');
    }
    const flags=[];
    for(const material of materials){const plugin=material.plugins.find(p=>p.name==='world-wind'),write=plugin.writeUbo;
      const data=new Float32Array(4);write(data,new Map([['windView',0]]));flags.push(data[3]);
      plugin.writeUbo=(data,offsets)=>{write(data,offsets);const offset=offsets.get('windView');if(offset!==undefined)data.set([300,1,300],offset/4);};
    }
    window.windProbe.time=10;return flags;
  })()`);
  expect(fadeFlags).toContain(1);expect(fadeFlags).toContain(0);
  await page.waitForTimeout(1500);const farA=PNG.sync.read(await page.screenshot({path:'artifacts/wind-far-a.png'}));
  await page.evaluate('window.windProbe.time=12;');await page.waitForTimeout(1500);const farB=PNG.sync.read(await page.screenshot({path:'artifacts/wind-far-b.png'}));
  // Faded grass stays still despite strong wind; allow the calm AA noise floor.
  expect(difference(farA,farB)).toBeLessThan(difference(calmA,calmB)+.15);
  await page.locator('#models-toggle').click();await expect(page.locator('#wind-panel')).toBeHidden();
  expect(errors).toEqual([]);
});
