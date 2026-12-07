# Texture resolution test ground

Open `/texture-test.html`, linked from the installation information panel.
Prepared 2026-11-13. Uses the installed Babylon Lite version, TypeScript, Vite,
Havok and LiteCC. It is separate from the installation and main-world materials.

Three side-by-side strips each contain forest floor (front 12 m) and grass
(back 12 m). Each section is 5.9 m wide, with a narrow divider between strips.
Forest uses `forrest_ground_01`; grass uses `leafy_grass`.

| Strip | Base color | Normal / ARM / displacement | Nominal texture memory per biome |
| --- | --- | --- | --- |
| 1 | 2048 square | 2048 square | 85.3 MiB |
| 2 | 2048 square | 1024 square | 37.3 MiB |
| 3 | 1024 square | 1024 square | 21.3 MiB |

Memory estimates assume RGBA8 with a full mip chain. They exclude scene resources,
alignment and renderer overhead. Identical maps are shared between materials:
the scene loads 16 unique maps (8 per biome), nominally about 213.3 MiB combined,
not the sum of all three strip budgets. All tiers render together, so frame rate
on this page is not an isolated benchmark of any single tier.

## Assets and comparison conditions

Run `npm run textures:lab` to regenerate assets in `public/texture-lab/` from the
supplied PNG texture sets. Generated texture files follow the repository's image
ignore rules. Sources remain untouched. Both supplied sets are genuinely 2048
square, stored as 16-bit PNGs. The lab generates consistent RGBA8 PNGs at both
resolutions, matching the app's ordinary RGBA8 texture uploads; bit depth does not
vary between the compared tiers.

The 1K files average 2x2 source pixels: base color is filtered in linear light and
encoded back to sRGB; tangent normals are averaged as vectors and renormalized;
ARM and displacement are averaged as linear data. ARM packs AO, roughness and
metallic; the shader forces terrain metallic to zero. The generated manifest
records actual dimensions and compressed file sizes. Loaded textures use mipmaps
and identical sampling settings.

Texture scale defaults to 2 m per square tile. Every strip has identical geometry,
UV phase, lighting, roughness floor and parallax code. The simple test material
has no biome blends or grass anti-tiling variants, which would obscure a direct
resolution comparison. Default parallax: 6 cm, 24 steps, existing per-biome height
normalization, 8-24 m distance fade and the shared grazing-angle fade.

## Controls

- WASD/mouse, Shift run, Space jump, C toggle crouch, Esc pause.
- Lane buttons or keys 1/2/3 preserve viewing angle, height and longitudinal
  position when moving between strips. Look at the same point for comparison.
- Forest / Grass buttons reset to matched first-person positions in that section.
- Shared parallax enable, relief, texture tile size and sun elevation controls.
- H hides the panels for close inspection; it keeps the navigation header.

Compare near detail while crouching, standing at normal height, and farther down
the strips. Judge normal/parallax changes separately by toggling parallax, and
keep sun angle and tile size fixed when comparing resolution tiers.

Verification: TypeScript passed. All 16 generated PNG headers were checked for
their declared dimensions and consistent 8-bit storage. The browser check verifies
six rendered panels, shared maps between tiers, matching view transfer, first-person
walking, biome focus and the parallax toggle, and rejects GPU shader warnings.
Pixel checks and visual inspection confirm the ground renders rather than only
the UI. Screenshots: `artifacts/texture-lab/forest.png` and `grass.png`.
Explicit geometry tangents are required for the shared parallax shader's TBN frame.
