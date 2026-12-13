import { test, expect } from '@playwright/test';
import { HEIGHTMAP_FILE } from '../../src/terrain';

test('loads WebGPU terrain and allows first-person exploration', async ({ page }) => {
  const errors: string[] = [];
  const shedResponse = page.waitForResponse(response => response.url().endsWith('/glb/worn_shed_pbr_game-ready.glb'));
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const heightmapResponse = page.waitForResponse(response => response.url().endsWith(`/${HEIGHTMAP_FILE}`));
  const roadResponse = page.waitForResponse(response => response.url().endsWith('/roads/road-albedo.png'));
  const forestGroundResponses = ['diff', 'nor_gl', 'arm', 'disp'].map(channel =>
    page.waitForResponse(response => response.url().endsWith(`/forrest_ground_01_${channel}_2k.png`)));
  const forestMaskResponse = page.waitForResponse(response => response.url().endsWith('/terrain/forest-mask.png'));
  const lakebedResponses = ['diff', 'nor_gl', 'arm', 'disp'].map(channel =>
    page.waitForResponse(response => response.url().endsWith(`/ganges_river_pebbles_${channel}_2k.png`)));
  const lakebedMaskResponse = page.waitForResponse(response => response.url().endsWith('/terrain/lakebed-mask.png'));
  const grassResponses = ['diff', 'nor_gl', 'arm', 'disp'].map(channel =>
    page.waitForResponse(response => response.url().endsWith(`/leafy_grass_${channel}_2k.png`)));
  const rockyResponses = ['diff', 'nor_gl', 'arm', 'disp'].map(channel =>
    page.waitForResponse(response => response.url().endsWith(`/rock_ground_02_${channel}_2k.png`)));
  const mixedMaterialResponses = ['rocky_terrain_02', 'brown_mud_rocks_01', 'forest_ground_04', 'rocky_trail'].flatMap(set => ['diff', 'nor_gl', 'arm', 'disp'].map(channel =>
    page.waitForResponse(response => response.url().endsWith(`/${set}_${channel}_2k.png`))));
  await page.goto('/terrain.html');
  expect((await heightmapResponse).status()).toBe(200);
  expect((await roadResponse).status()).toBe(200);
  expect((await shedResponse).status()).toBe(200);
  expect((await forestMaskResponse).status()).toBe(200);
  for (const response of await Promise.all(forestGroundResponses)) expect(response.status()).toBe(200);
  expect((await lakebedMaskResponse).status()).toBe(200);
  for (const response of await Promise.all(lakebedResponses)) expect(response.status()).toBe(200);
  for (const response of await Promise.all(grassResponses)) expect(response.status()).toBe(200);
  for (const response of await Promise.all(rockyResponses)) expect(response.status()).toBe(200);
  for (const response of await Promise.all(mixedMaterialResponses)) expect(response.status()).toBe(200);
  await expect(page.locator('#status')).toHaveText('Terrain ready', { timeout: 45000 });
  await expect(page.locator('#intro')).toHaveCount(0);
  await expect(page.getByText('FIELD NOTES', { exact: true })).toHaveCount(0);
  await expect(page.locator('#enter')).toBeEnabled();
  await page.screenshot({ path: 'artifacts/terrain-welcome.png' });
  await page.locator('#enter').click();
  await expect(page.locator('#enter-label')).toHaveText('Pause');
  const before = await page.locator('#position').textContent();
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200); await page.keyboard.up('KeyW');
  await expect(page.locator('#position')).not.toHaveText(before!);
  await page.keyboard.down('KeyC');
  await expect(page.locator('#movement')).toHaveText('CROUCHING'); await page.keyboard.up('KeyC');
  await page.keyboard.press('Escape');
  await expect(page.locator('#enter-label')).toHaveText('Explore terrain');
  await page.locator('[data-location="1"]').click();
  await expect(page.locator('#position')).toContainText('E 021');
  await page.screenshot({ path: 'artifacts/terrain-lakeshore.png' });
  await page.locator('#map-toggle').click(); await expect(page.locator('#map-content')).toBeHidden();
  await page.locator('#map-toggle').click(); await expect(page.locator('#map-content')).toBeVisible();
  await page.locator('[data-location="9"]').click();
  await page.locator('#enter').click();
  await page.keyboard.down('KeyW'); await page.waitForTimeout(3500); await page.keyboard.up('KeyW');
  const shedPosition = await page.locator('#position').textContent();
  // Starting 8 m west of the shed, unobstructed movement would reach its far side.
  // The authored-size wall must stop the character at the western face, around W 012.
  const westMetres = Number(shedPosition?.match(/^W (\d+)/)?.[1]);
  expect(westMetres).toBeGreaterThanOrEqual(11);
  expect(westMetres).toBeLessThanOrEqual(12);
  await page.keyboard.press('Escape');
  await page.locator('[data-location="10"]').click();
  await page.locator('#enter').click();
  await expect(page.locator('#door-prompt')).toBeVisible();
  await page.keyboard.press('KeyF');
  await expect(page.locator('#door-prompt')).toHaveAttribute('data-state', 'open');
  // The opened plane is now perpendicular to the original viewing direction.
  await expect(page.locator('#door-prompt')).toBeHidden();
  await page.waitForTimeout(750); // Let the hinge reach its fully open pose.
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2400); await page.keyboard.up('KeyW');
  const insideShed = await page.locator('#position').textContent();
  expect(Number(insideShed?.match(/S (\d+)/)?.[1])).toBeGreaterThanOrEqual(9);
  await expect(page.locator('#movement')).not.toHaveText('CROUCHING');
  // Exercise the actual GLB entrance from below the stairs, measuring the motor
  // rather than hiding stair impulses behind camera smoothing.
  await page.evaluate(`(async () => {
    const { LiteCharacterController } = await import('/packages/LiteCC/src/index.ts');
    const original = LiteCharacterController.prototype.step;
    window.entranceProbe = { character: null, events: [], frames: [] };
    LiteCharacterController.prototype.step = function(...args) {
      const probe = window.entranceProbe;
      if (!probe.character) {
        probe.character = this;
        this.events.on('stepped', event => probe.events.push(event));
        this.events.on('snappedDown', event => probe.events.push(event));
      }
      const state = original.apply(this, args);
      probe.frames.push({ ...state.position, dt: args[0] });
      return state;
    };
  })()`);
  await page.waitForTimeout(100);
  await page.evaluate(`window.entranceProbe.character.teleport({ x: -5.76, y: 4.9, z: -4.6 })`);
  await page.waitForTimeout(500);
  await page.evaluate(`window.entranceProbe.frames = []; window.entranceProbe.events = [];`);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2300); await page.keyboard.up('KeyW');
  const rampAscent = await page.evaluate<{ events: unknown[]; maxSpeed: number; z: number }>(`(() => {
    const probe = window.entranceProbe, frames = probe.frames;
    return { events: probe.events, z: probe.character.snapshot().position.z,
      maxSpeed: Math.max(...frames.slice(1).map((p, i) => Math.abs(p.y - frames[i].y) / p.dt)) };
  })()`);
  expect(rampAscent.events).toEqual([]);
  expect(rampAscent.maxSpeed).toBeLessThan(2.1); // Same 3.5 cm limit at 60 Hz; independent of render rate.
  expect(rampAscent.z).toBeLessThan(-9);
  expect(errors).toEqual([]);
});

test('explains unavailable WebGPU', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.goto('/terrain.html');
  await expect(page.locator('#status')).toHaveText('Unable to start');
  await expect(page.locator('#hint')).toContainText('WebGPU');
  await expect(page.locator('#enter')).toBeDisabled();
});
