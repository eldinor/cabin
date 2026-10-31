# Island lighting and postprocess upgrade plan

Status: stages 0–3 implemented and validated. Stages 4–5 remain.
See HDR_NOTES.md for the current HDR contract and same-device performance cost.
See LIGHTING_BASELINE.md for the colour audit, implementation details, limitations
and first-stage before/after GPU results.

## Objective and scope

Improve the installation island's lighting using the strongest techniques from
`C:/Users/Fiolent23/newrepos/exalted-sandbox`, adapted to Babylon Lite 1.33.0.
Aim for coherent sky illumination, readable woodland shadows, convincing aerial
perspective, controlled highlights and stable detail during walking.

Start on `installations.html`. Keep the main world unchanged until the approach
is validated. Preserve authored placements, terrain, collision, vegetation
settings, editor interaction and the existing shoreline artifact fix.

Retain time-of-day control, the default hour of 12 and default exposure setting
of 1.2. Recalibrate the rendering around those controls rather than copying
Exalted's snow exposure or snow bounce. Preserve readable dusk and night.

## Reference implementation

Read the source implementation rather than relying solely on its comments:

- `src/render/sky.ts`: shared atmospheric sky LUT, directional ambient SH,
  solar attenuation and updates when lighting changes.
- `src/shaders/lib/atmosphere.wgsl`: height-dependent extinction, directional
  inscatter, convergence to the actual sky at long distances.
- `src/post/postChain.ts`: HDR pass ordering, temporal history, projection jitter,
  bloom composition and final display transform.
- `src/shaders/post/tonemap.fragment.wgsl`: AgX, ACES, exposure and contrast.
- `src/shaders/post/taa.fragment.wgsl`: depth-based camera reprojection,
  neighbourhood variance clipping and sharper history sampling.
- `src/shaders/post/sharpen.fragment.wgsl`: restrained adaptive sharpening.

Do not modify the reference application. Port shader maths and design principles;
replace Babylon Core classes with Lite APIs. No engine upgrade is assumed.

## 0. Establish the baseline and colour contract

- [x] Audit our actual frame graph, render-target formats, PBR image processing,
  custom shader outputs, transmission copies and utility-layer overlays.
- [x] Document which buffers contain linear HDR and which contain display colour.
  Account for terrain, GLB PBR, vegetation plugins, sky, water, decals and fire.
- [x] Capture repeatable views: cabin/yard, forest shade, backlit foliage,
  northwest shore at (-45, 0.7, 22.3), open water and an elevated island view.
- [x] Record fixed lighting/settings and baseline GPU timings at the same
  resolution/device. Include still, turning and walking samples; separate startup.
- [x] Keep baseline settings and captures so every stage can be compared fairly.

Gate: identify a supported Lite path for shared sky data and later linear HDR
rendering before changing the production pipeline.

## 1. Unify sky, sun, ambient light and reflections

- [x] Create one authoritative sky-lighting state derived from time of day,
  sun direction, cloud cover and haze.
- [x] Investigate reusing Lite's procedural environment data for the visible sky
  and water. If that cannot represent the required sky, prototype one shared
  atmosphere bake and adapt its output to Lite's environment lighting interfaces.
- [x] Keep clouds as a coherent layer; explicitly define their effect on solar
  attenuation and environment brightness so an overcast sky does not retain
  clear-sky lighting. Avoid duplicating solar disks or directional sun energy.
- [x] Derive sun warmth/attenuation and ambient sky colour consistently. Balance
  environment irradiance against hemispheric fill to avoid excessive ambient light.
- [x] Retain existing shadow cascades initially; evaluate shadow softness after
  the direct/ambient balance is correct.
- [x] Cache expensive sky updates, coalesce slider edits and avoid overlapping
  asynchronous bakes. Keep the day/night cycle smooth and lighting data consistent.
- [x] Handle sunset and below-horizon conditions explicitly; do not port a
  daylight-only scattering model unchanged.

Gate: sky, terrain, props, foliage and water read as one environment at noon,
dusk and night. No new sky seams, flicker or visible environment-update jumps.

## 2. Add height-dependent aerial perspective

- [x] Introduce fog start, height falloff and aerial strength controls in Lighting.
- [x] Use a shared aerial function with stable near-horizontal and zero-falloff
  limits. Base scattering on sky direction and sun-facing haze.
- [x] Keep the nearby cabin/materials clear while reducing distant contrast.
  At high extinction, converge to the visible sky rather than a separate fog tint.
- [x] Apply the same atmosphere contract to PBR terrain/props/foliage and custom
  water shaders. Replace existing fog where necessary to avoid double application.
