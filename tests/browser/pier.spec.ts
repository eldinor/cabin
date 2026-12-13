import { test, expect } from '@playwright/test';

test('lake pier loads and supports walking out above the water', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const response = page.waitForResponse(response => response.url().endsWith('/glb/old_pier_game_ready.glb'));
  await page.goto('/terrain.html');
  expect((await response).status()).toBe(200);
  await expect(page.locator('#status')).toHaveText('Terrain ready', { timeout: 45000 });
  await page.getByRole('button', { name: 'Pier', exact: false }).click();
  await page.locator('#enter').click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/pier-shore.png' });
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2200); await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  const position = await page.locator('#position').textContent();
  expect(Number(position?.match(/S (\d+)/)?.[1])).toBeGreaterThanOrEqual(35);
  expect(Number(position?.match(/([\d.]+) m/)?.[1])).toBeGreaterThan(3.5);
  await expect(page.locator('#movement')).toHaveText('STANDING');
  await page.screenshot({ path: 'artifacts/pier-deck.png' });
  expect(errors).toEqual([]);
});
