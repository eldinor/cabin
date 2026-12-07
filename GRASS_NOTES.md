# Grass first pass

## Material comparisons (October 30, 2026)

Tested the three candidates individually against the original material. See
[GRASS_OPTIMIZATION_COMPARISON.md](GRASS_OPTIMIZATION_COMPARISON.md) for timings,
quality checks and regeneration instructions. Compact distant shadows and
removing distant specular gave no consistent speedup and remain disabled.
Nearby surface packing is enabled: normal XY, roughness and AO share one linear
atlas, saving approximately 26.7 MiB including mipmaps. This is a memory saving;
the benchmark did not establish an FPS improvement. Colour/alpha, geometry,
population, near PBR and native distant lighting remain intact.

## Static distant shader experiment (October 30, 2026, not retained)

Tested grass materials with the wind plugin removed once the entire chunk was
past the 15 m wind fade AND the furthest LOD threshold. A 0.5 m one-sided
hysteresis kept every static tuft in the resting region. Native PBR textures,
alpha cutout, instance colours, root shading, slope normals, CSM, HDR and aerial
lighting were preserved. Browser checks passed boundary movement, custom LOD
distances, identical instance matrices and a masked image difference below
0.5 RGB byte values on average. No quality simplification was required.

A standalone static LOD1 draw path was slower, so a second prototype retained
the original paired GPU LOD/culling path. That avoided the regression but needed
two additional prebuilt instance pools per grass variant, with approximately
160 extra bytes per grass placement for matrix/colour buffers before culling
and renderable overhead. CPU arrays and geometry/textures were shared.

Final comparison: Intel Gen-12LP, 1440 x 900, fixed wind phase, identical scene
and settings, AB/BA order, two rounds, 60 animation frames per block. Each block
verified fresh varied raw GPU snapshots. Walking uses the same per-frame path.
Numbers are means of two run medians, not inferred FPS:

| View | Original GPU time | Static prototype | Reduction |
| --- | ---: | ---: | ---: |
| Yard, still | 79.09 ms | 77.46 ms | 2.05% |
| Yard, walking | 84.82 ms | 84.80 ms | 0.03% |
| Meadow, still | 66.93 ms | 66.62 ms | 0.46% |
| Meadow, walking | 72.09 ms | 71.68 ms | 0.57% |

Frame cadence was effectively unchanged. Tiny differences are within normal
run variation. The existing vertex shader already skips deformation beyond
15 m, leaving little work for a separate static variant to remove. The modest
or negligible measured gain did not justify extra pools, memory, startup and
visibility management, so the prototype and UI toggle were removed. Production
grass remains unchanged. Captures/raw results remain in `artifacts/grass-static/`;
`standalone-first-pass.json` records the slower first approach.

Remaining candidates, to test individually: cheaper distant shadow filtering
(check moving-camera shimmer); distant specular simplification while retaining
sky diffuse and shadows; nearby roughness/AO texture packing with normal detail
preserved. None of these changes are part of this experiment.

## Island-wide meadow coverage (October 22, 2026)

Plain grass now populates every meadow region across the installation terrain.
The original sixteen 8 m chunks around the cabin retain their exact placements,
mix of forest grass, clover and flowers, and lush well-side grass. A fingerprint
test checks the unchanged original population. New chunks use only the four
ordinary grass variants, with independent spatial seeds, meadow-mask weighting
and the current density/scale/mix controls. No flowers or clover are added there.

The layout scans the existing biome mask, retaining only extra chunks that
overlap grass. Candidates outside the terrain, in non-grass regions, underwater
or in prop/path exclusion footprints do not populate the new area. Matrix slope
shear, PBR materials and normal detail are unchanged. Density edits retain stable
subsets on the fixed grid. Disabled/empty chunks keep stable layout identities.

New chunks create four variant pairs instead of the original fifteen. Empty
chunks stay hidden, and the same 28 m draw range, LOD and distance thinning apply
around the current player camera. The expanded coverage increases population,
startup and instance-buffer memory; it does not draw the whole island at once.
Placement refresh uses a coordinate map rather than a quadratic chunk search.

## Rejected diffuse shader experiment

The simplified grass shader was reverted because its visual quality was worse.
The original PBR grass materials are restored, including near normal/ORM detail.
The earlier density and LOD budget remains. Benchmark captures/results are kept
in artifacts/grass-material for reference; the roughly 5% saving did not justify
the visual tradeoff. Saved experimental diffuse flags are ignored.

## Denser foreground budget (October 22, 2026)

The current defaults trade distant detail for denser nearby grass:

| Setting | Previous | Current |
| --- | ---: | ---: |
| Grass candidate density / m² | 20 | 24 |
| LOD distance | 12 m | 7 m |
| LOD threshold band | 3 m | 2 m |
| Draw distance | 35 m | 28 m |
| Density thinning start / end | 8 / 28 m | 5 / 22 m |
| Minimum distant density | 30% | 18% |

