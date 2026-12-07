# Outdoor atmosphere and anti-aliasing

Current renderer: stages 1–3 are active. See HDR_NOTES.md for the authoritative
linear HDR colour contract, final AgX/ACES transform, bloom and settings migration.
The older initial-preset sections below describe historical implementation.

Stage 2 adds shared height-dependent aerial shading inside PBR and water shaders,
replacing native distance fog. See AERIAL_NOTES.md for controls and validation.
No new fullscreen pass is added. Stage 3 now performs this shading in linear HDR,
so the historical fog and per-material display-transform descriptions are superseded.

Current shared-sky stage: see LIGHTING_BASELINE.md for the audited colour contract,
implementation, limitations and before/after GPU results. Visible sky, water and
PBR environment lighting now share one worker-baked 512 x 256 linear panorama;
day/night control is active. Default time is noon and exposure is 1.2. The earlier
initial-preset description below is historical where it conflicts with that audit.

First pass is enabled on `installations.html`. The main world keeps its previous
lighting for now. Reusable setup lives in `src/atmosphere.ts`.

Visual direction is a muted northern outdoor scene inspired by the official
[Road to Vostok imagery](https://store.steampowered.com/app/1963610/Road_to_Vostok/).
This is our initial interpretation: cool ambient sky, lightly warm sunlight,
readable shadows, distant haze and restrained bloom. It is a static daytime
preset; weather, volumetric lighting and a day/night cycle are future work.

## Lighting

- Lite procedural Rayleigh/Mie sky supplies a 128px cubemap and diffuse irradiance.
  Sky settings: luminance 0.9, turbidity 7, Rayleigh 1.4, Mie 0.008, directionality 0.75.
- Visible sky uses a separate camera-centred dome (`src/sky.ts`), with all color
  and cloud sampling based on normalized viewing direction. It has no cube-face
  UVs, terrain fog, direct lighting or depth writes; reverse-Z far depth keeps
  it behind the world. This removes the rectangular boundaries visible overhead
  with the previous PBR cube. The original atmospheric probe still lights props.
- Clouds use five-octave procedural noise, domain warping, soft shaded edges and
  a horizon fade. This first pass is static and uses no image assets. These are
  sky-layer clouds, not volumetric clouds, and they do not cast moving cloud shadows
  or update the environment probe. Weather animation is future work.
- Warm directional sun: intensity 1.55, direction `[-0.55, -0.62, 0.35]`.
- Cool hemispheric fill: intensity 0.24, subdued ground bounce.
- Exponential-squared fog: density 0.0045, color `[0.64, 0.69, 0.72]`.
- Two stabilized 2048px shadow cascades, 75 m range, blended cascade transition.
  Buildings, rocks and fir LOD0 cast shadows. Grass and clover receive shadows;
  their thousands of instances do not add shadow caster draws.
- ACES tone mapping is applied inside Lite's PBR material shaders, with exposure
  1 and contrast 1.08. The post-process inputs already contain display colours;
  this is not a separate linear HDR tone-mapping pipeline.

`public/lighting/brdf-lut.png` is the original lookup texture from the official
[Babylon Lite repository](https://github.com/BabylonJS/Babylon-Lite/blob/master/packages/babylon-lite/assets/brdf-lut.png).
It is stored locally; runtime has no external asset dependency.

## Frame graph

The default scene pass is disabled to avoid rendering twice. Explicit task order:
shadow maps → scene color/depth → contact shadows → color grading → SMAA → bloom → TAA → canvas.
DOM panels remain outside post-processing; model gizmos render via their normal
utility-layer overlay. Render targets follow the engine's live canvas dimensions.
The engine surface uses `msaaSamples: 1`: Lite's MSAA utility-overlay path expects
a base scene MSAA resolve pass, which our explicit post-process graph does not
have. Single-sample overlays preserve the TAA output and keep both gizmos visible.

The Model editor disables picking on the inactive Move/Rotate handles, including
invisible colliders. `src/gizmo-pointer.ts` replaces Lite 1.33's asynchronous GPU
pointer dispatcher with synchronous triangle ray picking for gizmo meshes only.
This prevents late drag starts after pointer-up and queued hover picks delaying
clicks. Pointer capture, release/cancel and hover events still drive Lite's gizmos.
World-model selection continues to use the GPU picker. The adapter's two internal
compatibility fields (`_disposePointer`, `_colliders`) should be reviewed on a Lite
upgrade. Copy JSON shares Export JSON's serialization and excludes GLB blobs.

- SMAA: luma threshold 0.05, 24 search steps.
- Bloom: threshold 0.9, weight 0.035, kernel 32, half-resolution extraction/blur.
- TAA: eight Halton samples, current-frame blend factor 0.15.

Contact shadows use Lite's native screen-space task at half resolution, six ray
steps, 0.2 m maximum ray length and intensity 0.2. Bias is 8 mm, thickness 5.5 cm,
normal bias 1.5 cm, with eight temporal samples and a 0.2 history update weight.
The neutral, slightly cool tint keeps the maximum darkening restrained. This
supplements the existing cascaded sun shadows with short-range surface contacts;
off-screen occluders cannot contribute. It uses scene depth, so foliage cutouts
can contribute contacts but the sky at reverse-Z far depth is excluded.

`src/color-grading.ts` adds one texture-only fullscreen pass, converting the
existing display-space scene colors into linear space for grading and back to
display space afterwards. Saturation is 0.94 and overall grade strength is 0.65,
with gently cooler lifted shadows and lightly warmer highlights. It does not
repeat ACES tone mapping or add film grain, blur or chromatic aberration. Settings
are in `OUTDOOR_GRADE`; no lookup texture or external asset is required.

The contact composite uses a surface-relative sampled render target. Its texture
facade and grading bindings follow canvas resizes, and their resources are tied
to scene disposal. DOM panels and gizmos render after the graded world. Browser
checks compare both effects on/off, check half-resolution output and verify resize
without GPU errors; the installation regression also checks gizmo visibility.
No production build or frame-rate benchmark was run.

**Lite 1.33 TAA has no motion-vector reprojection or neighbourhood history
clamping.** `disableOnCameraMove: true` resets history on movement/turning; SMAA
handles moving views and TAA accumulates when the camera settles. Turning that
reset off causes trailing/ghosting. Moving objects such as the door are not
individually reprojected, so faint trails during a stationary view remain possible.
Full temporal reconstruction while walking requires a more advanced TAA pass.

Shore/needle stability: native TAA now uses `samples: 1`, a fixed Halton offset
rather than a cycling eight-frame projection. MSAA 4x and SMAA still provide
spatial antialiasing; stationary history smoothing remains enabled. This sacrifices
temporal supersampling until reprojection can handle moving views without
exposing sample changes in fine needles. Custom sky and water vertices now use
`scene.viewProjection`, matching the PBR projection rather than the independent,
unjittered shader-system matrices. This also removes relative motion at the
water/terrain depth intersection. A still-camera regression compares two images
with wind disabled to check that tree silhouettes remain stable.

## Texture-slot budget

Grass, rock and pebble maps share four three-layer texture arrays. Shore blending
therefore adds only the lake mask, keeping terrain, sky IBL and shadows within
baseline WebGPU limits. The installation lake now uses the pebble layer; both
pages retain their own shoreline maps and water heights. Optional `shore: false`
consumers can still omit the lake-mask binding and shore shader sampling.

Validated with TypeScript and the installation browser regression: render task
order, TAA settings, shader errors, a rendered screenshot, model transforms/saves,
gizmos, walking and isolation from the main world. No production build was run.

Foliage stability update: outdoor-scene now renders to a 4x MSAA target and
resolves colour to the existing single-sample target. outdoor-depth-resolve
resolves its depth before contact shadows. Engine swapchain stays single-sample
for utility-layer gizmos; post-processing remains single-sample. Fir needle
materials use alpha-to-coverage; see FIR_TREES_NOTES.md. Lighting values remain
unchanged and the next pass should expose runtime time-of-day control.

Time-of-day update: the installation test page now uses a shared clock for
sun direction/colour/intensity, visible sky/clouds, CSM/contact shadows, ambient
fill, PBR environment strength, fog and exposure. The procedural IBL environment
updates in place after tuning changes and periodically during the optional day
cycle. See LIGHTING_NOTES.md for controls, defaults and current approximations.

## Installation PostProcess panel

The top-bar PostProcess button opens a compact effect selector with live settings
for contact shadows, color grading, SMAA, bloom, TAA and material ACES exposure /
contrast. It pauses walking/placement and closes other tuning panels. All controls
for the selected effect fit without panel scrolling. Reset restores the initial
pipeline values; Save stores version-1 settings in
`installation-postprocess-settings`; Copy JSON and Export JSON include every
effect. Saved uniforms restore after GPU pass recording, not before allocation.

Contact strength is a tunable daylight maximum; the lighting clock multiplies it
by daylight rather than overwriting it. ACES exposure/contrast share Lighting's
settings. Bloom weight 0 removes glow, grade strength 0 removes grading, and TAA
weight 1 removes temporal history smoothing without breaking downstream texture
outputs. MSAA 4x, depth resolve, half-resolution contact/bloom buffers and the
single fixed TAA sample remain fixed infrastructure settings. SMAA's sRGB flag
follows the display-color target format and is not exposed as an artistic control.
The main world has no new PostProcess UI or saved-setting override.

Validation: TypeScript; live task parameter checks, panel switching, fitting at
1200 x 800, settings save/reload/reset, resize, model-panel switching and GPU
error checks; existing contact-shadow/grading rendered-image regression.
