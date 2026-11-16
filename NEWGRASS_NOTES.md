# Installation 1K with Playground grass

Created 2026-11-15. Open `/newgrass.html`. The installation information panel
links to this page and back to `/inst_1k.html` for comparison.

This is a separate entry point into the same installation scene, enabling the
existing 1K asset profile and an opt-in PG grass profile before scene import.
Terrain shape, all ground/rock/decal textures, buildings, props, lighting, water,
wind, physics, audio, trees, bushes, clover and flowers use the same scene code
and assets as the 1K installation. The Poly Haven/PG terrain materials from the
plant test page are not loaded here.

Only the four grass slots change:

| Grass panel slot | PG source mesh | Initial mix weight |
|---|---|---:|
| Grass A | Grass_A | 35 |
| Grass B | Grass_B | 50 |
| Dry B | GrassDry_B | 4 |
| Grass C | Grass_C | 11 |

Initial nominal density is 4 clusters/m², scale range 1.04-1.56 (1.3 ±20%),
matching the reference mix's scale. The same biome masks, fixed candidate grid,
building/path/rock exclusions, well lush areas and slope shear are retained.
No ferns or additional plants are scattered. The source GLB contains unused
fern/dry-A templates, which are not instanced.

Original PG KTX2 color/normal/mask textures are loaded through Lite, with the
same shared Unity-mask interpretation as the plant test. Material instances
are cached per source so chunks share shading resources. Grass receives the
existing world wind and shadows but remains noncollidable.

The PG source has no prepared geometry LODs. This first installation pass keeps
the full mesh in both near and far slots, switching to the existing cheaper
albedo-only shading at distance. It does not claim reduced polygon count for
PG LOD1. Flowers/clover retain their original geometry LODs and material setup.
The original installation distance/thinning budget is retained for all plants;
this is not a copy of the plant lab's enlarged draw range.

## Settings and preservation

On first load, the page reads the original installation's saved vegetation
settings, including flowers/clover, then changes only grass density, scale and
mix. The unchanged random candidate grid preserves non-grass positions,
rotations and scales exactly. Grass visibility, biome/forest factors, jitter,
patchiness, seed, color variation, draw distance and thinning are inherited.

New page tuning saves under `installation-pg-vegetation-settings`, independently
of the original `installation-vegetation-settings`. Reset uses this page's PG
defaults, preserving the inherited non-grass settings. Copy/export still
contains the full vegetation settings, with `newgrass-settings.json` as the
download name. Other installation tuning/placements follow the existing shared
storage behavior of the 1K copy.

## Assets and verification

Use `npm run plants:pg` to prepare the PG reference meshes/textures if absent,
and the existing 1K preparation commands for the other assets. No new texture
conversion or terrain generation is needed for this page.

TypeScript and four focused unit tests passed. The new profile test verifies
that changing to PG grass does not move any flowers/clover, including custom
settings and exclusions. The browser test loads both pages and compares actual
non-grass instance matrices, tree/bush placements and ground parallax settings.
It confirms the same converted terrain requests, PG grass loading instead of
the old grass asset, all four PG variants, shared materials, and isolated
save/reset controls. No missing resources or GPU shader errors were reported.
Screenshot: `artifacts/newgrass/yard.png`. No full build or new benchmark was run.
