# Reusable looting system

This folder is the reusable implementation. It is deliberately not a package yet.
Copy it into another TypeScript app or later give it package entrypoints.
The looting lab in `../looting-test.ts` is one consumer, not part of this module.

## Boundaries

| Import | Responsibility | Dependencies |
| --- | --- | --- |
| `./looting` | Catalog, grid inventory, ownership, targeting, physical grab/drop policy, orientation | TypeScript only |
| `./looting/babylon` | Mesh visibility, Havok raycasts/sweeps, bodies and collision probes | Babylon Lite |
| `./looting/panel` | Optional inventory panel, context actions, drag/drop, rotation, quantities and weights | Browser DOM |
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
  // Required for dropping split stacks that have not had a mesh/body yet.
  // The host builds an unregistered handle and records its collision dimensions.
  createItemHandle: item => buildLootMeshAndBody(item),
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
  onUse: ({item, grid}) => applyConsumedItemEffects(item, grid),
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

Each registered world item has one runtime state: `world`, `held` or `inventory`.
An inventory stack can exist as a data record without a mesh/body. Configure
`createItemHandle` to materialize it lazily on its first drop; existing IDs reuse
their cached handles. The runtime copies the current grid quantity before dropping.
To seed a container, either register cached handles with state `inventory`, or add
data-only records using `inventory.addLoot` and provide the factory for later drops.
Moving/splitting/using stacks in inventory does not create physics bodies.
Merged and consumed cached handles stay hidden until session cleanup; the active
grid records are authoritative. There is no extra world loot for merged-away IDs.
Rejected transfers or blocked world drops retain the source stack.

Grid records contain only IDs, type, quantity, grid coordinates and rotation; no mesh/body
references enter inventory JSON. Persist grids and host world placements separately.
This refactor adds no automatic save/load or asset restoration layer.

## Stacks, splitting and consumption

```ts
ammo: {name: 'Ammo', width: 1, height: 2, weightGrams: 12,
       maxStack: 120, splitSize: 30},
matches: {name: 'Matches', width: 1, height: 1, weightGrams: 1,
          maxStack: 100, splitSize: 20},
food: {name: 'Food', width: 2, height: 2, weightGrams: 450,
       consumable: true},
```

`LootItem.quantity` is a positive whole number; omitted means 1, so older records
continue to work. A stack occupies one inventory footprint regardless of quantity.
`weightGrams` is per unit; grid totals, target prompts and item tooltips count all
units. Omitted `maxStack` means 1; omitted `splitSize` means 1.

- `addLoot` and `quickTransferLoot` fill matching stacks first and then place the
  remainder. They require room for the whole incoming stack and otherwise change
  nothing. Quick transfer works even in a full grid if existing stacks have room.
- `transferLoot` onto a compatible stack fills it up to capacity, retaining any
  excess at the source. Dragging to an empty location moves the whole stack.
- `splitLoot(grid, id)` creates a new stack with exactly `splitSize` units in the
  same grid, leaving a nonempty source. If no space is available, nothing changes.
  New IDs use `crypto.randomUUID()`; inject `createLootInventory(catalog,
  {createId})` for another ID service. It must produce globally unique IDs.
- `useLoot(grid, id)` consumes one unit only when `consumable` is true. It returns
  the consumed item identity; consuming the last unit removes the stack.

The optional panel exposes these via a right-click context menu in either grid.
Split appears only above the configured split amount; Use only for consumables;
Transfer only while a container is open. Escape/outside click closes the menu;
arrow keys navigate it. `onUse` is a post-consumption notification for host effects
such as health, thirst or hunger. The lab currently just removes the unit and
shows confirmation; it does not apply player stats yet.

Call `panel.dispose()` and `loot.dispose()` before destroying the physics world.
Cleanup removes panel listeners and releases adapter-owned collision probes; it
does not destroy host meshes, rigid bodies, the scene or the player. A held item
is released on disposal. The core installs no global listeners or render loops.
The optional panel currently uses one set of element IDs: create one panel per
document. Core sessions themselves are independent and can coexist.

`loot.rotateHeldX()` / `loot.rotateHeldZ()` add a 90-degree local-X / local-Z turn to a held item's target pose
(or pass an angle in radians). It returns false when nothing is held. The lab binds
these to E / Q only while holding loot, without keyboard repeat. Turns use `grabTurnDuration` easing, accumulate
across rapid presses and follow camera yaw. Dropping retains the displayed pose.
The animation timer is separate from pickup grace, so rotating never prolongs
collision immunity. Manual rotation can tilt the initially upright held item.

The bundled Babylon adapter retains the prototype's box-shaped grab probes and
stash position at Y = -100. Its `worldCollideMask` option controls the mask restored
on every release (all bits by default), including inventory drops and contact drops.
The lab uses loot membership 2 and player membership 4. Loot excludes group 4;
the player's capsule and movement queries exclude group 2. Dropped loot still
collides with world geometry and other loot, and remains targetable for pickup.
LiteCC preserves its masks when rebuilding the capsule for crouch/crawl/stand.
Apps with
custom collision layers, multi-body GLBs or different pooling requirements can
supply their own `LootWorldAdapter` without changing the inventory/runtime.
