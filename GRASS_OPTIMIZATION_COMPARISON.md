# Grass material comparisons

October 30, 2026. Installation page, Babylon Lite 1.33.0.

Each candidate was compared separately with the original shader and asset;
changes were not accumulated between comparisons. Intel Gen-12LP, 1440 × 900,
two rounds in AB/BA order, fresh browser contexts, identical scene settings and
placements, frozen wind phase. Each block collected 45 animation frames and
verified fresh GPU timestamps. Movement followed the same per-frame path.
Startup and asset upload were excluded. Values below are means of two run
medians for whole-frame GPU time. Small differences varied across runs and
are not evidence of a reliable FPS gain.

| View / motion | Original → compact shadows | Original → no far specular | Original → packed near surface |
| --- | ---: | ---: | ---: |
| Yard, still | 71.62 → 71.80 ms | 75.84 → 75.15 ms | 75.27 → 74.57 ms |
| Yard, turning | 74.23 → 74.31 ms | 75.52 → 75.85 ms | 77.53 → 77.69 ms |
| Yard, walking | 74.43 → 74.60 ms | 75.31 → 76.17 ms | 77.84 → 77.88 ms |
| Clearing, still | 70.44 → 70.21 ms | 71.99 → 71.89 ms | 73.76 → 73.72 ms |
| Clearing, turning | 76.59 → 77.14 ms | 79.49 → 78.21 ms | 80.57 → 80.97 ms |
| Clearing, walking | 71.19 → 70.66 ms | 72.91 → 73.21 ms | 74.22 → 75.60 ms |

## 1. Compact distant shadows: disabled

Replaced the native nine comparison reads with a four-read 3 × 3 tent kernel
on ordinary grass LOD1. Kept native cascades, cascade blending, darkness and
edge falloff. Native-reference captures validated the replacement light loop.
Four moving-camera poses showed very small differences, without an obvious
new shimmer in these captures. This does not establish stability for every
lighting angle. No consistent performance benefit justified enabling it.

## 2. Remove distant specular: disabled

Removed only direct/environment specular from ordinary grass LOD1, keeping
native sky diffuse, direct diffuse, CSM, colour, alpha and wind. Four quality
captures differed by approximately 0.04–0.08 RGB byte values on average.
No consistent performance benefit; production retains distant specular.

## 3. Nearby surface packing: enabled for memory savings

The four ordinary grass variants now load `grass-packed-lods.glb`. LOD0 uses
one linear RGBA surface atlas: R/G = normal X/Y, B = roughness, A = AO.
The shader reconstructs positive normal Z and retains the complete PBR path.
The source metalness channel is uniformly zero. Colour and alpha image bytes,
geometry and placement remain unchanged. Clover and flowers are untouched;
LOD1 still uses its existing albedo-only material and native lighting.

At texel centres, normal XY, roughness and AO are bit-exact. Normal Z
reconstruction gives mean visible normal-direction errors of 0.17° and 0.32°
for the two atlases, with maxima 5.15° and 5.60°. Filtering/mipmaps can introduce
additional differences. Four quality captures differed by 0.65–0.74 RGB byte
values on average and were visually close. This is not a bit-identical shader.

Removing the full 1024² and 2048² RGBA8 ORM textures saves about 26.7 MiB with
mipmaps (an allocation estimate, not a driver measurement). The tiny fallback
ORM texture remains. The GLB falls from 4,651,616 to 4,406,304 bytes. GPU timing
shows no consistent speedup; retain this for memory, not an FPS claim.

Run `npm run grass:pack` after `npm run grass:assets` to regenerate the separate
packed GLB and `public/grass/packed-surface.json`. Original assets are preserved.
The packer checks common untransformed UV0, atlas dimensions and zero metalness.
The decoder requires the source tangent basis and positive normal Z.

## Reproduction and checks

`src/grass-material-variants.ts` selects `packed-near` by default. Inactive
`original`, `compact-shadows`, `native-shadow-reference` and `matte-distant`
modes remain available for benchmark fixtures. No extra instance pools,
geometry, culling paths or render passes were added.

`node scripts/benchmark-grass-shadows.mjs <candidate>` accepts
`compact-shadows`, `matte-distant` or `packed-near`. The original and candidate
use independent scenes. Captures and raw samples are in:

- `artifacts/grass-shadow-benchmark/` (first compact-shadow run)
- `artifacts/grass-matte-distant-benchmark/`
- `artifacts/grass-packed-near-benchmark/`
- `artifacts/grass-shadows/` and `artifacts/grass-material-quality/`

The packed benchmark's historical metadata says LOD1; it actually selected
`packed-near` and changed only LOD0. The script metadata has been corrected.

TypeScript checks, 13 targeted unit tests, material/texture browser checks,
four-pose quality comparisons, and grass thinning checks passed. All three
benchmarks completed 24 blocks. Shadow experiment hooks depend on Lite's
generated WGSL names; review them when changing Lite or adding shadowed lights.
The enabled packed decoder also uses Lite material hooks and should be checked
after a Lite upgrade. Main-world terrain/materials were not changed.
