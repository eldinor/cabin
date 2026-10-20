# Cut-trunk pack inspection

Source: `public/glb/low_poly_tree_trunk_variety_pack-opt.glb`.
Inspected as a separate Lite scene, then prepared two variants for the installation world.
Preview: `artifacts/low_poly_tree_trunk_variety_pack-opt-inspection.png`.
Inventories: `artifacts/trunk-inspection.json`, `artifacts/trunk-geometry.json`.

## Contents

- 10.75 MB GLB, five meshes / five opaque PBR materials.
- Each mesh combines four disconnected upright cut trunks. Splitting by welded
  connected components yields 20 individual assets: four silhouettes repeated
  across five bark finishes. This is not a fallen-log pack.
- Each individual trunk has 1,054 triangles / 626 exported vertices, except the
  fourth shape with 1,060 triangles / 629 vertices. Total source: 21,110 triangles.
- Fifteen embedded 2048 x 2048 WebP images: color, normal and metallic/roughness
  per material. All decoded image alpha values are 255. Materials are exported
  double-sided. First material omits metallicFactor (Lite resolves it to 1);
  explicitly use metallic zero for wood when preparing assets.
- No authored LODs or animation. The source contains display-layout offsets and
  nonuniform scale / rotation. Bake these, split the trunks, and recenter each
  at its bottom before instancing.

Initial normalization of the complete source by 0.01 gives these dimensions.
This is a practical starting interpretation of the export units, not independently
verified real-world measurements. Width/depth include flared roots.

| Shape (ordered along source row) | Width | Height | Depth | Triangles |
| --- | ---: | ---: | ---: | ---: |
| 1 | 1.61 m | 1.32 m | 1.98 m | 1,054 |
| 2 | 1.87 m | 1.74 m | 1.89 m | 1,054 |
| 3 | 1.74 m | 2.72 m | 1.98 m | 1,054 |
| 4 | 2.02 m | 2.54 m | 1.59 m | 1,060 |

## Proposed first placement pass

- Start with 12–18 stumps, predominantly outside the yard, at forest / clearing
  transitions and occasional gaps in fir groups. Use loose groups of 2–3 plus
  isolated stumps; leave the cabin entrance, gate path, well branch and shore clear.
- Use mostly the shorter shapes, at 0.4–0.65 of normalized size. Reserve a few
  taller cuts as accents. Apply deterministic yaw and size variation, with roughly
  2.5–4 m between stumps; do not evenly distribute one beneath every tree.
- Keep trunks upright, sink roots approximately 5–10 cm and reject steep ground.
  A few low cuts outside the yard can suggest wood gathered for the cabin; avoid
  a uniform plantation of freshly cut poles. Let existing grass / clover meet the
  root skirt, keeping the solid stem free.
- Use thin-instance batches by shape and bark material, static Havok hulls around
  the solid stem and no wind. Root skirts should not create oversized invisible
  collision boxes. Optional ground blending can use the lightweight pass.
- Start with two bark finishes, preferably at 1K. Texture residency matters more
  here than the ~1K triangles per stump; WebP file size is not GPU residency.
  Reuse forest chunks and two LODs: original near geometry, a silhouette-preserving
  simplified far mesh / cheaper material, roughly 12–15 m LOD switch and 35–40 m
  draw distance. Tune after seeing them in the actual scene.

Source attribution metadata identifies Glowbox 3D, CC-BY-4.0, Sketchfab model
`low-poly-tree-trunk-variety-pack-767715600a334e76940c7e09f3f4cb7f`.

## Implemented first pass

Currently disabled by `INSTALLATION_TRUNKS_ENABLED=false` in `src/installations.ts`
at the user's request. No trunk assets are loaded, instances rendered or colliders
created. Prepared assets, generator and placement code are retained for later.
The browser placement test is skipped until this pass is enabled again.

- `npm run trunks:assets` splits source shapes 1 and 2, with source bark materials
  0 and 2, bakes the transforms at 0.01, and recenters each at its bottom. Only the
  selected geometry and six used textures are exported. All wood is opaque,
  two-sided and metallic zero. Preserve the authored two-sided surfaces to avoid
  missing inward-facing triangles. Both runtime LODs explicitly use alpha 1,
  no alpha blending and no alpha test. Textures are resized to 1K; normal vectors are
  renormalized after resizing. Output is `public/trunks/cut-trunks.glb` with
  `trunks.json` dimensions; original GLB is untouched.
- `src/trunk-placement.ts` deterministically scatters 12 instances of the two
  variants outside the yard on forest floor, with a few loose pairs. Avoids
  steep ground, water, rock / prop footprints, paths and existing fir stems.
  Scale 0.42–0.65, upright yaw variation, root sink 7 cm, minimum separation 2.7 m.
- `src/trunks.ts` uses 16 m chunks and thin instances. Near/far material LOD at
  12 m with 3 m band; far omits normal / ORM maps. Both LODs currently share the
  original ~1,054-triangle geometry: geometry simplification is deferred because
  this sparse pass is already small. Draw distance 35 m with 3 m hysteresis.
- Static Havok capsules cover the stems, avoiding oversized root-skirt blockers.
  No wind; only LOD0 casts shadows. Model edits rebuild placement against updated
  exclusions. Trunks are excluded from the mesh-blending auxiliary pass: they
  avoid its contact participants, and Lite does not clone LOD-paired meshes for
  the current lightweight proxy implementation.
- TypeScript, deterministic placement test and targeted WebGPU browser test pass.
  Browser verifies both variants, 12 thin instances, 12 collider ray hits, opaque
  materials, far-material simplification, LOD partners and no wind.
  Screenshot: `artifacts/cut-trunks-first-pass.png`.
