import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('cloud sky remains continuous overhead while moving and turning',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error'||message.type()==='warning'&&/Invalid|Error while parsing|Entry point/.test(message.text()))errors.push(message.text());});
  await page.goto('/installations.html');
  await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#enter').click();
  await page.keyboard.down('ArrowUp');await page.waitForTimeout(1200);await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  const before=PNG.sync.read(await page.screenshot({path:'artifacts/cloud-sky-overhead.png'}));
  function checkSky(png:PNG){
    let min=255,max=0,edge=0;
    for(let y=180;y<420;y++)for(let x=120;x<1100;x++){
      const i=(y*png.width+x)*4;min=Math.min(min,png.data[i]);max=Math.max(max,png.data[i]);
      for(let c=0;c<3;c++)edge=Math.max(edge,Math.abs(png.data[i+c]-png.data[i+4+c]),Math.abs(png.data[i+c]-png.data[i+png.width*4+c]));
    }
    expect(min).toBeGreaterThan(30);expect(max-min).toBeGreaterThan(35);
    expect(edge).toBeLessThan(18);
  }
  checkSky(before);
  await page.keyboard.down('KeyW');await page.waitForTimeout(400);await page.keyboard.up('KeyW');await page.waitForTimeout(300);
  const moved=PNG.sync.read(await page.screenshot());
  let difference=0,count=0;
  for(let y=180;y<420;y+=4)for(let x=120;x<1100;x+=4){const i=(y*moved.width+x)*4;
    for(let c=0;c<3;c++){difference+=Math.abs(before.data[i+c]-moved.data[i+c]);count++;}}
  expect(difference/count).toBeLessThan(3); // The sky must not translate with player movement.
  await page.keyboard.down('ArrowRight');await page.waitForTimeout(500);await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(300);checkSky(PNG.sync.read(await page.screenshot({path:'artifacts/cloud-sky-turned.png'})));
  expect(errors).toEqual([]);
});
