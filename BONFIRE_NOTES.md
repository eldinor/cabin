# Fire pit interaction and fire effect

Current installation asset (2026-10-18): `fire_pit_game_ready__2k_pbr.glb`,
replacing `bonfire_and_pot.glb` at the same X/Z location. Authored scale 1,
approximately 0.92 x 0.87 m across and 0.17 m high. Bottom-centre pivot at
Y=-0.015 m seats the stones into the flat yard. Havok mesh collision and Model
panel editing remain enabled. Placement revision `fire-pit-no-pot-v1` migrates
the former saved scale/height and updates the model filename/source.

This asset has one opaque PBR material and no emissive texture. Its stone ring
is not made emissive. The existing two-second E-toggle animation instead drives
flame / smoke / ember intensity and the warm light. The emitter starts 0.1 m
above the bottom-centre pivot and follows editor TRS, with a terrain clamp.

The current fire shader has no pot mask, matrix-data texture, matrix decoding
or mask uploads. Original pot-fitting source/scripts/tests remain available for
reuse but are not imported by the installation fire effect. Near/distant LOD
and culling remain as documented below. The targeted browser test verifies the
new asset boots, the E-toggle fades on/off, flames render above the logs, LOD
transitions and restoration work, and no GPU errors occur.

Historical notes below describe the former pot asset and its mask.

- Both `Bonfire` and `Bonfire_down` emissive textures use an absolute 0.1 RGB
  multiplier by default. Authored HDR strength (7.53 on the lower material) is
  overridden so both use the same requested 0.1–1 range.
- Look at the bonfire within 2.5 m to show Press E. A Havok ray must hit its own
  body first, so solid obstructions block interaction. E toggles lighting on/off;
  repeats are ignored and the existing door interaction still works independently.
- Two-second smoothstep from the current emissive level to 1 or 0.1. Reversing
  during the transition does not snap or restart from an endpoint. Lighting state
  resets to off on reload. The prompt stays available while lit for extinguishing.
- `src/bonfire-effect.ts`: native Lite billboard systems with custom procedural
  fragment shaders: 7 vertical flame cards, 5 subtle smoke puffs and 14 rising
  embers. Shared 64 x 64 deterministic noise texture, no external fire artwork
  and no full-screen effect. Sprite renderables use scene depth, retain the
  existing MSAA / bloom pipeline and do not cast shadows or add collision.
- Lite billboard coordinates are top-down: vertical flames use bottom pivot
  `[0.5, 1]`, with shader height `1 - V`, so they rise above their anchor.
- A warm point light (4 m range, intensity about 1.8) follows the fire with gentle
  flicker. It has no shadow map. Flame / smoke / spark visibility and light
  intensity follow the normalized emissive fade; all sprites are hidden when off.
- Shared WindState drives smoke / ember drift and camera-projected flame lean.
  The emitter follows the lower glowing mesh through the editable root TRS and
  is clamped above the terrain. Flames are roughly 0.65–0.95 m tall at default
  model scale. Flame visibility fades at 25–35 m, smoke / embers at 18–30 m.
- `src/bonfire-interaction.ts` owns the emissive animation. Unit tests cover both
  maps, fixed endpoints and reversal. The targeted browser test checks actual E
  interaction, intermediate / final levels, warm light on/off, visible flames
  above the logs and absence of GPU errors. Lit preview: `artifacts/bonfire-lit.png`.

This is the initial procedural fire pass. It does not simulate heat, fuel,
damage, audio or heat distortion.

Pot clearance: the flame and ember shaders transform each fragment into the
pot's coordinates and remove the bowl's central volume, keeping its opening
clear too. The underside fades over about 6.5 cm at default scale, with a soft
radial edge; taller flames remain visible beside the pot. This is a visual
mask, not particle collision or a fluid simulation. Smoke remains unaffected.

The bowl is part of a combined mesh. `scripts/prepare-bonfire-pot-mask.mjs`
identifies its connected geometry and generates `src/bonfire-pot-fit.ts`.
Regenerate the fit if the source model changes. Its transform follows the full
mesh hierarchy and editable model TRS. A 4 x 4 data texture carries the inverse
matrix to Lite's native billboard custom shader, uploaded only when it changes.
No new render pass, physics collider or shadow map is used.

Current distance optimization (also retained for the replacement fire pit):
- Full detail within 10 m: 7 flames, 5 smoke puffs, 14 embers.
- Smoothstep over 10–14 m removes four flames, three smoke puffs and all
  embers. Beyond 14 m: 3 distributed flames and 2 smoke puffs. Hidden cards
  have zero size and are not animated; their small instance slots remain.
- Smoke rendering/updates stop at 32 m, all systems at 37 m. These cutoffs
  include a margin for elevated anchors after the existing shader fades
  (30 m smoke, 35 m flames). The light fades from 25–35 m.
- Culled updates advance only the clock and check intensity / camera distance.
  No terrain sampling, wind sampling or sprite animation.
  Returning restores all appropriate cards without resetting the fire clock.

2026-10-15 browser CPU microbenchmark: three rounds, alternating order, 1,000
warm-up updates then 8,000 timed updates per distance, using the real update
function and native Lite sprite writes. Median CPU time per update: near
0.00689 ms, distant 0.00211 ms, culled 0.000075 ms. This measures update work
only, not GPU time or total scene FPS. The browser test attaches raw samples,
checks 26 -> 5 -> 0 active cards, intermediate opacity, skipped animation while
culled, and restoration to full detail, alongside the E-toggle/render checks.
