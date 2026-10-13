import { createPbrMaterial, loadTexture2D, type EngineContext, type MaterialPlugin, type Texture2D } from '@babylonjs/lite';
import { ROAD_WIDTH } from './road-textures';
import { PARALLAX_WGSL } from './parallax';

export const ROCK_TILE_METRES = 3;
export const FOREST_TILE_METRES = 2;
export const ROAD_RELIEF_METRES = 0.03;

export async function createRockRoadMaterial(engine: EngineContext) {
  return createBlendedRoadMaterial(engine, false);
}

export async function createForestRoadMaterial(engine: EngineContext) {
  return createBlendedRoadMaterial(engine, true);
}

async function createBlendedRoadMaterial(engine: EngineContext, forest: boolean) {
  const tileMetres = forest ? FOREST_TILE_METRES : ROCK_TILE_METRES;
  const reliefMetres = forest ? 0.06 : ROAD_RELIEF_METRES;
  const sampling = { mipMaps: true, addressModeU: 'repeat' as const, addressModeV: 'repeat' as const, invertY: false };
  async function map(set: string, channel: string, srgb = false) {
    const url = `${import.meta.env.BASE_URL}roads/add/${set}_2k/textures/${set}_${channel}_2k.png`;
    return loadTexture2D(engine, url, { ...sampling, srgb });
  }
  const mainSet = forest ? 'forest_ground_04' : 'rocky_terrain_02';
  const accentSet = forest ? 'rocky_trail' : 'brown_mud_rocks_01';
  const [baseColorTexture, normalTexture, ormTexture, mossHeight, centerColor, centerNormal, centerOrm, centerHeight] = await Promise.all([
    map(mainSet, 'diff', true), map(mainSet, 'nor_gl'), map(mainSet, 'arm'), map(mainSet, 'disp'),
    map(accentSet, 'diff', true), map(accentSet, 'nor_gl'), map(accentSet, 'arm'), map(accentSet, 'disp'),
  ]);
  const bindings: [string, Texture2D][] = [
    ['roadMossHeight', mossHeight],
    ['roadCenterColor', centerColor], ['roadCenterNormal', centerNormal], ['roadCenterOrm', centerOrm], ['roadCenterHeight', centerHeight],
  ];
  const plugin: MaterialPlugin = {
    name: forest ? 'RoadForestTrailParallaxBlend' : 'RoadMossMudParallaxBlend',
    getSamplers: () => bindings.map(([texture]) => ({ texture, sampler: `${texture}Sampler` })),
    bindTextures: out => { for (const [, texture] of bindings) out.push({ texture }); },
    getActiveTextures: out => { for (const [, texture] of bindings) out.push(texture); },
    getCustomCode: stage => stage === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        ${PARALLAX_WGSL}
        fn roadBlendHash(p: vec2<f32>) -> f32 {
          return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
        }
        fn roadBlendNoise(p: vec2<f32>) -> f32 {
          let cell = floor(p); let f = fract(p); let t = f * f * (3.0 - 2.0 * f);
          return mix(mix(roadBlendHash(cell), roadBlendHash(cell + vec2<f32>(1.0, 0.0)), t.x),
            mix(roadBlendHash(cell + vec2<f32>(0.0, 1.0)), roadBlendHash(cell + vec2<f32>(1.0, 1.0)), t.x), t.y);
        }
      `,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        let roadViewW = scene.vEyePosition.xyz - input.worldPos;
        let roadViewTS = normalize(transpose(TBN) * normalize(roadViewW));
        let roadReliefFade = (1.0 - smoothstep(8.0, 24.0, length(roadViewW)))
          * smoothstep(0.08, 0.25, roadViewTS.z) * input.vColor.a;
        let roadRelief = ${reliefMetres / tileMetres} * roadReliefFade;
        let roadDx = dpdx(input.uv);
        let roadDy = dpdy(input.uv);
        let roadMossUV = parallaxUV(roadMossHeight, roadMossHeightSampler,
          input.uv, roadViewTS, roadRelief, ${forest ? `vec2<f32>(${73 / 255}, ${72 / 255})` : `vec2<f32>(${32 / 255}, ${169 / 255})`}, roadDx, roadDy);
        let roadUnderHeight = textureSampleGrad(roadMossHeight, roadMossHeightSampler, roadMossUV, roadDx, roadDy).r;
        baseColor = textureSampleGrad(baseColorTexture, baseColorSampler, roadMossUV, roadDx, roadDy).rgb * input.vColor.rgb;
        let roadMossData = textureSampleGrad(ormTexture, ormSampler, roadMossUV, roadDx, roadDy).rgb;
        roughness = clamp(roadMossData.g * material.roughnessFactor, 0.0, 1.0);
        occlusion = roadMossData.r;
        N = normalize(TBN * normalize(textureSampleGrad(normalTexture, normalSampler_, roadMossUV, roadDx, roadDy).rgb * 2.0 - 1.0));
        let roadLateral = (input.uv.x - ${ROAD_WIDTH / tileMetres / 2}) * ${tileMetres}.0;
        let roadMacro = 0.72 * roadBlendNoise(input.worldPos.xz * 0.10 + vec2<f32>(8.7, 2.1))
          + 0.28 * roadBlendNoise(input.worldPos.xz * 0.31 + vec2<f32>(1.3, 12.8));
        let roadPatches = smoothstep(0.32, 0.70, roadMacro);
        let roadCenterUV = parallaxUV(roadCenterHeight, roadCenterHeightSampler,
          input.uv + vec2<f32>(0.193, 0.687), roadViewTS, roadRelief, vec2<f32>(0.0, 1.0), roadDx, roadDy);
        let roadCenterAlbedo = textureSampleGrad(roadCenterColor, roadCenterColorSampler, roadCenterUV, roadDx, roadDy);
        let roadCenterData = textureSampleGrad(roadCenterOrm, roadCenterOrmSampler, roadCenterUV, roadDx, roadDy).rgb;
        let roadCenterN = normalize(textureSampleGrad(roadCenterNormal, roadCenterNormalSampler, roadCenterUV, roadDx, roadDy).rgb * 2.0 - 1.0);
        let roadCenterHeightValue = textureSampleGrad(roadCenterHeight, roadCenterHeightSampler, roadCenterUV, roadDx, roadDy).r;
        // The forest variant keeps its main material dominant, with scattered stone patches.
        let roadCenterCoverage = (1.0 - smoothstep(1.20 + roadPatches * 0.08, 1.75, abs(roadLateral)))
          * ${forest ? '(roadPatches * 0.14)' : '1.0'};
        let roadCenterBlend = clamp(roadCenterCoverage + (roadCenterHeightValue - roadUnderHeight) * 0.30
          * roadCenterCoverage * (1.0 - roadCenterCoverage), 0.0, 1.0);
        baseColor = mix(baseColor, roadCenterAlbedo.rgb * input.vColor.rgb, roadCenterBlend);
        roughness = mix(roughness, clamp(roadCenterData.g * material.roughnessFactor, 0.0, 1.0), roadCenterBlend);
        occlusion = mix(occlusion, roadCenterData.r, roadCenterBlend);
        N = normalize(mix(N, normalize(TBN * roadCenterN), roadCenterBlend));
        // Keep tiny smooth texels from producing needle-sized highlights on the dry road.
        roughness = max(roughness, 0.55);
      `,
    } : null,
  };
  return createPbrMaterial({ baseColorTexture, normalTexture, ormTexture,
    baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1,
    normalTextureScale: 1, alphaBlend: true, enableSpecularAA: true,
    reflectance: 0.04, occlusionStrength: 1, plugins: [plugin] });
}
