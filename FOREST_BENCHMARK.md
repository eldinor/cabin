# Fir-only forest trial

This report records the completed fir-only trial. The selected visual direction
is now fir-only (`FIR_ONLY_FOREST=true`, 2026-11-03). Maples were briefly restored
and their near-LOD transition shortened to match fir defaults (5.5–10.5 m), then
disabled again at the user's request. That closer maple setup is preserved for
future use; see `MAPLES_NOTES.md` and `FIR_TREES_NOTES.md`.

The measurements below predate that near-LOD change and describe the original
mixed renderer versus the fir-only trial. They are historical results, not a
benchmark of the newly adjusted mixed forest. The switch is retained for future
comparisons; re-running the script measures the current maple LOD implementation.

## Change

- Same 47 trees with fresh/default settings: 42 original firs + 5 replacements.
- Replacements preserve each maple's root, heading and approximate full height.
  Existing large/medium/young fir variants supply the geometry, scaled to fit.
- Replacement roots reuse existing fir thin-instance batches, LODs, impostors,
  wind and trunk collisions. Extra chunks are created if a root falls beyond the
  original fixed fir grid. Templates remain available for later live replanting.
- Other plant placements are identical: bush exclusions use the original root
  scales, avoiding accidental changes from the replacement mesh scales.
- Only the small maple dimension JSON remains, to reproduce the old gap layout.
  The 18,078,232-byte maple GLB is neither requested nor instantiated in fir-only.
- Current fir LOD/draw-distance settings apply to replacements too. The benchmark
  therefore measures this complete practical replacement, including that policy
  difference from the old maple renderer; it does not isolate geometry species
  under identical LOD distances or identical screen coverage.

## Measurements

Chrome 156.0.8078.74, NVIDIA Ampere adapter, 1440 ? 900 canvas, noon defaults,
wind disabled, fixed 60 Hz simulation. Three camera views, both stationary and a
repeatable 2 m walk/turn path. Each path is warmed before sampling 120 frames.
Two rounds in reversed mode order: mixed/fir-only, then fir-only/mixed. Separate
fresh browser contexts prevent user storage edits from changing the comparison.
Tree/root/count and other plant fingerprints are checked across all four loads.

GPU values below are the average of the two per-run medians, in milliseconds.
A negative change means less GPU work. Draw counts are the engine's reported
whole-frame counts, including passes/shadows, rather than just visible trees.

| View | Motion | Mixed GPU ms | Fir-only GPU ms | Change | Draw calls |
| --- | --- | ---: | ---: | ---: | ---: |
| yard | still | 4.80 | 4.79 | -0.2% | 1916 ? 1949 |
| yard | walk-turn | 6.85 | 6.87 | 0.4% | 3290 ? 3391 |
| woodland | still | 5.96 | 5.74 | -3.6% | 1804 ? 1841 |
| woodland | walk-turn | 7.55 | 7.48 | -0.9% | 3188 ? 3293 |
| edge | still | 5.82 | 5.22 | -10.4% | 1616 ? 1649 |
| edge | walk-turn | 7.08 | 6.03 | -14.7% | 2994 ? 3095 |

The cabin/yard result is effectively unchanged. Woodland improves slightly;
the static edge improvement repeats at roughly 10% in both rounds. Moving-edge
improvement varies from 6.9% to 21.4%, so its average is less reliable than the
static result. Most RAF medians remain near 13.9?14.0 ms: lower GPU time here does
not establish a general FPS increase. One mixed moving-edge run had a 20.8 ms
RAF median, while the repeat was 13.9 ms.

Draw calls rise by about 2?3%, despite using one species. The shared fir batches
and different fir LOD/shadow geometry do not guarantee fewer draws than the five
former maples. The clear asset saving is an 18.1 MB GLB request and its resident
resources; GPU texture memory was not directly measured, and this is not a
claim of an 18.1 MB VRAM reduction.

Raw GPU/task/RAF samples, placements, counts and settings:
[results.json](artifacts/tree-mix-benchmark/results.json).
Before/after images are saved in the same folder for yard, woodland and edge.

Reproduce with the dev server on port 4173:

```powershell
node scripts/benchmark-tree-mix.mjs
```

The script changes the switch only in intercepted benchmark responses. The app's
normal fir-only source remains unchanged. It requires hardware GPU timestamps.
