# Clover preparation

Source: `public/glb/clover_game_ready_lowpoly.glb` (about 1.93 MB).
Prepared: `public/grass/clover-lods.glb` (about 1.90 MB), with descriptor data in
`public/grass/clover-lods.json`. Clover is loaded and placed by the installation
test page's grass instance system. The main world does not yet use it.

The pack provides three clover patches and three matching flowering patches.
Every patch already has authored LOD0 and LOD1; these are preserved, not generated.

| Patch | LOD0 triangles | LOD1 triangles |
| --- | ---: | ---: |
| Clover 1 | 116 | 5 |
| Clover 1 with flowers | 134 | 17 |
| Clover 2 | 222 | 9 |
| Clover 2 with flowers | 284 | 27 |
| Clover 3 | 134 | 7 |
| Clover 3 with flowers | 138 | 16 |

These are low ground-cover patches roughly 0.4–0.5 m across. Leaves reach about
3–4 cm above the authored ground plane; pink flowers reach about 6 cm. The far
LOD uses the baked patch imagery in the atlas, while flowering LODs retain the
flower height. Slight foliage-outline/height differences are authored approximations.

Preparation bakes the source metre scale and axis conversion, removes the
presentation plane, and strips unused textures and geometry. Both LODs have
their display offsets removed and share each variant's horizontal centre. The
pivot is the authored **ground plane**, rather than the lowest vertex: this keeps
leaves and flower stems at their intended elevations. Mesh names follow
`grass-clover-1-lod0` and `grass-clover-1-flower-lod1`, matching our vegetation naming.

All variants share one 1024 × 1024 color atlas, normal map and ORM map. The original
image bytes are retained. The material switches from BLEND to double-sided alpha
cutout at 0.45, with remapped color/normal/ORM/AO references.

When placing these patches, keep the pivot near terrain height and align them to
the local slope. Do not reuse the grass blades' 2.5 cm sink: the clover itself is
only a few centimetres tall. Low relief and grazing views should be assessed
against the terrain's parallax when the first placement pass is added.

Run `npm run clover:assets` to regenerate the prepared files. Source attribution
is retained in the GLB: LOLIPOP, Clover (game ready, lowpoly), CC BY 4.0.

## First placement pass

All six variants share the existing 16 grass chunks, authored LOD0/LOD1 switching
and draw-distance culling. Clover is visual ground cover without collision.
The independent seeded placement favours meadow and clearing edges, with a
lighter scattering in forest floor and suppression on rocky areas. About 20%
of patches use pink flowering variants. Existing grass and dandelions stay fixed.

The Grass panel adds clover density (default 1.6 patches/m² before biome and
patch weighting) and proportional scale (default 1). Save, Copy JSON and Export
JSON include these settings; older saved grass settings inherit the new defaults.
Patches follow a footprint-sized terrain normal with random yaw, and their ground
pivot sits 2 mm above sampled terrain rather than using the grass blade sink.
Buildings, stones and the entrance approach keep the existing vegetation exclusions.
