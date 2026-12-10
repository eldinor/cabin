# Lighting findings and current setup

Updated: 2026-11-01. Babylon Lite 1.33.0, TypeScript, Vite, WebGPU.
The installation test page is the main lighting test scene. Shared outdoor
lighting code also serves the main world. This file records the current setup;
the source files remain authoritative for exact implementation details.

## Scene lights

| Light ID | Type | Behaviour | Configured range | Default strength |
| --- | --- | --- | --- | --- |
| `outdoor-sun` | Directional | Shared solar clock; daylight only | Directional | 1 |
| `outdoor-moon` | Directional | Opposite full-moon arc; night only | Directional | 3 |
| `outdoor-ambient` | Hemispheric | Disabled by default | Global | 1, disabled |
| `bonfire-warm-light` | Point | Ignition, flicker and distance response | 4 m at original model scale | 1 |
| `cabin-wall-lamp-pointlight` | Point | Night automatically, with player override | 9 m | 0.3 |
| `cabin-interior-pointlight` | Point | Night automatically; independent of wall switch | 5 m | 1 |
| `street-lamp-pointlight` | Point | Night automatically | 12 m when range override is null | 0.7 |

Strength is a multiplier on the controller's base intensity, not an absolute
intensity. At full night the wall lamp uses `12 * 0.3 = 3.6`, the street lamp
uses `18 * 0.7 = 12.6`, and the interior uses 6. Bonfire output varies with its
effect. Moon baseline intensity depends on elevation/clouds and stays below
0.055 **before** its current strength multiplier of 3 is applied.

Current authored overrides:

```json
{
  "outdoor-moon": {
    "enabled": true,
    "strength": 3,
    "tint": [0.000005077051900661759, 0.9913928435929399, 0.9573695761995268],
    "range": null
  },
  "cabin-wall-lamp-pointlight": {
    "enabled": true,
    "strength": 0.3,
    "tint": [0, 1, 0.6730490732809419],
    "range": 9
  },
  "street-lamp-pointlight": {
    "enabled": true,
    "strength": 0.7,
    "tint": [1, 1, 1],
    "range": null,
    "offset": [-0.5448575343705389, -0.10259466672875117, 0]
  }
}
```

Tint multiplies the source linear RGB colour. It does not replace that colour.
The moon's source is `[0.5, 0.65, 1]`; the authored tint makes its current light
more cyan. The street source is `[1, 0.85, 0.65]`, the wall source is
`[1, 0.72, 0.43]`, and the amber interior source is `[1, 0.55, 0.15]`.
Fixture emissive surfaces are controlled separately from light tint/brightness.

## Clock, sky and night response

- Default time is noon, 12:00; default exposure is 1.2.
- Sun, moon, sky, environment light, fog and automatic lamps share one clock.
- Moon direction is opposite the sun. This is a full-moon gameplay preset,
  without lunar phases, dates or astronomical simulation.
- Moon lighting weakens with cloud cover and low elevation, and fades out by
  day. It is a real directional PBR light, rather than hemispheric night fill.
- Automatic lamps fade as solar direction Y crosses -0.08 to +0.04. Activation
  follows solar elevation rather than hardcoded clock hours.
- Sun and moon disks have twice their original angular diameter. The moon has
  a restrained halo. Cloud coverage occludes both disks; water's existing sky
  reflection function includes the disks too.
- Night environment/IBL remains separate from moon direct lighting. Disabling
  the hemispheric light does not disable environment illumination.
- Light output is linear HDR. Exposure, tone mapping and colour grading belong
  to the display pipeline; changing exposure is different from changing a lamp.

## Panels and interaction

**Lights** lists all scene lights and provides enable, brightness multiplier,
colour tint, applicable range, shadow toggles, live intensity/position, reset,
Save settings, Copy JSON and Export JSON.

Dawn (6.5), Day (12), Dusk (18) and Night (0) presets, plus a numeric hour input,
also appear in Lights. These change the same clock used by Lighting and pause
automatic cycling. Lights Save settings saves both light adjustments and time.

Lighting has a dedicated **Enable moon shadows** checkbox. It controls the same
state as Lights > Moon > Cast shadows. Lighting Save settings preserves that
moon setting through the shared light-override store.

