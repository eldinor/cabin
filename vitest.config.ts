import { defineConfig } from 'vitest/config';
// Placement tests generate full terrains; bound concurrency to avoid CPU-contention timeouts.
export default defineConfig({ test: { environment: 'node', maxWorkers:2, testTimeout:20000,
  include: ['tests/**/*.test.ts', 'packages/LiteCC/src/**/*.test.ts'] } });
