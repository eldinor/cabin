# Forest optimization pass

Firs and lilacs now use conservative coverage-focused far geometry and simpler
distant PBR materials. Near geometry, placement and solid tree colliders remain
unchanged. Firs keep the stable authored LOD1 rather than the previously rejected
coarse LOD2. Final tree defaults remain 8 m LOD distance, 5 m band and 50 m draw
distance. An experimental 6 m / 4 m preset was tested and reverted; live-session
storage written by that experiment is restored once without resetting other
settings.

## Geometry and materials

`scripts/prepare-forest-lods.mjs` reads the retained prepared source GLBs and
creates separate `*-optimized.glb` files. It removes entire connected foliage
groups from far meshes, greedily favouring redundant interior coverage. Four
48 x 48 geometric silhouette masks must retain at least 98% coverage. Indexed
X/Y/Z bounds are protected. Near meshes and every bark mesh are unchanged.

Firs retain approximately 75% of their far foliage groups. The sampled geometric
silhouettes retain at least 99.6%. Large/medium fir foliage triangle counts drop
about 25%; small firs drop only about 7-9%, because the removed groups are smaller.
Lilacs retain 80-90% of groups, with roughly 9-19% fewer foliage triangles and
at least 98% silhouette coverage. These are geometric measurements, not
alpha-visible coverage or measured overdraw savings. Reports are saved as
`public/trees/canopy-optimization.json` and `public/bushes/canopy-optimization.json`.

Distant bark and foliage use the shared albedo-only-detail PBR factory: no normal
or ORM maps, fixed roughness/metalness and no specular-AA derivative work. Native
lighting, environment response, fog, ACES, wind and received shadows remain.
The native white ORM fallback and core PBR lighting still execute. Nearby maps
remain loaded; this is not a download/memory reduction. Bark stays opaque.
Fir alpha-to-coverage remains enabled for both LODs with matching bark/foliage
LOD bounds. Coverage cloning now respects an explicit specular-AA choice.

## Stable bush thinning and empty batches

Bushes are ranked once per chunk/variant by the same spatial hash as ground
cover. Bark and foliage receive identical transform order and active counts.
Defaults keep full density until 6 m from the nearest chunk edge and taper to
60% at 18 m. At least one bush per populated variant pool is retained. The Bushes
panel exposes start/end distance and the far density fraction (1 disables
thinning). Older saves merge with these defaults. Runtime count changes retain
GPU allocations; distance-only UI changes do not replant.

Whole fir trees are not distance-thinned, avoiding tree silhouette disappearance
and invisible solid trunks. Empty fir variant batches are hidden. Actual trunk
colliders and tree counts remain unchanged. LOD/draw-distance edits no longer
recreate colliders. Bushes remain non-collidable and excluded from the yard.

## Benchmark findings — 14 October 2026

Benchmarks used the same Intel gen-12lp render device, 1440 x 900 canvas, noon,
fixed camera/wind phase and native GPU timestamp measurement as PLANT_BENCHMARK.md.
Grass and terrain were held unchanged. Browser fixtures restore original forest
assets/materials and disable bush thinning for the baseline. Baseline fixture
matching is checked explicitly. No production build was run.

The initial three-round comparison, with 150 frames per block, gave these
medians of block medians (whole GPU frame time):

| View | Original forest | Optimized forest |
| --- | ---: | ---: |
| Yard | 73.92 ms | 71.51 ms |
| Woodland clearing | 90.14 ms | 91.51 ms |

The yard improved modestly, while the clearing regressed slightly. Subsequent
90-frame comparisons did not confirm a consistent gain. At the restored 8 m / 5 m
LOD settings, the two follow-up rounds measured:

| View/configuration | Round 1 | Round 2 |
| --- | ---: | ---: |
| Original yard | 68.28 ms | 73.80 ms |
| Optimized yard | 70.03 ms | 73.19 ms |
| Original clearing | 86.40 ms | 91.02 ms |
| Optimized clearing | 91.32 ms | 93.16 ms |

A material-only comparison with original canopy geometry and no bush thinning
was essentially unchanged (yard about 68-69 ms; clearing about 85 ms). Moving the
fir threshold to 6 m / 4 m did not establish an improvement and was reverted.
Temperature, GPU clocks and other system activity were not controlled. Removing
foliage can also change which underlying surfaces are shaded; that mechanism
was not isolated. Do not claim a validated forest FPS gain from this pass.
The canopy changes demonstrably reduce geometry/coverage and retain the measured
outline, but the whole-scene benchmark includes slower optimized clearing runs.

Both views retain 52 submitted firs. Bush submission changes from 25 to 23 in
the yard and 20 in the clearing. These counts precede per-instance GPU culling.
Future work should isolate nearest-canopy alpha cost and the underlying terrain
material, instead of assuming that fewer distant cards guarantee lower frame time.

Raw measurements and screenshots remain in `artifacts/plant-benchmark/`:
`results-forest-initial.json`, `results-forest-lod8.json`,
`results-forest-materials.json`, and `results-forest.json` (the rejected 6 m trial).
To regenerate assets and repeat the final configuration:

```powershell
npm run forest:assets
node scripts/benchmark-plants.mjs --forest
```

Validation: TypeScript; six forest/placement tests including actual indexed
geometry/bounds and unchanged near meshes; browser coverage stability, far
texture/specular flags, opaque bark, matching fir LODs, resize and model gizmos.
Ground-cover and wind browser checks also passed during the pass. No shaders or
assets were changed while benchmark sampling was running.
