# Reusable looting system

This folder is the reusable implementation. It is deliberately not a package yet.
Copy it into another TypeScript app or later give it package entrypoints.
The looting lab in `../looting-test.ts` is one consumer, not part of this module.

## Boundaries

| Import | Responsibility | Dependencies |
| --- | --- | --- |
| `./looting` | Catalog, grid inventory, ownership, targeting, physical grab/drop policy, orientation | TypeScript only |
| `./looting/babylon` | Mesh visibility, Havok raycasts/sweeps, bodies and collision probes | Babylon Lite |
| `./looting/panel` | Optional inventory panel, drag/drop, rotation and weight display | Browser DOM |
| `./looting/panel.css` | Optional scoped panel styles | CSS |

The module has no LiteCC dependency. The host supplies its camera view and the
body to ignore during grabbing, and decides how to bind keys, show prompts,
pause movement and load/create assets. The primitive catalog, test scene,
lighting, highlights and recovery of items falling off the map stay in the lab.
The old `loot-inventory.ts`, `loot-orientation.ts` and `loot-panel.ts` files are
compatibility entrypoints; new integrations should import this folder directly.

## Integration

```ts
import {createLootInventory, createLootWorld, type LootGrid} from './looting';
import {createBabylonLootAdapter} from './looting/babylon';
import {createLootPanel} from './looting/panel';
import './looting/panel.css';

const inventory = createLootInventory({
  medkit: {name: 'Medkit', width: 2, height: 2, weightGrams: 250},
});
const character: LootGrid = {
  id: 'player', name: 'Character', width: 8, height: 6, items: [],
};
const adapter = createBabylonLootAdapter(physicsWorld, {
  ignoreBody: () => playerBody,
  dimensions: handle => collisionDimensions.get(handle)!,
});
const loot = createLootWorld({
  inventory, character, adapter,
  view: () => ({position: camera.position, forward: cameraForward, yaw}),
  onEvent: event => showLootNotification(event),
});

// Host creates the mesh/body/shape and supplies full local-space probe dimensions.
const handle = {mesh, body, shape};
collisionDimensions.set(handle, {x: .3, y: .2, z: .25});
loot.registerItem({id: 'medkit-1', type: 'medkit'}, handle);
loot.registerContainer(containerGrid, containerHandle);

const panel = createLootPanel({
  inventory, character, parent: document.body,
  onClose: resume => closeInventory(resume),
  onDrop: id => loot.dropFromInventory(id),
});
// Call after updating the host camera each frame; dt is seconds.
const feedback = loot.update(dt, interactionEnabled);
// Host binds MMB -> loot.interact(), G -> loot.grab().
// A container result carries its grid for panel.open(result.container.grid).
// Host normalizes wheel units -> loot.adjustHeldDistance(deltaMetres).
// Before opening inventory: loot.dropHeld(), then pause host movement.
```

All distances use metres; yaw uses radians; rotations are quaternions; gameplay
weight uses whole grams and is independent of rigid-body mass. The supplied view
forward vector must be normalized. Catalog definitions are read-only for a session.
Settings include reach, hold limits, pickup grace and inventory drop clearance.
The world returns typed interaction results, feedback and events rather than
hardcoded messages or key names.

Each item type can define its model-local front:

```ts
medkit: {
  name: 'Medkit', width: 2, height: 2, weightGrams: 250,
  orientation: {front: {x: 0, y: 0, z: 1}},
}
```

Grabbing eases this face toward the viewer over 0.3 seconds, using the shortest
quaternion arc with a soft start/stop. `settings.grabTurnDuration` configures this
duration in seconds (0 disables the animation). The turn starts from the pickup
pose and follows camera yaw throughout; collision checks still guard every pose.
Afterwards the face stays toward the camera during horizontal turns.
Inventory drops use the same facing; physical releases retain
the displayed pose. Existing world placements are not rotated until grabbed.
Front defaults to local +Z; use -Z, +X, -X or another horizontal direction for
different models. Loot uses local +Y as up and stays level, so vertical fronts
are rejected. For a model authored with a different up axis, normalize it in the
host asset wrapper before registration. Orientation belongs to the catalog, not
the inventory grid's `rotated` flag (which only swaps inventory footprint axes).

## Ownership and lifecycle

Each registered item has one runtime state: `world`, `held` or `inventory`.
All stashed items (including container contents) must have registered handles.
To seed a container, register its items with state `inventory`, then add their
IDs/types to its grid using `inventory.addLoot`. Moving between inventory grids
does not create additional bodies. A drop restores the original registered body.
Rejected grid transfers or blocked world drops retain the source item.

Grid records contain only IDs, type, grid coordinates and rotation; no mesh/body
references enter inventory JSON. Persist grids and host world placements separately.
This refactor adds no automatic save/load or asset restoration layer.

Call `panel.dispose()` and `loot.dispose()` before destroying the physics world.
Cleanup removes panel listeners and releases adapter-owned collision probes; it
does not destroy host meshes, rigid bodies, the scene or the player. A held item
is released on disposal. The core installs no global listeners or render loops.
The optional panel currently uses one set of element IDs: create one panel per
document. Core sessions themselves are independent and can coexist.

The bundled Babylon adapter retains the prototype's box-shaped grab probes,
stash position at Y = -100, and all-bits collision mask on release. Apps with
custom collision layers, multi-body GLBs or different pooling requirements can
supply their own `LootWorldAdapter` without changing the inventory/runtime.