For point/spot lights, **Move light** attaches a position gizmo with axis arrows
and planar handles. Pointer lock is off; right-drag looks and WASD moves the
camera. Finish moving or close the panel to detach it. Sun, moon and ambient
lights have no move gizmo: their relevant direction follows the lighting system.

Gizmo edits store an additive offset in **world metres**, separate from the
model-driven emitter position. Lamp movement updates cannot snap it back.
Moving/rotating the fixture still updates its source position; the saved offset
retains its world axes. Reset position clears the offset; Reset selected restores
the full authored preset, including any default offset.

When walking, look at the cabin wall lamp within 3.5 m to see Press F. A physics
ray must hit the fixture, so intervening meshes block the interaction. F toggles
on/off at any time of day; key repeats and typing in UI controls are ignored.
The wall lamp follows the night cycle until first switched manually. That manual
choice persists for the session until reload. It does not switch the separate
interior light. Door and bonfire interactions remain available on their targets.

Settings live in `installation-scene-lights` and
`installation-lighting-settings` in localStorage. Light JSON may contain
`enabled`, `strength`, `tint`, `range`, `offset` and `shadows`. A null range uses
the source controller's range. Named preset revisions migrate newly accepted
defaults once, while allowing subsequent saved edits.

## Native directional shadows

| Light | Cascades | Resolution per cascade | Distance | World bias | Darkness |
| --- | --- | --- | --- | --- | --- |
| Sun | 2 | 2048 | 75 m | 0.015 m | 0.16 |
| Moon | 2 | 1024 | 55 m | 0.018 m | 0.2 |

Both use stabilized cascades. Moon shares the sun's existing caster selection,
including buildings and tree meshes, with simplified vegetation LOD selection.
Grass receives these shadows without adding its own dense caster workload.
Generators stop rendering when their light is inactive or its shadows are
disabled. Their resources/receiver bindings remain allocated.

### Black daylight regression and fix

Adding the moon exposed a Lite 1.33 startup problem: an inactive CSM generator
skips its first matrix upload, but PBR still evaluates its immutable shadow slot.
Zero-filled matrices/cascade counts produce invalid divisions/coordinates.
Those values contaminate lighting even when the corresponding light intensity
is zero, leaving black silhouettes against a correctly rendered sky.

`initialize-csm-receiver.ts` seeds **both** generators before registration with
finite identity transforms, valid cascade splits/lengths and fully unshadowed
receiver data. The native generator replaces it on first activation. Seeding
both handles a fresh daytime load with inactive moon and a fresh night load with
inactive sun. Checking only light intensity or console errors did not catch
this; regression tests now assert actual foreground colour at startup.

## Custom point-light shadows

Lite 1.33 supports native spot/directional shadows, but not native point-light
shadows. Wide spotlights were tried for the fixtures; point-light spread was
preferred. The wall and street lamps therefore retain point lights and use our
custom omnidirectional shadow prototype.

- Six 90-degree views per lamp, 256 x 256 pixels per face.
- Shadow near plane 0.12 m; volume extends 16 m, fading from 14 to 16 m. This
  volume is separate from the light's configured range.
- Four depth comparisons soften edges. Receiver normal offset is 0.025 m,
  with a small reverse-Z depth bias.
- Twelve faces share RGBA16F depth-value and depth32float attachment arrays,
  approximately 9 MiB total. Receivers use one texture-array binding.
- Only each target lamp's direct PBR diffuse/specular contribution is reduced;
  environment light, other lamps and emissive surfaces remain independent.
- Nearby opaque, non-instanced props/buildings cast. Terrain, grass, trees,
  shrubs, decals and transparent surfaces do not cast in this first point-light
  pass. Terrain and vegetation still receive solid-object shadows.
- The interior light is currently shadowless and restricted to cabin mesh IDs,
  preventing its room fill from spilling onto outside terrain and vegetation.

Maps cache while lights and casters stay unchanged. Walking the camera does not
regenerate them. Model/light edits, moving doors, caster visibility changes and
reactivation invalidate relevant maps. Preparation runs after scene callbacks
and before face rendering, so positions and matrices agree in the same frame.
World bounds are cached by mesh transform version. Off lamps skip generation
and sampling; active receivers still pay sampling cost with cached maps.

