# Installation aerial perspective

Stage 2 of LIGHTING_UPGRADE_PLAN.md is implemented on the installation island.
The main world is unchanged.

## Behaviour and controls

- Lighting > Fog start: 12 m by default; foreground surfaces inside this interval
  receive no aerial haze.
- Lighting > Fog height falloff: 0.065 per metre. Density is multiplied by
  `exp(-falloff * height)`, referenced to yard elevation 0 m. At roughly 10.7 m
  higher elevation, local density is halved. Zero falloff gives uniform fog.
- Lighting > Aerial strength: 1 by default; zero disables aerial shading.
- Existing Fog density, Haze and time-of-day controls remain active.
- Save, Reset, Copy JSON and Export include all three controls. Version-1 saves
  written before this stage receive defaults for only the missing new fields;
  their other tuned values are preserved. Explicit invalid values are rejected.

`src/aerial-perspective.ts` integrates exponential height density analytically
over the camera ray AFTER fog start. Rising, falling and horizontal views use
the same formulation, with a stable series near zero vertical change. This keeps
high views clearer without creating a flat layer or a horizontal-ray singularity.

Near/middle-distance inscatter samples the shared sky toward the upper hemisphere
and adds restrained sun-facing warmth. At strong extinction, the whole inscatter
converges to the exact directional sky in unexposed linear HDR. The
short-path solar lobe fades out rather than adding extra light at full extinction.
There is no volumetric shadowing or shaft ray march in this pass.

## Integration and cost

The same WGSL helper shades PBR terrain, props, decals and every foliage LOD,
plus the custom water surface. Stage 3 restores linear PBR radiance through
public material hooks before applying aerial shading. Sky and water share that
unexposed HDR contract. Exposure and tone mapping run once afterward; see
HDR_NOTES.md for the Lite 1.33 hook compatibility boundary.

The built-in scene fog is disabled (mode 0) to avoid double fogging. Water's old
independent flat haze is replaced. The sky dome itself is not fogged. Debug
The yard guide now uses PBR and receives aerial shading. Local additive fire
cards remain outside aerial shading; the fire effect has a short draw range.

No new fullscreen pass, geometry, depth pass or render target is added. Outside
the clear foreground, the PBR path uses two samples from the existing sky lookup
plus analytic arithmetic. Existing plugin texture/sampler limits are checked by
the browser tests. Live material uploads receive the plugin and are rebuilt;
camera movement uses existing scene uniforms, while lighting edits dirty the
plugin's material uniforms.

At the water backdrop, an additional sky blend runs between 60% and 95% of the
active camera far plane. It softens the finite clipping edge independently of
the artist's haze strength, including when aerial shading is disabled. It uses
one extra lookup only in that distant band. Wave, refraction and seabed-edge
filtering are retained.

## Verification

- TypeScript passed.
- Ten targeted unit tests passed, including numerical comparison with ray
  integration, zero falloff, horizontal limits, foreground/disabled behaviour,
  old-save migration, clock/weather and shared-sky data.
- Aerial UI browser test passed: old-save loading, live controls, save/reset,
  panel fitting a 1440 x 900 viewport, PBR plugin presence and shoreline capture.
- Shared-sky day/dusk/night browser test and island/low-shore browser test passed.
- Inspected noon, dusk/night yard views, island overview and water shore captures.

Six-view still/turn/translation GPU samples are in
`artifacts/lighting-upgrade/aerial/results.json`; averages of the three run medians
were yard 66.78 ms, forest 53.16 ms, backlit 74.10 ms, shore 29.36 ms,
water 39.01 ms and overview 37.41 ms on Intel Gen-12LP at 1440 x 900.
These are sequential checks against the previous stage, not a controlled reversed
A/B run; lower times must not be attributed solely to aerial shading. The final
water-horizon adjustment is checked separately in `aerial-horizon/`.
That final run selected NVIDIA Ampere rather than Intel Gen-12LP (the browser's
adapter changed). Its 2–4 ms GPU samples must not be compared with the Intel
baseline or presented as an aerial-shading speedup.
