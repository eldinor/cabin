import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';
import {writeFileSync,mkdirSync} from 'node:fs';

test('isolated specular and packed-texture candidates preserve grass coverage and lighting',async({browser})=>{
  test.setTimeout(180000);mkdirSync('artifacts/grass-material-quality',{recursive:true});
  const reference:Record<string,PNG>={},metrics:Record<string,number>={};
  for(const mode of ['original','matte-distant','packed-near']){
    const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
    await page.route('**/src/grass-material-variants.ts*',async route=>{const response=await route.fetch(),body=await response.text();
      const patched=body.replace(/(GRASS_MATERIAL_MODE\s*=\s*)["'][^"']+["']/,`$1"${mode}"`);await route.fulfill({response,body:patched});});
    await page.route('**/src/grass.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,
      body:(await response.text()).replace('export async function addInstallationGrass(','async function buildGrass(')+
        '\nexport async function addInstallationGrass(...args){const c=await buildGrass(...args);window.qGrass=c;window.qScene=args[1];return c;}'});});
    await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
    await page.evaluate(`(async()=>{const {WindState}=await import('/src/wind-settings.ts');WindState.prototype.advance=function(){this.time=0;this.travel=0;};
      const c=window.qScene.camera;c.position.set=()=>{};c.target.set=()=>{};Object.assign(c.position,{x:-3,y:1.1,z:-4});Object.assign(c.target,{x:-3,y:.1,z:-16});})()`);
    await page.screenshot();await page.waitForTimeout(500);
    const state=await page.evaluate(`(()=>{const pairs=window.qGrass.chunks.flatMap(c=>c.pairs.slice(0,4));return {
      packed:pairs.every(p=>p.full.material.plugins.some(x=>x.name==='grass-packed-surface')),
      normalDetail:pairs.every(p=>p.full.material.normalTexture.width>=1024),
      ormSmall:pairs.every(p=>p.full.material.ormTexture.width===1),
      farSpecular:pairs.every(p=>!p.low.material.plugins.some(x=>x.name==='grass-distant-no-specular')),
      noCompact:pairs.every(p=>!p.low.material.plugins.some(x=>x.name.startsWith('grass-shadow-')))};})()`);
    expect(state).toEqual({packed:mode==='packed-near',normalDetail:true,ormSmall:mode==='packed-near',farSpecular:mode!=='matte-distant',noCompact:true});
    for(let frame=0;frame<4;frame++){
      await page.evaluate(`Object.assign(window.qScene.camera.position,{x:${-3+frame*.04}});Object.assign(window.qScene.camera.target,{x:${-3+frame*.04}})`);await page.waitForTimeout(180);
      const png=PNG.sync.read(await page.screenshot({path:`artifacts/grass-material-quality/${mode}-${frame}.png`}));
      if(mode==='original')reference[String(frame)]=png;
      else{let total=0,count=0;const baseline=reference[String(frame)];
        for(let y=200;y<800;y+=2)for(let x=350;x<1050;x+=2){const i=(y*png.width+x)*4;for(let ch=0;ch<3;ch++){total+=Math.abs(png.data[i+ch]-baseline.data[i+ch]);count++;}}
        metrics[`${mode}-${frame}`]=total/count;expect(total/count).toBeLessThan(2);
      }
    }
    expect(errors).toEqual([]);await context.close();
  }
  writeFileSync('artifacts/grass-material-quality/differences.json',JSON.stringify(metrics,null,2));
});
