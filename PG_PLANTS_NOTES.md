# Playground plant test in Babylon Lite

Open `/pg-plants.html`. Both installation pages link to it. This is a separate
64 x 64 m planted test field on an 80 x 80 m gently rolling physics ground,
not a port of the complete Unity/Toolkit terrain demo. It uses Babylon Lite
and the local LiteCC first-person controller; no standard Babylon or Toolkit
runtime is loaded.

## Source assets

Source: https://repo.babylontoolkit.com/urpsamples/terraindemo_optimized.gz.gltf

`npm run plants:pg` runs `scripts/prepare-pg-plants.py`. The script caches the
source JSON and binary under ignored `artifacts/`, extracts only six detail
meshes, and downloads their original 16 KTX2 textures. The source binary is
approximately 127 MB compressed; the extracted Draco GLB is about 76 KB.
Outputs and the pinned Draco 1.5.7 decoder are in ignored `public/pg-plants/`.
The source asset licence is not inferred from its public availability; these
files are local visual reference assets and are not added to Git.

| Mesh | Triangles per cluster |
|---|---:|
| Grass_A | 128 |
| Grass_B | 1,136 |
| Grass_C | 1,002 |
| Fern_A | 360 |
| GrassDry_A | 1,047 |
| GrassDry_B | 173 |

Draco geometry is preserved without decimation. Original material color tint,
alpha cutoff and double-sided cutout rendering are retained. Texture files are
not resized or re-encoded. KHR_texture_basisu references are added explicitly
for Lite's KTX2 loader. Lite fetches its KTX2 decoder/transcoders from its default
Babylon CDN; Draco JS/WASM is served locally.

## Material adaptation

The Toolkit custom `MY.TerrainGrass` shader is not executable in Lite. The test
uses Lite PBR with original base color and normal maps. A small fragment plugin
interprets the Unity mask correctly: G is occlusion and A is smoothness; it
forces nonmetallic foliage and clamps roughness to at least 0.65. The mask is
not treated as ordinary glTF ORM. Original thickness textures are downloaded
for future backlighting work but are not currently sampled. Thus this page
compares mesh/texture coverage, not exact shader parity with the reference.

## Placement and controls

Defaults: four clusters/m², scale 1.3 with ±20% variation, 36 m draw distance.
Meadow mix is 35% Grass_A, 50% Grass_B, 11% Grass_C and 4% GrassDry_B.
Select any single mesh, including ferns, for inspection. Density goes from
zero to 12 clusters/m². These clusters differ substantially from installation
tufts: density numbers alone do not measure equivalent coverage or GPU cost.

8 m chunks share mesh/material resources through thin instances. Density is
reduced smoothly from full at 8 m to the tunable far fraction (default 35%) at
30 m, with chunk-distance culling. PG currently has no geometry LOD; the A/B
installation set retains its native LOD1. Stats report submitted clusters and
LOD0 triangle budgets (before LOD/frustum culling).
Placement is deterministic, with varied yaw/scale and vertically sheared
footprints to follow slopes. Plants have no physics collision. Only the
ground collides. Leaving the test field resets the camera.

The page reuses installation atmosphere, HDR display, spatial AA and shared
wind code. Grass wind still fades from 5 to 15 m. Ground initially used the
existing leafy-grass 1K texture set; original PG terrain layers were added on
2026-11-15 (see below). Sun starts at noon. Controls do not save or modify
installation tuning; the original installation plant assets/placement remain
unchanged. WASD, Shift, Space and toggle C control the character. H hides the
panel. Reset view returns to the clearing at the start.

## Verification

TypeScript and the focused `tests/browser/pg-plants.spec.ts` check pass. The
browser verifies original KTX2 requests, all six mesh choices, density/scale/wind
controls, a rendered plant field, panel visibility and first-person movement.
No missing resources or GPU shader errors were reported. Screenshots are in
`artifacts/pg-plants/`. No full build was run.

## A/B comparison added

The Compare dropdown switches between the original PG plants and the existing
installation grass-only renderer/materials on the same field without moving
the camera. Both asset sets load once and remain resident; the inactive set is
hidden. Each set retains its density/scale and plant choice. The test permits
up to 64/m² for ours without altering installation limits. Match coverage uses
PG 4/m² at scale 1.3 or ours 56/m² at scale 1.25, common 36 m range and 35%
distant density, and calm wind. Settings remain local to this test page.

The GPU benchmark and calibration results are documented in
[PG_GRASS_BENCHMARK.md](PG_GRASS_BENCHMARK.md).

## Original PG terrain textures - 2026-11-15

The test page now defaults to **PG meadow blend**. The independent Ground panel
also offers every individual source layer and the previous leafy_grass ground.
The selected ground stays the same when changing the plant A/B set. H hides
both control panels. Installation pages/materials are unaffected.

`npm run terrain:pg` runs `scripts/prepare-pg-terrain.py`, reading the cached
source scene and fetching the original exported texture files into ignored
`public/pg-plants/terrain/`. The eight layers contain 23 original 2048 x 2048
JPEG maps (Grass B has no mask); they are not resized or recompressed.
`layers.json` records source URLs, dimensions, tiling and material parameters.

| Layer | Tile size in metres |
|---|---:|
| Grass A | 20 |
| Grass B | 14 |
| Grass Soil A | 12 |
| Pebbles B | 20 |
| Cliff Mossy E | 25 |
| Tidal Pools B | 12.5 |
| Heather A | 10 |
| Grass Moss A | 2 |

