// Stochastic grass patches. The shader uses the grass/rock texture arrays;
// layer 0 is grass. Rotate normals and the parallax ray with each UV frame.
export const GRASS_PATCH_WGSL = `
  struct GrassPatch {
    color: vec3<f32>, data: vec3<f32>, normal: vec3<f32>, height: f32,
  }
  fn grassPatch(uv: vec2<f32>, cell: vec2<f32>, viewTS: vec3<f32>, relief: f32,
    dx: vec2<f32>, dy: vec2<f32>) -> GrassPatch {
    let turn = floor(terrainHash(cell + vec2<f32>(19.3, 7.7)) * 4.0);
    let angle = turn * 1.57079632679;
    let c = cos(angle); let s = sin(angle);
    let rotation = mat2x2<f32>(vec2<f32>(c, s), vec2<f32>(-s, c));
    let offset = vec2<f32>(terrainHash(cell + vec2<f32>(3.1, 17.9)), terrainHash(cell + vec2<f32>(29.7, 5.3)));
    let rotatedDx = rotation * dx; let rotatedDy = rotation * dy;
    let patchUV = parallaxArrayUV(grassHeight, grassHeightSampler, 0, rotation * uv + offset,
      vec3<f32>(rotation * viewTS.xy, viewTS.z), relief, vec2<f32>(${11 / 255}, ${228 / 255}), rotatedDx, rotatedDy);
    let color = textureSampleGrad(grassColor, grassColorSampler, patchUV, 0, rotatedDx, rotatedDy).rgb;
    let data = textureSampleGrad(grassOrm, grassOrmSampler, patchUV, 0, rotatedDx, rotatedDy).rgb;
    let n = textureSampleGrad(grassNormal, grassNormalSampler, patchUV, 0, rotatedDx, rotatedDy).rgb * 2.0 - 1.0;
    let height = textureSampleGrad(grassHeight, grassHeightSampler, patchUV, 0, rotatedDx, rotatedDy).r;
    return GrassPatch(color, data, normalize(vec3<f32>(transpose(rotation) * n.xy, n.z)), height);
  }
`;
