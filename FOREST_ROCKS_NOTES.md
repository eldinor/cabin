# Forest rocks

The installation test page keeps four pine stone 1 models around
the marked yard and nearby woodland. Pine stone 3 and kit rocks are removed from
the scene and their assets are no longer loaded. Retained rocks keep stable IDs;
obsolete built-in save records are skipped on restore.
Rocky ground uses six larger, separated curved outcrops, defined in world metres
in src/installation-rock-regions.ts. Quadratic paths keep each patch continuous;
soft, slightly irregular edges blend into forest floor and grass. Dense patches
have at least four metres of clear ground between them. The yard and a one-metre
apron contain no rock texture; its dominant coverage is now 50% grass and 50%
forest floor. Shore pebbles remain a separate lake material.
The four pine models sit on separate outcrops outside the yard, with room for
their litter skirts. separated-rock-regions-v2 is the placement revision: older
saved rock positions migrate once; later saved edits are retained.

The original source transforms are preserved, including the pine scans' export
scale. Templates are normalized to a bottom-centred pivot, then cloned with
shared geometry and materials. Instances vary in yaw and uniform scale; bases
are seated slightly below terrain. Each rock appears in the Models dropdown;
TRS changes rebuild collision and can be saved through the existing editor.

Pine stone 1 and pine stone 3 specifically align their local up axis with a
footprint-sized terrain normal, so their grass/litter bases follow slopes.
Seating accounts for rotated base samples. Havok uses the same rotation.
The editor applies this rule when these scans are uploaded, restored, placed
ahead or snapped to ground. Other model types retain free rotation.

The pine scans' imported `BLEND` materials are changed to opaque before scene
registration: `alphaBlend=false`, `alpha=1`, `doubleSided=false`, with no alpha
testing. Solid depth writes avoid visible interior faces from transparency
triangle ordering. Texture alpha is ignored, including at the litter skirts;
their silhouettes therefore follow the actual mesh edges. The kit remains opaque.

Collision uses a static, tapered eight-point Havok convex hull. Pine litter
skirts are excluded. This is an approximate solid-rock volume rather than a
20,000-triangle scan collider. There are no LODs in this initial placement pass.

Walking over rock edges uses camera smoothing for both explicit step events
and unreported Havok support corrections. Eye recovery is capped at 1 m/s;
short falls retain the current correction instead of clearing it abruptly.
The controller suppresses unintended upward launch velocity when contact with
a bevel is lost. Explicit jumps and upward impulses retain their intent.
The same camera/controller handling is used on both pages. A headless Havok
regression test walks over a pine-sized convex collider and checks traversal,
no unintended airborne rise and camera rise below 3 cm per frame at 60 Hz.
Intentional jump/impulse ascent ignores lingering floor-support reports until
upward motion ends. This prevents support contact from clearing jump intent and
truncating the jump; a separate headless regression checks full-height jumps and
upward impulses with the app's 8.5 m/s jump setting.

Run `node scripts/prepare-forest-rock-kit.mjs` to regenerate
`public/forest-rocks/forest-rock-kit.glb`. The script separates five disconnected
rock components, bakes the axis conversion, centres their bottom pivots, and
retains the original shared textures, material and asset attribution metadata.
Original source GLBs remain in `public/glb`.

Source attribution recorded in the GLBs: Forest Rock Kit PBR Game Ready by D3D
(Darko3DArt); Pine Wood Stone scans by 3dhdscan. Both sources specify CC BY 4.0.
