# Lilac pack inspection

Source: `public/glb/lilac_bush_pack_12_vars_lods_game_ready.glb`, 31.84 MB.
Inventory: `artifacts/lilac-inventory.json`; foliage atlas preview:
`artifacts/lilac-foliage.png`. Re-run `node scripts/inspect-lilacs.mjs`.
The installation test page now loads a prepared first pass; the main world does
not yet load bushes.

The source has 12 variants in four groups of three, all with authored LOD0,
LOD1, LOD2 and LOD3. Dimensions below include the complete source transform
hierarchy and are metres. The display layout spaces variants and LODs apart;
those offsets must be removed during preparation, preserving the stem base.

| Group | Height | Width | LOD0 triangles | LOD2 triangles |
| --- | --- | --- | --- | --- |
| Large bushes | 3.92–5.07 m | 3.60–4.26 m | 4,898–8,281 | 1,189–1,967 |
| Saplings | 2.09–2.67 m | 1.07–1.54 m | 412–543 | 114–165 |
| Single trees | 6.73–7.18 m | 3.72–3.99 m | 3,182–3,626 | 700–793 |
| “Small” bushes | 2.23–4.23 m | 2.11–3.72 m | 598–3,017 | 156–701 |

LOD3 uses 16-triangle textured impostors, with separate material/texture sets
per variant. The first pass should use geometry LOD0 and LOD2, matching our
existing two-level thin-instance approach. Billboard LODs can be evaluated later.
No skins or animations are included; there is no authored animated wind system.

All geometry LODs share bark and foliage materials. Bark uses 256×2048 maps;
foliage uses 2048×2048 color, normal and ORM maps. Purple lilac blossoms are
included in the foliage atlas. The six shared image payloads total 7.04 MB;
the many per-variant billboard images account for much of the source file.

Source foliage and billboards use BLEND. For our bushes, use double-sided MASK
with a starting cutoff of 0.45, then check flower-head retention at distance.
Bark should remain opaque. Keep the original source attribution: LOLIPOP,
CC BY 4.0, with the Sketchfab URL stored in the asset extras.

Suggested first pass: 6–10 bushes near the yard boundary and clearing/forest
edges, keeping the entrance, buildings and prop access clear. Use mostly the
three small-bush variants at 0.4–0.55 scale (roughly 0.9–2.3 m tall), plus a few
saplings at 0.55–0.7 scale. Large bushes belong farther outside the yard; single
trees can stay unused initially. Scatter in small groups rather than evenly.
Reuse chunks, two authored LODs and distance culling with independent density
and scale controls. Bushes are visual vegetation without collision, like grass
and clover, following the updated requirement.

## Implemented first pass

`npm run bushes:assets` runs `scripts/prepare-lilacs.mjs` and writes
`public/bushes/lilacs-lod0-lod2.glb` (7.64 MB) and `lilacs.json`. Only the three
saplings and three small bushes are included, with their authored LOD0 and LOD2.
The source demonstration plane, large variants, billboard materials and textures
are excluded. Both LODs have metre transforms baked and the bark base grounded.
There are 24 meshes and six shared original textures. Bark is opaque; foliage is
double-sided alpha cutout at 0.45. Attribution remains in the prepared GLB.

The default layout now targets up to 48 bushes in groups near yard/clearing edges,
searching nearby suitable forest/grass pixels and excluding the entire yard,
with clearance for foliage at the current scale. This applies on initial load,
saved settings restore and live parameter changes. Placement also excludes rocky ground and the
expanded cabin, entrance corridor, rocks, shed, log pile and wheelbarrow footprints.
All six silhouettes appear in the default candidate mix. Bushes stay upright with
random yaw and bases sunk 3 cm. Saplings use 0.55–0.7 scale; small bushes 0.4–0.55,
before the UI multiplier. This produces roughly 0.9–2.3 m plants.

Six 16 m chunks use shared geometry with thin instances and two LODs. Default LOD
switch is 6 m with a 2 m transition band; draw distance is 20 m from the padded
chunk boundary (not an exact per-bush distance cutoff). Empty variant batches
are hidden; chunk padding and culling hysteresis are reduced. Bushes create no
Havok bodies or shapes. Near bushes cast shadows and both LODs receive them.

The top-bar Bushes panel has live visibility, density multiplier, scale multiplier,
spacing, seed and LOD/draw-distance settings. Density 1 targets eight plants;
available space can limit higher densities. Save, Copy JSON and Export JSON use
`{version:1,bushes:{...}}` in separate `installation-lilac-settings` storage.
Default density is 6. A one-time rendering preset migration applies density 6,
LOD switch 6 m, band 2 m and drawing distance 20 m to older saved settings.
Subsequent saved tuning is preserved.
Model transforms refresh placements. These scattered
instances are tuned through Bushes rather than the Model-panel object list.
