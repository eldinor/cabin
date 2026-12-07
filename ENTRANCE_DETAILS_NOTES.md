# Cabin entrance detail pass

First pass: 2026-11-03, installation page only.

The entrance has three additional small worn-soil stamps, using the existing
Ground103 decal material. They connect the stair foot to the approach and break
up its shoulders. They participate in the existing soil footstep coverage query.
The disabled facade-weathering decal remains disabled.

Debris is deterministic and positioned relative to the closed door plane:

- 92 small stones in loose shoulder clusters, roughly 1.8-8.3 cm across, biased
  toward smaller fragments. The original rounded stones were rejected by the user.
- 27 wood chips and 18 short board fragments, clustered on one shoulder.
- The central approach and stair ramp remain clear.
- Existing pallet textures supply the weathered wood. Stones reuse the far
  boulder material. No new GLBs or texture downloads are introduced.

The fragments are simple geometry for this first pass. Wood has a tapered end;
stones now use three asymmetric chipped silhouettes, rebuilt smooth normals,
varied proportions and deeper partial ground embedding. They are not
photogrammetry debris assets. Positions sample the actual terrain and refresh
when the cabin is moved in the model editor.

The old 2.3 m-wide rectangular grass exclusion is replaced by a narrower,
slightly irregular sequence of clearances. Grass can approach the dirt edges,
while preserving at least a roughly 1 m-wide central walking strip. The cabin
footprint exclusion still applies. Other plant settings and densities are unchanged.

## Rendering budget

Four opaque thin-instance batches: one wood and three stone variants. The approved
wood geometry, materials and exact placement sequence are preserved. Small fragments disappear first
between 7 and 22 m; nothing remains after 22 m. Debris is not pickable and has no
physics bodies. It receives lighting/shadows, but is excluded from sun/moon shadow
casters, local-lamp casters (already excluded by the thin-instance policy), and
the mesh-blending geometry pass. It creates no postprocess or shadow-map targets.
The increased scatter contains 137 pieces and retains the same four batches;
the original 69 placements are preserved, with additions extending along the shoulders.
Three additional decal meshes reuse existing textures. Refreshed decal geometry
is released instead of accumulating unused GPU buffers when editing the cabin.

## Review and verification

- TypeScript passed.
- Original browser A/B/A check passed: scene starts without console errors, 69 instances
  in two batches, 15 soil stamps with the pass versus 12 without, and distance
  culling works after moving the cabin.
- Before/after screenshots: `artifacts/entrance-details/before.png` and `after.png`.
- Comparison data: `artifacts/entrance-details/comparison.json`.
- The captured view had 3 additional total frame draw calls (3396 vs 3393).
  These totals include the entire existing multipass scene, not just debris.
- The first cold timing run was unstable. A warmed repeat measured baseline GPU
  medians of 6.92 / 7.07 ms, and 7.13 ms with the detail pass. This suggests a small
  cost in this fixed view, but the difference is close to baseline variation; it
  is not a general FPS claim. The comparison JSON records adapter information.
- Final browser verification also confirms debris matrices translate by 1 m when
  the cabin moves 1 m, and the batches become inactive beyond drawing distance.
- Revised-stone visual check passed: still 69 instances, now four batches, same
  follow/culling behavior and no console errors. In the captured view this was
  3398 total draws. No new A/B GPU cost claim is made for this revision.
- `tests/debris-stone.test.ts` verifies distinct bounded stone geometry with
  finite unit normals and unchanged plank placement. TypeScript passed.

The switch `ENTRANCE_DETAILS_ENABLED` in `src/entrance-detail-layout.ts` controls
the whole pass for comparison. The browser fixture injects the comparison state;
there are no debug globals in the application.

Next detail area: continue toward the well, using localized damp soil and
purposeful clutter. Firepit ash/charcoal and shed/log-pile wood waste remain later
passes. Avoid spreading uniform debris over the whole island.

## Road texture as stone decals — findings, 2026-11-13

The main-world rocky road shown in the reference uses `brown_mud_rocks_01`
across its broad core, with `rocky_terrain_02` providing mossy edge transitions.
See `src/rock-road-material.ts` and [road material notes](ROADS_NOTES.md).

`brown_mud_rocks_01` is the proposed source for localized stone/gravel decals
around the installation entrance. Reuse its color, normal, packed AO/roughness/
metallic and displacement maps from
`public/roads/add/brown_mud_rocks_01_2k/textures/`.

- Use the existing Lite mesh-decal approach, conforming patches to terrain.
- Keep the road's 3 m square texture scale independently of decal dimensions;
  smaller patches crop the material rather than shrinking all its stones.
- Use irregular masks with soft, broken edges; vary patch shape and rotation.
- Add subtle height-map parallax with distance and grazing-angle fading. The
  road's 3 cm relief is a reference to tune against, not an approved decal value.
- Blend a few physical stones into the gravel patches for visible silhouettes
  and close-range depth. The decal supplies the smaller gravel and soil detail.
- Start with sparse patches around the entrance shoulders; retain readable
  walking space and limit transparent overlap. Share one material across patches.
- Keep the approved planks. Mossy road-edge blending is optional and should only
  be added where it fits the surrounding ground.

This is a proposed next pass, not yet implemented or visually/performance tested.
The current entrance still uses Ground103 soil decals and instanced stone debris.
