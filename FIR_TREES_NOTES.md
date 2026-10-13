# Fir first pass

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
padded edge, with 4 m hysteresis. LOD2 and billboard LOD3 are retained only in the
original source for later passes. Slow wind bending has no flutter and fades
from 5 to 15 m; see WIND_NOTES.md.

Bark renders opaque with back-face culling. Needles use double-sided alpha cutout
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
screen-space dithering or extra crossfade draws. Two visual LODs are still used.
The change costs approximately twice the far-tree triangles for large/medium
firs, plus multisample colour/depth bandwidth. Future quality settings can offer
LOD2 and single-sample rendering as a performance preset.

Material response remains PBR and follows the scene lights/environment; no
daylight colour or baked sun shading is introduced. This supports a future
time-of-day lighting controller. Next visual pass: coordinated sky, sun, ambient
light and fog with time-of-day parameters.
