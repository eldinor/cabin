import {expect,test} from '@playwright/test';

test('street lamp stays steady while the camera moves at night',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.streetProbe={scene,root:streetLamp.root,lighting:atmosphere.lighting,wind};${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
  const result=await page.evaluate(`(async()=>{
    const {scene,root,lighting,wind}=window.streetProbe;
    lighting.update({...lighting.settings,hour:0,autoCycle:false});wind.update({...wind.settings,enabled:false});
    const light=scene.lights.find(l=>l.name==='street-lamp-pointlight');
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await frame();
    const c=scene.camera;c.position.set=()=>{};c.target.set=()=>{};const samples=[];
    for(let i=0;i<36;i++){
      Object.assign(c.position,{x:light.position.x+(i-18)*.04,y:2,z:light.position.z+30});
      Object.assign(c.target,{x:light.position.x,y:light.position.y,z:light.position.z});
      await frame();samples.push([light.position.x,light.position.y,light.position.z,light.intensity]);
    }
    const materials=[];const visit=n=>{if(n.material)materials.push({name:n.name,blend:n.material.alphaBlend,alpha:n.material.alpha??1});n.children.forEach(visit);};visit(root);
    return {samples,materials};
  })()`);
  for(let k=0;k<4;k++){const values=result.samples.map((v:number[])=>v[k]);expect(Math.max(...values)-Math.min(...values)).toBeLessThan(1e-6);}
  expect(result.samples[0][3]).toBeCloseTo(12.6);
  const lens=result.materials.find((m:{name:string})=>m.name==='pCylinder14_light__0');
  expect(lens).toMatchObject({blend:false,alpha:1});
  await page.screenshot({path:'artifacts/street-lamp-distant.png'});
  expect(errors).toEqual([]);
});
