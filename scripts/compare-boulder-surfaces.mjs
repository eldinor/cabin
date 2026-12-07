import fs from 'node:fs';
import {chromium} from '@playwright/test';
import {PNG} from 'pngjs';

const afterOnly=process.argv[2]==='--after-only';
const folder=process.argv[3]??'artifacts/boulder-surface-comparison',before='artifacts/boulder-surface-before';fs.mkdirSync(folder,{recursive:true});
if(!afterOnly)for(const name of ['color','normal','orm'])if(!fs.existsSync(`${before}/granite-${name}.png`))throw Error('Before texture snapshot is missing');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-webgpu']});
try{
  for(const mode of afterOnly?['after']:['before','after']){
    const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/Invalid ShaderModule|Invalid RenderPipeline|Error while parsing WGSL/.test(m.text()))errors.push(m.text());});
    if(mode==='before')await page.route('**/boulders/granite-*.png*',async route=>{
      const name=new URL(route.request().url()).pathname.split('/').at(-1);await route.fulfill({contentType:'image/png',body:fs.readFileSync(`${before}/${name}`)});
    });
    await page.route('**/src/installations.ts*',async route=>{
      const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
      if(!body.includes(marker))throw Error('Scene probe fixture did not apply');
      await route.fulfill({response,body:body.replace(marker,`window.surfaceProbe={boulders,scene};${marker}`)});
    });
    await page.goto('http://127.0.0.1:4173/installations.html');await page.locator('#status').filter({hasText:'Test ground ready'}).waitFor({timeout:60000});
    await page.evaluate(`(()=>{const c=window.surfaceProbe.scene.camera;c.position.set=()=>{};c.target.set=()=>{};})()`);
    for(const [view,distance] of [['normal',7],['close',2.9]]){
      await page.evaluate(distance=>{const {boulders,scene}=window.surfaceProbe,b=boulders[0].root,a=b.rotation.y,c=scene.camera;
        Object.assign(c.position,{x:b.position.x+Math.sin(a)*distance,y:b.position.y+(distance>3?1.9:1.15),z:b.position.z+Math.cos(a)*distance});
        Object.assign(c.target,{x:b.position.x,y:b.position.y+1,z:b.position.z});},distance);
      await page.waitForTimeout(500);await page.screenshot({path:`${folder}/${mode}-${view}.png`});
    }
    if(errors.length)throw Error(errors.join('\n'));await context.close();
  }
}finally{await browser.close();}
const report={};
for(const view of ['normal','close']){
  const a=PNG.sync.read(fs.readFileSync(`${folder}/before-${view}.png`)),b=PNG.sync.read(fs.readFileSync(`${folder}/after-${view}.png`));
  const roi=view==='normal'?[440,340,1000,480]:[200,180,1100,760];let error=0,count=0;
  for(let y=roi[1];y<roi[3];y++)for(let x=roi[0];x<roi[2];x++)for(let c=0;c<3;c++){
    const i=(y*a.width+x)*4+c;error+=Math.abs(a.data[i]-b.data[i]);count++;
  }
  report[view]={meanRgbByteDifference:error/count,roi};
}
fs.writeFileSync(`${folder}/comparison.json`,JSON.stringify(report,null,2));console.log(report);
