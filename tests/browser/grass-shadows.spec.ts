import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';
import {writeFileSync,mkdirSync} from 'node:fs';

test('grass shadow filtering preserves native PBR lighting and changes only distant receivers',async({browser})=>{
  test.setTimeout(180000);mkdirSync('artifacts/grass-shadows',{recursive:true});
  const captures:Record<string,PNG>={};const differences:Record<string,number>={};
  for(const mode of ['original','reference','compact']){
    const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing|exceeds/.test(m.text()))errors.push(m.text());});
    if(mode==='original')await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text();
      expect(body).toContain('atmosphere.grassShadowFilter');await route.fulfill({response,body:body.replace('atmosphere.grassShadowFilter','undefined')});});
    await page.route('**/src/grass-material-variants.ts*',async route=>{const response=await route.fetch(),body=await response.text(),patched=body.replace(/(GRASS_MATERIAL_MODE\s*=\s*)["'][^"']+["']/,
      `$1"${mode==='original'?'original':mode==='reference'?'native-shadow-reference':'compact-shadows'}"`);
      expect(patched).not.toBe(body);await route.fulfill({response,body:patched});});
    await page.route('**/src/grass.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,
      body:(await response.text()).replace('export async function addInstallationGrass(','async function buildGrass(')+
        '\nexport async function addInstallationGrass(...args){const c=await buildGrass(...args);window.shadowGrass=c;window.shadowScene=args[1];return c;}'});});
    await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:60000});
    await page.evaluate(`(async()=>{const {WindState}=await import('/src/wind-settings.ts');WindState.prototype.advance=function(){this.time=0;this.travel=0;};
      const c=window.shadowScene.camera;c.position.set=()=>{};c.target.set=()=>{};Object.assign(c.position,{x:-3,y:1.1,z:-4});Object.assign(c.target,{x:-3,y:.1,z:-16});})()`);
    await page.screenshot();await page.waitForTimeout(500);
    const materials=await page.evaluate(`(()=>{const pairs=window.shadowGrass.chunks.flatMap(c=>c.pairs.slice(0,4));
      return {near:pairs.every(p=>p.full.material.normalTexture&&p.full.material.ormTexture&&!p.full.material.plugins.some(x=>x.name.startsWith('grass-shadow-'))),
        far:pairs.every(p=>p.low.receiveShadows&&p.low.material.baseColorTexture),
        filtered:pairs.every(p=>p.low.material.plugins.some(x=>x.name.startsWith('grass-shadow-')))};})()`);
    expect(materials).toEqual({near:true,far:true,filtered:mode!=='original'});
    for(let frame=0;frame<4;frame++){
      await page.evaluate(`Object.assign(window.shadowScene.camera.position,{x:${-3+frame*.04}})`);
      await page.evaluate(`Object.assign(window.shadowScene.camera.target,{x:${-3+frame*.04}})`);
      await page.waitForTimeout(180);
      const png=PNG.sync.read(await page.screenshot({path:`artifacts/grass-shadows/${mode}-${frame}.png`}));
      if(mode==='original')captures[String(frame)]=png;
      else{const baseline=captures[String(frame)];let total=0,count=0;
        for(let y=200;y<800;y+=2)for(let x=350;x<1050;x+=2){const i=(y*png.width+x)*4;for(let ch=0;ch<3;ch++){total+=Math.abs(png.data[i+ch]-baseline.data[i+ch]);count++;}}
        differences[`${mode}-${frame}`]=total/count;
        expect(total/count).toBeLessThan(mode==='reference'?.5:2);
      }
    }
    expect(errors).toEqual([]);await context.close();
  }
  writeFileSync('artifacts/grass-shadows/image-differences.json',JSON.stringify(differences,null,2));
});
