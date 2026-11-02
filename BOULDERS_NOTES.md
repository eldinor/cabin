# Generated forest boulders

Three seeded slab variants occupy dry rocky biome areas outside the installation
 yard. View boulders cycles viewpoints; Models supports TRS edits and rebuilds
collision. Existing pine rocks remain.

## Current material

All three boulders share one Rock Face 03 PBR set copied from
`exalted-sandbox/public/terrain/rock/03` into
`public/boulders/rock-face-03`. Source notes are preserved beside the files.
The original colour, OpenGL normal and packed ARM maps are 2048 x 2048.
Colour is sRGB; normal and ARM are linear. ARM supplies AO and roughness;
metalness remains zero for rock.

World-space triplanar mapping uses a trial 4 metre repeat (source physical size
is unknown). Blending joins mapping projections of the same material only.
There is no procedural moss, colour noise or second material mixed in.
The source has no displacement map, so parallax is disabled. Geometry erosion
and source normals provide relief; AO is not treated as physical height.
The near material samples colour, normal and ARM. The far material reuses the
same colour map with fixed roughness and skips normal/ARM reads. Textures are
shared, including across LODs. Compared with the earlier 1K material, 2K maps
use more texture memory, while removing procedural noise and height iterations
reduces shader work. Frame-time impact has not been benchmarked.

## Geometry and placement

`npm run boulders:assets` regenerates geometry and the legacy procedural maps.
Those generated granite maps are retained for experiments but are not loaded
by the current material. Each GLB contains a 12,288 triangle near mesh and a
768 triangle far mesh. Shapes use fracture planes, coherent deformation and
centimetre-scale erosion, with welded normals. Generation is offline.

LOD hysteresis switches outward at 35 m and inward at 29 m using Lite's public
visibility API. Existing ground mesh blending and outdoor shadows include the
boulders. Havok uses 56-point convex hulls instead of render geometry.
Placement samples rocky coverage, excludes the yard/water and pine rocks, and
buries each lower edge into terrain. Source generator, manifest and notes are
kept in the repository; GLB/PNG files follow asset ignore rules.

## Validation

`tests/boulders.test.ts` checks generated geometry, normals and placement.
`tests/browser/boulders.spec.ts` checks three boulders, 2K runtime textures,
Havok hits, mesh-blending tags, LOD switching and GPU errors. Screenshots are
written to `artifacts/boulder-*.png`.
