# Plant benchmark — 14 October 2026

The recent ground-cover optimizations reduced total GPU frame time by roughly
2% in these views. They did not produce a clear whole-scene FPS improvement.
This is a modest saving, not a large performance win. Three runs are insufficient
to establish statistical significance for a change this small, especially with
the observed GPU-time variation.

## Environment and method

- Windows; Core i7-11800H; 16 GB RAM.
- Chrome 154.0.8037.98, headless, WebGPU hardware rendering.
- Actual render device verified via GPUDevice.adapterInfo: Intel, gen-12lp.
- Canvas 1440 × 900, device pixel ratio 1. Vite development server, no build.
- Installation scene; noon; fixed cameras and fixed wind phase during samples.
- MSAA 4x, contact shadows, grading, SMAA, bloom, fixed-sample TAA unchanged.
- 150 browser animation frames per block after 2.5 seconds of warm-up; three
  rounds, reversing configuration order in the second round. Fresh browser
  contexts isolate storage. GPU timestamp queries use Lite's native frame and
  per-task profilers; asynchronous snapshots are deduplicated by frame index.
- Reported comparison values are the median of the three block medians.
- Yard camera: (-8, 1.65, -3), looking at (-8, 0.3, -19).
- Woodland clearing camera: (-18, 1.738, -5), looking at (-20, 0.388, -27).
  The runner calls this view `meadow`; screenshots show substantial fir/bush
  coverage, so it should not be interpreted as an isolated open-grass test.

The reconstructed baseline uses the original grass geometry and previous
edge-collapse LOD1, full PBR for distant plants, and no density thinning. Root
shading, slope shear, placement, environment and other plant systems are kept
the same. Browser request fixtures change only the benchmark contexts; the
application's normal assets/settings are not replaced.

## Repeated comparison

| Configuration | Yard GPU frame, ms | Clearing GPU frame, ms |
| --- | ---: | ---: |
| Previous geometry/materials; no thinning | 65.22 | 81.21 |
| New geometry/materials; no thinning | 64.90 | 85.37 |
| Full optimized system | 63.84 | 79.32 |

Baseline versus optimized: yard 2.11% lower GPU time; clearing 2.33% lower.
The geometry/material-only result is inconsistent across runs, so this
benchmark does not demonstrate a reliable isolated gain from that part.

Observed median browser frame intervals were approximately 69.5 ms in the yard
and 90.1 ms in the clearing for the optimized configuration: about 14.4 and
11.1 FPS. Baseline values were effectively the same. These are headless-browser
results on the selected integrated GPU, not a prediction for a discrete GPU
or the user's normal browser session. GPU milliseconds are not converted into
claimed gameplay FPS.

Run-to-run whole-GPU medians:

| Configuration/view | Round 1 | Round 2 | Round 3 |
| --- | ---: | ---: | ---: |
| Baseline yard | 65.02 | 65.22 | 77.91 |
| Optimized yard | 63.80 | 63.84 | 76.65 |
| Baseline clearing | 80.75 | 81.21 | 97.58 |
| Optimized clearing | 79.32 | 79.22 | 97.59 |

The third round slowed down for all configurations. GPU clocks, thermal state
and other system activity were not controlled; the cause was not measured.
The clearing's third-round difference was negligible. Treat the ~2% aggregate
as indicative rather than a guaranteed gain.

Ground-cover candidates remained 6,314. Thinning submitted 5,174 in the yard
and 5,071 in the clearing, reductions of 18.1% and 19.7%. These are CPU active
pool counts before per-instance GPU frustum/LOD culling, not visible tuft counts.

## Same-scene isolation check

Each view was also measured within one loaded scene, hiding plants and then
restoring their visibility. No materials/assets were changed between these
blocks. Other scene settings were held constant.

| Visibility | Yard GPU frame, ms | Clearing GPU frame, ms |
| --- | ---: | ---: |
| Optimized plants, before | 71.02 | 88.45 |
| Grass, clover and flowers hidden | 56.72 | 71.86 |
| Ground cover, firs and bushes hidden | 44.02 | 40.87 |
| Optimized plants, restored | 72.13 | 90.44 |

Returning to nearly the starting times supports a real vegetation contribution.
However, hiding foliage also exposes terrain/objects behind it and removes its
rendered shadows, so subtraction is a net scene effect rather than an exact
standalone GPU cost for one plant category. Physics, wind bookkeeping and
native culling infrastructure were retained.

Remaining work should target fir/bush screen coverage and the terrain/material
pass, not only ground-cover triangle counts. With vegetation hidden the scene
still takes 41–44 ms on this GPU; the outdoor scene pass alone takes 33–35 ms.
Terrain parallax is a candidate for further isolation/adaptive-detail tests, not
a proven exclusive cause. Ground cover continues to matter, but current changes
mainly reduce distant plants while nearby alpha-heavy detail remains intact.

## Reproduce and inspect

With Vite running at http://127.0.0.1:4173:

```powershell
node scripts/prepare-grass.mjs --benchmark-baseline --out=artifacts/plant-benchmark-baseline
node scripts/benchmark-plants.mjs
node scripts/benchmark-plants.mjs --paired
```

The baseline fixture is generated separately and never overwrites public assets.
The runner throws if its baseline request patches fail or GPU/browser validation
errors occur. It uses the existing grass thinning/LOD settings and preserves all
other rendering features. Test contexts do not alter the user's browser storage.

Raw per-frame samples, per-task medians, poses, draw counters, GPU information
and screenshots are saved in `artifacts/plant-benchmark/`. `results.json` contains
the repeated comparisons; `results-paired.json` contains same-scene visibility
checks; `results-isolation.json` contains the preliminary separate-context check.
`results-info.json` verifies the actual GPUDevice identity. Profiler task intervals
can overlap and do not cover every out-of-task command; do not sum task medians
as a replacement for whole-frame GPU measurements. Artifacts remain gitignored.