Thinning distance is measured from the nearest edge of each 8 m chunk, not its
centre. Foreground chunks keep full density. Existing coverage-focused LOD1,
cheaper distant PBR, alpha cutout, fixed-rank subsets and count hysteresis remain.
There is no new alpha fade, wind motion or rendering pass. Flowers and clover
keep their separate density rates and follow the same distance budget.

The fixed candidate grid now supports up to 32 grass candidates/m², exposed in
the Grass panel. This one-time grid change redistributes procedural plants;
density edits on the new grid remain nested and deterministic. Biome masks and
prop/path exclusions are retained. Custom saved budgets remain unchanged; the
complete previous default budget upgrades once, preserving other tuning.
Reset defaults explicitly selects the new budget for custom profiles.

Validation: placement, slope and thinning/migration unit tests; TypeScript;
same-scene old/new GPU comparison in `scripts/benchmark-grass-budget.mjs`.
The comparison reverses budget order on round 2 and excludes replanting/startup.
Both budgets use the current candidate grid and identical rendering/assets.

Same-scene measurements on Intel Gen-12LP at 1440 x 900 (mean of two GPU run
medians, reversing budget order): yard 76.52 -> 72.89 ms, about 4.7% lower.
The second camera, named `meadow` in the report, is now occluded by a nearby fir;
that foliage-dominated view was essentially unchanged (100.03 -> 100.35 ms).
Do not treat it as an open-meadow benchmark. Total placed grass increased from
5,408 to 6,500 (+20.2%); flower/clover counts stayed 29/437. Submitted plants in
the yard fell from 4,808 to roughly 4,465 (-7.1%) despite the denser foreground.
These timings are two static views, not a general FPS guarantee. More placements
also mean larger instance pools and more work when replanting from UI changes.
The earlier separate-process captures in `lighting-upgrade/grass-before` and
`grass-after` showed inconsistent large changes; use the same-scene comparison
instead of attributing those changes to grass optimisation.

## Original system and subsequent improvements

The original 32 × 32 m trial region around the cabin is retained, with ordinary
grass extended to the island's other meadow regions in 8 × 8 m chunks.
Grass is visual foliage, without character collision or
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

Flowers share the 8 m chunks, grass LOD switch, transition band and draw-distance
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

Placement uses a stable candidate pool of 32 tufts/m². Density changes select
more or fewer of these candidates, retaining existing tuft positions for the
same seed and other settings. All layout chunks are kept even at zero density,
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
LOD1 at 7 m, with a 2 m per-instance threshold band. This spreads the switches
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

Later updates add shared wind with a 5-15 m distance fade; see WIND_NOTES.md.

## Coverage LOD and density thinning

Grass LOD1 now removes complete disconnected cards rather than collapsing
triangle edges throughout the tuft. Four-view geometric silhouette sampling
selects a deterministic subset while preserving exact minimum/maximum height.
Fresh, aged and tall retain 4 of 7 cards; dry retains 3 of 6. Indexed LOD1
triangle counts are now 18, 18, 10 and 16 respectively. Fresh/tall preserve at
least 96.8% of the sampled geometric silhouette, aged at least 88.2%, dry 79.3%.
These metrics ignore texture alpha and are not measured GPU-overdraw savings.
LOD0 remains unchanged. Dandelion-head protection and authored clover LODs
remain unchanged; the coverage selector applies only to the four grass tufts.

Grass, clover and flowers now use a stable spatial rank within each
chunk/variant. Nearby pools draw all tufts; farther pools draw a shorter prefix
of the same ordered transforms/colors. Retained instances keep their LOD
indices. Defaults are thinning start 8 m, end 28 m, minimum density 30%, using
distance to the nearest chunk edge to protect nearby corners. Smoothstep controls
the density curve; 1.5% count hysteresis suppresses small back-and-forth changes.
There is no animated alpha, temporal dithering or visual crossfade. Individual
removals can still be visible; this is stable count thinning, not invisible
transitions. Set distant density to 100% to disable it.

Fixed-capacity matrices/colors are allocated when planting changes. Runtime
thinning uses native setThinInstanceCount on the full mesh; its native LOD
partner draws the far bucket of that active prefix. Matrices re-upload when the
count changes, but the buffers are retained. Distance/LOD-only UI changes do not
replant or replace buffers. Grass UI includes all three controls, saved/exported
with existing settings; older saves inherit their defaults.

Validation: actual prepared GLB height/geometry checks, deterministic placement,
thinning curve/rank tests, flowers/clover regressions, browser checks of changing
active counts, full-density restoration, unchanged GPU buffers/transform order,
settings export and compact UI. No frame-time or alpha-overdraw benchmark yet.

Remaining improvements: terrain shear for upright grass/flowers; restrained
soil-colored root shading; alpha-aware card trimming; cheaper distant material.

## Upright slope shear