- [x] Prefer integration into existing shading over adding a full-resolution pass;
  compare actual cost before selecting the final implementation.
- [x] Check island edges, shoreline refraction, high/low camera positions and all
  tested times of day. Haze must not conceal a geometry or refraction defect.

Gate: believable depth without a grey veil, coloured horizon shelf or loss of
foreground detail. Vegetation LODs should not change apparent haze or lighting.

## 3. Introduce a consistent HDR pipeline and selectable tone mapping

- [x] Prototype floating-point scene targets and one final display transform.
  Disable per-material display processing only when the complete path is ready.
- [x] Convert custom sky, water and fire outputs to the same linear HDR contract;
  audit albedo decoding, fog blending, transmission and emissive intensities.
- [x] Audit mesh blending, contacts and grading for HDR compatibility. Preserve
  working MSAA/depth resolves and resize behaviour throughout the new graph.
- [x] Add AgX/ACES selection to PostProcess. Apply exposure once, contrast in the
  intended colour space, and display encoding once. Avoid sequential tone maps.
- [x] Move bloom extraction/composition before the final display transform;
  threshold exposed HDR highlights. Start restrained and reuse low-resolution
  buffers. Add broader bloom only if it improves the island reference views.
- [x] Make grading compatible with the new ordering; remove redundant gamma
  conversions and redundant fullscreen passes where practical.
- [x] Preserve DOM UI and model gizmo colours/picking outside the world transform.
  Migrate saved controls explicitly if their interpretation changes.

Gate: readable shaded wood and foliage, controlled sky/water/fire highlights,
no double encoding, no editor regressions, and no unexplained brightness shifts.

## 4. Prototype camera-reprojected TAA

- [ ] Add depth reconstruction, previous/current camera matrices and history
  ping-pong through Lite tasks. Match Lite's reverse-Z and coordinate conventions.
- [ ] Use neighbourhood rejection/clipping and motion-aware history weighting.
  Evaluate sharper history sampling against bandwidth and image quality.
- [ ] Ensure beauty, depth, sky and water use the same projection/jitter.
  Reset history on teleport, resize, camera cuts and discontinuous lighting changes.
- [ ] Treat moving foliage, animated water and fire as unreliable history where
  necessary. Depth-based camera reprojection alone cannot track their motion.
- [ ] Compare against current MSAA + SMAA. Enable cycling jitter only after walking
  and turning are stable; do not reintroduce the former needle/shoreline shimmer.
- [ ] Add optional gentle adaptive sharpening only after temporal stability is
  demonstrated, checking grass/needles for renewed sparkle and edge halos.
- [ ] Remove redundant AA work only after measured A/B comparison.

Gate: improved moving-camera stability without obvious ghosting, accumulated blur,
water smearing, disocclusion trails or unacceptable GPU cost. Retain the existing
AA path if the prototype fails this gate.

## 5. Calibrate, measure and document

- [ ] Compare each retained stage using the same device, resolution, scene settings
  and camera routes. Report GPU frame time and per-pass cost where available,
  including floating-point target bandwidth/memory costs.
- [ ] Keep quality controls for expensive stages. Judge the improvement against
  the existing GPU budget; do not assume extra effects are affordable.
- [ ] Verify noon, dusk, night and time transitions, plus the editor and all custom
  effects. Update Lighting/PostProcess UI, defaults, reset and Copy JSON together.
- [ ] Update ATMOSPHERE_NOTES.md, LIGHTING_NOTES.md, WATER_NOTES.md and relevant
  postprocess documentation to describe the final implementation, not older presets.
- [ ] Record deferred work and the reason for each rejected experiment.

## Working and validation rules

- Implement one stage at a time, with a concise progress report and comparison
  before moving to another major stage. Do not add SSR, DOF, grain or shafts as
  part of the initial lighting foundation.
- Use focused TypeScript/unit checks for changed logic. Use targeted browser
  checks at meaningful rendering milestones, not after every edit; do not build
  after every change.
- Never edit source while a GPU benchmark or visual test is running: HMR can
  invalidate captures and timings.
- Mark a stage complete only after its visual and performance gates are checked.
  Numerical correctness and shader compilation alone do not prove visual quality.

Next action: stage 4, prototype camera-reprojected TAA and compare motion stability.
Stage 3 is retained with a measured roughly 1–5% GPU cost in most views on Intel
Gen-12LP; the backlit view was essentially unchanged. See HDR_NOTES.md. Stage 1
retains the established artistic sun/weather profiles; the shared sky bake is
not a port of Exalted's full physical scattering or snow-bounce solver.
