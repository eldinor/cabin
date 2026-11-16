# Road materials and parallax notes

Reuse finding (2026-11-13): the rocky road's `brown_mud_rocks_01` set is a candidate
for terrain-conforming gravel decals around the installation entrance, preserving
its 3 m tile scale. See [entrance detail findings](ENTRANCE_DETAILS_NOTES.md) for
the proposed masks, PBR/parallax treatment and geometry/decal combination. This
decal reuse has not been implemented yet.

Updated: 2026-10-11. These notes describe the current approved road pass and the findings from tuning it.

## Current layout and appearance

The landscape is 150 x 150 m, with a central 100 x 100 m playable zone and 25 m outside each edge. Horizontal road/biome layout coordinates scale from the original 200 m concept; the elevation span stays 8 m. Physical road widths, material tiling and authored props retain their sizes.

Roads are 3.8 m wide, including feathered shoulders. Width is controlled by `ROAD_WIDTH` in `src/road-textures.ts`; texture tile size is a separate setting and must not change the road width.

The network has two separated T-junctions rather than a four-way intersection. The southern approach bends west away from the lake. The northern textured approach has sweeping bends. `ROADS` and `ROAD_JUNCTIONS` live in `src/terrain.ts`; ribbon geometry and corner smoothing live in `src/roads.ts`.

| Road | Material arrangement | Square texture tile | Parallax relief setting |
| --- | --- | --- | --- |
| North / Rocky road, index 1 | Brown Mud Rocks 01 across the broad rocky core; Rocky Terrain 02 provides mossy edge transitions | 3 m | 3 cm |
| South / Forest road, index 2 | Forest Ground 04 dominates; small irregular Rocky Trail accents toward the middle | 2 m | 6 cm |
| Through road, index 0 | Procedural dirt/gravel | Atlas: 3.8 m across, 24 m along | None |

The northern rocky core is approximately 2.4-2.56 m wide before blending outward, and its blend reaches across 3.5 m. Moss is the transition into the surrounding biome, rather than a separate central stripe. The earlier 1.3 m center strip is superseded. The outer Rock Ground 02 gravel layer was removed from this road.

Forest Ground should remain visibly dominant on the southern road. Its accent coverage is `roadPatches * 0.14`, multiplied by the lateral mask. Height-aware blending modifies that value slightly; the accent stays below approximately 18% of the final mix. An earlier accent setting up to 50% obscured too much of the forest material.

Use the **Rocky road** and **Forest road** survey buttons to inspect the two materials. Non-road biomes currently use simple colors; decals are reserved for a later pass.

## Assets and sampling

Supplied maps are loaded directly from:

```text
public/roads/add/<set>_2k/textures/<set>_<channel>_2k.png
```

The active sets are `rocky_terrain_02`, `brown_mud_rocks_01`, `forest_ground_04`, and `rocky_trail`. `rock_ground_02` remains available on disk but is not currently used by either supplied-texture road.

| Channel | Interpretation |
| --- | --- |
| `diff` | sRGB diffuse color |
| `nor_gl` | Linear OpenGL tangent-space normal |
| `arm` | Linear packed ambient occlusion (R), roughness (G), metallic (B) |
| `disp` | Linear grayscale height, sampled from R |

Use repeat addressing, mipmaps, and `invertY: false`. These road materials are nonmetallic (`metallicFactor: 0`). The accent UV phase is offset by `(0.193, 0.687)` to avoid aligning recognizable clusters between layers.

UVs follow the road's direction. U measures across the ribbon and V follows accumulated centerline distance, including curves. For supplied materials, both axes are scaled to the physical tile size; narrowing a road must not stretch the stones. `ROCK_TILE_METRES = 3` and `FOREST_TILE_METRES = 2` are shared by geometry UV scaling and the material shader.

Procedural atlas assets can be regenerated with `npm run textures:roads`. This generates texture files, not a production build.

## Parallax implementation

`src/rock-road-material.ts` exports `createRockRoadMaterial` and `createForestRoadMaterial`. Both use a shared material builder with Babylon Lite material plugins. `enableMaterialPlugins(scene)` is called in `src/roads.ts` before scene registration.

The displacement maps initially only guided material blending. They now also drive parallax occlusion mapping (POM): apparent surface depth produced by changing texture coordinates according to the camera's viewing direction.

The shared WGSL ray march now lives in `src/parallax.ts`, injected through `CUSTOM_FRAGMENT_DEFINITIONS`. Road sampling and blending live in `CUSTOM_FRAGMENT_UPDATE_DIFFUSE`:

