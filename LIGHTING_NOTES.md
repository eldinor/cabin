# Outdoor lighting and time of day

The installation test page now uses one runtime lighting controller, with a
Lighting button in the top bar. Main-world lighting is unchanged.

`src/lighting-settings.ts` derives the sun path, light colours/intensities,
visible sky/cloud colours, fog and environment strength from a shared clock.
Default: 15:00, cloud cover 0.65, haze 0.4, exposure 1.1, contrast 1.04 and
exponential fog density 0.0035. Cloud cover reduces direct sun and increases
ambient fill, giving a cool afternoon with readable shaded surfaces.

The stylized sun rises east (+X) at 06:00, reaches its configured elevation at
12:00 and sets west at 18:00. Sun-path rotation changes that orientation.
Noon elevation defaults to 55 degrees. This is an artistic day clock, not an
astronomical latitude/date simulation. Below-horizon sunlight is zero; sun
shadow passes and sun contact shadows stop at night. A stronger cool ambient floor and brighter night sky
keep ground, cabin details and silhouettes readable, but lamps, moonlight and stars are future additions.

`src/outdoor-lighting.ts` updates the directional light, hemisphere light,
PBR environment intensity, fog, exposure/contrast and `src/sky.ts` uniforms.
Sun direction is shared by the visible sky, CSM light and contact-shadow task.
The visible sky stays camera-centred, direction-based and seam-free. Its sun,
cloud coverage and cloud colours now respond to time of day. Fog mode and ACES
remain fixed so ordinary tuning changes uniforms without recompiling materials.
Exposure and contrast use Lite's public runtime image-processing setter.

The procedural environment uses Lite's public in-place environment updater,
refreshing the reflection cube and irradiance harmonics. Manual changes debounce
for 350 ms; an automatic cycle updates environment lighting every 5 seconds.
Only one environment update runs at a time; the latest requested settings follow
when a pending update completes. Disposal cancels queued work. This avoids
regenerating environment lighting every frame. The environment uses atmospheric
scattering with matching sun/haze and cloud-dependent intensity, rather than an
exact reflection of the custom cloud dome. Faster cycles may show a brief
reflection lag between these batched updates.

Lighting values stay separate from asset colours and foliage shaders, allowing
future day/night changes without baking daylight into materials. Original PBR
environment-intensity multipliers are retained as per-material base values.
New scene meshes are collected as they appear. The existing 4x MSAA,
alpha-to-coverage firs, single-sample colour/depth resolves, SMAA, bloom, grading
and TAA remain in place. Water now shares the procedural sky colours and sun controls, with wind-driven
ripples, sky reflections and shallow refraction; see WATER_NOTES.md.

The compact panel offers Dawn, Day, Dusk and Night presets, hour, optional
automatic cycle, full-day duration, cloud cover, haze, light-strength multipliers,
exposure/contrast, fog density and sun-path controls. Automatic playback defaults
off; when enabled, a complete 24-hour day takes 10 real minutes by default.
The clock continues while paused for tuning and ignores long hidden-tab deltas.
Save, Copy JSON and Export JSON use version 1 under
`installation-lighting-settings`, with hours and minutes-per-full-day explicit.

Validation: unit tests cover the sun path, day/night energy, cloud response,
clock wrapping and parameter validation. The dedicated browser check compares
day/night images, verifies matching sky/sun/contact-shadow directions,
environment intensity, cycle playback and saved-settings restore. Foliage,
post-processing/resize and repeated gizmo picking checks also pass.

Dusk/night readability update: midnight ambient intensity is 0.2 and PBR
environment multiplier is 0.18 before user strengths. Exposure rises gradually
by up to 45% at night. Sky and cloud night colours are brighter and dusk gets
additional ambient fill. The daytime intensities and exposure remain unchanged.

Orange dusk update: twilight now has a separate warm-colour envelope rather
than being multiplied down by fading daylight. The horizon, illuminated clouds,
sun colour and ambient fill become more orange, while the zenith retains some
cool colour. Daytime and midnight colours stay unchanged. The procedural sun
disk is part of the directional sky shader and follows the shared sun path;
clouds attenuate it. Water reflects the same warmer sky automatically.
