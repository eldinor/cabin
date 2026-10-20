# Bush models pack inspection

Inspected 2026-10-18: `public/glb/bush_models_pack_gameready_lods.glb`.
Source size 8,048,292 bytes. Source unchanged. The selected four variants are
now placed on the installation page alongside the existing lilacs.

Fifteen variants, each with authored LOD0, LOD1, LOD2 and Billboard groups.
Five large bushes are 1.42–1.68 m high; five medium 0.92–1.15 m; five small
0.54–0.64 m. Heights include the complete imported hierarchy transforms.
Large/medium LODs have separate bark and branch/leaf meshes; small LODs have
only the branch/leaf mesh. There is a checker ground and human reference to
exclude. LOD groups are displayed 3 m apart (billboards 9 m from LOD0), with
further per-variant offsets. Rebase every level to a matching plant root.

| Group | Variants | LOD0 triangles | LOD2 triangles | Billboard triangles |
| --- | ---: | ---: | ---: | ---: |
| Big | 5 | 1,806–2,220 | 297–411 | 16 |
| Medium | 5 | 222–836 | 81–195 | 16 |
| Small | 5 | 150–264 | 42–66 | 16 |

Initial suggested subset:

| Name | Height | LOD0 | LOD1 | LOD2 |
| --- | ---: | ---: | ---: | ---: |
| Bush_big_005 | 1.62 m | 1,806 | 815 | 297 |
| Bush_medium_002 | 1.15 m | 354 | 192 | 90 |
| Bush_medium_004 | 0.92 m | 420 | 227 | 99 |
| Bush_small_004 | 0.54 m | 150 | 86 | 45 |

A small subset provides low ground bushes, upright undergrowth and larger cover.
These are green broadleaf bushes, complementing the current taller lilacs.
Suggested use: small irregular forest groups and clearing edges, outside the
yard, approaches and building footprints. Preserve current lilacs for this pass
unless explicitly asked to replace them. Bushes remain noncollidable.

All detailed variants share one bark material and one branch/leaf material;
each impostor has its own material. Bark is authored OPAQUE; leaves and
billboards BLEND. Prepare stable alpha cutout / MSAA coverage instead of sorted
alpha blending. Bark albedo is 128 x 1024; branch/leaf albedo 1024 square. Big
impostor atlases are 512 square; medium/small 256 square. Keep selected textures
and shared materials only; discard checker/human textures and unused variants.

The 16-triangle impostor has 24 vertices: three side directions spaced at
120 degrees and a top view, with four triangles per view. It is a fixed
multi-view mesh, not a single camera-facing quad. The nearest-view shader must
use THREE side directions; the fir four-view and maple eight-view selection
cannot be copied unchanged. Preserve authored UVs and use albedo-only lit PBR
for distance so day/night/fog continue to work. No far flutter or shadow caster.

Performance starting point: chunked thin instances, near authored mesh -> LOD2,
stable shared wind response, density thinning and a short draw distance. Consider
the impostors mainly for large bushes visible farther away. Small-bush LOD2
already costs only 42–66 triangles, so extra impostor draws/materials may cost
more than they save when the bush is about to be culled. Benchmark before
introducing a third visible stage for every size.

## First implementation

`npm run bushes:green` prepares `public/bushes/green-bushes.glb` and the matching
dimension/triangle descriptor JSON. The selected asset is 2,743,960 bytes,
18 meshes, six materials and ten textures. LOD0, LOD2 and each 16-triangle
authored impostor are retained. All source showroom translations are removed
and levels share the same plant-root frame. Small bushes have no bark mesh.

`src/green-bush-placement.ts` uses seed 61129, forest weight >=0.3, rock weight
<=0.2, moderate slopes, irregular spatial patches and seeded yaw/scale. Plants
avoid the marked yard, prop/path footprints, tree trunks and existing lilacs.
The default installation adds 42 green bushes covering all four variants. Fir,
maple and lilac placement changes refresh their exclusions automatically.
The green bushes have no Havok bodies or foliage collision.

`src/green-bushes.ts` uses shared geometry/materials, populated 16 m chunks for
near/mid geometry and just FOUR global distant draws (one per variant). Matrices
upload only when membership changes or plants are replanted; a stationary
camera skips reclassification. It retains templates off-scene for live edits.
Default density 3 yields 42 bushes; density 6 yielded 87 in the browser check,
without increasing the four distant draws. More instances can use the same
impostor assets/batching rather than requiring more billboard materials.

Defaults: near -> simplified mesh transition 5–7 m, simplified -> impostor
20–26 m, then a 37–42 m draw fade. Near switch/band and draw distance follow UI
settings; the far band moves outward if necessary to stay beyond the near LOD.
Stable seeded density thinning goes from 12–34 m, retaining 60% at distance.
`src/green-bush-lod.ts` supplies complementary fixed coverage masks, albedo-only
distant PBR and nearest-view selection for the THREE side normals (offset PI)
or top view. No animated dithering, far wind, far normal/ORM maps or far shadows.
Near/mid plants use the shared slow bush wind and MSAA foliage stability.
Only near meshes cast shadows; all new foliage is excluded from mesh blending.

Bushes panel now has a Plant type selector: Lilacs / Green bushes. Each species
has independent visibility, density, scale, spacing, LOD/draw distance, thinning
and seed settings, plus Reset/Save/Copy JSON/Export. Green settings use
`installation-green-bush-settings`; existing lilac storage/settings are retained.
The panel fits the tested 1440 x 900 viewport without scrolling.

Validation: TypeScript; selected-asset geometry, root alignment, normals/UV
presence, cutout materials, deterministic placement, exclusions and density
tests. A targeted WebGPU test covers all three LOD buckets, four far draws,
no distant wind/normal maps, live higher density, independent lilac state,
green settings save/visibility and panel fit; no GPU errors. Near/far previews
were visually inspected. No performance percentage is claimed for this pass.

Inspection report and extracted original atlas previews are in ignored
`artifacts/bush-pack-inspection/`. Browser previews: `artifacts/green-bushes-lod0.png`,
`green-bushes-lod2.png`, `green-bushes-lod3.png`, `green-bushes-panel.png`.
