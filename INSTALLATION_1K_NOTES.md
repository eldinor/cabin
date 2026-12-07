# Installation 1K WebP copy

Created 2026-11-13. Open `/inst_1k.html`; the original remains `/installations.html`.
The information panel links between the pages.

The copy shares installation scene code and activates an explicit asset profile
before importing it. There is no global network interception or modification of
source assets. Scene layout, geometry, physics, plants, lights, postprocessing,
texture tile scale, parallax parameters and interactions are shared. Browser
saved placements and tuning settings are shared as well, so comparisons use the
same user layout; editing or saving settings on either page affects that saved state.

## Converted assets

All 29 used ground/rock image maps are generated at exactly 1024 x 1024 using
lossy WebP quality 80:

- Forest floor, leafy grass, rocky ground and river-pebble shore: color, normal,
  packed ARM and displacement for each (16 images).
- Both terrain control maps: forest mask and biome colors/shore-alpha (2 images).
  These source maps are 512 square, so they are enlarged to the requested 1K.
- Ground103 worn-soil decals: color, normal, roughness, AO and displacement (5).
  Their masked color and packed ORM GPU textures are built from these 1K inputs.
- Rock Face 03 boulder material: color, normal and ARM (3). Small entrance stones
  share this converted material.
- Three embedded pine-rock scan images, including the normal map (3). A separate
  GLB is repacked with only the converted images; geometry buffers, materials,
  texture slots and EXT_texture_webp are retained.

Props and plant textures were outside the initial ground/rock conversion; see
the additional 2026-11-14 model encoding pass below. Water remains
procedural with the existing sky/environment resources. The unused facade
weathering set and unused road materials are not loaded or converted.

## Rebuild and encoding

Run `npm run textures:installation-1k`. The generator is
`scripts/prepare-installation-1k.py` and requires Pillow with WebP support.
Outputs are under `public/inst-1k/`, with a manifest recording source dimensions,
output dimensions, quality, file sizes and embedded images. Existing Git ignore
rules exclude generated WebP/GLB assets.

Filtering uses Lanczos; normal vectors are renormalized before WebP encoding.
Existing alpha is retained. Every map, including packed control/ARM, normal and
height data, uses the requested quality 80. Lossy WebP can alter these data values;
this is an explicit visual comparison profile, not a lossless data-map conversion.
The original CPU biome map and physics terrain are unchanged.

The combined encoded image size is approximately 425 MB of source files/images
versus 7 MB converted (see the exact manifest). This is not the total page download
or decoded GPU memory. WebP decodes to ordinary texture data; the reduction in
GPU texture size comes from 1K dimensions, not the WebP file compression itself.
Mipmaps and sRGB versus linear sampling retain their original runtime settings.

## Verification

TypeScript passed. All 29 output images, including embedded GLB images, were
decoded and checked as 1024-square WebP. The rock model's non-image buffer views
were compared byte-for-byte against the original and match.

The browser check passed for both pages: the copy requests all 26 external WebP
maps and the converted rock GLB, with no original ground/rock requests, missing
resources or GPU errors. The original page requests its original PNGs and rock
GLB and no converted assets. Ground renders in the copy and the parallax panel
opens normally. Screenshot: `artifacts/installation-1k/yard.png`.

## Remaining 2K PNGs encoded as WebP - 2026-11-14

The copied page additionally loads repacked versions of ten prop/plant GLBs.
Their 46 square 2048 x 2048 PNGs and three 256 x 2048 lilac bark PNGs are encoded
as WebP quality 80, method 6. Image dimensions are retained: this pass changes
encoding, not resolution. Alpha values are checked byte-for-byte after decoding.
Lossy RGB encoding also applies to normal and packed material maps, as requested.

Assets: cabin, old shed, log pile, wheelbarrow, well, pallet (also used for wood
debris), fire pit, wooden bench/chair, packed grass (tall grass images), and lilacs.
Existing JPEG/WebP and smaller PNG images in these files stay byte-identical.
The outdoor bench and water tower already used WebP and stay unchanged.

Run `npm run textures:installation-model-webp` after generating the ground profile.
The source list is `src/installation-webp-models.json`; the converter is
`scripts/prepare-installation-model-webp.py`. Output GLBs mirror the original
paths under `public/inst-1k/`; `model-webp-manifest.json` records each converted
image's dimensions and encoded sizes. Original models remain untouched.

Converted textures use required `EXT_texture_webp` references, without embedded
PNG fallbacks. Geometry buffer views, unconverted images, material properties,
nodes, skins and animations are verified unchanged. The existing page profile
routes only listed model paths; other pages retain their original assets.
Saved model source paths remain the original portable paths.

WebP reduces transfer/file size; retaining 2K dimensions does not reduce decoded
GPU texture memory. Runtime mipmap/material settings are unchanged.
The ten model files total 235.85 MB before conversion and 56.54 MB after
(approximately 76% smaller, including their unchanged geometry/other images).

Validation: TypeScript passed. The converter checked all 49 image dimensions,
alpha preservation and unchanged non-image data. The focused installation
browser check passed: all ten repacked models load on the 1K page, original
models load on the original page, and no missing resources or GPU errors occur.
