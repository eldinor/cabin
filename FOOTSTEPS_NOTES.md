# Footsteps and foliage audio notes

Updated: 2026-11-03.

Open `/footsteps.html`, or **Footsteps test** from the controller page.
The installation page (`/installations.html`) now uses the same footsteps and
foliage modules. `/footsteps.html` remains the isolated sound test with normal
LiteCC first-person movement and native Havok contacts. The main-world page is
not wired to movement audio yet.

## Selected assets

The source pack in `public/footsteps/` contains 479 mono 48 kHz/24-bit WAVs
(36.8 MB). The demo explicitly selects **54 clips, 4,204,960 bytes (4.20 MB)**:
three walking, two running and one landing sound for each of nine surfaces.
No asset conversion, copying or directory scan occurs at runtime. Source files
remain unchanged and ignored by Git through `/public/footsteps/`; the reusable
`src/footsteps/` source remains trackable. In-memory decoded buffers use more memory
than compressed/distribution files; the demo exposes this through its adapter API.

| Surface | Selected bank |
| --- | --- |
| Soil | DirtyGround |
| Grass | Grass walk/run/landing |
| Forest floor | Grass recordings in the fir-only installation; Leaves in the sound lab |
| Gravel / pebble shore | Gravel |
| Exposed rock | Rock |
| Wet soil | Mud |
| Cabin / pier / stairs | Wood |
| Walkable metal | Metal V2 |
| Shallow water | Water V1 walk, Water run, Light landing |

The prototype uses conservative per-surface gain adjustments. These are starting
values for listening/tuning, not a claim that all sample loudness is matched.
Metal V2 gain is now 1.2 (previously 0.75, about +4.1 dB); rock gain is 1.0
(previously 0.65, about +3.7 dB). These apply to walk/run/landing banks; master
volume and the remaining surface gains are unchanged.
Soil landing uses `Footsteps_DirtyGround_Jump_Land_02.wav` rather than `_01`.
The original has a stronger transient and steep early decay; neither sample has
a hard-cut tail or full-scale clipping in the source WAV. Sample 02 has about
4.4 dB more peak headroom. Playback and other surface selections are unchanged.
No snow, sand, tile, big splashes, or takeoff clips are loaded. Tall-grass foley
is loaded separately for the bush layer described below. Combined selected audio
is **57 clips, 4,777,494 bytes (4.78 MB)**, rather than the full 479-file pack.

## Listening findings and current tuning

- Metal V1 sounded too soft for metal to the user. V2 was preferred and is now
  used for walking, running and landing. Source filenames explicitly contain V2.
- Metal and rock were too quiet. Their gains were raised to 1.2 and 1.0,
  respectively; other surface gains remain unchanged.
- Soil landing 01 sounded compressed/cut to the user. Signal inspection found
  a stronger initial transient and sharp early decay, with no full-scale source
  clipping or abrupt tail cut. Replacing it with landing 02 resolved the issue;
  the user confirmed the result. Other landing recordings were already good.
- The separate bush layer was tried and approved. It also works alongside soil
  footsteps, confirming that vegetation contact should be independent of ground.

| Surface | Current bank gain |
| --- | ---: |
| Soil | 1.10 |
| Grass | 1.40 |
| Forest leaves | 1.00 |
| Gravel | 0.75 |
| Rock | 1.00 |
| Mud | 1.20 |
| Wood | 1.10 |
| Metal V2 | 1.20 |
| Shallow water | 0.80 |

These gains combine with master volume, movement/impact strength and small
random variation. There is no added compressor, limiter or normalization pass.
Source WAV files have not been edited.

## Behavior and demo

- Distance-driven steps use actual resolved horizontal movement, with separate
  walk/run banks and quieter crouching. Defaults are 1.3 m walking and 1.9 m running.
- Standing, turning, walking against a wall, airborne movement, sliding and
  crawling do not emit normal footsteps. Pausing stops active sounds and resets
  gait accumulation. Teleports cannot produce a catch-up burst.
- Running preserves its distance phase over support/zero-travel gaps up to
  0.10 s, without emitting airborne steps or adding hypothetical travel. Tiny
  landings below the impact threshold no longer reset phase; real landings do.
  This addresses a potential running interruption on uneven terrain that the
  flat lab does not exercise. Walking cadence and selected clips are unchanged.
  Browser traces on three installation routes showed regular running triggers
  around 0.34 s; a longer gap occurred near an obstacle. Trigger timing alone
  does not prove perceived sound rhythm: different surfaces have different
  recorded attack shapes. No audio trimming was applied.
