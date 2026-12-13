# Cabin

A collection of six interactive 3D demos: explore a cabin island, test movement, listen to footsteps, try looting, and compare grass and plants. The compact home page links to every demo, and **All demos** takes you back to the menu.

Built with Babylon Lite **1.44.0**, Havok **1.3.14**, TypeScript and Vite.

## Run locally

Requires Node.js **22.12+** and npm. The 3D scenes need a WebGPU-capable browser with hardware acceleration. The navigation page works without JavaScript or WebGPU.

```sh
npm ci
npm run dev
```

Open **http://127.0.0.1:4173/**.

## Demos

| Page | Address | What you can do |
| --- | --- | --- |
| Home | `/` | Read a short explanation and choose a demo. |
| Cabin island | `/inst_1k.html` | Explore the cabin, forest and lakeshore; interact with doors, lamps and fire; adjust the scene and place models. |
| Movement playground | `/controller.html` | Walk, run, jump, crouch, crawl and lean; try stairs, slopes, obstacles and moving platforms. |
| Footsteps | `/footsteps.html` | Compare walking, running and landing on nine surfaces, hear bush rustling and adjust sound settings. |
| Looting | `/looting.html` | Collect items, search crates, arrange inventory, and carry, rotate or drop objects. |
| Island with KTX grass | `/newgrass.html` | Explore the same island with larger grass clusters and KTX2 textures. |
| Plant comparison | `/pg-plants.html` | Switch plant systems and ground textures; adjust density, size, viewing distance and wind. |

## Controls

Click **Walk** in a demo to capture the mouse. Press **Esc** to release it. Each scene shows its additional controls on screen.

| Control | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look around |
| Shift | Run |
| Space | Jump |
| C | Crouch |
| Esc | Pause input and release the mouse |
| Q / E | Lean in the island, movement and looting demos |
| Z | Crawl in the movement and footsteps demos |
| F | Interact with doors, lamps and fire; collect loot or search crates |
| G | Grab or drop an object in the looting demo |
| Tab | Open the looting inventory |
| X / Z | Rotate held loot around its X / Z axis |

## Scene settings and model placement

The island pages have panels for lighting and time of day, individual lights, grass, trees, bushes, wind, ground relief, visual effects and footsteps. Settings can be adjusted while viewing the scene; panels provide their own save, reset and export controls.

To add your own models:

1. Open **Models** to enter Placement Mode.
2. Upload a self-contained `.glb` file.
3. Use **Move**, **Rotate**, the numeric position/rotation/scale fields, or **Snap to ground** to arrange it.
4. Click **Save placements** after making changes.

In Placement Mode, right-drag to look, use WASD to fly, Page Down/Page Up to move vertically, and Shift to move faster. R rotates the selected model by the chosen rotation step.

**Save placements** stores uploaded GLB files and their transforms in the browser's IndexedDB database. They restore on reload in the same browser and at the same website address. Built-in models save transform overrides. Clearing the website's stored data removes saved layouts and uploaded models.

**Export JSON** downloads placement settings only, without the model files. Keep the original GLBs alongside the JSON when transferring a layout. The two island variants share saved model placements; their grass settings are saved separately.

## Original grass and KTX grass

The original island uses smaller grass tufts, with a default density of 24 clusters per square metre. The KTX variant uses larger clusters at a default density of 4. Density counts clusters, not individual blades, so the numbers do not represent equal visual coverage.

Both island versions use **8 x 8 metre grass chunks** and the same environment, wind and placement rules. The original grass switches to simpler geometry at distance. KTX grass keeps its full geometry and uses simpler distant shading. Flowers and clover retain their existing models. Compare the two systems directly on the Plant comparison page.

## Build and preview

```sh
npm run build
npm run preview
```

Open the root URL printed by Vite. The build automatically rebuilds LiteCC and writes the menu and all six demos to **`dist/`**. Serve the entire directory through a static web server.

The runtime asset list is [scripts/build-assets.json](scripts/build-assets.json). The build copies only these assets, including prepared island models and textures, selected footstep recordings, plant textures and local Draco/KTX2 decoders. It requires no asset-generation step or external runtime downloads. Decoder sources are documented in [public/pg-plants/decoder/SOURCES.md](public/pg-plants/decoder/SOURCES.md).

Required assets have explicit `.gitignore` exceptions. When adding an asset, update the list and exceptions, and commit the asset file with those changes. `dist/` and `node_modules/` remain untracked. Some prepared 1K textures retain `_2k` in their original filenames; plant-comparison ground maps keep their original resolution where no 1K replacement exists.

## Verification

```sh
npm run typecheck:controller
npm test --prefix packages/LiteCC
npm run build
npm run verify:build
```

The production check starts a preview server on port 4181 and verifies the menu, desktop/mobile layout, all six demos, navigation and packaged assets. It exercises sound surfaces, inventory, plant systems and ground choices, with external HTTP requests blocked.

On Windows it uses installed Chrome by default. Set `CHROME_PATH` to choose another browser executable. Screenshots are written to `artifacts/`.

## LiteCC package

[packages/LiteCC](packages/LiteCC) contains the reusable character controller, camera lean, tests and usage instructions. It is available from this repository and is **not published on npm**.

## Source guide

| Location | Purpose |
| --- | --- |
| `index.html`, `src/home.css` | Compact demo menu |
| `src/installations.ts` | Shared cabin-island scene |
| `src/installations-1k.ts`, `src/installations-newgrass.ts` | Original and KTX grass island entry points |
| `src/controller-test.ts`, `src/footsteps-test.ts`, `src/looting-test.ts` | Movement, footsteps and looting demos |
| `src/pg-plants.ts` | Plant and ground comparison |
| `packages/LiteCC/` | Reusable character controller and camera helpers |
| `scripts/build-public-assets.mjs` | Copies the selected runtime assets into the build |
| `scripts/verify-build.mjs` | Production verification |
