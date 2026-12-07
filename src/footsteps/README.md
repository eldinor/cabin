# Reusable footsteps

Engine-free distance/cadence core with an optional Babylon Lite audio adapter.
No package is required. The module does not create a scene, camera, controller,
global listeners, surface map or audio engine.

```ts
import {createFootsteps} from './footsteps';
import {createFootstepAudio} from './footsteps/babylon-audio';

// Host owns its Lite audio engine and unlocks it from a click/user gesture.
const audio = createFootstepAudio(audioEngine, {maxVoices: 8});
const banks = {
  soil: {walk: ['soil-1.wav', 'soil-2.wav', 'soil-3.wav'],
         run: ['soil-run-1.wav', 'soil-run-2.wav'], land: ['soil-land.wav'], gain: 1},
};
await audio.preload(banks);
const footsteps = createFootsteps({
  banks, fallbackSurface: 'soil',
  resolveSurface: () => resolveSupportingSurface(),
  play: event => audio.play(event),
});

// Once per physics tick, after the character movement resolves:
footsteps.advance(dtSeconds, {
  distance: actualHorizontalTravelRelativeToSupport,
  moving: hasMovementInput, active: gameIsActive,
  grounded: snapshot.grounded, sliding: snapshot.sliding,
  sprinting: wantsSprint, stance: snapshot.stance,
});
// On an actual landing, while gameplay is active:
footsteps.land(Math.max(0, -impactVerticalVelocity));
```

Use movement after collision resolution, not requested speed or camera motion.
`moving` prevents sounds while carried by a platform; when walking on a moving
support, also subtract its displacement from `distance`. Large travel spikes are
ignored as teleports. Call `reset()` after teleports and when resuming from pause.
The module emits at most one step per tick, with no delayed catch-up burst.

Distances are metres; time is seconds; volume/gain and playback rate are linear
multipliers. `update(patch)` changes settings; `settings` returns a copy.
Defaults: walk 1.3 m/step, run 1.9 m, crouch 1 m at 40% gain. Small pitch (±2.5%)
and gain (±8%) variations, shuffled bags without immediate repeat, and alternating
left/right event labels reduce repetition. The minimal playback adapter is mono;
side labels do not imply stereo or spatial panning.

Landing accepts a **positive downward speed**, ignores impacts below 2 m/s and
debounces repeats. It uses the host's current supporting-surface resolver.
`land()` does not know game pause state: the host must gate landing callbacks.
No footsteps emit while paused/inactive, airborne, sliding, blocked, or crawling.
Crawling foley and takeoff sounds are deliberately outside this minimal pass.
Headbob remains independent; the module exports no camera animation.

Provide nonempty `walk` banks. Run/landing fall back to walk if omitted. Surface
resolution happens only at emitted impacts; unknown tags use the configured
fallback. An injected `random()` can supply deterministic tests/replays.

The optional audio adapter preloads only explicitly supplied URLs (four concurrent
loads), reuses decoded buffers, caps each clip at two voices and total voices at
eight. When suspended, unloaded, muted or at the voice limit, an event is skipped;
it is never queued for late playback. Calling `preload` again can load another
nearby surface bank. It does not scan assets or load the full sound collection.

On pause, call `audio.stop()` and `footsteps.reset()`. On teardown, call
`footsteps.dispose()` and `audio.dispose()`, then dispose the **host-owned** audio
engine. Both module disposals are idempotent. Sources finishing an async load
after disposal are released rather than retained.

The demo (`../footsteps-test.ts`, `/footsteps.html`) supplies LiteCC, surface-body
tags, a filtered downward support ray, input, labeled lanes and tuning UI.
`../footsteps-demo-banks.ts` is a replaceable demo manifest, not a core dependency.
Raw audio is local/ignored by Git; another app supplies its own URLs and banks.

The installation page uses `../installation-footsteps.ts` as its separate host
adapter: terrain masks/decal coverage, supporting prop tags, LiteCC motion and
landing hooks, plant overlap and audio lifecycle. It reuses the approved manifest.
The engine-free modules do not import that adapter or depend on this world's layout.

`createFoliageRustle` is an independent engine-free contact layer. Supply explicit
sample URLs, a playback callback and each tick's actual travel, movement/activity
flags and body/foliage overlap. It works independently of ground material, stance
and footstep cadence. It limits cadence (0.55 s minimum and 0.85 m travel between
ongoing rustles), avoids immediate sample repeats and scales volume with speed.
Pause/reset it with the host and use a separate audio adapter with `maxVoices:2`.
The footsteps lab uses three tall-grass foley clips and non-collidable primitive
bushes; future world integration can provide overlap from vegetation chunks.
