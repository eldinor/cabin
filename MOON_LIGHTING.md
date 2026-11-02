# Moon lighting

Outdoor scenes have a separate `outdoor-moon` directional light. It uses the
same clock as the sun, following an opposite full-moon arc. This is a gameplay
preset, not an astronomical moon phase/calendar simulation.

The source night light is cool linear RGB [0.5, 0.65, 1], with baseline intensity
below 0.055 before user strength/tint overrides, reduced by clouds and low
elevation. The current authored override is strength 3 with a cyan tint; exact
values and consolidated findings are in LIGHT_NOTES.md. It fades out in daylight.
Lights > Moon controls enable, brightness multiplier, tint and shadow casting.
Lighting also has a dedicated Enable moon shadows checkbox, synchronized with
Lights > Moon. Save settings preserves it through the shared light overrides.
The hemispheric light remains disabled by default.

Both CSM receiver buffers are initialized to finite, fully unshadowed data before
registration. Lite 1.33 evaluates disabled shadow slots even before their first
render; its zero-filled initial matrices otherwise produce invalid arithmetic
and black PBR output. This also protects a fresh night load when the sun starts
inactive. Native CSM updates replace the neutral data on first activation.

Moon shadows use native stabilized CSM: two 1024-pixel cascades, 55 m distance,
0.018 m world bias and 0.2 shadow darkness. They use the existing sun caster
selection, including trees and buildings. Moon shadow generation is disabled
when the light is off; the sun's shadows are likewise inactive at night.

A small antialiased disk and restrained halo use the same moon direction.
Both sun and moon disks use twice their original angular diameter.
The sky panorama's cloud mask occludes the disk. Water's existing sky-reflection
function includes it too. The night environment/IBL remains a separate sky fill.

Adding a second directional shadow receiver reached the WebGPU baseline limit
of 16 fragment sampled textures on terrain. `biome-colors.png` now stores linear
shoreline coverage in its unused alpha channel, replacing a separate runtime
lakebed-mask binding. RGB is unchanged. Both terrain-map generators reproduce
this packing; the separate lakebed-mask PNG remains for authoring/verification.
Lite uploads with premultiplyAlpha false, preserving RGB where alpha is zero.

Validation: lighting profile unit tests, texture-packing tests, and
`tests/browser/moon-light.spec.ts` cover night/day intensity, cold tint,
shadow on/off image differences, the Moon UI entry and GPU validation.
Comparison captures are in artifacts/moon-*.png and artifacts/moonlit-yard.png.
`tests/browser/daylight-startup.spec.ts` asserts actual foreground colour on a
fresh noon load and again after reloading directly into night.
