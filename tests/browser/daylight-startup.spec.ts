import {expect,test} from '@playwright/test';
import {PNG} from 'pngjs';

test('daylight renders before the moon ever activates, and fresh night startup renders too',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&!/powerPreference/.test(m.text()))errors.push(m.text());});
  await page.route('**/src/installations.ts*',async route=>{const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.dayProbe={scene,lighting:atmosphere.lighting};${marker}`)});
  });
  async function ready(){await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');await page.waitForTimeout(300);}
  function foreground(image:PNG){let sum=0;for(let y=500;y<850;y++)for(let x=200;x<1050;x++){const i=(y*image.width+x)*4;sum+=image.data[i]+image.data[i+1]+image.data[i+2];}return sum/(350*850*3);}
  await page.goto('/installations.html');await ready();
  expect(await page.evaluate('window.dayProbe.lighting.settings.hour')).toBe(12);
  const day=PNG.sync.read(await page.screenshot({path:'artifacts/daylight-startup.png'}));
  expect(foreground(day),'daytime terrain and props must contain lit colour, not black silhouettes').toBeGreaterThan(15);
  await page.evaluate(`localStorage.setItem('installation-lighting-settings',JSON.stringify({version:1,lighting:{...window.dayProbe.lighting.settings,hour:0,autoCycle:false}}));`);
  await page.reload();await ready();
  expect(await page.evaluate('window.dayProbe.lighting.settings.hour')).toBe(0);
  const night=PNG.sync.read(await page.screenshot({path:'artifacts/night-startup.png'}));expect(foreground(night)).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});
