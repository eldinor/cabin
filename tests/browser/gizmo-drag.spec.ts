import {test,expect} from '@playwright/test';
import {PNG} from 'pngjs';

test('move and rotate handles can be picked repeatedly after switching tools',async({page})=>{
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:45000});
  await page.locator('#models-toggle').click();
  const modelCount=await page.locator('#model-list option').count();
  async function handle(color:'green'|'red'){
    await page.mouse.move(350,120);await page.waitForTimeout(120);
    const png=PNG.sync.read(await page.screenshot()),pixels:Array<{x:number;y:number}>=[];
    for(let y=130;y<800;y++)for(let x=350;x<1140;x++){
      const i=(y*png.width+x)*4,[r,g,b]=png.data.subarray(i,i+3);
      if(color==='green'?g>150&&r<80&&b<80:r>150&&g<80&&b<80)pixels.push({x,y});
    }
    expect(pixels.length).toBeGreaterThan(10);
    if(color==='green'){const top=Math.min(...pixels.map(p=>p.y));const row=pixels.filter(p=>p.y===top+3);return row[Math.floor(row.length/2)];}
    const right=Math.max(...pixels.map(p=>p.x)),column=pixels.filter(p=>p.x===right-2);return column[Math.floor(column.length/2)];
  }
  for(let i=0;i<2;i++){
    await page.locator('#model-move').click();const point=await handle('green');
    const position=page.getByRole('spinbutton',{name:'position Y',exact:true}),before=Number(await position.inputValue());
    // Start dragging immediately; GPU readback must not delay or lose this press.
    await page.mouse.move(point.x,point.y);await page.mouse.click(point.x,point.y);
    await page.mouse.down();
    await page.mouse.move(point.x,point.y-32,{steps:8});await page.mouse.up();
    await expect.poll(async()=>Number(await position.inputValue())).toBeGreaterThan(before+.05);
    await page.locator('#model-rotate').click();const ring=await handle('red');
    const rotation=page.getByRole('spinbutton',{name:'rotation X',exact:true}),angle=Number(await rotation.inputValue());
    await page.mouse.move(ring.x,ring.y);await page.mouse.click(ring.x,ring.y);
    await page.mouse.down();
    await page.mouse.move(ring.x-12,ring.y-28,{steps:8});await page.mouse.up();
    await expect.poll(async()=>Math.abs(Number(await rotation.inputValue())-angle)).toBeGreaterThan(1);
  }
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{(window as unknown as {copiedModelJSON:string}).copiedModelJSON=text;}}});});
  await page.locator('#models-copy').click();await expect(page.locator('#model-status')).toHaveText('Placement JSON copied.');
  const copied=await page.evaluate(()=>JSON.parse((window as unknown as {copiedModelJSON:string}).copiedModelJSON));
  expect(copied.version).toBe(1);expect(copied.units).toBe('metres');expect(copied.rotationUnits).toBe('degrees');
  expect(copied.placements).toHaveLength(modelCount);expect(copied.placements[0].position[1]).toBeGreaterThan(0);
  expect(copied.placements.every((record:Record<string,unknown>)=>!('blob' in record))).toBe(true);
  await page.screenshot({path:'artifacts/gizmo-drag.png'});
});
