# Sunny lighting and colour LUTs

Applies to the installation page. Existing saved lighting values are preserved;
choose Lighting > Sunny to apply the new weather to an existing save.

Sunny is the new fresh-start/reset default: cloud cover 0.25, haze 0.25,
sun strength 1.35, ambient strength 0.8, environment strength 0.95 and sun-path
rotation 35 degrees. Noon elevation stays 55 degrees, time 12 and exposure 1.2.
The stronger direct-to-ambient ratio and angled sun give clearer lit/shaded
surfaces. The existing CSM shadows and PBR material detail are unchanged.

Lighting > Overcast restores the previous weather balance. Both weather buttons
preserve hour, automatic cycling, exposure, contrast and fog tuning. Dawn/Day/
Dusk/Night buttons continue to change the clock while retaining selected weather.
Sunlight still vanishes below the horizon; ambient/environment and sky follow
the same time-of-day profile. Weather multipliers also affect the night fill.
There is no artificial global warm light added at night.

PostProcess > Color LUT offers Off, Northern daylight and Warm film, with a
0–1 strength control. Northern daylight at 0.35 is the initial default. These
are restrained authored mathematical grades baked into actual 33³ RGBA8 3D
textures at startup (`src/color-lut.ts`), with no downloaded asset. Northern
daylight cools shade and warms highlights gently; Warm film increases warmth.
Black and peak white remain neutral; colour changes taper to zero at both ends.

Colour contract: HDR exposure/analytic grading/contrast -> AgX or ACES -> one
sRGB encoding -> display-referred LUT -> display AA. LUT textures use non-sRGB
storage and trilinear filtering, with half-texel-correct cube coordinates and
clamped edges. The LUT output is already display-encoded and is not encoded
again. Off or strength 0 bypasses sampling. The existing analytic grading and
LUT have separate strength controls.

The LUT is integrated in `outdoor-display-transform`; no fullscreen pass or
render target is added. Three cubes occupy about 421 KiB of uncompressed texels.
An active look adds one hardware-filtered 3D sample per display pixel. This is
not a measured GPU-time guarantee. Device ownership and texture disposal use
Lite's public createTexture3DFromPixels/setEffectTexture/releaseTexture APIs.
No new private engine fields or Babylon Core dependency are introduced.

PostProcess Save, Reset, Copy JSON and Export include `effects.lut` in the
existing version-2 HDR format. Older saves without LUT fields inherit defaults.
Display revision changes reset stationary TAA history for a frame as before.

Validation: TypeScript; numerical tests for RGB cube axis order, identity corners,
neutral black/white, monotonic grey response and sunny direct/ambient contrast;
browser checks for weather/clock preservation, LUT switching and visual effect,
saved reload, panel fit, resize and day/dusk/night rendering. The sun and LUT
captures were inspected. Grass uses its restored PBR shader throughout.

Deferred: thin-leaf transmission/backlighting, cloud shadow projection, shafts
and user-imported .cube files. Those are separate additions, not hidden in LUTs.
