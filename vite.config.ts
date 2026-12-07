import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  resolve: {
    alias: { '@bjs-cc/litecc': fileURLToPath(new URL('./packages/LiteCC/src/index.ts', import.meta.url)) },
    dedupe: ['@babylonjs/lite'],
  },
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', rolldownOptions: { input: {
    main:fileURLToPath(new URL('./index.html',import.meta.url)),
    installations:fileURLToPath(new URL('./installations.html',import.meta.url)),
    installation1k:fileURLToPath(new URL('./inst_1k.html',import.meta.url)),
    newGrass:fileURLToPath(new URL('./newgrass.html',import.meta.url)),
    controller:fileURLToPath(new URL('./controller.html',import.meta.url)),
    looting:fileURLToPath(new URL('./looting.html',import.meta.url)),
    footsteps:fileURLToPath(new URL('./footsteps.html',import.meta.url)),
    textures:fileURLToPath(new URL('./texture-test.html',import.meta.url)),
    pgPlants:fileURLToPath(new URL('./pg-plants.html',import.meta.url)),
  } } },
});
