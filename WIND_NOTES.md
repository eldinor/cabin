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

Response presets keep clover restrained, grass flexible and bushes visibly
responsive alongside firs. Five UI multipliers tune those responses.
Grass and clover now have slower, gentler bending with no tip flutter. Their
wind fades smoothly from full response at 5 m to a static rest pose at 15 m,
measured from each instance root to the player camera. The same camera position
is supplied to shadow passes; shadow-camera distances never control the fade.
Distant grass skips vertex deformation calculations after 15 m. Fir wind now
fades from 25 to 70 m, including a broad, gentle bend on distant impostors.
There is no individual needle flutter. Bushes and flowers keep their distance
behavior. The global weather field also drives water. Both grass LODs use
identical fade and phase.

Total bend approaches a safe 0.42 radians through a smooth high-wind response
curve instead of an abrupt clamp. Broad bending uses slow per-plant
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
## Earlier fir response tuning — 2026-11-13 (superseded below)

Both installation pages share this tuning. Tree bend response is now 0.018
(was 0.010), and coherent sway frequency is 0.45 rad/s (was 0.25), approximately
a 14-second cycle instead of 25 seconds. Tree sway varies from 0.24 to 1.0.
Stem weight was reduced from 0.60 to 0.35 to compensate for the bend increase:
maximum trunk bending stays approximately at the previous level. Foliage gets
stronger slow branch movement, starting lower in the crown, with maximum response
away from the stem. This changes vertex deformation, not the shared weather speed.

Roots/lower trunk remain anchored. Grass, bushes, flowers, clover and water retain
their responses. There is no individual needle/leaf flutter. The existing 20-50 m
tree wind fade, stationary distant impostors and 0.42-radian cap remain. No new
passes, geometry, colliders or textures are added. Saved Trees response still
multiplies the effect: zero remains still; Wind speed and gust controls remain live.

Verification: TypeScript and the three shared WindState unit tests passed. A
focused browser test on the 1K installation compares frozen fir-crown frames
under calm conditions and default 3 m/s wind with 2 m/s gusts, checking visible
motion above the calm baseline and no GPU shader errors. Both installation
pages import this same wind module.

## Current fir and high-speed response — 2026-11-13

The follow-up report found near-static firs and little apparent change between
UI speeds 9 and 18. Two limitations mattered: the hard angle clamp made stronger
plant response flatten, and distant fir impostors had no wind plugin at all.
The original focused check forced full geometry and therefore missed the normal
distant LOD behavior. The updated check exercises the ordinary LOD settings.

- Tree response is 0.035. Stem weight is 0.18, keeping the maximum trunk component
  approximately at its earlier level. Radial branch flexibility now applies to
  both woody branch geometry and needles, avoiding a stiff branch skeleton under
  moving foliage. Central stems remain stiff and roots stay fixed.
- Light wind below 0.24 radians of requested bend is unchanged by limiting.
  Above that, the curve approaches 0.42 smoothly. For the default tree response,
  9 versus 18 m/s produces approximately 0.301 versus 0.399 radians before local
  crown weights and sway. This is artistic response, not a structural simulation.
- Tree oscillation uses accumulated wind travel in addition to elapsed time,
  so faster wind also changes motion pace without multiplying the entire clock
  by the newly chosen speed. Grass/bush oscillation timing remains unchanged.
- Fir geometry and impostors fade wind from 25 to 70 m. Existing draw distances
  still apply. Impostors use a gentle, rooted whole-card crown offset, with
  unchanged atlas UVs, facing selection and alpha. No leaf flutter is restored.
- Bounds already cover the 0.42-radian envelope. Impostor bounds now also include
  wind padding. Trunk colliders, geometry LOD thresholds and draw counts are retained.
- The soft limiter applies to all plant types; their light-wind bending remains
  unchanged. Global wind/weather settings and water response are retained.

Validation: TypeScript, four wind unit tests, and the focused browser check pass.
The check compares calm/default wind, changes the actual UI speed input to 9 and
18 and confirms visible differences on both geometry and a distant fir impostor.
It also verifies that the distant crown animates over time and no GPU shader
warnings occur. Comparison screenshots are in `artifacts/fir-wind/`.

## Local branch flex — 2026-11-13

The next visual review found broad tree movement readable but branches still
apparently stiff. The old branch term only varied rotation around the tree base,
and its height fade suppressed most branches below roughly 12% of tree height.
Inspection of the prepared fir confirmed actual woody branch geometry in the
bark meshes (not just branch markings on needle cards).

Geometry LOD0 and LOD1 now combine restrained stem/crown follow with local branch
flex around a stem-height pivot. Flex increases with radial reach; lower-crown
activation spans 2.5%-20% of tree height. A slow, continuous phase varies by
branch direction and height and follows the shared wind field. Bark and needle
vertices sample the same deformation. This is a procedural approximation, not
an authored bone rig or per-branch structural simulation.

The branch term lifts/droops the branch away from its stem-height pivot, giving
visible motion along its length. Normal shading and shadow positions follow
both stem and branch deformation. Central stems and roots remain restrained;
there is no per-needle flutter. Crown follow and branch flex share a conservative
bend budget under the existing padded bounds. Physics and instance placement do
not animate. Impostors retain whole-crown motion; a single distant atlas image
cannot articulate its baked individual branches.

Verification: TypeScript, six wind/impostor unit tests, and the fir-wind browser
check. The browser check now also hides needle cards and compares the actual
low woody branch geometry at 3 m/s, as well as near/far UI speeds 9 and 18.
Screenshots `artifacts/fir-wind/branches-a.png` and `branches-b.png` isolate bark.

## Low vegetation balance - 2026-11-14

After strengthening fir motion, bushes and especially grass read too static.
Their earlier sway only varied from 0.44 to 1.0 around a steady lean. Non-tree
sway now varies from 0.10 to 1.0, with a slow travelling phase driven by the
same accumulated wind travel as trees (no phase jump when changing speed).

Bend/frequency presets are grass 0.070/0.90, clover 0.050/0.75, flowers
0.060/0.65 and bushes 0.055/0.65; firs remain 0.035/0.45. Frequency is the
coefficient of elapsed seconds in the shader phase, not cycles per second.
This increases coherent stem motion rather than adding leaf/tip flutter.
Roots remain anchored, bark and foliage stay aligned, grass/clover retain the
5-15 m fade, and the existing soft angle limit and padded bounds still apply.
Saved UI multipliers continue to work; water and tree tuning are unchanged.

Validation: TypeScript and six wind/impostor unit tests passed. No full build
or browser benchmark was run for this tuning pass; visual balance needs review
in the scene.

