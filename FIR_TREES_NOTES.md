# Fir forest

## Current visual direction — 2026-11-03

Use firs for all installation-page tree visuals. `FIR_ONLY_FOREST=true` in
`src/installations.ts` disables maple rendering/loading and enables the existing
one-for-one replacements through `src/fir-replacements.ts` and `src/trees.ts`.
The main world is unchanged.

- With fresh/default settings, the island contains 47 firs: 42 original firs and
  5 replacements at the former maple roots. Counts vary with saved tree settings
  and model/terrain exclusions.
- Replacements preserve root positions, heading and approximate former heights.
  Their scale can exceed the original fir placement range to retain those heights.
  Large/medium/young fir silhouettes provide variety within a single species.
- All replacements share the fir thin-instance batches, near/far geometry,
  authored distant impostors, wind and solid trunk capsules. Additional 16 m
  chunks are created when a root lies beyond the original placement grid.
- Other plant placement uses the original root exclusion scales so replacing
  the trees does not unnecessarily move surrounding bushes.
- Trees panel visibility, LOD and draw-distance settings apply to the fir forest.
  Defaults remain an 8 m near-LOD switch, 5 m threshold band, and 50 m chunk
  draw distance. Replanting and stance-independent trunk collisions are retained.
- No maple GLB or maple textures are loaded. Only the small maple dimension JSON
  is retained at runtime to reproduce the previous gap-placement layout.

This is the chosen visual direction, not a claim of a large overall FPS gain.
The hardware trial found almost no yard GPU-time change, modest woodland gains,
and a larger edge-view improvement; whole-frame draw calls increased slightly.
See `FOREST_BENCHMARK.md` for measurements and limitations.

Maple assets, placement logic and the closer near-LOD tuning are preserved for
future reuse; see `MAPLES_NOTES.md`. Do not re-enable them in the installation
page without an explicit request.

## Original fir integration

The installation test page uses all nine fir silhouettes from
`realistic_fir_trees_pack_lods_gameready.glb`: three large (8–9.3 m), three
medium (4.2–6.6 m), and three small (1.3–1.5 m). The main world is unchanged.

Placement covers an 80 × 80 m region around the yard, divided into 16 m chunks.
Forest weight controls candidate acceptance. Seeded position, yaw, scale and
size mix provide variety. Minimum spacing prevents tightly overlapping trunks.
The marked yard stays open, and buildings, the approach and rocks exclude trees.
Built-in model edits refresh tree placement and colliders around their new bounds.

The prepared GLB contains authored LOD0 and LOD1, with separate bark/foliage meshes
and shared textures. All levels are baked into metre space and centred on their
trunk base rather than their display offsets. Runtime geometry is shared across
chunks. Each bark/foliage component has its own native Lite thin-instance LOD pair.
The default switch is 8 m with a 5 m per-instance threshold band; this spreads
the switching distances and is not a crossfade. Chunks hide past 50 m from their
padded edge, with 4 m hysteresis. LOD2 remains in the original source; authored
billboard LOD3 is now used for distant trees as described below. Slow wind bending has no flutter and fades
from 25 to 70 m, with gentler whole-crown motion on distant impostors; see WIND_NOTES.md.

Near geometry also has local branch flex shared by bark and needles, including
lower branches. Distant atlas impostors retain broad crown motion only; their
individual baked branches are not independently articulated.

Bark renders explicitly opaque and two-sided at both geometry LODs. Runtime
`src/fir-bark-material.ts` sets alpha and base-factor alpha to 1, disables alpha
blending, cutout and alpha-to-coverage, and disables back-face culling so reverse
faces at trunk/branch junctions remain visible. The existing prepared material is
updated before registration, preserving its wind, textures and LOD bindings.
This is applied only to bark; needles and far-tree impostors keep their masks.
The browser check includes an actual visible-bark pixel comparison, not only
material flags. These settings do not repair genuinely missing/cut-open geometry.

Needles use double-sided alpha cutout
at 0.45. Prepared assets contain only the six shared bark/branch texture maps and
the selected geometry, reducing the GLB from 17.2 MB to about 11.2 MB.

Every placed tree has a static Havok capsule for its trunk. Radii are estimated
from authored lower-trunk vertices and scaled with the tree. Foliage is not solid.
Colliders do not change with visual LOD; toggling trees off removes their bodies.
Tree bases sink 5 cm into terrain and remain upright rather than tilting to slopes.

The top-bar Trees panel tunes visibility, trees per 100 m², minimum spacing,
minimum/maximum scale, large/medium/small mix weights, seed, LOD switch and
transition band, and draw distance. It reports tree and collider counts and
supports Reset, Save, Copy JSON and Export JSON. Saves use
`installation-fir-settings`; JSON uses `{version:1, trees:{...}}`.
The supplied preset uses density 0.05 (5 trees/100 m²), spacing 3.5 m, scale
0.85–1.15, large/medium/small weights 30/50/50, LOD band 5 m and seed 84219.
The browser preset marker migrates older settings once; subsequent saved tuning
is retained. Size weights are normalized relative values, not percentages.

