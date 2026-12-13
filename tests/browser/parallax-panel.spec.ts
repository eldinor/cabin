import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('parallax tuning changes the terrain preview and saves per-texture settings',async({page})=>{
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#enter').click();await page.keyboard.down('ArrowDown');await page.waitForTimeout(300);await page.keyboard.up('ArrowDown');await page.keyboard.press('Escape');
  await page.locator('#parallax-toggle').click();await expect(page.locator('#parallax-panel')).toBeVisible();
  await expect(page.locator('#parallax-texture option')).toHaveCount(3);
  await expect(page.locator('#parallax-relief')).toHaveValue('6');
  await page.locator('#parallax-copy').click();await expect(page.locator('#parallax-status')).toHaveText('Parallax JSON copied.');
  const copied=await page.evaluate(async()=>JSON.parse(await navigator.clipboard.readText()));
  expect(copied.textures.forest).toMatchObject({relief:.06,heightMin:0,heightMax:.9725,steps:24,fadeNear:8,fadeFar:24});
  expect(copied.textures.grass).toMatchObject({relief:.06,heightMin:.0431,heightMax:.9373});
  expect(copied.textures.rocky).toMatchObject({relief:.08,heightMin:.0118,heightMax:.9961});
  await page.locator('#parallax-texture').selectOption('grass');
  await expect(page.locator('#parallax-relief')).toHaveValue('6');
  for(const texture of ['forest','grass','rocky']){await page.locator('#parallax-texture').selectOption(texture);await page.locator('#parallax-relief').fill('0');}
  await page.waitForTimeout(300);
  const clip={x:400,y:570,width:600,height:290};
  const flat=PNG.sync.read(await page.screenshot({clip}));
  for(const texture of ['forest','grass','rocky']){await page.locator('#parallax-texture').selectOption(texture);await page.locator('#parallax-relief').fill('8');}
  await page.waitForTimeout(300);
  const displaced=PNG.sync.read(await page.screenshot({clip}));
  let changed=0;for(let i=0;i<flat.data.length;i+=4)if(Math.abs(flat.data[i]-displaced.data[i])+Math.abs(flat.data[i+1]-displaced.data[i+1])+Math.abs(flat.data[i+2]-displaced.data[i+2])>8)changed++;
  expect(changed).toBeGreaterThan(1000);
  for(const texture of ['forest','rocky']){await page.locator('#parallax-texture').selectOption(texture);await page.locator('#parallax-reset').click();}
  await page.locator('#parallax-texture').selectOption('grass');
  await page.locator('#parallax-steps').fill('40');await page.locator('#parallax-heightMin').fill('.1');await page.locator('#parallax-heightMax').fill('.9');
  await page.locator('#parallax-fadeNear').fill('10');await page.locator('#parallax-fadeFar').fill('35');
  await page.locator('#parallax-save').click();await expect(page.locator('#parallax-status')).toHaveText('Parallax settings saved.');
  await page.locator('#parallax-texture').selectOption('forest');await expect(page.locator('#parallax-relief')).toHaveValue('6');
  await page.locator('#parallax-texture').selectOption('grass');await expect(page.locator('#parallax-relief')).toHaveValue('8');
  await page.screenshot({path:'artifacts/parallax-tuning.png'});
  const download=page.waitForEvent('download');await page.locator('#parallax-export').click();expect((await download).suggestedFilename()).toBe('installation-terrain-parallax.json');
  await page.reload();await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#parallax-toggle').click();await page.locator('#parallax-texture').selectOption('grass');
  await expect(page.locator('#parallax-relief')).toHaveValue('8');await expect(page.locator('#parallax-steps')).toHaveValue('40');
  await page.locator('#parallax-enabled').uncheck();await expect(page.locator('#parallax-enabled')).not.toBeChecked();
  await page.locator('#parallax-reset').click();await expect(page.locator('#parallax-relief')).toHaveValue('6');await expect(page.locator('#parallax-enabled')).toBeChecked();
  await page.goto('/terrain.html');await expect(page.locator('#status')).toHaveText('Terrain ready',{timeout:45000});
  await page.locator('#parallax-toggle').click();await expect(page.locator('#parallax-texture option')).toHaveCount(4);
  await page.locator('#parallax-texture').selectOption('grass');await expect(page.locator('#parallax-relief')).toHaveValue('6');
  expect(errors).toEqual([]);
});
