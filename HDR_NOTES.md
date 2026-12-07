# Installation linear HDR and final display transform

The existing display task now also supports display-referred 3D colour LUTs.
See SUNNY_LUT_NOTES.md for colour-space ordering, controls, defaults and cost.

Stage 3 of LIGHTING_UPGRADE_PLAN.md applies to `installations.html` only.
The main world keeps its renderer. Defaults remain noon and exposure 1.2.

## Colour contract and task order

World shading produces unexposed linear radiance, including values above 1.
Scene colour/MSAA4, its resolved colour, mesh blending, contacts and bloom use
RGBA16float. Depth resolve and transmission retain their existing ordering.

Shadow maps -> HDR scene/MSAA -> depth resolve -> mesh blending -> contacts ->
HDR bloom -> grade/exposure/contrast/tone map/sRGB -> SMAA -> fixed-sample TAA ->
canvas. Transmission grabs opaque HDR before the water draw.

`src/hdr-display.ts` replaces the former colour-grading task, so the final display
transform adds no fullscreen task. Grading operates on exposed linear colour;
contrast pivots around 0.18 before tone mapping. Exposure is applied once here.
AgX is the default; PostProcess > Tone mapping offers AgX and ACES. ACES uses
Lite's fitted matrices. Both return display-linear values before one piecewise
IEC sRGB encoding into the installation's non-sRGB swapchain format.

The AgX implementation follows our Exalted reference, with its logarithmic
range, contrast polynomial and restrained saturation recovery. This is an SDR
display output with HDR intermediate lighting, not an HDR-monitor output mode.

## Lite 1.33 material boundary

Scene image processing remains exposure 1, contrast 1, tone mapping disabled.
Lite still has inline display encoding/clamping in its PBR path. The public
material plugin hooks in `src/aerial-perspective.ts` preserve radiance before
final composition and restore it before fragment output, then apply aerial
perspective in linear HDR. `enablePbrMaterialPluginVertexData()` enables the
post-lighting NI hook. This preserves native alpha testing/blending.

Review this hook ordering on a Lite upgrade. No bundled internal Lite module is
imported. Newly uploaded PBR materials receive the plugins and rebuild normally.
The independent shared-sky GPU-device adapter remains documented in
LIGHTING_BASELINE.md.

Terrain, GLB props, foliage, decals and the yard guide use this PBR path. The
guide is now PBR. Visible sky and water sample the shared linear sky directly;
their analytic solar disk uses radiance scale 24. Water refraction and aerial
mixes stay linear without decode/re-encode steps. Fire cards decode authored
colours into linear values, with flame radiance scale 5 and ember scale 8;
smoke remains alpha blended. Existing flame shapes, ranges and point light stay.
DOM UI and the separate model utility/gizmo layer retain their normal colours.

## Bloom and saved controls

Bloom extracts HDR highlights before the display transform. The threshold UI is
in exposed HDR units (default 1.05); extraction exposure is a multiplier of the
shared lighting exposure (default multiplier 1). Default weight remains 0.035.
The `bloomControls` adapter compensates for Lite's internal threshold power:
native threshold = UI threshold ^ 2.2. The merged image remains unexposed HDR;
exposure affects extraction selection and is applied to the final image once.

PostProcess JSON is version 2 with `colorPipeline: linear-hdr`. Version-1 saves
retain compatible settings and shared exposure/contrast, mapping the old ACES
group to Tone mapping. Old display-space bloom threshold/extraction exposure
are reset to HDR defaults because their meanings differ. Weight/kernel survive.
Save, Reset and Copy JSON cover the new selector. Display or sky changes reset
TAA history for one execution through its public current-frame weight.

## Validation and limits

- TypeScript and 11 focused HDR/aerial/sky/lighting unit tests pass.
- Browser checks cover HDR formats, a rendered emissive PBR probe (>8 radiance
  after HDR composition), AgX/ACES visual difference, settings migration/save,
  resize, aerial controls, shoreline, fire, postprocess controls and gizmo drags.
- Noon, dusk, night, AgX and burning-fire captures were inspected.
- Existing MSAA4/SMAA/fixed-sample TAA remain. Motion-reprojected TAA is stage 4.

Floating-point colour increases bandwidth and storage. At 1440 x 900, estimated
additional colour-target storage is roughly 43 MiB, including MSAA and bloom
scratch targets; this excludes unchanged depth and driver/compression overhead.
Task count is unchanged.

## GPU comparison

Same Intel Gen-12LP adapter, 1440 x 900, noon defaults, wind disabled. Values are
means of three GPU run medians (still / turning / translating), in milliseconds.
Raw data and captures: `artifacts/lighting-upgrade/pre-hdr/` and `hdr/`.

| View | Before HDR | HDR | Change |
| --- | ---: | ---: | ---: |
| Yard | 69.07 | 69.89 | +1.2% |
| Forest | 56.18 | 57.24 | +1.9% |
| Backlit foliage | 77.64 | 77.02 | -0.8% |
| Northwest shore | 30.61 | 31.64 | +3.4% |
| Open water | 40.06 | 41.71 | +4.1% |
| Island overview | 39.33 | 41.16 | +4.7% |

Across these runs the grade-only task averaged 0.390 ms before, versus 1.027 ms
for the combined HDR display transform afterward. Bloom averaged 0.591 versus
0.781 ms; mesh blending 1.368 versus 1.517 ms; contacts 2.561 versus 2.679 ms.
The main scene task averaged 36.889 versus 36.373 ms, effectively unchanged.
Small differences are subject to run noise: these are sequential measurements,
not reversed multi-round A/B trials. The measured HDR cost is modest here, but
the integrated GPU remains dominated by world rendering, especially foliage.