Grass and dandelions now fit a tangent plane across their scaled LOD0 footprint,
using four samples from the same triangulated terrain height function. Instance
yaw and scale are composed first, then world Y receives `gx * worldXOffset +
gz * worldZOffset`. Base and tip of a vertical stem receive the same offset:
the stem remains upright rather than rotating downhill. Root translation and
existing burial depths remain unchanged. Both LODs share identical sheared
matrices and thinning ranks. Flat-yard matrices remain unchanged.

The local plane is an approximation on curved ground, not exact per-vertex
terrain sampling. The native PBR normal transform is a direct matrix multiply,
so a priority-400 plugin undoes direct shear and applies inverse-transpose to
the completed normal-map result before the priority-500 wind normal rotation.
The plugin uses a varying only, with no terrain texture sampler or per-frame
height queries. Native culling receives additional world-space padding for the
maximum root-offset extent in each pool. Clover keeps its authored ground-cover
slope rotation and does not receive this shear or normal plugin.

Validated with planar-slope tests across yaw/scale, unchanged flat transforms,
existing placement/LOD/thinning/flower/clover tests, and rendered wind/thinning
browser checks with no GPU errors. No production build was run.

Next remaining step: restrained root shading, then alpha-aware trimming and a
cheaper distant material.

## Root shading

Grass and dandelions now have a soft soil-colored band at their bases. The band
uses source-local vertex height, spanning the lower 20% of each variant capped
at 6 cm before instance scaling. At the root, base color blends 30% toward a
muted brown derived from its own luminance; smoothstep reduces this to zero
at the top of the band. This avoids painting a hard horizontal line or darkening
yellow flower heads. Clover retains its original color.

The band follows the plant through slope shear and wind, using the same height
span for both LODs. It changes PBR albedo before lighting, so time-of-day shading
continues to apply. Alpha, silhouettes, density selection and wind are untouched.
There is one extra scalar varying and no extra textures or height sampling.
This is a fixed subtle artistic tint; actual ground-biome colors are not sampled.

Next: alpha-aware card trimming, then a cheaper distant material.

## Alpha-aware card tightening

Grass preparation now reads each supplied PNG alpha atlas and tightens existing
card vertices toward adjacent vertices/interior locations. Accepted moves keep
the source triangle count, winding, root/tip height extrema, visible alpha
contours and a four-texel edge guard. Vertex positions, both UV sets, normals
and tangents interpolate from the original bent card triangles. The original
source GLB and textures remain untouched. Both prepared grass LODs use the
tightened attributes; coverage LOD1 still removes whole cards.

A polygon-clipping trial removed only 1-6% of surface area while roughly
tripling triangles, so it was rejected. The production vertex-tightening pass
adds no triangles and removes geometric surface area as follows:

| Variant | Area removed | LOD0 triangles | LOD1 triangles |
| --- | ---: | ---: | ---: |
| Fresh | 1.69% | 31 | 18 |
| Aged | 4.23% | 32 | 18 |
| Dry | 3.02% | 21 | 10 |
| Tall | 2.97% | 28 | 16 |

These are 3D surface-area estimates, not measured fragment count or frame-time
savings. The cards were already closely shaped to their atlas content, so the
remaining benefit is small. Threshold 12/255 preserves faint source edges well
below the runtime 0.45 cutoff; four texels provide a filtering margin. This is
not a proof for every distant mip level. Flowers and clover are not trimmed in
this pass. Generated lods.json includes the trimming report per variant.

Validation includes a source-versus-prepared UV raster test: every originally
covered texel with alpha >=12 remains covered after trimming, with unchanged
LOD0 triangle counts. Existing geometry-height/card-selection, slope and
distance-thinning tests also pass. Next: a cheaper distant plant material.

## Cheaper distant plant material

Every LOD1 grass, clover and dandelion mesh now uses an albedo-only detail
material in Lite's native PBR lighting path. It keeps the source color/alpha
texture and 0.45 cutout, double-sided rendering, per-instance colors, fog, ACES,
environment lighting, received shadows, wind, root shading and slope correction
where applicable. LOD0 retains the original normal/ORM maps.

LOD1 omits normal, ORM, separate AO and UV2 material bindings, uses fixed
roughness 1 / metalness 0 / reflectance 0.02, and disables specular-AA derivative
work. Albedo is reduced by 3% to restrain brightness when removing textured AO.
Wind now respects a material's explicit specular-AA choice. Native PBR still
samples its shared white ORM fallback and retains its core direct/IBL lighting;
this is a simpler PBR variant, not a custom diffuse-only shader. Source textures
remain loaded for LOD0, so this reduces distant rendering detail/work rather
than asset memory or download size. No frame-time benchmark has been run.

The material switch follows the existing two-level GPU LOD threshold/band and
fixed thinning order. It does not add animated alpha, a third LOD or a new
transition. Some lighting change at the LOD boundary can remain visible.
Browser validation checks near/far texture and specular-AA flags, alpha cutoff,
retained plugins, unchanged thin-instance pools, resize and GPU errors.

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
