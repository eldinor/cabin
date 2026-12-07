# Installation lake water

Stage 3: water reflection, refraction, absorption and aerial shading now compose
unexposed linear HDR. Sky samples need no display-colour conversion, and water
uses the same final AgX/ACES transform as the world. See HDR_NOTES.md. Existing
wave filtering and shallow-angle seabed safeguards are retained.

Height-dependent aerial perspective now replaces the water's independent flat
haze. The same function shades terrain, props and foliage; the far water backdrop
also blends into the shared sky before the active camera far plane. Details and
controls: AERIAL_NOTES.md. Refraction/shoreline safeguards remain active.

Shared-sky update: water reflections now sample the same worker-baked linear
panorama as the visible sky and PBR environment, with the analytic sun disk added
separately. Repeated procedural cloud-noise evaluation is removed from the water
fragment shader. Existing refraction, waves and the shallow-angle seabed-edge
fix remain. See LIGHTING_BASELINE.md for the colour audit and GPU comparison.

The test-page lake now uses a custom Lite WGSL water material instead of the
flat Standard material. Terrain, shoreline and water level remain unchanged.
The lake sheet still extends beyond the terrain to maintain the horizon.

Three analytic wave gradients produce broad ripples and small crossing waves.
Wave phase is accumulated, avoiding time-times-changing-speed phase jumps.
`src/water-motion.ts` filters mean wind speed, gust amplitude and bearing with
a five-second time constant, so water builds and settles more slowly than plants.
The Wind panel drives both systems. Local gusts use the shared wind clock,
travel, seed, interval and size; water uses its slower direction response.
Turbulence adds crossing-wave strength. Disabling wind eventually flattens the
normal field; it does not stop the phase clock abruptly.

The smallest ripples fade between 8 and 35 m. Screen-space derivative filtering
attenuates wave gradients when their wavelengths become subpixel. Waves modify
shading normals only in this pass; the water geometry remains at -0.8 m and
does not displace the terrain or change Havok collision. No swimming or buoyancy
is added. The water mesh is not pickable or collidable.

Sky reflections reuse `CLOUD_SKY_WGSL` from `src/sky.ts`, including the actual
visible cloud pattern, sun direction, colours and exposure. Fresnel reflectance
uses a water-like normal-incidence value of 0.0204. A restrained sun highlight
responds to sun intensity, cloud cover and wave strength. Reflections follow the
Lighting panel/day clock, including the brighter dusk and night ambient settings.
These are sky reflections: trees, buildings and props are not reflected yet.
Caching the procedural reflected sky is a possible later GPU optimization.

Refraction uses Lite's public `enableRenderTaskTransmission` with `linear:false`,
one opaque-scene grab per frame and mip generation disabled. The existing MSAA
target, ACES-in-material colour and post-processing stack remain unchanged.
Lite 1.33 uses a fixed 1024x1024 colour grab, resampling the render target into it.
Custom water shading decodes this display-space colour before absorption and
reflection blending, then returns display colour for the existing grading pass.
The grab is rebound when its texture identity changes, including after resize.
A tiny owned placeholder supports initial material registration and is released
on scene disposal.

Near the bank, shallow water refracts the Ganges-pebble lakebed with a small
normal-dependent distortion. The analytic lake depth drives coloured absorption;
water becomes deeper blue/green rather than uniformly transparent. Surface
movement fades at the shore, and a short colour transition softens the waterline.
Beyond 8 to 22 m inward from the shore, transmission blends into opaque deep
water so the finite terrain edge cannot show through. Distance haze blends the
water toward the current sky horizon. The transparent render classification is
used to obtain a scene grab. Deep water returns alpha 1 after compositing; the
bank fades over at least 0.75 m or two screen pixels, blending against the actual
MSAA scene rather than re-pasting the lower-resolution colour grab. Ripple
normals and refraction distortion fade out below 8 cm depth and reach full
response at 35 cm. This keeps the very shallow lip still and reduces shoreline
shimmer from moving pebble samples and a thin intersection edge.

Projection stability: water and sky now use the same `scene.viewProjection`
as PBR terrain/trees. The shader-system camera matrix did not include native
TAA's subpixel projection offset, creating a moving depth mismatch at the shore.
TAA now uses one fixed sample rather than cycling offsets; see ATMOSPHERE_NOTES.md
for the temporal supersampling tradeoff.

Shore lapping: the sheet now has extra geometry only along the bank (0.4 m
across, roughly 1 m along it), with coarse spans offshore. Broad waves travel
toward the bank at 1.2 times the integrated water phase, with up to 4 cm vertical relief
driven by filtered wind energy. Relief fades out 3-9 m offshore. Normals follow
the same displacement; shallow refraction remains suppressed. Water opacity
also follows wave height and fades before the sheet touches the lakebed, giving
slow advance/retreat without an exposed hard depth edge. This is an artistic
lapping approximation, not fluid simulation; it does not add foam or collision.

Current approximations: shoreline/depth match the procedural basin rather than
arbitrary edited underwater geometry; no screen-space depth ray marching, object
reflections, foam, caustics or underwater-camera shading is implemented. Add
those only when their visual benefit justifies their cost.

Validation covers gradual water response and bearing/phase continuity, existing
terrain/shore/vegetation tests, visible lake appearance, shared Wind-panel speed
and direction, day/night brightness, grab replacement on resize, GPU errors,
plant wind isolation, post-processing and repeated model-gizmo picking.