The first GPU benchmark was **inconclusive**: medians drifted from about 27 ms
to 12 ms across off/on/on/off runs. This is not a reliable overhead estimate or
an FPS improvement claim. Refreshes and animated doors cost more than cached
frames. A repeatable benchmark is available with
`CABIN_BENCHMARK_POINT_SHADOWS=1` when running the point-shadow browser test.
Results are written to `artifacts/point-lamp-shadows-benchmark.json`.

## Other fixes and findings

**Colour controls becoming ineffective:** Lite's diffuse-colour setter mutates
the existing RGB array. Keeping that array as the untinted baseline meant
repeated edits multiplied already modified colours, eventually reaching black.
Baseline/controller RGB arrays are now copied. Red/green/blue/black/white edit
sequences recover the original colour. Inputs commit only their changed field,
so an unfinished numeric entry does not block unrelated controls.

**Street bulb blinking at distance:** its point-light position and intensity
stayed steady during movement checks. The supplied luminous glass used BLEND
at about 7.4% opacity. Its runtime material is now an opaque, rough, nonmetallic
emissive diffuser with specular AA, avoiding the nearly transparent bulb's
sorting/coverage instability. The source GLB is unchanged.

**Terrain texture budget:** adding a second directional shadow receiver exceeded
the WebGPU baseline limit of 16 fragment sampled textures. Shoreline coverage is
now packed into `biome-colors.png` alpha, removing the separate runtime lakebed
mask binding while preserving RGB. Alpha is linear even on an sRGB texture.
Lite uploads with premultiplyAlpha false, preserving land RGB where alpha is
zero. Both map generators reproduce the packing; separate lakebed-mask PNGs
remain for authoring and verification. Regenerate with
`scripts/generate-installation-biomes.mjs` and `scripts/generate-terrain-maps.mjs`.

**Clustered lights:** installed Lite supports GPU-clustered point and spot lights.
We currently use regular scene lights. Clustering can help with many local
lights; it does not remove shadow-map generation or receiver sampling costs.

## Implementation and upgrade boundaries

Core files: `lighting-settings.ts`, `outdoor-lighting.ts`, `atmosphere.ts`,
`sky.ts`, `scene-light-controls.ts`, `lights-panel.ts`, `lighting-panel.ts`,
`wall-lamp.ts`, `street-lamp-light.ts`, `cabin-interior-light.ts`,
`point-lamp-shadows.ts`, `point-shadow-target.ts`, `initialize-csm-receiver.ts`.

No installed engine files are modified. Recheck these boundaries on a Lite upgrade:

- GPU device access and eager RenderTarget array-layer attachment layout.
- Runtime float-array sampler support beyond the narrower public sampler type.
- Shader-local PBR BRDF names used by the point-shadow receiver hook.
- The native CSM receiver's 80-float uniform-buffer layout used for safe startup.
- Terrain sampled-texture/sampler limits with all lighting plugins enabled.

Further algorithm details are in `POINT_LAMP_SHADOWS.md` and `MOON_LIGHTING.md`.

## Validation

- `tests/lighting.test.ts`: clock, solar/moon direction and intensity profiles.
- `tests/scene-light-controls.test.ts`: stable colour baselines, multipliers,
  automatic shutoff, offsets and disabled ambient defaults.
- `tests/terrain-texture-packing.test.ts`: shoreline alpha matches source masks.
- `tests/browser/daylight-startup.spec.ts`: visible daytime foreground before
  moon activation, followed by a fresh direct-to-night reload.
- `tests/browser/moon-light.spec.ts`: moon/day response, shadow image comparison,
  both shadow toggles, time presets, persistence and GPU validation.
- `tests/browser/wall-lamp.spec.ts`: lamp placement, day/night behaviour, F toggle,
  gizmo dragging, colour recovery, interior light and scene-light UI.
- `tests/browser/street-lamp-stability.spec.ts`: steady source while moving and
  opaque bulb material.
- `tests/browser/point-lamp-shadows.spec.ts`: visible occlusion, camera-independent
  caching, model invalidation and shadow switches; optional GPU benchmark.

Relevant captures are under `artifacts/`: daylight/night startup, sun/moon disk,
moon shadows on/off, point shadows on/off, interior light and the Lights gizmo.
Use targeted checks after meaningful changes; a full build/browser run is not
needed for every reversible preset edit.
