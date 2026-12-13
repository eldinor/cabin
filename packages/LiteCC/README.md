# LiteCC

LiteCC is a new character controller for Babylon Lite and Havok. It is not a compatibility port of the original Babylon.js controller.

## Requirements

- `@babylonjs/lite` exactly `1.44.0`
- `@babylonjs/havok` exactly `1.3.14`
- WebGPU
- A Vite/ES module application

The exact Lite version is intentional: stance resizing uses Lite's public API, while contact invalidation, capsule collision filtering and animated-support inspection use a guarded adapter around Lite 1.44.0 internals.

## Current features

- Lite `PhysicsCharacterController` motor
- Havok support classification and slope sliding
- Moving-surface velocity support
- Translating, vertical, and rotating animated-platform attachment
- Configurable stair stepping with walkable-top validation
- Ground and air acceleration
- Separate acceleration and braking tuning
- Camera-relative input helper and smooth facing yaw
- Walk, sprint, crouch, crouch-sprint and crawl speed modes
- Jump buffering and coyote time
- Terminal velocity
- External impulses and teleporting
- Configurable dynamic-body pushing through `characterStrength` and `characterMass`
- Collision layers through `collisionMembershipMask` and `collisionCollideMask` (all groups by default), applied to the capsule and movement queries and preserved through stance changes.
- Standing/crouching/crawling capsule resizing
- Feet-preserving stance changes
- Built-in five-ray standing-clearance test with optional override
- Descending-step ground snap
- Forward ledge detection with measured drop depth
- Falling state/time and reduced falling air control
- Land, jump and stance events
- Explicit lifecycle and immutable state snapshots
- Reusable first-person camera lean with smooth offset/roll, swept head collision and optional headbob composition

## First-person lean

`LiteCameraLean` is exported by the package alongside the character controller and follow camera. It supports a `createBankedFreeCamera` camera on Lite 1.44.0. It moves only the camera; the character capsule and movement direction stay unchanged. The host chooses key bindings and resolves conflicts with interactions.

```ts
import {LiteCameraLean} from '@bjs-cc/litecc';

const lean = new LiteCameraLean(world, camera, () => character.physics.getBody());

// After movement/stance smoothing, once per rendered frame:
lean.update(deltaSeconds, {
  origin: unleanedEyePosition,
  yaw, pitch,
  amount: active ? Number(keys.has('KeyE')) - Number(keys.has('KeyQ')) : 0,
  // Optional: bob: {x: lateralMetres, y: verticalMetres, roll: radians}
});

lean.reset();   // On teleport or camera mode changes; next update applies the pose.
lean.dispose(); // Before disposing the physics world.
```

Defaults are 0.35 m lateral distance, 12 degrees roll, a 0.18 s transition to approximately 90%, and a 0.04 m eye drop. Override these through the constructor's fourth argument or `lean.config` (`enabled`, `distance`, `angleDegrees`, `transitionTime`, `drop`). Numeric settings must be finite and nonnegative; a zero transition time applies input immediately. Releasing input or disabling lean eases back to centre. `amount` reports the current signed lean; `obstructed` reports the last sweep result.

A 0.1 m sphere sweeps from the unleaned eye to the combined lean/headbob position, ignoring the supplied character body and leaving a 0.02 m safety margin. Newly encountered obstacles clamp the view immediately, including while returning from lean. This uses Lite's shape-cast defaults (solid colliders, no trigger hits); it does not change character collision layers. Keep the unleaned eye clear of geometry, and never feed the previous leaned camera position back as `origin`.

The Cabin app uses this feature on the installation, controller, footsteps and looting pages. F interacts with installation doors, lamps and fire. Q/E are reserved for lean, including while holding loot. Placement mode uses Page Down/Page Up for vertical movement; X/Z rotate held loot. The controller lab's motion sliders configure the same package helper.

## Installation

```bash
npm install @babylonjs/lite@1.44.0 @babylonjs/havok@1.3.14
npm install ./LiteCC
```

## Basic usage

```ts
import HavokPhysics from "@babylonjs/havok";
import havokWasmUrl from "@babylonjs/havok/lib/esm/HavokPhysics.wasm?url";
import {
  createEngine,
  createHavokWorld,
  createSceneContext,
  onPhysicsAfterStep,
} from "@babylonjs/lite";
import { LiteCharacterController, cameraRelativeMove } from "@bjs-cc/litecc";

const engine = await createEngine(canvas);
const scene = createSceneContext(engine);
const havok = await HavokPhysics({ locateFile: () => havokWasmUrl });
const world = createHavokWorld(scene, havok, { x: 0, y: -22, z: 0 });

const character = new LiteCharacterController(world, { x: 0, y: 2, z: 0 });

character.setClearanceTest((_oldHeight, _newHeight, _radius) => {
  // Perform application-specific ceiling queries here.
  return true;
});

let input = {
  move: cameraRelativeMove(rawX, rawZ, camera.alpha),
  sprint: false,
  jumpPressed: false,
  crouch: false,
};

onPhysicsAfterStep(world, (dt) => {
  const snapshot = character.step(dt, input);
  visualRoot.position.copyFrom(snapshot.position);

  // jumpPressed is edge-triggered.
  input = { ...input, jumpPressed: false };
});
```

## Stance safety

Shrinking to crouch or crawl is immediate and preserves foot position. Expansion
uses built-in overhead ray tests and is refused while blocked. A custom test can
override the default:

```ts
character.setClearanceTest((oldHeight, newHeight, radius) => {
  const extraHeadroom = newHeight - oldHeight;
  return capsuleHeadroomIsClear(extraHeadroom, radius);
});
```

Set `crawl: true` in the step input to request crawling (takes priority over
`crouch`). `crawlingHeight` defaults to 0.75 m, adjusted to fit existing radius
overrides; `crawlSpeed` defaults to 0.8 m/s. Crawling does not sprint or jump.
The controller test page uses a 0.65 m crawling height with a 0.25 m radius, Z to
toggle crawling, and C to switch to crouching. Expansion attempts remain blocked
under a ceiling and resume when clear. The package itself does not bind keys.

Keep all use of Babylon Lite private fields inside `src/lite-internals.ts`.
Capsule resizing uses Lite's public `setShapeOptions` API.

## Development

```bash
npm install
npm run demo
npm run build:demo
npm run preview:demo
npm run typecheck
npm test
npm run build
```

Open the URL printed by Vite (normally `http://localhost:5173`). The playground includes stairs, low ceilings, walkable and steep ramps, a moving platform, and pushable dynamic boxes. Use WASD to move, Shift to sprint, Space to jump, and C to crouch.

`build:demo` creates a standalone static playground in `demo-dist/`; `preview:demo` serves that production build locally.

The demo camera uses frame-rate-independent target damping: horizontal tracking is intentionally faster than vertical tracking so stair stepping remains responsive without camera bob.

`LiteFollowCamera` adds movement look-ahead, physics-ray obstacle avoidance, fast collision shortening, smooth radius recovery, and preserves user wheel/touch zoom changes.

It also blends between `thirdPerson` and `firstPerson` modes. First person uses stance-aware eye height, a smaller near plane, disables orbit collision shortening, and restores the previous third-person zoom when switched back:

```ts
followCamera.setMode("firstPerson");
followCamera.toggleMode();
```

The playground button or `V` key switches modes.

## Likely next modules

- Animation state and blend driver
- Optional touch/gamepad input
- Ledge handling and mantling
