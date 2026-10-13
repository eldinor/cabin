import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('test cabin has a textured east shore and a visible lake with no GPU errors',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning'&&/Invalid|exceeds the maximum|Error while parsing/.test(message.text()))errors.push(message.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#test-lake').click();await page.waitForTimeout(300);
  const png=PNG.sync.read(await page.screenshot({path:'artifacts/installation-lake.png'}));let water=0;
  for(let y=400;y<750;y+=4)for(let x=300;x<1100;x+=4){const i=(y*png.width+x)*4,[r,g,b]=png.data.subarray(i,i+3);if(g>r*1.1&&b>r*1.1&&b>40)water++;}
  expect(water).toBeGreaterThan(500);
  await page.locator('#parallax-toggle').click();
  await expect(page.locator('#parallax-panel')).toContainText('pebbles');
  await page.locator('#parallax-close').click();
  await page.locator('#test-reset').click();
  expect(errors).toEqual([]);
});
