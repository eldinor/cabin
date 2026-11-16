import {expect,test} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {PNG} from 'pngjs';

test('fir geometry and distant billboards respond to wind, including UI speeds 9 and 18',async({page})=>{
  test.setTimeout(90000);const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(errors.length<10&&(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text())))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.firWindProbe={scene,wind,trees,atmosphere};${marker}`)});
  });
  await page.goto('/inst_1k.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  expect(errors).toEqual([]);
  await page.waitForFunction(()=>(window as any).firWindProbe.atmosphere.lighting.environmentStatus==='Environment light ready');
  await page.locator('#wind-toggle').click();
  await page.evaluate(async()=>{
    const p=(window as any).firWindProbe,url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js'))!.name;
    const L=await import(/* @vite-ignore */url);p.L=L;p.advance=p.wind.state.advance.bind(p.wind.state);p.wind.state.advance=()=>{};
    for(const m of p.scene.meshes)if(!m.name.startsWith('fir-chunk-'))L.setMeshVisible(m,false);
    const tree=p.trees.placements.find((t:any)=>t.variant<3),bounds=p.trees.foliageBounds.get(tree.variant),height=bounds.max[1]*tree.scale;
    p.branchTree=tree;
    p.scene.camera.position.set=()=>{};p.scene.camera.target.set=()=>{};
    Object.assign(p.scene.camera.position,{x:tree.x,y:tree.y+height*.4,z:tree.z+12});
    Object.assign(p.scene.camera.target,{x:tree.x,y:tree.y+height*.55,z:tree.z});
    const taa=L.getFrameGraph(p.scene)._tasks.find((t:any)=>t.name==='outdoor-taa');if(taa){taa._halton.fill(0);taa.factor=1;}
    document.getElementById('app')!.style.visibility='hidden';
    Object.assign(p.wind.state.current,{direction:90,trees:1,speed:0,gustStrength:0});p.wind.state.time=0;p.wind.state.travel=0;
  });
  await page.waitForTimeout(600);const calmA=PNG.sync.read(await page.screenshot());
  await page.evaluate(()=>(window as any).firWindProbe.wind.state.time=4);await page.waitForTimeout(500);const calmB=PNG.sync.read(await page.screenshot());
  await page.evaluate(()=>{const s=(window as any).firWindProbe.wind.state;s.current.speed=3;s.current.gustStrength=2;s.time=0;});
  await page.waitForTimeout(500);mkdirSync('artifacts/fir-wind',{recursive:true});const windyA=PNG.sync.read(await page.screenshot({path:'artifacts/fir-wind/default-a.png'}));
  await page.evaluate(()=>(window as any).firWindProbe.wind.state.time=4);await page.waitForTimeout(500);const windyB=PNG.sync.read(await page.screenshot({path:'artifacts/fir-wind/default-b.png'}));
  // Upper-crown crop excludes ground vegetation that may re-enable its chunks.
  function difference(a:PNG,b:PNG){let sum=0,count=0;for(let y=120;y<600;y+=2)for(let x=250;x<1200;x+=2){const i=(y*a.width+x)*4;for(let c=0;c<3;c++){sum+=Math.abs(a.data[i+c]-b.data[i+c]);count++;}}return sum/count;}
  expect(difference(windyA,windyB)).toBeGreaterThan(difference(calmA,calmB)+.3);
  async function speedFromUI(speed:number,name:string){
    await page.evaluate(speed=>{
      const p=(window as any).firWindProbe;p.wind.state.advance=p.advance;
      for(const [id,value]of [['wind-speed',speed],['wind-gustStrength',0],['wind-trees',1]] as const)(document.getElementById(id) as HTMLInputElement).value=String(value);
      document.getElementById('wind-speed')!.dispatchEvent(new Event('input',{bubbles:true}));
    },speed);
    await page.waitForFunction(speed=>Math.abs((window as any).firWindProbe.wind.state.current.speed-speed)<.1,speed);
    expect(await page.evaluate(()=>(window as any).firWindProbe.wind.settings.speed)).toBe(speed);
    await page.evaluate(()=>{const p=(window as any).firWindProbe;p.wind.state.advance=()=>{};p.wind.state.time=2;p.wind.state.travel=0;});
    await page.waitForTimeout(500);return PNG.sync.read(await page.screenshot({path:`artifacts/fir-wind/${name}.png`}));
  }
  const near9=await speedFromUI(9,'near-9'),near18=await speedFromUI(18,'near-18');
  expect(difference(near9,near18)).toBeGreaterThan(.15);
  // Check actual wooden branches independently of moving needle cards.
  await page.evaluate(()=>{
    const p=(window as any).firWindProbe,t=p.branchTree,L=p.L;p.barkOnly=true;
    Object.assign(p.scene.camera.position,{x:t.x+4,y:t.y+1.4,z:t.z+4});
    Object.assign(p.scene.camera.target,{x:t.x,y:t.y+1.3,z:t.z});p.scene.camera.fov=.8;
    L.onBeforeRender(p.scene,()=>{if(p.barkOnly)for(const m of p.scene.meshes)if(!m.name.startsWith('fir-chunk-')||!m.name.includes('-bark-lod'))L.setMeshVisible(m,false);});
  });
  const barkA=await speedFromUI(3,'branches-a');
  await page.evaluate(()=>(window as any).firWindProbe.wind.state.time=5);await page.waitForTimeout(500);const barkB=PNG.sync.read(await page.screenshot({path:'artifacts/fir-wind/branches-b.png'}));
  expect(difference(barkA,barkB),'Woody branch geometry should move at normal wind speed').toBeGreaterThan(.05);
  await page.evaluate(()=>{
    const p=(window as any).firWindProbe,L=p.L,tree=p.trees.placements.find((t:any)=>t.variant>=3&&t.variant<6)??p.trees.placements.find((t:any)=>t.variant>=6);p.barkOnly=false;
    const bounds=p.trees.foliageBounds.get(tree.variant),height=bounds.max[1]*tree.scale;
    p.farMesh=p.scene.meshes.find((m:any)=>m.name===`fir-impostor-${tree.variant}-lod3`);
    p.farMatrices=L.composeMat4(tree.x,tree.y,tree.z,0,Math.sin(tree.yaw/2),0,Math.cos(tree.yaw/2),tree.scale,tree.scale,tree.scale);
    p.scene.camera.fov=.45;
    Object.assign(p.scene.camera.position,{x:tree.x,y:tree.y+height*.5,z:tree.z+36});
    Object.assign(p.scene.camera.target,{x:tree.x,y:tree.y+height*.5,z:tree.z});
    L.onBeforeRender(p.scene,()=>{for(const m of p.scene.meshes)L.setMeshVisible(m,m===p.farMesh);L.setThinInstances(p.farMesh,p.farMatrices,1);});
  });
  const far9=await speedFromUI(9,'far-9'),far18=await speedFromUI(18,'far-18');
  expect(difference(far9,far18)).toBeGreaterThan(.05);
  await page.evaluate(()=>(window as any).firWindProbe.wind.state.time=6);await page.waitForTimeout(500);const farLater=PNG.sync.read(await page.screenshot({path:'artifacts/fir-wind/far-moving.png'}));
  expect(difference(far18,farLater)).toBeGreaterThan(.05);
  expect(errors).toEqual([]);
});
