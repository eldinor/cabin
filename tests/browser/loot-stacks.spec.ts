import {expect,test} from '@playwright/test';

test('inventory menus split, stack, use and transfer items in either grid',async({page})=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  page.on('console',event=>{if(event.type()==='error')errors.push(event.text());});
  await page.route('**/src/looting-test.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    expect(body).toContain(marker);
    await route.fulfill({response,body:body.replace(marker,`window.lootUiProbe={inventory,characterGrid,session,panel};${marker}`)});
  });
  await page.goto('/looting.html');await expect(page.locator('#status')).toHaveText('Looting ready',{timeout:45000});
  await page.evaluate(()=>{const p=(window as any).lootUiProbe;p.panel.open(p.session.containers.find((c:any)=>c.grid.id==='storage').grid);});
  const menu=page.locator('#loot-context-menu'),container=page.locator('#container-grid'),character=page.locator('#character-grid');
  const ammo=container.locator('[data-item-id="storage-ammo"]');
  await ammo.click({button:'right'});await expect(menu).toBeVisible();
  await expect(menu.locator('[data-action=split]')).toHaveText('Split (30)');await expect(menu.locator('[data-action=use]')).toHaveCount(0);
  await expect(menu.locator('[data-action=drop]')).toHaveCount(0);
  await page.screenshot({path:'artifacts/looting-stack-menu.png'});
  await menu.locator('[data-action=split]').click();await expect(ammo).toHaveAttribute('data-quantity','60');
  const splitId=await page.evaluate(()=>{const p=(window as any).lootUiProbe;return p.session.containers.find((c:any)=>c.grid.id==='storage').grid.items.find((i:any)=>i.type==='ammo'&&i.id!=='storage-ammo').id;});
  const split=container.locator(`[data-item-id="${splitId}"]`);
  await expect(split).toHaveAttribute('data-quantity','30');await split.click({button:'right'});
  await expect(menu.locator('[data-action=split]')).toHaveCount(0);await menu.locator('[data-action=transfer]').click();
  const carried=character.locator(`[data-item-id="${splitId}"]`);await expect(carried).toHaveAttribute('data-quantity','30');
  await ammo.click({button:'right'});await menu.locator('[data-action=transfer]').click();
  await expect(carried).toHaveAttribute('data-quantity','90');await expect(ammo).toHaveCount(0);await expect(page.locator('#character-weight')).toHaveText('1.08 kg');
  await carried.click({button:'right'});await expect(menu.locator('[data-action=transfer]')).toHaveText('Transfer to container');
  await menu.locator('[data-action=split]').click();await expect(carried).toHaveAttribute('data-quantity','60');
  let child=character.locator(`[data-item-id]:not([data-item-id="${splitId}"])`);
  await child.dragTo(carried,{sourcePosition:{x:10,y:10},targetPosition:{x:10,y:10}});
  await expect(character.locator('.loot-item')).toHaveCount(1);await expect(carried).toHaveAttribute('data-quantity','90');
  // A split stack has no pre-existing mesh: context-menu Drop creates and registers one.
  await carried.click({button:'right'});await menu.locator('[data-action=split]').click();
  child=character.locator(`[data-item-id]:not([data-item-id="${splitId}"])`);const childId=(await child.getAttribute('data-item-id'))!;
  await child.click({button:'right'});await menu.locator('[data-action=drop]').click();await expect(child).toHaveCount(0);
  expect(await page.evaluate(id=>{const i=(window as any).lootUiProbe.session.items.get(id);return {quantity:i.quantity,state:i.state,visible:i.mesh.visible};},childId)).toEqual({quantity:30,state:'world',visible:true});
  await expect(page.locator('#character-weight')).toHaveText('0.72 kg');
  // Use is offered for a consumable in the container and removes it with weight updates.
  const oldWeight=await page.evaluate(()=>{const p=(window as any).lootUiProbe;return p.inventory.lootWeightGrams(p.session.containers.find((c:any)=>c.grid.id==='storage').grid);});
  await container.locator('[data-item-id="storage-2"]').click({button:'right'});
  await expect(menu.locator('[data-action=use]')).toBeVisible();await expect(menu.locator('[data-action=split]')).toHaveCount(0);
  await menu.locator('[data-action=use]').click();await expect(container.locator('[data-item-id="storage-2"]')).toHaveCount(0);
  expect(await page.evaluate(()=>{const p=(window as any).lootUiProbe;return p.inventory.lootWeightGrams(p.session.containers.find((c:any)=>c.grid.id==='storage').grid);})).toBe(oldWeight-450);
  // Consumables also work from the character side.
  await container.locator('[data-item-id="storage-1"]').click({button:'right'});await menu.locator('[data-action=transfer]').click();
  await character.locator('[data-item-id="storage-1"]').click({button:'right'});await menu.locator('[data-action=use]').click();
  await expect(character.locator('[data-item-id="storage-1"]')).toHaveCount(0);await expect(page.locator('#character-weight')).toHaveText('0.72 kg');
  await page.evaluate(()=>(window as any).lootUiProbe.panel.open());
  await carried.click({button:'right'});await expect(menu.locator('[data-action=transfer]')).toHaveCount(0);
  await expect(menu.locator('[data-action=drop]')).toHaveText('Drop');
  await page.keyboard.press('Escape');await expect(menu).toBeHidden();await expect(page.locator('#loot-panel')).toBeVisible();
  // Split amounts are item-specific: matches use 20 rather than ammo's 30.
  await page.evaluate(()=>{const p=(window as any).lootUiProbe;p.panel.open(p.session.containers.find((c:any)=>c.grid.id==='storage').grid);});
  await container.locator('[data-item-id="storage-matches"]').click({button:'right'});
  await expect(menu.locator('[data-action=split]')).toHaveText('Split (20)');await menu.locator('[data-action=split]').click();
  await expect(container.locator('[data-item-id="storage-matches"]')).toHaveAttribute('data-quantity','60');
  expect(errors).toEqual([]);
});