Tile size is derived from the source 1000 m terrain tile and its exported UV
scale. Source diffuse remap/tint and normal strength are retained. Normal RG
stores tangent XY; positive tangent Z is reconstructed, rather than treating
the low B channel as a standard RGB normal. Unity mask G supplies AO. Mask
values use the authored remap scale/offset, with A supplying smoothness. The
exported JPEGs have no alpha, so that sampled A is 1 before remapping. Grass B
uses AO 1 and its authored constant smoothness. All source layers are nonmetallic.

The default three-layer blend uses Grass A, Grass B and Grass Soil A, with
smooth procedural patch weights on the small test field. This is a Lite PBR
adaptation using the original textures, not an import of the full 4 km terrain,
its splat layout or Toolkit terrain shader. No parallax/displacement was added;
the source scene's terrain height blending is disabled. Single-layer options
allow inspecting the other five original terrain sets without inventing a new
biome layout for this test.

Runtime layer changes preserve the shared HDR/aerial plugins and rebuild the
selected material. The selector is disabled briefly during rebuilding to avoid
overlapping updates. The historical A/B benchmark script explicitly opens
`?benchmark=1&ground=leafy`, preserving its original ground choice; previous
timings have not been remeasured with the new PG blend.

Validation: TypeScript and the focused page browser check pass. The browser
switches through all eight layers, the default blend and previous ground,
verifies A/B camera preservation and movement, and reports no missing resources
or GPU shader errors. Ground-only screenshots are
`artifacts/pg-plants/ground-blend.png` and `ground-leafy.png`.

## Terrain detail trial - 2026-11-15

Grass A now repeats over 4 m instead of its source-authored 20 m, both in the
individual layer and in the meadow blend. This raises its nominal linear texel
density from about 102 to 512 texels/metre without resizing the 2048-square maps.
All PG terrain maps use a shared 8x anisotropic sampler with linear minification,
magnification and mip filtering, improving grazing-angle detail. The other
layers retain their source tile sizes. The selector describes the effective
tile size and source override. Original files/manifest and the previous leafy
ground are unchanged. This is a visual tuning trial, not a new benchmark.

## Forest Ground 06 trial - 2026-11-15

The page now starts with Poly Haven's
[Forest Ground 06](https://polyhaven.com/a/forest_ground_06), by Charlotte Baglioni
(CC0), selected in Ground. Previous PG blend/individual layers and leafy grass
remain selectable. Installation pages and plant A/B presets are unchanged.

`npm run terrain:forest06` runs `scripts/prepare-forest-ground-06.py`, fetches the
2K PNG diffuse, OpenGL normal, ARM and displacement maps using the Poly Haven
API, verifies the supplied MD5 hashes, and prepares four 2048-square WebP maps
at quality 80. Raw downloads are cached under `artifacts/forest-ground-06-source`;
runtime maps and provenance/parameters are in ignored
`public/pg-plants/forest-ground-06/`. Encoded maps total approximately 3.64 MB.
No image resizing is performed. Scalar 16-bit height is normalized to 8-bit for
the browser. WebP quality 80 is also applied to data maps, consistent with this
visual trial's asset profile; it is not lossless normal/height compression.

The material uses a 2.1 m repeat matching the asset's approximate physical width,
8x anisotropic filtering, RGB OpenGL normal decoding, and the true ARM channels
(R AO, G roughness, B metallic; the soil is kept nonmetallic). Base color is sRGB;
the other maps are linear. Height drives the shared 24-step parallax march with
4 cm relief, a source-derived height range, 8-24 m distance fade and grazing-angle
fade. All maps use the displaced UV. Geometry and Havok collision remain the
same rolling test ground.

The material plugin uses the `pg-` ground namespace so ground switching retains
only shared HDR/aerial plugins rather than leaking height samplers or shader
functions into other terrain materials. The original grass benchmark explicitly
selects `ground=leafy`; it does not measure this new material.

Validation: TypeScript and the focused browser test pass. The test confirms that
color, normal, ARM and height textures all reach the GPU at 2048 x 2048, switches
through all 11 ground options, and exercises the A/B/movement controls without
resource or GPU shader errors. Ground screenshot:
`artifacts/pg-plants/ground-forest06.png`. No full build or new benchmark was run.

## Brown Mud Leaves 01 trial - 2026-11-15

[Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01), by Rob Tuytel
(CC0), is another ground choice and now the default selection for visual review.
Forest Ground 06, all PG terrain layers and the old leafy grass remain available.
The installation pages, grass A/B controls and historical benchmark ground are
unchanged.

Run `npm run terrain:brownleaves`. The existing preparation script now accepts
either supported Poly Haven asset, verifies the source 2K PNG checksums, and
exports color, OpenGL normal, ARM and displacement to 2048-square WebP quality
80. Brown Mud Leaves assets/manifest are in ignored
`public/pg-plants/brown-mud-leaves-01/`, with source files cached in
`artifacts/brown-mud-leaves-01-source/`. No texture resizing is performed.

The two Poly Haven materials share the same material factory and shading setup:
8x anisotropic filtering, original RGB OpenGL normals and ARM channels, 24-step
height-map parallax at 4 cm relief with an 8-24 m distance fade and grazing-angle
fade. Brown Mud Leaves repeats at its approximately 1.3 m scan width; Forest
Ground 06 retains 2.1 m. Each material's own manifest supplies its height range.
Ground switching drops the previous ground plugin while preserving shared
HDR/aerial effects, avoiding sampler/shader leakage between the two materials.

Validation: TypeScript and the focused browser check pass. All four Brown Mud
Leaves maps are verified at 2048 x 2048 on the GPU; the check switches through
all 12 ground options and exercises A/B and movement without resource/GPU errors.
Screenshot: `artifacts/pg-plants/ground-brownleaves.png`. No full build or new
performance benchmark was run.
