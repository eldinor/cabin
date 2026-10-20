# Rock / terrain mesh blending

Enabled on `installations.html`, using the native Babylon Lite 1.33.0
`createMeshBlendingPostProcessTask`. Setup: `src/mesh-blending.ts`.

- Installation ground uses group 1; meshes beneath `forestRock` roots use group 2;
  the cabin uses group 3, and the old village well uses group 4. All use the same
  Small radius class (8 cm by default) and lightweight geometry pass.
  Rocks in the same group do not blend into each other.
  Other solid objects have tag zero and retain occlusion, including other buildings
  and the pallet stack. Grass, firs and bushes are excluded from the auxiliary pass
  because the current blend contacts do not overlap them. Revisit that assumption
  if vegetation is later placed directly across a rock or cabin contact seam.
  Instanced cut trunks are also excluded: placement avoids these contacts, and
  Lite rejects cloning LOD-paired meshes into the current lightweight proxy pass.
- Water, sky, mesh decals and the fence guide are excluded from the geometry pass.
  Transparent surfaces are not blending participants; this is an inland rock pass.
- Default: Medium quality, Small radius class with 0.08 m world radius and 1.5 px
  minimum projected radius, slope factor 2. Spatial blue noise is native and does
  not cycle over time.
- Single-sample geometry MRT: r8uint tags and view depth. The beauty pass retains
  4x MSAA. Off-scene mesh clones share the original vertex/index buffers and thin
  instance data, but use untextured, unlit Standard materials for the auxiliary
  pass. Main materials, parallax, shadows and collision are unchanged. Proxies
  follow the original parents and local TRS, so model edits and door animation
  remain aligned; source visibility/removal is mirrored before rendering. Cloned
  resource claims are released on scene disposal.
- Optional albedo output is omitted, removing native shadow-difference attenuation.
  Native depth / angle / span rejection still applies. Current rock and cabin
  contact screenshots look very similar; unusually strong contrasting shadow
  boundaries may need revisiting. Alpha-tested solid meshes retain their original
  material to preserve cutout coverage. Future true vertex-displaced or custom
  animated solids need a matching proxy vertex deformation; current ground relief
  is mesh height plus fragment parallax, which does not change geometry depth.
- Pipeline: beauty / depth resolve, blending geometry, mesh blending, contact
  shadows, grading, SMAA, bloom, fixed-sample TAA. Contact shadows explicitly sample
  the original resolved beauty depth; blending changes color only.
- PostProcess > Mesh blending exposes enable, quality, world radius, minimum pixel
  radius, slope factor and all native debug modes. Save / Copy JSON / Export and
  Reset use the existing postprocess storage. Disabling also gates geometry-task
  execution; its resources stay allocated for immediate re-enabling.

This is a screen-space color transition. It does not modify geometry, collision,
material textures, parallax, shadow maps or terrain biome masks. A single tag is
shared by all thin instances owned by one mesh. The initial geometry mesh list is
captured during pipeline creation; newly uploaded runtime models are not added to
this auxiliary pass until a reload. Existing selectable props move with their
normal transforms and continue to occlude it.

Validation: TypeScript; targeted WebGPU browser coverage of tags, MSAA, depth
routing, live enable / quality / radius, save / reload and resize. A close rock
view was captured with blending enabled and disabled in `artifacts/` and inspected.
The extra geometry render is a real GPU cost. A paired diagnostic at 1440 x 900,
75 frames per block, two rounds with reversed mode order compared off / full
occluders / solids-only in one browser session. Before adding the cabin tag,
removing vegetation reduced geometry bindings from 1,623 to 99. Geometry GPU
medians were 14.7–15.9 ms -> 9.6–9.7 ms in the yard, and 16.1–17.2 ms ->
12.4–12.5 ms at a rock. This diagnostic filtered the recorded draw bindings;
production now excludes those meshes before recording, avoiding their bindings
and material variants too. It did not remove or hide vegetation in the beauty pass.

Whole-frame GPU medians (average of the two block medians): yard 69.3 ms off,
86.0 ms full occluders, 77.7 ms solids-only; rock 61.7 / 82.1 / 77.4 ms respectively.
This remains a significant cost on the tested GPU. Task intervals are not additive,
and these short static-view diagnostics do not establish a general FPS gain. Raw
results are in `artifacts/mesh-blending-benchmark/results.json`; diagnostic script
is `scripts/benchmark-mesh-blending.mjs`. After this change its all/solids modes
are equivalent because production already filters vegetation. Cabin blending may
add some search work in the cabin view, and was validated separately by browser test.

Reference: https://doc.babylonjs.com/lite/architecture/55-mesh-blending/

## Lightweight geometry comparison (2026-10-15)

`node scripts/benchmark-mesh-blending-materials.mjs` compares the previous full
solid-material pass (with albedo) against the lightweight pass. The baseline is a
browser-only module fixture setting `lightweight=false`; production uses true.
Two rounds reverse the mode order, with separate clean browser contexts and the
same asset layout, cameras, frozen wind, MSAA4, Medium quality, 8 cm radius and
postprocessing. Each view samples 90 animation frames after warm-up, deduplicating
GPU timestamp results by frame index. Vite development server, 1440 x 900, Intel
gen-12lp adapter. Values below are averages of the two block medians, in ms.

| View | Full geometry | Lightweight geometry | Full GPU frame | Lightweight GPU frame |
| --- | ---: | ---: | ---: | ---: |
| Yard / cabin | 11.35 | 0.62 | 85.81 | 76.10 |
| Close rock | 13.66 | 0.67 | 81.66 | 68.94 |

Geometry cost fell roughly 95%; whole-frame GPU time fell roughly 11–16% in these
views. Fullscreen blending still costs about 1.8–2.2 ms. Task intervals must not
be added to estimate frame time. These are short local GPU comparisons, not a
guarantee for other hardware, camera angles or a general FPS target.

Raw samples and matching baseline/lightweight screenshots are saved under
`artifacts/mesh-blending-materials/` (ignored by Git). Visual inspection found no
obvious degradation in the rock foot or shadowed cabin base. Browser regression
coverage verifies shared geometry, aligned off-scene proxies, no albedo buffer,
tags, foliage exclusion, MSAA, depth routing, settings persistence and resizing.
