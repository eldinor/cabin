import { test, expect } from '@playwright/test';

test('gate collision works and the character can jump over the yard fence', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/terrain.html');
  await expect(page.locator('#status')).toHaveText('Terrain ready', { timeout: 45000 });
  await page.locator('[data-location="11"]').click();
  await page.locator('#enter').click();
  await expect(page.locator('#door-prompt')).toBeVisible();
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-kind', 'gate');
  await page.screenshot({ path: 'artifacts/fence-gate-closed.png' });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1000); await page.keyboard.up('KeyW');
  const blocked = Number((await page.locator('#position').textContent())?.match(/S (\d+)/)?.[1]);
  expect(blocked).toBeLessThanOrEqual(2);
  await page.keyboard.press('KeyF');
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-state', 'open');
  await page.waitForTimeout(750);
  await page.screenshot({ path: 'artifacts/fence-gate-open.png' });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1000); await page.keyboard.up('KeyW');
  const passed = Number((await page.locator('#position').textContent())?.match(/S (\d+)/)?.[1]);
  expect(passed).toBeGreaterThanOrEqual(3);
  // Check the taller post between gate and yard corner with the actual controller.
  await page.evaluate(`(async()=>{
    const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts');
    const original=LiteCharacterController.prototype.step;
    window.fenceJumpProbe={character:null,heights:[]};
    LiteCharacterController.prototype.step=function(...args){
      const state=original.apply(this,args);window.fenceJumpProbe.character=this;
      window.fenceJumpProbe.heights.push(state.position.y);return state;
    };
  })()`);
  await page.waitForFunction('window.fenceJumpProbe.character');
  await page.evaluate(`(async()=>{
    const {loadTerrain,sampleHeight}=await import('/src/terrain.ts');const terrain=await loadTerrain();
    window.fenceJumpProbe.character.teleport({x:-10,y:sampleHeight(terrain,-10,-0.7)+1.1,z:-0.7});
  })()`);
  await page.waitForTimeout(600);
  const startY=await page.evaluate<number>('window.fenceJumpProbe.character.snapshot().position.y');
  await page.evaluate('window.fenceJumpProbe.heights=[]');
  await page.keyboard.down('KeyW');await page.keyboard.press('Space');
  await page.waitForTimeout(950);await page.keyboard.up('KeyW');await page.waitForTimeout(300);
  const jump=await page.evaluate<{z:number;peak:number;grounded:boolean}>(`(()=>{
    const probe=window.fenceJumpProbe,state=probe.character.snapshot();
    return {z:state.position.z,peak:Math.max(...probe.heights),grounded:state.grounded};
  })()`);
  expect(jump.peak-startY).toBeGreaterThan(1.3);
  expect(jump.z).toBeLessThan(-2.5);
  expect(jump.grounded).toBe(true);
  expect(errors).toEqual([]);
});
