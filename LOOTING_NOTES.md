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
- WASD, Shift, Space, C: movement, sprint, jump, crouch. R resets player position.

When a crate is opened its 6 × 5 grid is on the left, and the character's 8 × 6
grid is on the right. Drag to rearrange or transfer. Red/green previews show
whether a drop fits. Double-click transfers to the opposite inventory. Select
an item to rotate it, or drop a character item back into the world as its physical
loot mesh with gravity. It can be grabbed or looted again. A blocked drop keeps
the item in the inventory. Take all
transfers everything that fits and leaves the rest in the crate.

## Structure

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

`src/loot-inventory.ts` owns definitions, item footprints, placement and atomic
transfers. Rejected transfers leave both grids intact. IDs identify individual
items; rotation swaps their footprint axes. No stacking or equipment slots yet.

`src/loot-panel.ts` presents the grids. `src/looting-test.ts` supplies the scene,
input, targeting and world/inventory transitions. The existing LiteCC package
drives movement. The scene starts with six loose primitive types, a table,
two crates, and separate item instances for their contents.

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
The pickup's horizontal orientation is stored relative to camera yaw. The object
turns with left/right viewing, preserving that horizontal angle, while staying
level with the ground. Looking up/down moves its position without pitching it.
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

`npx vitest run tests/loot-inventory.test.ts` checks dimensions, rotation,
rejected transfers, identity and crate starter packing.

`npx playwright test tests/browser/looting.spec.ts` checks MMB pickup, Tab,
rotation, G grab/drop, wheel adjustment, crate grids, drag transfers, blocked
drops, double-click transfers, inventory drops, and interaction occlusion.
Its scene probe is injected by the test fixture and is not exposed by the app.
Captures are in `artifacts/looting-world.png` and `artifacts/looting-inventory.png`.
