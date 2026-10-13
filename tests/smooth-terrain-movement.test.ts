import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import HavokPhysics from '@babylonjs/havok';
import { createNullEngine, createSceneContext, createHavokWorld, createTransformNode, onPhysicsAfterStep, stepScene, disposePhysics, type Mesh } from '@babylonjs/lite';
import { LiteCharacterController } from '../packages/LiteCC/src/index';
import { buildTerrain, smoothHeights, sampleHeight, HEIGHTMAP_FILE, HEIGHT_SPAN, GRID, LAYOUT_SCALE } from '../src/terrain';
import { addTerrainCollider } from '../src/world';

it('walks smooth terrain without false stair corrections or sudden height changes', async () => {
  const png = PNG.sync.read(readFileSync(new URL(`../public/${HEIGHTMAP_FILE}`, import.meta.url)));
  const h = new Float32Array(GRID * GRID);
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const i = (Math.round(y / (GRID - 1) * (png.height - 1)) * png.width + Math.round(x / (GRID - 1) * (png.width - 1))) * 4;
    h[y * GRID + x] = (png.data[i] * .2126 + png.data[i + 1] * .7152 + png.data[i + 2] * .0722) / 255 * HEIGHT_SPAN;
  }
  const data = buildTerrain(smoothHeights(h, GRID), GRID);
  const binary = Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok = await HavokPhysics({ wasmBinary: binary });
    for (const route of [{ name: 'standing', x: 5, z: 5, dx: 0, dz: 0 }, { name: 'east-road', x: 5, z: 5, dx: 1, dz: 0 }, { name: 'south-road', x: 5, z: 5, dx: -.35, dz: -1 }, { name: 'downhill', x: -48, z: 48, dx: 1, dz: -1 }].map(route => ({ ...route, x: route.x * LAYOUT_SCALE, z: route.z * LAYOUT_SCALE }))) {
      const engine = createNullEngine(), scene = createSceneContext(engine, { defaultRenderTask: false });
      const world = createHavokWorld(scene, havok, { x: 0, y: -22, z: 0 });
      const node = Object.assign(createTransformNode('terrain', 0, 0, 0), { _cpuPositions: data.positions, _cpuIndices: data.indices, _gpu: {} }) as unknown as Mesh;
      addTerrainCollider(world, node);
      const cc = new LiteCharacterController(world, { x: route.x, y: sampleHeight(data, route.x, route.z) + 1.05, z: route.z }, { walkSpeed: 3 });
      let moving = false, tick = 0, steps = 0, snaps = 0;
      const trace: { y: number; groundY: number; clearance: number; grounded: boolean; vy: number }[] = [];
      cc.events.on('stepped', () => steps++); cc.events.on('snappedDown', () => snaps++);
      onPhysicsAfterStep(world, dt => {
        const s = cc.step(dt, { move: { x: moving ? route.dx : 0, y: 0, z: moving ? route.dz : 0 } });
        if (tick++ >= 120) { const gy = sampleHeight(data, s.position.x, s.position.z); trace.push({ y: s.position.y, groundY: gy, clearance: s.position.y - .9 - gy, grounded: s.grounded, vy: s.velocity.y }); }
      });
      for (let i = 0; i < 120; i++) stepScene(engine, scene, 1000 / 60);
      moving = true;
      for (let i = 0; i < 600; i++) stepScene(engine, scene, 1000 / 60);
      let maxResidualJump = 0;
      for (let i = 1; i < trace.length; i++) maxResidualJump = Math.max(maxResidualJump, Math.abs(trace[i].clearance - trace[i - 1].clearance));
      cc.dispose(); disposePhysics(world);
      expect(steps, route.name).toBe(0);
      expect(snaps, route.name).toBe(0);
      expect(maxResidualJump, route.name).toBeLessThan(0.025);
      if (route.name === 'standing') expect(maxResidualJump).toBe(0);
    }
});
