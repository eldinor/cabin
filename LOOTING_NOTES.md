# Looting prototype

Open `/looting.html`, or follow **Looting test** from the controller lab.
This is a separate primitive scene. State is kept for the current page session;
reloading restores the starter items and containers.

## Controls

- MMB: pick up the targeted loose item, or open the targeted crate. Reach is 3.5 m (also used for G grabbing).
- G: grab a loose item physically; press again to drop it with gravity. Contact with a collider also drops it automatically.
- Wheel: adjust the held distance, clamped to 0.7–3 m. Scroll up moves farther; scroll down moves closer.
- Tab: character inventory; closes the inventory and resumes movement when already open.
- Esc: close the inventory / release the mouse.
- WASD, Shift, Space, C: movement, sprint, jump, crouch.

When a crate is opened its 6 × 5 grid is on the left, and the character's 8 × 6
grid is on the right. Drag to rearrange or transfer. Red/green previews show
whether a drop fits. Double-click transfers to the opposite inventory. Select
an item to rotate it, or drop a character item back into the world as its physical
loot mesh with gravity. It can be grabbed or looted again. A blocked drop keeps
the item in the inventory. Take all
transfers everything that fits and leaves the rest in the crate.

## Structure

### Target and grabbing feedback

Valid, unobstructed targets within reach receive a mint material highlight and
crosshair ring. The pickup prompt includes the item's gameplay weight. Held
items show blue pickup-grace feedback with remaining time. Within 15 cm of a
surface, they show an amber highlight/ring and a contact-drop warning. Automatic
release displays a brief confirmation. Pausing/opening inventory clears the
world highlight. Emissive colours are prepared before scene registration and
updated only when focus/state changes; this adds no outline post-process.
The wider proximity query is used only for warning; the original 8 mm contact
threshold and 1-second grace period still govern dropping.

Gameplay inventory weights are defined per type in whole grams and displayed
in kg. The character's carried total and the container's contents total update
after transfers, Take all, and dropping. Hover or select an item to see its weight.

| Item | Game weight |
| --- | ---: |
| Ration box | 0.45 kg |
| Water bottle | 1.10 kg |
| Bandage | 0.05 kg |
| Battery | 0.12 kg |
| Tool | 0.90 kg |
| Parts case | 1.80 kg |

These are inventory values, separate from the experimental 0.35 kg Havok mass.
No carrying limit or movement penalty is applied yet.

The reusable system now lives in `src/looting/`; see [integration and ownership documentation](src/looting/README.md).
It is a standalone source module, not an npm package. Its core entrypoint imports
no Babylon, Havok, DOM, LiteCC or application modules. Item definitions are supplied
by each app; the lab's six primitive definitions live in `src/looting-test-items.ts`.

- `inventory.ts`: configurable catalog, footprints, weights and atomic transfers.
- `world.ts`: item/container registration, targeting, ownership, grabbing,
  collision-safe holding, inventory dropping, feedback and lifecycle.
- `orientation.ts`: pure quaternion helpers for level, yaw-relative holding.
- `babylon.ts`: optional Lite/Havok adapter with injected player-body exclusion
  and collision dimensions. Other apps can supply their own physics adapter.
- `panel.ts` and `panel.css`: optional DOM inventory UI and scoped styles.
  Supply its parent, character grid, catalog and close/drop callbacks.

`src/looting-test.ts` supplies only the demonstration scene/assets, LiteCC,
camera/input bindings, highlights and messages. It consumes the public module.
The old root-level loot files remain compatibility facades. Inventory grids store
plain serializable records instead of renderer/physics handles. Runtime cleanup
releases owned probes and listeners while leaving host scene assets intact.

IDs identify individual items; rotation swaps their footprint axes. Rejected
transfers leave both grids intact. No stacking or equipment slots yet.

World targeting uses Havok's closest ray hit, so intervening colliders block
interaction. Item ownership is one of world, held, or inventory. Inventory
items retain hidden cached meshes and disabled static bodies; taking an item
does not destroy its identity. Dropping reactivates its dynamic body.
World/inventory visibility changes use Lite's `setMeshVisible` API to invalidate
cached render bundles. Assigning `mesh.visible` directly left container-only
items absent from the draw list after dropping; an image comparison now checks
that the restored mesh actually renders and can be picked up again.
Loot mass is 0.35 kg per primitive (reduced from 0.5 kg for testing).
The character and loose loot now share native 9.81 m/s² world gravity. The earlier
per-item fall compensation is removed. Application pages share
`src/character-physics.ts`: jump speed is approximately 5.68 m/s, reduced from
8.5 m/s to preserve the previous jump height. The LiteCC library defaults remain
available; application instances explicitly override them with this shared preset.

Held items become kinematic and temporarily stop participating in contacts.
Each item definition declares a model-local front direction with
`orientation: {front: {x: 0, y: 0, z: 1}}` (local +Z by default).
Grabbing eases from the pickup rotation to this front-facing pose over 0.3 seconds
(`grabTurnDuration`, seconds; 0 disables). Shortest-arc quaternion interpolation
with smoothstep easing follows camera yaw during the turn. Collision checks stay
active, and releasing early keeps the displayed intermediate pose.
Afterwards the face stays camera-relative as the player turns.
Loot stays upright with local +Y up; front directions must
be horizontal and nonzero. Looking up/down moves its position without pitching it.
Inventory drops use this same front-facing orientation.
The lab primitives use a shared procedural diagnostic texture atlas from
`src/looting-test-textures.ts`: gold FRONT (+Z), blue BACK (-Z), red RIGHT (+X),
purple LEFT (-X), green TOP (+Y), and grey BASE (-Y). Each has a grid, upward
arrow and asymmetric corner dot to reveal mirrored/rotated UVs. Cylinder sides
use a matching wrap label; their caps are marked separately. The atlas and
test-specific mesh UVs stay outside the reusable looting module.
Dropping retains the last displayed world orientation.
A separate oriented box query checks camera-to-target clearance and the path
from the previous position, ignoring the character's own body. A final proximity
test rejects penetrating rotated poses near walls/corners. A blocked sweep or
new contact releases the item at its last safe pose with normal gravity.
There is a 1-second grace period after G pickup before automatic contact dropping
is enabled. Collision checks still clamp the item to safe poses during that time.
The initial table/floor resting contact is allowed while lifting the item away;
after the grace period, new contacts drop it. The box bounds
are conservative for cylinder items. Releasing restores normal collision and
gravity. Opening inventory drops any held object first. Grabbing is currently
for loose loot items, not the table or containers themselves.

## Verification

`npx vitest run tests/loot-inventory.test.ts tests/loot-orientation.test.ts tests/looting-world.test.ts`
checks dimensions, rotation, rejected transfers, crate packing, custom catalogs,
serializable inventory records, independent sessions, physical holding/grace,
blocked inventory drops and idempotent cleanup using an engine-free adapter.

`npx playwright test tests/browser/looting.spec.ts` checks MMB pickup, Tab,
rotation, G grab/drop, wheel adjustment, crate grids, drag transfers, blocked
drops, double-click transfers, inventory drops, and interaction occlusion.
Its scene probe is injected by the test fixture and is not exposed by the app.
Captures are in `artifacts/looting-world.png` and `artifacts/looting-inventory.png`.
