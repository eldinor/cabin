import { expect, it } from 'vitest';
import { ROADS, ROAD_JUNCTIONS, WORLD_SIZE } from '../src/terrain';

it('connects the four exits through separated three-arm junctions without hidden crossings', () => {
  for (let i = 0; i < ROAD_JUNCTIONS.length; i++) {
    const junction = ROAD_JUNCTIONS[i]; let arms = 0;
    for (const road of ROADS) for (let k = 0; k < road.length; k++) {
      const [x, z] = road[k];
      if (Math.hypot(x - junction.x, z - junction.z) < 0.01) arms += Number(k > 0) + Number(k < road.length - 1);
    }
    expect(arms).toBe(3);
    for (let j = i + 1; j < ROAD_JUNCTIONS.length; j++) {
      expect(Math.hypot(junction.x - ROAD_JUNCTIONS[j].x, junction.z - ROAD_JUNCTIONS[j].z)).toBeGreaterThanOrEqual(WORLD_SIZE * 0.25);
    }
  }
  const cross = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
  const found = new Set<number>();
  for (let i = 0; i < ROADS.length; i++) for (let j = i; j < ROADS.length; j++) {
    for (let a = 1; a < ROADS[i].length; a++) for (let b = 1; b < ROADS[j].length; b++) {
      if (i === j && Math.abs(a - b) <= 1) continue;
      const p = ROADS[i][a - 1], q = ROADS[j][b - 1];
      const rx = ROADS[i][a][0] - p[0], rz = ROADS[i][a][1] - p[1];
      const sx = ROADS[j][b][0] - q[0], sz = ROADS[j][b][1] - q[1];
      const denominator = cross(rx, rz, sx, sz);
      if (Math.abs(denominator) < 1e-8) continue;
      const t = cross(q[0] - p[0], q[1] - p[1], sx, sz) / denominator;
      const u = cross(q[0] - p[0], q[1] - p[1], rx, rz) / denominator;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const x = p[0] + t * rx, z = p[1] + t * rz;
      const junction = ROAD_JUNCTIONS.findIndex(n => Math.hypot(n.x - x, n.z - z) < 0.01);
      expect(junction, `Unplanned crossing at ${x}, ${z}`).toBeGreaterThanOrEqual(0); found.add(junction);
    }
  }
  expect(found.size).toBe(ROAD_JUNCTIONS.length);
  const ends = ROADS.flatMap(road => [road[0], road[road.length - 1]]);
  for (const [axis, edge] of [[0, -WORLD_SIZE / 2], [0, WORLD_SIZE / 2], [1, -WORLD_SIZE / 2], [1, WORLD_SIZE / 2]]) expect(ends.some(p => p[axis] === edge)).toBe(true);
});
