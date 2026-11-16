# Playground vs installation grass - 2026-11-14

The isolated A/B comparison finds a modest GPU advantage for the Playground
mix at similar rendered coverage, rather than a large advantage. Its larger
clusters produce the target coverage with roughly 14 times fewer instances.
Our default density is much cheaper, but covers substantially less of the view.

## Conditions

- `/pg-plants.html?benchmark=1`, Vite development server, Chrome headless with
  hardware WebGPU on NVIDIA Ampere. The adapter did not expose its exact model.
- 1440 x 900 canvas, same live scene and both asset sets resident throughout.
- Two fixed first-person poses, identical across every run (recorded in JSON).
  Noon, calm/frozen wind, same terrain, sky, HDR display, MSAA/SMAA/TAA, contact
  shadows and bloom. No trees, bushes, props, water, clover or flowers.
- Shared 36 m chunk draw distance, full density to 8 m and thinning toward 35%
  by 30 m. These shared test distances differ from installation defaults.
- PG retains its original full geometry/KTX2 materials adapted to Lite PBR.
  Ours uses the 1K page's packed grass GLB (original image dimensions), packed
  near normal/roughness/AO shader, slope/root shading, color variation and native
  albedo-only geometry LOD1 at 7 m with a 2 m transition band.
- Uniform eligible field with deterministic jitter/yaw/scale and slope shear.
  This compares plant rendering/coverage, not installation biome placement cost.
- Three rounds, four profiles per view, order reversed in round two. Each block
  warms for 1.2 s after switching, then collects 120 animation frames. 24 blocks
  yielded 2,158 GPU timestamp samples. Loading, shader compilation, coverage
  probing and replanting are excluded from measured blocks.

## Coverage calibration

Temporarily replace plant RGB output with white while retaining its alpha,
geometry and native LOD. Hide nonplant meshes, disable bloom/contact shadows,
and use current-frame TAA. Since HDR display grading remains active, classify
silhouettes at the midpoint between the measured clear and white output levels.
An empty field is checked to have zero coverage. The coverage material is
removed completely before performance sampling.

The sampled region is x=240..1199, y=430..779, every second pixel, in each fixed
1440 x 900 view. Binary search density, increasing our scale only when density
64 alone cannot reach the target. Coverage is a silhouette occupancy measure;
matching it does not imply identical blade height, color, lighting or quality.

| Profile | Nominal density/m² | Scale | Meadow coverage | Close coverage | Mean |
|---|---:|---:|---:|---:|---:|
| PG meadow mix | 4 | 1.30 | 98.77% | 92.49% | 95.63% |
| Our default density | 24 | 1.00 | 70.40% | 43.95% | 57.18% |
| Our coverage match | 56 | 1.25 | 99.60% | 91.53% | 95.57% |

The matched profiles differ by less than one percentage point in each view.
The larger 64/m² cap is confined to this comparison page; the installation's
32/m² maximum and saved tuning are unchanged.

## GPU results

Values are medians of the three per-block medians, summing timed GPU tasks.
Lower is better. They are not whole-game FPS or CPU timings.

| Profile | Meadow GPU ms | Close GPU ms |
|---|---:|---:|
| Empty terrain/sky baseline | 1.37 | 1.63 |
| PG meadow mix | 19.22 | 22.52 |
| Our default density | 8.56 | 9.92 |
| Our coverage match | 20.27 | 23.24 |

At matched coverage, PG costs about 5.2% less GPU time in the meadow view and
3.1% less in the close view. Per-round median ranges:

| Profile | Meadow ms range | Close ms range |
|---|---:|---:|
| PG | 18.86-19.77 | 22.47-23.14 |
| Our coverage match | 20.11-20.64 | 23.08-23.68 |

The close-view ranges slightly overlap, so the small advantage should be
rechecked on other hardware. The main scene pass gives a similar direction:
PG 17.25/20.01 ms versus matched ours 18.18/20.71 ms.

Submitted clusters before GPU/frustum/native-LOD culling are 9,542/10,434 for PG
and 130,657/142,509 for matched ours. LOD0 triangle budgets are approximately
6.97/7.62 million for PG versus 3.99/4.35 million for ours, before our LOD1
reductions. These are upper budgets, not measured rasterized triangles.
Engine draw-call counters include submitted indirect/zero-instance work and
should not be read as counts of visible plant batches.

## Interpretation and use

The Playground's denser impression comes largely from its broader/taller,
multi-blade clusters. Increasing our small tuft count alone to get similar
coverage needs many more roots/instances. That does not prove KTX2 alone is
responsible: this A/B also changes mesh shape, material/shader and LOD strategy.
The installation-vs-test-page FPS difference additionally includes other scene
systems, which this grass-only test intentionally excludes.

Open `/pg-plants.html`, choose A or B in Compare, and press **Match coverage**
for the measured density/scale, common distance settings and calm wind. The
switch retains camera/view and each set's density/scale. Reset view returns to
the meadow pose; walk/crouch to inspect close coverage. This test does not
replace installation grass or change its defaults.

Reproduce with `node scripts/benchmark-pg-grass.mjs` while Vite is running.
Since the 2026-11-15 terrain texture update, the script explicitly selects
`ground=leafy` to retain the ground used for these measurements. The normal
test page now defaults to the new PG meadow blend; these figures do not measure
that new ground material.
Raw samples, adapter/canvas/poses, calibration masks and normal screenshots are
in `artifacts/pg-grass-benchmark/results.json` and the surrounding directory.
`CABIN_BENCH_FRAMES` and `CABIN_BENCH_ROUNDS` optionally control run length.

TypeScript and the focused page browser check pass. The check exercises A/B,
camera preservation, inactive-set hiding and the matched preset. No full build
was needed.