1. Transform the surface-to-camera direction into tangent space using the geometric TBN frame.
2. Convert relief from meters to UV units: `reliefMetres / tileMetres`.
3. March through each layer's heightmap for up to 24 steps, stopping at the first intersection. Interpolate between the last two samples to refine the UV position.
4. Sample each layer's color, normal, roughness/AO and blending height at its own adjusted UV. Keep those channels aligned.
5. Blend the layers with a lateral mask, irregular world-space noise and a small height-aware correction. Normalize normals after blending.

The ray starts half a relief span above the reference UV, keeping the apparent relief centered around the original surface. White heightmap values represent higher features; the ray march uses `1 - height` as depth.

The shader computes `dpdx(input.uv)` and `dpdy(input.uv)` before marching and uses `textureSampleGrad` for height and material samples. Explicit gradients avoid implicit derivative problems in loops with per-pixel exit conditions and retain mip filtering. They use the original UV footprint, rather than derivatives of the parallax-adjusted coordinates.

Parallax fades from full strength at 8 m to zero at 24 m. It also fades at grazing angles with `smoothstep(0.08, 0.25, viewTS.z)` and is multiplied by ribbon vertex alpha to soften the shoulders. The ray denominator is clamped to at least 0.18 to limit extreme offsets. When relief falls below 0.00001 UV units, the march is skipped.

## Heightmap range finding

Do not assume every displacement file spans black to white. The supplied Forest Ground 04 PNG has R values from **73 to 145**, only 72/255 of the possible range. Its original unnormalized 3 cm setting therefore produced less than 1 cm of available height variation, which made the parallax hard to see.

For the forest base layer, normalize the POM samples with:

```text
height = clamp((sample.r - 73/255) / (72/255), 0, 1)
```

The forest relief setting is now 6 cm with 2 m tiling. The northern moss map is normalized from 32-201; the accent maps currently use the raw 0-1 range, so their actual height variation can be less than the configured relief span. Forest normalization applies to the parallax march; the height-aware material blending still reads raw height values.

When adding or replacing a map, measure its range, check the height direction, and tune relief after setting physical texture scale. Review the result while walking and turning, especially at low viewing angles.

## Tiny white highlights

After adding POM, tiny white specks were observed on the rocks. They appeared consistent with narrow specular highlights from high-frequency normals and locally smooth roughness texels.

The road materials now use `enableSpecularAA: true` and clamp the final blended roughness to a minimum of **0.55**. This reduces sparkle while retaining the normal-map stone detail and parallax. Reflectance remains 0.04. Diagnose remaining specks by comparing with specular contribution or normals disabled before changing the diffuse asset; pale stones can also be present in the source texture.

## Geometry, collision and limitations

The lake shore and submerged basin also use this shared march for `ganges_river_pebbles_2k`: 2 m tiles and 6 cm relief. Its displacement PNG spans 0-255. The lakebed mask fades into dry ground between water level + 0.15 m and + 1.15 m. Saved coverage maps are regenerated by `npm run terrain:maps`; see the README for terrain material details.

POM does not move vertices, change silhouettes, create geometric shadows, or alter Havok collision. Roads remain thin terrain-following material ribbons over the existing terrain collider. Avoid adding a second overlapping collider for these ribbons, since duplicate contacts can disturb walking.

True displacement would require sufficiently dense geometry and a matching collision strategy. Larger rocks needing silhouettes or interaction should eventually be mesh props with Havok collision. POM currently has no dedicated self-shadowing or fragment-depth write.

The cost includes a height march for each of the two layers, plus material samples. Distance/angle/edge fading limits that work, but frame-time profiling is still needed before increasing the step count or extending the effect across every biome.

## Validation and workflow

Use the live Vite preview at `http://127.0.0.1:4173/`; do not run a production build for every material adjustment.

- `npx tsc --noEmit` checks TypeScript changes.
- `npm run test:browser` verifies WebGPU startup, supplied texture responses, shader errors and first-person input using the live server.
- For road width or path changes, run relevant geometry/network/texture tests such as `npx vitest run tests/terrain.test.ts tests/road-network.test.ts tests/road-textures.test.ts`.
- Inspect the road visually after shader changes. Automated startup checks establish compilation and loading, not visual quality or target-device performance.

These checks passed for the latest material changes. No production build was run for those iterations.
