# Maple pack inspection

## Current status — parked, 2026-11-03

Maples are disabled on the installation page by `FIR_ONLY_FOREST=true`. All tree
visuals use firs; former maple positions are filled one-for-one by fir variants.
The maple GLB, textures and colliders are not loaded/created. The small dimension
JSON remains available to reproduce the gap layout for those replacements.

Keep the source/prepared assets and implementation for later reuse. Before
disabling them, maple near LODs were changed to follow the fir Trees-panel LOD
distance/band: defaults center at 8 m, transition from 5.5 to 10.5 m. CPU binning
and shader dithering share `src/maple-lod.ts`; the former 15–19 m transition is
obsolete. The maple reduced-geometry-to-impostor band remains 34–42 m, with
distance fade at 80–90 m. This closer near-LOD setup was verified but was not
included in the historical mixed/fir-only performance comparison.

The maple browser test explicitly enables the retained mixed path for coverage;
the normal application remains fir-only. See `FIR_TREES_NOTES.md` for the active
visual direction and `FOREST_BENCHMARK.md` for the trial results.

## Original inspection and integration

Inspected 2026-10-18: `public/glb/maple_trees_pack_lowpoly_game_ready_lods.glb`.
Source file is unchanged. The first pass was placed on `installations.html`;
it is now parked as described above.

The 59,554,788-byte GLB contains 12 maple variants: three saplings, three
small, three medium and three large trees. Each has LOD0, LOD1, LOD2 and
Billboard_LOD3 groups, with separate bark/leaf meshes at geometric LODs.
There is also a demonstration ground/checker mesh that must be excluded.
LOD groups are arranged apart in the source scene, with offsets of 20 units;
preparation must align all LODs to a shared trunk-base pivot. The source has
no glTF LOD extension; names and groups alone do not enable runtime LOD.

Recommended initial selection (approximate authored heights; triangle counts
include both bark and foliage):

| Variant | Height | LOD0 | LOD1 | LOD2 | Impostor |
| --- | ---: | ---: | ---: | ---: | ---: |
| Acer_large_3 | 18.4 m | 12,987 | 5,541 | 2,825 | 36 |
| Acer_medium_3 | 10.3 m | 4,750 | 2,201 | 1,052 | 36 |
| Acer_small_1 | 6.9 m | 2,805 | 944 | 407 | 36 |
| Acer_Sapling_2 | 3.3 m | 465 | 300 | 157 | 36 |

This provides four size classes without loading every shape. Mature selections
favor lower geometry counts; random yaw and modest scale variation can reduce
repetition. Preserve firs and mix maples into suitable forest/clearing areas.

The distant impostor is not a single rotating quad. Inspection of its geometry
finds 54 vertices / 36 triangles, eight vertical normal directions and a top
normal. Its 1024-square atlas contains the corresponding views. Use the
authored geometry with its atlas UVs; do not treat the full atlas as one sprite.
Check overlapping cards, oblique views and lighting during visual integration.
Triangle savings do not eliminate alpha overdraw.

Materials: one shared opaque bark material, one shared leaf-cluster material,
12 variant-specific impostor materials and a checker material. Leaves and
impostors are authored as BLEND. Prepare alpha-test materials with our existing
MSAA coverage/stability treatment, maintaining cutout shadows. Do not make leaf
cards opaque or retain conventional sorted alpha blending. Bark maps and leaf
maps are 2048-square; impostor color and normal maps are 1024-square. Small
constant metallic/roughness images can be replaced with material constants.
Extract only selected variants, their textures and shared bark/leaf materials.

Installed Lite's thin-instance LOD system supports a full/partner pair, not a
chain of four levels. The implemented three-level system instead bins trees
individually into separate chunked thin-instance draws. Shared material plugins
apply complementary fixed 4 x 4 Bayer coverage across the transition bands.
Distances use each tree's root and the player camera, including shadow passes:
LOD0 below 19 m, LOD2 from 15–42 m, impostor from 34–90 m. Transitions overlap
at 15–19 m and 34–42 m; distant impostors fade out over 80–90 m.

Impostor materials select the closest of eight authored side views, or the top
view for a high camera. Unselected views discard before texture shading. There
is no independent leaf flutter or wind deformation on impostors, nor distant
impostor shadow casting. Near/mid maples use the shared slow tree wind and
foliage coverage stability. Trunk collisions remain independent of visible LOD.

`npm run maples:assets` regenerates `public/trees/maples.glb` and `maples.json`.
Preparation extracts four variants, LOD0 / LOD2 / LOD3, and removes showroom
offsets and checker ground. Result: 20 meshes, six materials, ten textures,
18,078,232 bytes versus 59,554,788 bytes in the original. Shared bark maps are
reduced to 1024 square; near leaf textures retain their 2048-square resolution.
Impostors use albedo-only lit PBR, preserving time-of-day lighting and fog.

`src/maple-placement.ts` uses the actual current fir placements, deterministic
seed 5101826, forest weight >=140/255, low rock coverage and moderate slopes.
Maples avoid the yard plus a 3 m apron and expanded prop/path exclusions.
Minimum clearance from fir roots is `3.5 * firScale + 0.65 * mapleCrownRadius`;
maples also have crown-dependent spacing from each other. The first default
installation contains 28 maples: 3 large, 5 medium, 11 small and 9 saplings.
All have simple Havok trunk capsules. Firs retain their current placements.
Fir replanting (including settings changes) refreshes maple gaps automatically.
The existing Trees panel controls firs; maple settings are fixed for this pass.

`src/maples.ts` creates only populated 16 m chunk/variant groups and keeps all
LOD instance transforms identical. It skips rebucketing while the camera is
stationary and uploads instance buffers only when group membership changes.
Maples are excluded from the auxiliary mesh-blending pass. No full app build
was needed. TypeScript, maple/fir unit tests, and the targeted WebGPU browser
test pass. Browser checks cover 28/28 trunk ray hits, fir spacing, cutout
materials, all three LOD buckets and replanting after fir settings change.

Extracted sample impostor atlases are in ignored `artifacts/maple-inspection/`.
Browser previews: `artifacts/maples-lod0.png`, `maples-lod2.png`, `maples-lod3.png`.
