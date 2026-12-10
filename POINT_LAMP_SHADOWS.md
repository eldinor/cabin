# Point-lamp shadow prototype

Revalidated with Babylon Lite 1.44.0 on 2026-12-11. The original 1.33 compatibility boundaries described below still apply: array-layer attachments use the eager-target layout, array sampler types need the declaration cast, and the receiver reconstructs the lamp contribution through PBR shader-local names. The custom point shadows remain enabled.

Lite 1.44 increments world-matrix versions on invalidation, including temporarily changing and restoring the door's pose for placement queries. The cache now compares the final world-matrix values and maintains its own transform revision, so these queries no longer redraw every cube face. The browser regression confirms 12 initial faces for the two lamps, reuse during camera movement and refresh after moving a caster.

The installation scene keeps its cabin and street lamps as point lights. Each
lamp gets six 90-degree shadow cameras, 256 x 256 pixels per face, covering a
16 m shadow volume with a 0.12 m near plane. Four comparison taps soften edges.
A 2.5 cm receiver-normal offset and small reverse-Z bias reduce surface acne.
The lamp's direct PBR diffuse/specular contribution is shadowed independently;
IBL, other lights and emissive surfaces retain their existing behaviour.

The twelve faces share float-colour/depth texture arrays (about 9 MiB total).
Reverse-Z depth is stored in RGBA16F colour because Lite 1.33's material-plugin
sampler bridge does not expose depth-array comparison bindings. A depth32float
attachment still resolves the nearest caster normally. Receivers use one array
binding, with face selection from the light-to-surface direction. The local
BRDF reconstruction targets the scene's core metallic/roughness PBR materials.

Maps are cached while lamps and solid casters remain unchanged. Camera motion
does not invalidate maps. Moving a model, opening the cabin door, moving a light
with the gizmo, or switching an inactive lamp on refreshes relevant faces.
The preparation task runs after scene callbacks and before shadow-face tasks.
At night, receiver sampling remains an ongoing cost even when maps are cached.
Daytime/off lamps skip map generation and shadow sampling.

This first pass includes nearby opaque, non-instanced props and buildings.
Grass, trees, shrubs, transparent surfaces, terrain and decals are not casters.
Terrain and vegetation still receive the lamps' solid-object shadows. Casters
are drawn double-sided into the cube faces. Each supported lamp has a Cast
shadows checkbox in Lights, stored with its other settings and JSON export.

Compatibility boundaries for a Lite upgrade:
- point-shadow-target.ts borrows the eager RenderTarget attachment layout and
  engine GPUDevice to expose array-layer render attachments.
- Float texture-array sampler declarations work in the runtime composer but
  require a cast around Lite 1.33's narrower public PluginSamplerDecl type.
- The receiver uses Lite 1.33's PBR shader-local BRDF names through public hooks.
No installed engine files are modified.

Validation: tests/browser/point-lamp-shadows.spec.ts compares identical views
with shadows on/off, checks cache reuse while moving the camera and refresh on
model edits, and checks the per-lamp UI switch. It writes comparison images and
optionally artifacts/point-lamp-shadows-benchmark.json when the environment
variable CABIN_BENCHMARK_POINT_SHADOWS is 1. GPU timings compare off/on/on/off in
one scene, excluding initial map refresh; these are hardware-specific medians,
not a general FPS claim. Initial refreshes and animated doors cost more.

The first captured benchmark was inconclusive: GPU frame medians drifted from
roughly 27 ms to 12 ms across the four runs, overwhelming a clean on/off
comparison. Do not quote that capture as a reliable shadow-overhead estimate.
