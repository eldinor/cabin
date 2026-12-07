# Installation lighting audit and shared-sky pass

## Scope and baseline

Implementation starts with stages 0 and 1 of LIGHTING_UPGRADE_PLAN.md. The main
world is unchanged. Reference application: exalted-sandbox, read-only inspection.

`scripts/benchmark-lighting.mjs` captures six fixed views at 1440 x 900 with fresh
storage, noon defaults and wind disabled. Each view measures 60 frames while
still, turning and translating the camera at 2 m/s; loading and initial settling
are excluded. This measures camera movement rather than character physics.
Results include raw GPU/task timestamps, adapter identity and exact camera poses.

Baseline captures and timings: `artifacts/lighting-upgrade/baseline/`.
Final shared-sky comparison: `artifacts/lighting-upgrade/shared-sky-final/`.
The intermediate `shared-sky/` run used a smaller synchronous lookup and is not
the final implementation. These are sequential before/after runs, not a reversed
multi-round A/B benchmark; small differences may reflect timing variance.

## Colour contract before and after stage 1

| Element / buffer | Colour space and processing |
| --- | --- |
| GLB, terrain, foliage, decals | Lite PBR calculates linear lighting, then material image processing applies exposure, ACES and display encoding |
| Scene beauty | Four-sample MSAA, swapchain-format colour; resolved to a single-sample target, with depth resolved separately |
| Water transmission grab | `linear:false`; opaque scene display colours, not untouched HDR radiance |
| Water shader | Decodes grabbed display colours for absorption, combines sky reflection, encodes its result; retains existing filtering and shoreline safeguards |
| Visible sky | Custom shader emits display colour; stage 1 samples a linear lookup and applies its existing sky display treatment |
| Mesh blending | Auxiliary geometry/proxy pass plus blend task; current composition consumes the display-colour beauty path |
| Contacts / grade | Display-colour composition; grade explicitly decodes and encodes around its adjustments |
| SMAA / bloom | Operate after material tone mapping; bloom is not yet HDR extraction |
| TAA | Floating-point history holds already display-encoded source values; current accumulation resets during camera movement |
| Fire | Custom flame, smoke and ember shaders plus a warm point light; must be audited for linear output during the future HDR migration |
| UI / model gizmos | DOM controls remain outside world postprocessing; utility overlay retains its separate rendering and picking path |

Changing the sky source does not silently convert this into an HDR pipeline.
The later HDR stage must change all relevant producers and consumers together.

## Shared-sky implementation

- `src/sky-model.ts` evaluates the established art-directed sky/cloud model in
  linear radiance. Exposure is excluded from the bake. The lower hemisphere is
  subdued ground bounce rather than a duplicated bright horizon.
- `src/sky-worker.ts` and `src/sky-baker.ts` bake a 512 x 256 panorama, half-float
  upload data and diffuse SH in a worker. Transferable buffers avoid copying the
  bake back to the main thread. Worker termination rejects outstanding jobs.
- `src/shared-sky.ts` initializes Lite's public HDR environment once. It keeps
  the environment identity, BRDF, panorama and specular cube allocations stable.
  Existing scene image-processing settings are restored after loader setup.
- A cached compute pipeline updates the 64-pixel cubemap and its seven mip levels
  from the same panorama. Rougher levels use 64 GGX samples per texel, with Lite's
  roughness-to-LOD convention. Diffuse SH uses Lite's coefficient convention.
- The visible sky and water reflections sample the exact same panorama. Cloud
  alpha masks the separate analytic sun disk. The disk is omitted from diffuse
  and specular environment data because the sun light already supplies direct
  illumination; broad sun-facing sky glow is retained.
- Existing clock/cloud/haze profiles remain the authoritative art controls for
  sun, sky colours and cloud attenuation. This pass does not port Exalted's full
  physical scattering integral or its snow-specific bounce solver.
- Hemispheric daytime fill is reduced to 65% of its former value so the new
  directional sky irradiance does more of the lighting. Night fill is retained.
- Edits are coalesced over 350 ms; updates do not overlap. Auto-cycle requests a
  sky update each second. Exposure-only edits do not rebake the panorama or IBL.
- The shared lookup removes repeated cloud-noise evaluation from sky and water
  fragments. No new fullscreen render pass is added.

The cached panorama is about 1 MiB; the 64-pixel half-float cubemap including mips
is about 256 KiB. Worker bake arrays are additional transient CPU memory. LUT
sampling trades some procedural cloud detail for stable filtered detail.

## Compatibility and limits

Lite 1.33 exposes environment GPU textures but no public GPU queue getter.
`skyDevice()` is the single isolated adapter accessing `engine._device`, guarded
at runtime. It must be reviewed on a Lite upgrade. No bundled internal Lite
modules are imported and no Babylon Core dependency is added.

Scene disposal releases the worker, panorama, compute parameter buffers and
temporary HDR URL; Lite retains ownership of its environment/BRDF disposal.
Full device-loss recovery of the custom panorama/compute resources is not yet
implemented. The HDR recovery source stays alive until scene disposal.

Stages 2 and 3 are now implemented; see AERIAL_NOTES.md and HDR_NOTES.md for the
current renderer. The colour audit here records the stage-0/1 baseline, not the
current HDR contract. Camera-reprojected TAA is the next stage. Shadow cascades
and existing spatial AA remain.

## Validation

- TypeScript check.
- Lighting/sky unit checks cover clock/weather behaviour, finite day/night sky,
  exposure independence, longitude continuity and RGBE/half-float upload data.
- Shared-sky browser check covers live dusk/night edits, unchanged GPU texture
  identities, valid SH, exposure-only updates and shader validation errors.
- Island and lake browser checks cover shoreline views and refraction.
- Noon, dusk and night yard captures inspected manually.

## First-stage GPU comparison

Intel Gen-12LP, 1440 x 900. Each number is the mean of three run medians
(still / turn / camera translation), in milliseconds:

| View | Baseline | Shared sky | Change |
| --- | ---: | ---: | ---: |
| Yard | 75.48 | 74.92 | -0.7% |
| Forest | 65.51 | 61.25 | -6.5% |
| Backlit foliage | 87.07 | 83.17 | -4.5% |
| Northwest shore | 39.54 | 32.83 | -17.0% |
| Open water | 50.05 | 42.83 | -14.4% |
| Island overview | 49.84 | 37.25 | -25.3% |

The yard result is effectively unchanged; larger reductions occur where sky
and water previously evaluated procedural clouds across more pixels. These runs
measure steady-state rendering, not the occasional worker/environment refresh.
Do not interpret small differences as a guaranteed gain or infer general
hardware performance from this integrated-GPU run.
