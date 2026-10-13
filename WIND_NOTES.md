# Shared wind

The installation test page now has wind on grass, clover, dandelions, lilac
bushes and fir trees. Main-world materials are unchanged. Lake water now consumes the shared wind
with a slower response; see WATER_NOTES.md.

`src/wind-settings.ts` owns a reusable `WindState`: speed in metres/second,
travel-toward compass bearing (0 north/+Z, 90 east/+X), additional gust speed,
gust interval in seconds, gust size in metres, turbulence and a deterministic
seed. Defaults are 3 m/s toward east, up to 2 m/s extra in gusts, 8-second gust
pulses, 20-metre gust regions and turbulence 0.2. Speed is a weather input;
plant deformation is an artistic calibrated response, not structural simulation.

Gust regions advect using accumulated wind travel rather than multiplying the
current speed by elapsed time, avoiding phase jumps when speed changes. A shared
temporal pulse modulates the travelling regions. Turbulence turns the local
wind slightly, consistently for all consumers at the same world position.
`WindState.sample(x,z)` returns the local horizontal wind vector, speed and gust
strength. CPU sampling and the WGSL material plugin use the same field equations.
Parameters blend with a 0.5-second exponential time constant; bearing changes
take the shortest angular path. Disabling wind gently settles plants to rest.
Time advances while the game is paused for tuning, but does not jump on tab resume.

`src/wind.ts` uses Lite's public `enablePbrMaterialPluginVertexData` and PBR
`MaterialPlugin` MAIN_END vertex slot, after Lite has applied thin instancing.
The earlier UPDATE_WORLDPOS slot ran before the thin-instance fragment and its
matrix was overwritten; this prevented visible bending and UI speed response.
The final world position and clip position are now written after instancing,
including in depth/shadow variants. The normal-map result is rotated using an
interpolated wind rotation in the fragment shader. World-space instance roots determine gusts and
phase, so chunk boundaries and LOD switches do not restart movement. Each pair
uses the same full-LOD height. Height-weighted bending rotates the vertex world
matrix around the instance root, also rotating the shading frame. All vegetation now uses slow bending only;
independent leaf and tip flutter has been removed, including from firs, bushes
and flowers. Bark and foliage follow the same bending. Roots have zero
weight. The interpolated bending normal is an approximation, not an exact
derivative of the deformation. No extra textures, draw calls, per-plant CPU
updates or collision bodies are introduced. Fir trunk collision remains static.

Response presets make clover restrained, grass flexible, flower stems slower,
bushes gentler and firs subtle. Five UI multipliers tune those responses.
Grass and clover now have slower, gentler bending with no tip flutter. Their
wind fades smoothly from full response at 5 m to a static rest pose at 15 m,
measured from each instance root to the player camera. The same camera position
is supplied to shadow passes; shadow-camera distances never control the fade.
Distant grass and firs skip vertex deformation calculations. Firs now share
the 5-to-15-metre fade, avoiding continued motion on tiny distant needle cards.
Bushes and flowers keep their existing wind response. The global weather field remains unchanged
for future water use. Both grass LODs use identical fade and phase.

Total bend is capped at 0.42 radians. Broad bending uses slow per-plant
oscillation. The previous tip flutter caused distracting shimmer on cutout
foliage, so its shader calculations and response parameters are removed.
Specular AA remains enabled on wind materials to reduce tiny foliage highlight
flicker. Local bounds are widened to
cover maximum deformation for thin-instance culling and shadow fitting. Bounds
are deliberately conservative; tighter per-profile bounds can be profiled later.
The existing noncached CSM shadow passes reuse the wind-deformed PBR caster
materials, so bushes and tree shadows move too. Grass keeps its existing policy
of receiving shadows without casting them. Both authored LODs retain motion.

The top-bar Wind panel applies settings live and offers Reset, Save, Copy JSON
and Export JSON. Saved data uses `installation-wind-settings`, version 1, explicit
speed units and direction convention. Storage is isolated from the main world.

Water now consumes the same wind state and accumulates a slower wave
response with continuous phase. Use wind direction for ripples and a separate wave model for amplitude,
wavelength and fetch (open-water travel distance). Do not reuse plant bending
angles as wave heights. Future shelter masks can reduce wind locally around
buildings/woodland. Branch pivot masks or authored vertex weights can later
improve leaf/branch detail over this height-based first pass.

Validation includes deterministic field sampling, vector direction/turbulence,
smooth settings and calm transitions, JSON validation, vegetation regressions,
and a targeted WebGPU browser check for visible deformation, shader errors and
Wind panel Save/Copy behaviour. No production build is required for tuning.