- Following the user's confirmation that the remaining issue was on slopes,
  installation running now uses terrain surface travel (horizontal distance plus
  sampled terrain rise) near the ground. It does not use raw capsule Y, so
  stance/stair/depenetration corrections cannot add vertical travel. Compensation
  is limited to a 45-degree grade. Dry elevated props retain horizontal travel.
  A 0.12 s running-speed filter reduces solver fluctuations; no movement, pause,
  jump or teleport produces extrapolated steps. Walking and the flat sound lab
  remain unchanged. The adapter is `src/footsteps/running-travel.ts`; focused
  tests cover ascent/descent, jitter, walls, air, reset and unchanged walking.
- Landings scale with downward impact speed; the first spawn/surface teleport
  is suppressed. Low impacts below 2 m/s and repeated contact ticks are ignored.
  The host retains downward speed from airborne ticks because native support
  resolution may zero the event's velocity before the landing callback fires.
- A shuffled bag prevents immediate repeated clips when alternatives exist.
  Pitch and gain variations stay small. Walk/run use 3/2 alternatives; the single
  landing clip per surface is intentionally a minimal starting point.
- The surface resolver uses a short downward physics ray and a body-to-surface
  map. The player has a separate collision membership and is filtered from it.
  The wooden pad over the rock lane tests support-collider priority.
- Nine colored, labeled pads form a walkable 3×3 course. Surface buttons reposition
  the player and start walking mode. The blue shallow-water pad tests sound only;
  it does not introduce swimming/buoyancy or the main island's water renderer.
- WASD/mouse, Shift sprint, Space jump, C toggle crouch, Z toggle crawl, Esc pause.
  Crawling foley is deferred; this first pass suppresses ordinary steps there.
- The settings panel controls enable, landing sounds, volume, walk/run step
  distances and pitch variation. It shows the contacted surface and last clip.
  Settings are session-only. Browser audio unlock happens on Walk/surface click.

Core defaults: master volume 1, crouching distance 1 m and gain 0.4, running gain
1.1, pitch variation +/-2.5%, volume variation +/-8%, minimum movement speed
0.12 m/s and minimum step interval 0.15 s. Landing strength scales with downward
speed (gain clamped to 0.35-1.5); contacts below 2 m/s are ignored, with a 0.25 s
landing debounce. Audio is unlocked directly from a user gesture before awaiting
pointer lock. Samples are played in full, without a duration override.

## Reuse and world integration

### Bush contact trial

The lab additionally preloads three `Foley_Grass/Footsteps_Grass_Tall_Movement`
clips (01–03), 572,534 bytes. Ground banks remain 54 clips; total lab audio is
57 clips. “Try bushes” starts beside two non-collidable green primitive bushes
in the grass lane. Two matching bushes also sit in the soil lane, using the same
contact layer alongside soil footsteps. Bush rustling has independent enable/volume controls (65%
default), speed-based volume and at most two voices. It is not tied to steps:
only actual movement while the body overlaps foliage triggers rustles. Camera
rotation, standing, paused input and teleports do not. Multiple overlapping
volumes share one emitter and cannot multiply the playback rate. These are
candidate tall-grass recordings for audition, not dedicated branch recordings.
The installation world now uses these clips for both green bushes and lilacs.

The reusable `createFoliageRustle` core lives in `src/footsteps/foliage.ts`.
The host supplies actual travel and body contact; it needs no physics engine
dependency. Current limits are 0.55 seconds between events and 0.85 m travel for
continued contact. Re-entering a volume cannot bypass the time limit. Samples
avoid immediate repeats, vary pitch by +/-3%, and scale volume with speed.
The demo uses a separate audio pool with two total voices and the same host
audio engine as footsteps. Ground footsteps retain their eight-voice pool.
Both layers stop/reset when paused; voices and decoded buffers are disposed
with the page. The UI provides Bush rustling, Bush volume and Try bushes controls.

The nine available tall-grass movement clips are possible foliage sounds; only
01-03 are selected. No dedicated twig snaps, branch creaks or bush recordings
were found in the supplied audio folders. Additional recordings can be supplied
later without changing the contact/cadence module.

The pure `src/footsteps/` core has no Babylon, LiteCC, DOM or asset dependency.
`babylon-audio.ts` is an optional adapter using the host-owned Lite audio engine.
See [module integration](src/footsteps/README.md). The audio pool reuses buffers,
caps overlapping voices and skips events while unavailable instead of replaying
them late. The demo loads its curated subset to make all lane transitions instant;
a world can preload only nearby/needed banks through the same adapter.

`src/installation-footsteps.ts` supplies the world-specific adapter:

- Preloads 51 unique clips once: the fir-only installation replaces the six
  Leaves clips with the already loaded Grass walk/run/landing recordings. Its
  separate `forest` bank retains gain 1.00; meadow grass stays at 1.40. The sound
  lab keeps its Leaves lane and 57-clip selection for comparisons.
  Audio resumes from the Walk click before
  awaiting pointer lock. An audio-loading failure leaves the world usable and
  shows a status hint.
- A short support ray filters the character out (player membership 4). Known
  cabin/wooden props select wood; rock/boulder/well props select rock; metal
  props select Metal V2. The cabin's replaceable stair ramp is checked live so
  moving the cabin in the editor does not leave a stale sound mapping.
- Terrain impacts sample the same cached biome mask as the installation terrain:
  meadow grass, forest floor (also grass recordings), exposed rock and gravel on
  the pebble shore. Fir foliage contact rustling remains an independent layer.
  Feet touching the water or shallow lapping/foam lip select water: signed coast
  distance includes the capsule radius plus 0.20 m, with 0.10 m vertical allowance
  for the 4 cm waves and controller support clearance. Dry pebble banks retain
  gravel, and raised dry props retain their own surface. Submerged props use water.
  This stable contact band avoids switching sounds with every tiny wave.
  Dirt decal coverage overrides the
  underlying terrain along the cabin/fence/well paths and around the well.
  Dry supporting props take priority over terrain, decals and water beneath them.
- The wet-mud bank remains available in the curated selection, but the current
  installation has no separate mud mask. The brown worn-soil decals use soil.
  Unclassified solid props fall back to rock; new uploaded model types need an
  explicit surface mapping. Mixed-material objects currently use one sound per
  model (e.g. well = rock), rather than per-triangle material classification.
- Green bushes and lilacs export their full-detail foliage bounds without
  retaining extra geometry. Scaled/rotated canopy volumes are indexed in 4 m
  cells; a tick checks the player's nearby cell. The index rebuilds only when
  placement changes, including editor exclusions and bush settings. Vertical
  overlap matters: walking under a high canopy does not trigger its leaves.
- Forest-floor gain was reduced from 1.25 to 1.00 (20%, about -1.9 dB) at the
  user's request. This applies to walking/running/landing on forest leaves.
- Fir foliage now shares the contact rustle layer with green bushes and lilacs.
  Bounds come from original LOD0 needle meshes, before wind/LOD padding, and
  include actual placement scale/yaw and canopy height. The same index refreshes
  after tree placement/settings changes. High canopies do not rustle at ground
  level; bare-trunk collision alone does not trigger a sound. Contact shapes are
  approximate canopy cylinders, not per-branch triangle tests.
- Bushes remain non-collidable; fir trunks retain their existing colliders.
  Needles add no physics shapes. Fir sounds currently reuse the three approved
  tall-grass clips as a foliage approximation; there are no dedicated fir samples.
  The Sounds panel foliage controls affect both bushes and firs.
  Overlapping plants share one rustling layer and the same two-voice limit.
- Pausing, editor/placement mode, blur and hidden tabs stop/reset movement audio.
  Teleport buttons/reset suppress artificial landing sounds. The installation
  owns/disposes its audio engine and unregisters its landing listener on teardown.
- A Sounds button opens session-only controls for master enable/volume, landing
  enable, and bush enable/volume, plus sound counts and the last resolved surface.

Crawling/body foley,
headbob/gait synchronization, NPC spatial audio and biome-layer blends remain
later work. Ambient wind through vegetation would be another independent layer.

Verification: `tests/footsteps.test.ts` covers cadence, input/support gating,
stance, sample selection, gain/pitch bounds, landing debounce, reset/teleport
behavior and the selected asset subset. `tests/browser/footsteps.spec.ts` walks
all nine surfaces, checks audio unlock, crouch/crawl, pause and support priority,
and renders a real selected WAV through the adapter with OfflineAudioContext to
verify nonzero audio output. The test probe is injected only by the fixture.
`tests/foliage.test.ts` covers contact/movement gating, cadence, sample variation,
speed-based gain, enable/volume and reset. The browser check also walks into a
test bush and confirms that rustling stops accumulating when movement stops.
`tests/installation-footsteps.test.ts` verifies biome/decal/water classification,
canopy height, rotation/scale and rebuilding the contact index. The installation
browser test verifies the 57-clip selection, walking playback/audio unlock,
wood on the actual stair ramp, green-bush contact, Sounds controls and silent
placement mode. Latest integration verification: TypeScript passed, 15 unit tests
passed and the installation browser check passed. Audio character was judged by
the user in the lab; automated tests
verify playback and behavior rather than subjective sound quality.