Run `npm run trees:assets` to regenerate `public/trees/firs-lod0-lod1.glb` and
`public/trees/firs.json`. Original attribution remains in the GLB metadata:
LOLIPOP, Realistic fir trees pack (LODS, gameready), CC BY 4.0.

## Foliage stability pass

The test page scene colour now uses 4x MSAA, resolving colour into the existing
single-sample post-processing target. Lite depth resolve supplies contact shadows
with single-sample depth. The engine swapchain stays single-sample so model
gizmos retain their working overlay path. TAA and SMAA remain enabled.

Fir foliage uses alpha-to-coverage with a derivative-smoothed 0.45 edge and only
zero-coverage fragments discarded. It stays depth-writing, without alpha blending.
Its separate shadow material retains the original 0.45 cutout and shared wind
state, avoiding solid rectangular card shadows. Other vegetation materials are
unchanged. Mipmaps, anisotropic filtering and specular AA remain active.

Bark and foliage, in both LODs, share the same local bounds so their native LOD
choices stay synchronized. Authored LOD1 preserves branch density better than
LOD2; the existing distributed threshold band softens mass switching without
screen-space dithering or extra crossfade draws. These remain the two near mesh LODs.
The change costs approximately twice the far-tree triangles for large/medium
firs, plus multisample colour/depth bandwidth. Future quality settings can offer
LOD2 and single-sample rendering as a performance preset.

Material response remains PBR and follows the scene lights/environment; no
daylight colour or baked sun shading is introduced. This supports a future
time-of-day lighting controller. Next visual pass: coordinated sky, sun, ambient
light and fog with time-of-day parameters.

## Distant authored impostors (2026-10-18)

The installation now adds a third visible stage using the pack's authored
LOD3 impostors: 20 triangles per variant, four fixed side views and a top view.
`npm run firs:impostors` extracts all nine into `public/trees/fir-impostors.glb`
(1,905,852 bytes), with their original 512-square albedo atlases. The script
transfers the same trunk-base pivot used by the near meshes across the source
showroom offsets. Small authored card extensions below the root (up to 1.9 cm)
remain so impostors sit naturally in the terrain. Source GLB is unchanged.

The near LOD0/optimized LOD1 pair, placement, seed, density and static trunk
capsules are preserved. Each variant's far band starts at
`max(24, authoredHeight * 4.3, nativeLodDistance + nativeLodBand + 8)` metres
from its root and spans 8 m. Thus small firs switch at 24–32 m, while the
largest firs retain mesh silhouettes until about 40–48 m. Initial earlier
large-tree switching was visually too conspicuous and was moved farther away.

Near/mid meshes and impostors use complementary fixed 4 x 4 coverage masks
within the far band. This is separate from Lite's native near-pair distributed
switch. No animated noise or independent distant flutter is introduced.
`src/fir-impostor-material.ts` selects the nearest authored side/top view and
discards the other atlas views before texture shading. Impostors use lit,
albedo-only opaque/cutout PBR with the existing MSAA coverage treatment. They
follow time-of-day lighting/fog, with no normal/ORM maps or specular AA. Wind now
adds gentle whole-crown bending while keeping atlas UVs and view selection stable.
The limited four-view atlas can show a silhouette change when orbiting a tree;
it is reserved for distance. They do not cast shadows or enter mesh blending.

CPU bins are updated only when the camera moves or tree settings/placement
change. Instance matrices upload only when membership changes, or on replant
(including scale edits). Mesh instances beyond their far band are removed from
both near draws, including their near shadow casters. Nine shared impostor draws
replace them. Existing chunk draw-distance culling and hysteresis are retained;
the impostors do not extend tree visibility farther. Tree colliders do not
change during LOD switching. `FIR_IMPOSTORS_ENABLED` is a single benchmark flag.

## Same-scene GPU comparison

`node scripts/benchmark-fir-impostors.mjs` compares that flag on/off, preserving
the exact same 52 fir placements, 52 colliders, maples, props, lighting and
postprocesses. Wind disabled; fixed cameras; 1440 x 900; Intel gen-12lp.
Two rounds reverse the mode order, with 90 frames sampled per view/mode/round
(59–71 distinct GPU timestamp samples per run). Values below average the two
run medians. They are GPU times, not a claim about general FPS.

| View | Mesh baseline | Impostors | Change |
| --- | ---: | ---: | ---: |
| Yard | 71.87 ms | 72.44 ms | +0.8%; effectively unchanged |
| Woodland | 75.62 ms | 68.44 ms | -9.5% |

The woodland beauty task dropped from 62.78 to 55.28 ms. At the fixed views,
26 (yard) and 38 (woodland) firs use impostors, including transition trees.
This comparison includes reduced distant shadow-caster work, not just triangle
replacement. The earlier, visually rejected switch had larger gains; those
numbers are not reported as the final result. Raw timing samples and comparison
screenshots: `artifacts/fir-impostor-benchmark/results.json` and adjacent PNGs.

Validation: TypeScript; fir/maple placement and authored geometry tests;
existing foliage stability / MSAA / resize / gizmo browser checks; and a focused
WebGPU test for near/far restoration, cutout materials, absence of distant wind,
unchanged trunk collision, live scale matrix uploads and visibility disabling.
No app source edits occurred while benchmark sampling was running.
