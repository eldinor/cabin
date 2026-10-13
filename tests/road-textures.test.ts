import { describe, expect, it } from 'vitest';
import { generateRoadTextures } from '../src/road-textures';
import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';

describe('procedural road material', () => {
  it('tiles every material channel without a longitudinal seam', () => {
    const maps = generateRoadTextures(64, 256);
    for (const channel of [maps.albedo, maps.normal, maps.orm]) {
      expect(channel.slice(0, 64 * 4)).toEqual(channel.slice(-64 * 4));
    }
  });
  it('exports matching material maps with dry, nonmetallic surface data', () => {
    const maps = ['albedo', 'normal', 'orm'].map(channel => PNG.sync.read(readFileSync(new URL(`../public/roads/road-${channel}.png`, import.meta.url))));
    for (const map of maps) { expect(map.width).toBe(512); expect(map.height).toBe(2048); }
    const normal = maps[1].data, orm = maps[2].data;
    for (let i = 0; i < orm.length; i += 400) {
      expect(orm[i + 2]).toBe(0); expect(orm[i + 1]).toBeGreaterThan(180);
      const n = [normal[i], normal[i + 1], normal[i + 2]].map(n => n / 255 * 2 - 1);
      expect(Math.hypot(...n)).toBeCloseTo(1, 1); expect(n[2]).toBeGreaterThan(0);
    }
  });
});
