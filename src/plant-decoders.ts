import {setDracoBaseUrl,setKtx2DecoderUrl} from '@babylonjs/lite';

/** Local decoders, including transcoders for BC7, ASTC and uncompressed fallback GPUs. */
export function configurePlantDecoders(){
  const base=`${import.meta.env.BASE_URL}pg-plants/decoder/`;
  setDracoBaseUrl(base);
  setKtx2DecoderUrl(base+'babylon.ktx2Decoder.js',{
    LiteTranscoder_UASTC_ASTC:{WasmModuleURL:base+'uastc_astc.wasm'},
    LiteTranscoder_UASTC_BC7:{WasmModuleURL:base+'uastc_bc7.wasm'},
    LiteTranscoder_UASTC_RGBA_UNORM:{WasmModuleURL:base+'uastc_rgba8_unorm_v2.wasm'},
    LiteTranscoder_UASTC_RGBA_SRGB:{WasmModuleURL:base+'uastc_rgba8_srgb_v2.wasm'},
    LiteTranscoder_UASTC_R8_UNORM:{WasmModuleURL:base+'uastc_r8_unorm.wasm'},
    LiteTranscoder_UASTC_RG8_UNORM:{WasmModuleURL:base+'uastc_rg8_unorm.wasm'},
    MSCTranscoder:{JSModuleURL:base+'msc_basis_transcoder.js',WasmModuleURL:base+'msc_basis_transcoder.wasm'},
    ZSTDDecoder:{WasmModuleURL:base+'zstddec.wasm'},
  });
}
