import { createPbrMaterial, createTexture2DArrayFromUrls, loadTexture2D, markMaterialUboDirty, type EngineContext, type MaterialPlugin } from '@babylonjs/lite';
import { FOREST_TILE_METRES } from './forest-biome';
import { WATER_LEVEL, WORLD_SIZE } from './terrain';
import { PARALLAX_ARRAY_WGSL, PARALLAX_WGSL } from './parallax';
import { GRASS_PATCH_WGSL } from './grass-texture';
import { defaultTerrainParallax,TERRAIN_TEXTURES,type TerrainTexture,type TerrainParallaxControl } from './terrain-parallax';
import {installationTextureUrl} from './installation-assets';

export const TERRAIN_RELIEF_METRES = { forest: 0.06, grass: 0.06, rocky: 0.08, pebbles: 0.06 } as const;

export async function createForestGroundMaterial(engine: EngineContext,options:{maps:string;width:number;depth:number;reliefScale:number;shore?:boolean;waterLevel?:number}={maps:'terrain',width:WORLD_SIZE,depth:WORLD_SIZE,reliefScale:1}) {
  const settings=defaultTerrainParallax(options.reliefScale),defaults=structuredClone(settings);
  const names=Object.keys(TERRAIN_TEXTURES) as TerrainTexture[];
  const field=(name:TerrainTexture)=>`pom_${name}`;
  const tuneMarch=(source:string)=>source
    .replace('dy: vec2<f32>)','dy: vec2<f32>, steps: f32)')
    .replace('let stepUV = ray / 24.0;','let count = clamp(steps, 8.0, 64.0); let stepUV = ray / count;')
    .replace('i < 24','i < 64').replace('if (depth >= surface)','if (f32(i) >= count || depth >= surface)')
    .replace('1.0 / 24.0','1.0 / count');
  const grassCode=GRASS_PATCH_WGSL.replace(`vec2<f32>(${11 / 255}, ${228 / 255}), rotatedDx, rotatedDy`,
    'material.pom_grass.yz, rotatedDx, rotatedDy, material.pom_grass.w');
  const base = `${import.meta.env.BASE_URL}roads/add/forrest_ground_01_2k/textures/forrest_ground_01`;
  const pebbleBase = `${import.meta.env.BASE_URL}roads/add/ganges_river_pebbles_2k/textures/ganges_river_pebbles`;
  const grassBase = `${import.meta.env.BASE_URL}roads/add/leafy_grass_2k/textures/leafy_grass`;
  const rockBase = `${import.meta.env.BASE_URL}roads/add/rock_ground_02_2k/textures/rock_ground_02`;
  const mapUrl=(base:string,channel:string)=>installationTextureUrl(`${base}_${channel}_2k.png`);
  const repeat = { mipMaps: true, addressModeU: 'repeat' as const, addressModeV: 'repeat' as const, invertY: false };
  const clamp = { mipMaps: true, addressModeU: 'clamp-to-edge' as const, addressModeV: 'clamp-to-edge' as const, invertY: false };
  const [baseColorTexture, normalTexture, ormTexture, height, mask, colors,
    grassColor, grassNormal, grassOrm, grassHeight] = await Promise.all([
    loadTexture2D(engine, mapUrl(base,'diff'), { ...repeat, srgb: true }),
    loadTexture2D(engine, mapUrl(base,'nor_gl'), repeat),
    loadTexture2D(engine, mapUrl(base,'arm'), repeat),
    loadTexture2D(engine, mapUrl(base,'disp'), repeat),
    loadTexture2D(engine, installationTextureUrl(`${import.meta.env.BASE_URL}${options.maps}/forest-mask.png`), clamp),
    // Biome colors were previously authored directly as display-space vertex colors.
    loadTexture2D(engine, installationTextureUrl(`${import.meta.env.BASE_URL}${options.maps}/biome-colors.png`), { ...clamp, srgb: true }),
    createTexture2DArrayFromUrls(engine, [mapUrl(grassBase,'diff'),mapUrl(rockBase,'diff'),mapUrl(pebbleBase,'diff')], { ...repeat, srgb: true }),
    createTexture2DArrayFromUrls(engine, [mapUrl(grassBase,'nor_gl'),mapUrl(rockBase,'nor_gl'),mapUrl(pebbleBase,'nor_gl')], repeat),
    createTexture2DArrayFromUrls(engine, [mapUrl(grassBase,'arm'),mapUrl(rockBase,'arm'),mapUrl(pebbleBase,'arm')], repeat),
    createTexture2DArrayFromUrls(engine, [mapUrl(grassBase,'disp'),mapUrl(rockBase,'disp'),mapUrl(pebbleBase,'disp')], repeat),
  ]);
  const bindings = [['forestHeight', height], ['forestMask', mask], ['biomeColors', colors],
    ['grassColor', grassColor], ['grassNormal', grassNormal], ['grassOrm', grassOrm], ['grassHeight', grassHeight]] as const;
  const activeBindings=bindings;
  const plugin: MaterialPlugin = {
    name: 'ForestGrassRockAndLakebedBiomeBlend',
    getUniforms:()=>({ubo:names.flatMap(name=>[{name:field(name),type:'vec4<f32>'},{name:`${field(name)}_fade`,type:'vec4<f32>'}])}),
    writeUbo:(data,offsets)=>{for(const name of names){const s=settings[name];
      data.set([s.enabled?s.relief/FOREST_TILE_METRES:0,s.heightMin,Math.max(.001,s.heightMax-s.heightMin),s.steps],offsets.get(field(name))!/4);
      data.set([s.fadeNear,s.fadeFar,0,0],offsets.get(`${field(name)}_fade`)!/4);
    }},
    // Lite 1.33's plugin bridge handles array texture declarations, but its public
    // PluginSamplerDecl type only lists texture_2d. Keep the adapter at this boundary.
    getSamplers: () => activeBindings.map(([texture]) => ({ texture, sampler: `${texture}Sampler`,
      textureType: texture.startsWith('grass') ? 'texture_2d_array<f32>' : 'texture_2d<f32>' })) as unknown as ReturnType<NonNullable<MaterialPlugin['getSamplers']>>,
    bindTextures: out => { for (const [, texture] of activeBindings) out.push({ texture }); },
    getActiveTextures: out => { for (const [, texture] of activeBindings) out.push(texture); },
    getCustomCode: stage => stage === 'fragment' ? {
      CUSTOM_FRAGMENT_DEFINITIONS: tuneMarch(PARALLAX_WGSL) + tuneMarch(PARALLAX_ARRAY_WGSL) + `
        fn terrainHash(p: vec2<f32>) -> f32 {
          return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
        }
        fn terrainNoise(p: vec2<f32>) -> f32 {
          let cell = floor(p); let f = fract(p); let t = f * f * (3.0 - 2.0 * f);
          return mix(mix(terrainHash(cell), terrainHash(cell + vec2<f32>(1.0, 0.0)), t.x),
            mix(terrainHash(cell + vec2<f32>(0.0, 1.0)), terrainHash(cell + vec2<f32>(1.0, 1.0)), t.x), t.y);
        }
        fn terrainBlend(coverage: f32, height: f32, variation: f32) -> f32 {
          // Restrict breakup to transitions: biome cores remain fully covered.
          let edge = 4.0 * coverage * (1.0 - coverage);
          let mixed = coverage + ((height - 0.5) * 0.85 + variation * 0.22) * edge;
          return smoothstep(0.05, 0.95, clamp(mixed, 0.0, 1.0));
        }
        ${grassCode}
      `,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        let forestUV = input.uv * vec2<f32>(${(options.width / FOREST_TILE_METRES).toFixed(6)}, ${(options.depth / FOREST_TILE_METRES).toFixed(6)});
        let pebbleViewW = scene.vEyePosition.xyz - input.worldPos;
        let pebbleViewTS = normalize(transpose(TBN) * normalize(pebbleViewW));
        let pebbleDx = dpdx(forestUV);
        let pebbleDy = dpdy(forestUV);
        let terrainVariation = (terrainNoise(input.worldPos.xz * 0.65) - 0.5) * 0.75
          + (terrainNoise(input.worldPos.xz * 2.7 + vec2<f32>(7.1, 13.4)) - 0.5) * 0.25;
        let forestAmount = textureSample(forestMask, forestMaskSampler, input.uv).r;
        let forestFade = (1.0 - smoothstep(material.pom_forest_fade.x, material.pom_forest_fade.y, length(pebbleViewW)))
          * smoothstep(0.08, 0.25, pebbleViewTS.z) * forestAmount;
        let forestDetailUV = parallaxUV(forestHeight, forestHeightSampler, forestUV,
          pebbleViewTS, material.pom_forest.x * forestFade,
          material.pom_forest.yz, pebbleDx, pebbleDy, material.pom_forest.w);
        let forestH = textureSampleGrad(forestHeight, forestHeightSampler, forestDetailUV, pebbleDx, pebbleDy).r;
        let forestBlend = terrainBlend(forestAmount, forestH, terrainVariation);
        let forestAlbedo = textureSampleGrad(baseColorTexture, baseColorSampler, forestDetailUV, pebbleDx, pebbleDy).rgb;
        let forestData = textureSampleGrad(ormTexture, ormSampler, forestDetailUV, pebbleDx, pebbleDy).rgb;
        let forestNormal = normalize(textureSampleGrad(normalTexture, normalSampler_, forestDetailUV, pebbleDx, pebbleDy).rgb * 2.0 - 1.0);
        let plainColor = textureSample(biomeColors, biomeColorsSampler, input.uv).rgb;
        baseColor = mix(plainColor, forestAlbedo, forestBlend);
        roughness = mix(0.95, max(forestData.g, 0.55), forestBlend);
        occlusion = mix(1.0, forestData.r, forestBlend);
        N = normalize(mix(N_geom, normalize(TBN * forestNormal), forestBlend));
        // Biome colour alpha carries linear shoreline coverage, freeing one
        // texture binding for the second (moon) directional shadow light.
        let lakebedData = vec3f(textureSample(biomeColors, biomeColorsSampler, input.uv).a,0.0,0.0);
        let pebbleFade = (1.0 - smoothstep(material.pom_pebbles_fade.x, material.pom_pebbles_fade.y, length(pebbleViewW)))
          * smoothstep(0.08, 0.25, pebbleViewTS.z) * lakebedData.r;
        let grassAmount = textureSample(forestMask, forestMaskSampler, input.uv).a;
        if (grassAmount > 0.001) {
        let grassFade = (1.0 - smoothstep(material.pom_grass_fade.x, material.pom_grass_fade.y, length(pebbleViewW)))
          * smoothstep(0.08, 0.25, pebbleViewTS.z) * grassAmount;
        // Three neighboring randomized patches share continuous triangle weights.
        let grassGrid = forestUV * 0.55;
        let grassCell = floor(grassGrid); let grassLocal = fract(grassGrid);
        var grassCellA = grassCell;
        var grassCellB = grassCell + vec2<f32>(1.0, 0.0);
        var grassCellC = grassCell + vec2<f32>(0.0, 1.0);
        var grassWeights = vec3<f32>(1.0 - grassLocal.x - grassLocal.y, grassLocal.x, grassLocal.y);
        if (grassLocal.x + grassLocal.y > 1.0) {
          grassCellA = grassCell + vec2<f32>(1.0, 1.0);
          grassCellB = grassCell + vec2<f32>(0.0, 1.0);
          grassCellC = grassCell + vec2<f32>(1.0, 0.0);
          grassWeights = vec3<f32>(grassLocal.x + grassLocal.y - 1.0, 1.0 - grassLocal.x, 1.0 - grassLocal.y);
        }
        grassWeights = pow(max(grassWeights, vec3<f32>(0.0)), vec3<f32>(4.0));
        grassWeights /= max(dot(grassWeights, vec3<f32>(1.0)), 0.00001);
        let grassPatchA = grassPatch(forestUV, grassCellA, pebbleViewTS, material.pom_grass.x * grassFade, pebbleDx, pebbleDy);
        let grassPatchB = grassPatch(forestUV, grassCellB, pebbleViewTS, material.pom_grass.x * grassFade, pebbleDx, pebbleDy);
        let grassPatchC = grassPatch(forestUV, grassCellC, pebbleViewTS, material.pom_grass.x * grassFade, pebbleDx, pebbleDy);
        let grassH = grassPatchA.height * grassWeights.x + grassPatchB.height * grassWeights.y + grassPatchC.height * grassWeights.z;
        let grassBlend = terrainBlend(grassAmount, clamp((grassH - ${11 / 255}) / ${228 / 255}, 0.0, 1.0), terrainVariation);
        let grassMacro = mix(0.91, 1.05, terrainNoise(input.worldPos.xz * 0.055 + vec2<f32>(4.7, 12.3)));
        let grassAlbedo = (grassPatchA.color * grassWeights.x + grassPatchB.color * grassWeights.y + grassPatchC.color * grassWeights.z) * grassMacro;
        let grassData = grassPatchA.data * grassWeights.x + grassPatchB.data * grassWeights.y + grassPatchC.data * grassWeights.z;
        let grassN = normalize(grassPatchA.normal * grassWeights.x + grassPatchB.normal * grassWeights.y + grassPatchC.normal * grassWeights.z);
        baseColor = mix(baseColor, grassAlbedo, grassBlend);
        roughness = mix(roughness, max(grassData.g, 0.55), grassBlend);
        occlusion = mix(occlusion, grassData.r, grassBlend);
        N = normalize(mix(N, normalize(TBN * grassN), grassBlend));
        }
        let rockyAmount = textureSample(forestMask, forestMaskSampler, input.uv).b;
        let rockyFade = (1.0 - smoothstep(material.pom_rocky_fade.x, material.pom_rocky_fade.y, length(pebbleViewW)))
          * smoothstep(0.08, 0.25, pebbleViewTS.z) * rockyAmount;
        let rockyUV = parallaxArrayUV(grassHeight, grassHeightSampler, 1, forestUV + vec2<f32>(0.437, 0.219),
          pebbleViewTS, material.pom_rocky.x * rockyFade, material.pom_rocky.yz, pebbleDx, pebbleDy, material.pom_rocky.w);
        let rockyH = textureSampleGrad(grassHeight, grassHeightSampler, rockyUV, 1, pebbleDx, pebbleDy).r;
        let rockyBlend = terrainBlend(rockyAmount, clamp((rockyH - ${3 / 255}) / ${251 / 255}, 0.0, 1.0), terrainVariation);
        let rockyAlbedo = textureSampleGrad(grassColor, grassColorSampler, rockyUV, 1, pebbleDx, pebbleDy).rgb;
        let rockyData = textureSampleGrad(grassOrm, grassOrmSampler, rockyUV, 1, pebbleDx, pebbleDy).rgb;
        let rockyN = normalize(textureSampleGrad(grassNormal, grassNormalSampler, rockyUV, 1, pebbleDx, pebbleDy).rgb * 2.0 - 1.0);
        baseColor = mix(baseColor, rockyAlbedo, rockyBlend);
        roughness = mix(roughness, max(rockyData.g, 0.55), rockyBlend);
        occlusion = mix(occlusion, rockyData.r, rockyBlend);
        N = normalize(mix(N, normalize(TBN * rockyN), rockyBlend));
        // 6 cm relief over 2 m tiles; this map spans the full 0-255 height range.
        let pebbleUV = parallaxArrayUV(grassHeight, grassHeightSampler, 2, forestUV + vec2<f32>(0.317, 0.529),
          pebbleViewTS, material.pom_pebbles.x * pebbleFade, material.pom_pebbles.yz, pebbleDx, pebbleDy, material.pom_pebbles.w);
        let pebbleH = textureSampleGrad(grassHeight, grassHeightSampler, pebbleUV, 2, pebbleDx, pebbleDy).r;
        let pebbleBlend = terrainBlend(lakebedData.r, pebbleH, terrainVariation);
        let pebbles = textureSampleGrad(grassColor, grassColorSampler, pebbleUV, 2, pebbleDx, pebbleDy).rgb;
        let pebbleMaterial = textureSampleGrad(grassOrm, grassOrmSampler, pebbleUV, 2, pebbleDx, pebbleDy).rgb;
        let pebbleN = normalize(textureSampleGrad(grassNormal, grassNormalSampler, pebbleUV, 2, pebbleDx, pebbleDy).rgb * 2.0 - 1.0);
        let pebbleWet = 1.0 - smoothstep(${options.waterLevel??WATER_LEVEL}, ${(options.waterLevel??WATER_LEVEL) + 0.4}, input.worldPos.y);
        baseColor = mix(baseColor, pebbles * mix(1.0, 0.78, pebbleWet), pebbleBlend);
        roughness = mix(roughness, max(pebbleMaterial.g, mix(0.55, 0.45, pebbleWet)), pebbleBlend);
        occlusion = mix(occlusion, pebbleMaterial.r, pebbleBlend);
        N = normalize(mix(N, normalize(TBN * pebbleN), pebbleBlend));
      `,
    } : null,
  };
  // Optional shore-free consumers omit shore sampling; its mask is packed.
  // Pebbles share array layers with grass/rock, avoiding four extra samplers.
  if(options.shore===false){
    const original=plugin.getCustomCode!;
    plugin.getCustomCode=stage=>{const code=original(stage);if(code?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE)
      code.CUSTOM_FRAGMENT_UPDATE_DIFFUSE=code.CUSTOM_FRAGMENT_UPDATE_DIFFUSE
        .replace(/let lakebedData = [\s\S]*?(?=let grassAmount)/,'')
        .replace(/\/\/ 6 cm relief[\s\S]*/,'');
      return code;};
  }
  const material=createPbrMaterial({ baseColorTexture, normalTexture, ormTexture,
    metallicFactor: 0, roughnessFactor: 1, reflectance: 0.04,
    enableSpecularAA: true, plugins: [plugin] });
  const terrainParallax:TerrainParallaxControl={settings,defaults,update:()=>markMaterialUboDirty(material)};
  return Object.assign(material,{terrainParallax});
}
