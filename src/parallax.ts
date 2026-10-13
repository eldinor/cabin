// Shared WGSL height ray march for road and terrain material plugins.
export const PARALLAX_WGSL = `
        fn parallaxUV(heightMap: texture_2d<f32>, heightSampler: sampler,
          uv: vec2<f32>, viewTS: vec3<f32>, relief: f32, heightRange: vec2<f32>, dx: vec2<f32>, dy: vec2<f32>) -> vec2<f32> {
          if (relief < 0.00001) { return uv; }
          let ray = viewTS.xy / max(viewTS.z, 0.18) * relief;
          let stepUV = ray / 24.0;
          var currentUV = uv + ray * 0.5;
          var depth = 0.0;
          var surface = 1.0 - clamp((textureSampleGrad(heightMap, heightSampler, currentUV, dx, dy).r - heightRange.x) / heightRange.y, 0.0, 1.0);
          var previousUV = currentUV;
          var previousDifference = surface;
          for (var i = 0; i < 24; i = i + 1) {
            if (depth >= surface) { break; }
            previousUV = currentUV;
            previousDifference = surface - depth;
            currentUV -= stepUV;
            depth += 1.0 / 24.0;
            surface = 1.0 - clamp((textureSampleGrad(heightMap, heightSampler, currentUV, dx, dy).r - heightRange.x) / heightRange.y, 0.0, 1.0);
          }
          let difference = surface - depth;
          let weight = clamp(previousDifference / max(previousDifference - difference, 0.00001), 0.0, 1.0);
          return mix(previousUV, currentUV, weight);
        }
`;

// Same march for a selected layer in a texture array.
export const PARALLAX_ARRAY_WGSL = PARALLAX_WGSL
  .replace('fn parallaxUV(', 'fn parallaxArrayUV(')
  .replace('heightMap: texture_2d<f32>', 'heightMap: texture_2d_array<f32>')
  .replace('heightSampler: sampler,', 'heightSampler: sampler, layer: i32,')
  .replaceAll('heightSampler, currentUV, dx, dy', 'heightSampler, currentUV, layer, dx, dy');
