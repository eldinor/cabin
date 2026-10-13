# Grass first pass

The installation page uses a 32 × 32 m trial region around the cabin, partitioned
into 8 × 8 m chunks. Grass is visual foliage, without character collision or
model-editor selection. The main world remains unchanged.

Dandelions from `undergrowth_pack_lowpoly_game-ready.glb` are added as a sparse
flower layer. All five authored variants are used, about 23–24 cm high before
instance scaling. Meadow grass and grassy clearing edges receive flowers;
solid forest and rocky pixels are suppressed. Independent deterministic flower
selection preserves all grass placements. The cabin, approach and stone
exclusions apply to both layers.

The Grass panel has separate Flower density and Flower scale controls. Default
density is 0.15 candidates/m² before meadow/clearing-edge and patch weights;
setting it to zero removes flowers. The master visibility checkbox controls
both layers. Existing saved grass settings inherit these flower defaults.

Flowers share the 8 m chunks, 12 m LOD switch, transition band and draw-distance
controls. Their double-sided material uses alpha cutout. The LOD compiler locks
complete triangles touching the flower-head atlas region, including connecting
stems, and simplifies the remaining leaves. Full/simplified triangle counts are
38/27, 38/23, 66/39, 36/21 and 38/23. Yellow flower heads and plant height remain
intact. Lactuca, plantain, demo ground and human reference are not rendered.
Run `npm run flowers:assets` to regenerate `public/grass/dandelion-lods.glb` and
`dandelion-lods.json`. Original LOLIPOP / CC BY 4.0 attribution is retained.

Shrub ground cover has been removed from the scene and tuning panel. Its
source and prepared assets are retained on disk, but are not loaded. Only the
four original grass types are used. Old shrub settings are ignored on restore.

The top-bar Grass button opens live tuning for visibility, meadow density
(candidate tufts per square metre before biome and patch weighting), relative
forest density, minimum/maximum scale, fresh/aged/dry/tall mix weights, position
variation, patchiness, colour variation, seed, LOD distance, transition band
and draw distance. Chunk dimensions and the test coverage area remain fixed.
The panel includes Reset, Save settings, Copy JSON and Export JSON, with a live
tuft count. Settings are restored from `installation-vegetation-settings` in
browser storage. The export uses `{version:1, grass:{...}}`, leaving room for a
separate tree settings section later.

Placement uses a stable candidate pool of 20 tufts/m². Density changes select
more or fewer of these candidates, retaining existing tuft positions for the
same seed and other settings. All sixteen chunks are kept even at zero density,
so disabled grass can be re-enabled without rebuilding the LOD mesh hierarchy.

Four source tufts are prepared: fresh, aged, dry and low tall grass. Their
authored metre scale is preserved after baking the GLB hierarchy and centring
each bottom pivot. Demo ground and the human reference are excluded from the
renderable output. Atlas color, normal and ORM maps remain shared.

Both materials use double-sided alpha cutout (0.45), not alpha blending. Each
variant is rendered through thin instances, sharing geometry across chunks.
Transforms, colour variation and placement are deterministic. Meadow density
is high relative to sparse forest tufts; rocky pixels receive very little grass.
Jitter, rotation, scale and patch variation reduce a regular grid appearance.

Each chunk/variant has a Lite `setThinInstanceLodPartner` pair. LOD0 switches to
LOD1 at 12 m, with a 3 m per-instance threshold band. This spreads the switches
across distances; it is not a visual crossfade. LOD1 uses conservative short-edge
collapses that retain the source height and silhouette extremes and reject face
flips. The original tall-high/tall-low meshes are not used as LOD pairs.

Triangle counts per tuft:

| Type | LOD0 | LOD1 |
| --- | ---: | ---: |
| Fresh | 31 | 18 |
| Aged | 32 | 19 |
| Dry | 21 | 13 |
| Tall | 28 | 17 |

Lite provides per-instance GPU frustum culling and distance LOD selection.
Whole chunks hide beyond 35 m from their nearest horizontal edge, with 2 m
hysteresis. Ground texturing carries the view beyond the grass trial region.
There is no wind animation or distance alpha fade in this pass.

Cabin, entrance corridor and rock footprints exclude grass. Exclusions refresh
after editing the built-in cabin or rocks. The entrance exclusion follows the
closed door's orientation; its conservative bounding rectangle also clears
corners when the cabin rotates.

Run `npm run grass:assets` to regenerate `public/grass/grass-lods.glb` and
`public/grass/lods.json`. The original GLB and attribution remain intact.
Prepared binary data still includes some unused original buffer contents;
rendering excludes them, but file-size compaction can be added later.

Source: Grass pack (lowpoly, game-ready), LOLIPOP, CC BY 4.0, as recorded in the
GLB asset metadata. This pack has a stylized texture treatment; the small test
pass is intended to assess its appearance against the realistic terrain.
