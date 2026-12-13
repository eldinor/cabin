# Local plant decoders

Draco 1.5.7: the JavaScript decoder `draco_decoder.js` was prepared from
`https://www.gstatic.com/draco/versioned/decoders/1.5.7/`.

KTX2 decoder and transcoder binaries are pinned to Babylon CDN v9.32.1:

- `https://cdn.babylonjs.com/v9.32.1/babylon.ktx2Decoder.js`
- `https://cdn.babylonjs.com/v9.32.1/zstddec.wasm`
- `https://cdn.babylonjs.com/v9.32.1/ktx2Transcoders/1/` for the `uastc_*`
  and `msc_basis_transcoder.*` modules.

These are unmodified upstream runtime files. Keep their embedded notices.
`src/plant-decoders.ts` selects these local URLs, including alternatives for
BC7, ASTC and uncompressed texture targets. No CDN is needed at runtime.
