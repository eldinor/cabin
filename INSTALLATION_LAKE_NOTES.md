# Cabin-side lake layout

The installation test landscape remains 115×118 m, with the original 15×18 m
flat yard and 50 m of surrounding terrain on each side. The cabin and solid
props retain their placements. The lake occupies the eastern/right side and
extends through the eastern map edge; the water backdrop extends farther to
avoid a visibly cut-off horizon.

`src/installation-lake.ts` defines the shared shoreline, water level and vegetation
falloff. At the cabin's Z position the waterline is about X 7.3 m, roughly 12 m
from the cabin's eastern wall. Water is at -0.8 m relative to the 0 m yard. The
lakebed descends smoothly to -2.8 m, with softened landward banks. Inland terrain
uses separate broad Gaussian hills, low woodland between them and a low western
border, rather than a raised plateau rising away from the lake. The main hill
is northwest of the yard near (-34, 12); a second hill lies south near (-24, -43),
with smaller wooded rises farther west and north. The maximum land height is
5.2 m, keeping the complete elevation span at 8 m. Yard triangles
and its one-metre apron remain flat; boundaries extend below the lakebed.

The generated masks use Ganges River Pebbles along the shore and underwater.
Forest, grass, rock, clover, flowers, trees and bushes fade out before the water.
The yard now has 50% grass / 50% forest floor and no rock textures or stone models. Regenerate
the saved masks and preview with `npm run installations:biomes`.

Grass, rock and pebble PBR maps now share three-layer texture arrays, avoiding
the four extra samplers that separate pebble textures would require. Pebble
normal/ORM/parallax maps remain active; the Parallax panel now includes Shore.
The material uses the installation water height for pebble wetness rather than
the main world's water height.

The water surface now uses wind-driven analytic ripple normals, reflections of
the same procedural sky/clouds, and shallow scene-colour refraction of the pebble
bed. Deep water becomes opaque before the terrain edge, preserving the distant
horizon. Lighting and wind panels drive the surface; water builds/settles more
slowly than plants. Water has no collision and does not cast sun shadows.
The lake floor remains part of the Havok terrain mesh. See WATER_NOTES.md for
rendering, filtering, resize handling and current reflection limitations.

The test-page View lake button moves the player to the eastern bank; Return to
cabin restores the normal starting position. The main-world layout is untouched.
Validation: 15 terrain/biome/vegetation unit tests, TypeScript and both installation
browser checks, including lake appearance, pebble controls and GPU sampler limits.
