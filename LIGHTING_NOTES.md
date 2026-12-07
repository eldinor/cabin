# Outdoor lighting and time of day

Sun-path correction (October 30, 2026): the unrotated daytime arc is east (+X)
through south (-Z) at noon to west (-X), matching the northern setting. The
previous Z sign sent the sun through the northern sky and reversed daytime
compass progression. Time still increases; sun-path rotation rotates the whole
arc. Sky disk, environment, water and shadow lighting consume the same direction.
This is still an artistic fixed-length day, not a latitude/date solar calculator.

Current fresh-start/reset weather is Sunny; Lighting has Sunny/Overcast buttons.
Existing saved tuning is preserved. See SUNNY_LUT_NOTES.md for the current
weather values, final colour LUT controls and their day/night behaviour.

Linear HDR is active on the installation page; see HDR_NOTES.md. Shared exposure
and contrast now apply in the final display transform, with AgX/ACES selectable
in PostProcess. They no longer run independently inside each PBR material.

Height-dependent aerial perspective is active; see AERIAL_NOTES.md. Fog start,
height falloff and aerial strength are live Lighting controls. Native fog is now
disabled to avoid double composition, and old version-1 lighting saves are migrated.

The installation test page now uses one runtime lighting controller, with a
Lighting button in the top bar. Main-world lighting is unchanged.

`src/lighting-settings.ts` derives the sun path, light colours/intensities,
visible sky/cloud colours, fog and environment strength from a shared clock.
Default: 12:00, cloud cover 0.25, haze 0.25, exposure 1.2, contrast 1.04 and
exponential fog density 0.0035. Cloud cover reduces direct sun and increases
ambient fill. Sunny uses stronger direct light and reduced fill for clearer
directional contrast; Overcast retains the earlier softer balance.

The stylized sun rises east (+X) at 06:00, reaches its configured elevation at
12:00 and sets west at 18:00. Sun-path rotation changes that orientation.
Noon elevation defaults to 55 degrees. This is an artistic day clock, not an
astronomical latitude/date simulation. Below-horizon sunlight is zero; sun
shadow passes and sun contact shadows stop at night. Night has a low cool ambient
floor (0.035), reduced environment intensity (0.12) and cool, weaker ground bounce.
The exposure lift is 20% rather than the former 45%; this keeps the terrain and
props from retaining their daylight brightness against the dark sky. Daytime
values remain unchanged, with smooth clock-driven transitions through twilight.
Lamps, directional moonlight and stars are future additions.

`src/outdoor-lighting.ts` updates the directional light, hemisphere light,
PBR environment intensity, fog, exposure/contrast and `src/sky.ts` uniforms.
Sun direction is shared by the visible sky, CSM light and contact-shadow task.
The visible sky stays camera-centred, direction-based and seam-free. Its sun,
cloud coverage and cloud colours now respond to time of day. Native fog stays
disabled; tone mapping selection and ordinary tuning change uniforms without
recompiling materials.
Exposure and contrast use Lite's public runtime image-processing setter.

The visible sky, water and PBR environment now use one shared 512 x 256 linear
sky/cloud lookup, baked in a worker. One initial public HDR environment load
establishes Lite's bindings; subsequent changes update the same panorama, diffuse
SH and prefiltered 64-pixel cube without replacing GPU resources. Manual changes
coalesce over 350 ms; an automatic cycle requests an environment update each
second. Only one update runs at a time, and the latest pending settings follow.
Exposure-only changes do not rebake the sky. Daytime hemispheric fill is reduced
to 65% so directional sky irradiance supplies more of the illumination; night
fill is retained. Full physical atmospheric scattering remains a later step.
See LIGHTING_BASELINE.md for implementation, compatibility and measured results.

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
