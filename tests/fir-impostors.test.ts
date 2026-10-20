import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
import {firImpostorBand} from '../src/fir-impostor-material';
test('all firs have aligned cutout 20-triangle authored impostors',()=>{
  const b=readFileSync('public/trees/fir-impostors.glb'),g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
  const descriptors=JSON.parse(readFileSync('public/trees/firs.json','utf8'));
  expect(g.meshes).toHaveLength(9);expect(g.images).toHaveLength(9);expect(g.materials).toHaveLength(9);
  for(let i=0;i<9;i++){const p=g.meshes[i].primitives[0],a=g.accessors[p.attributes.POSITION];
    // The authored cards extend up to 1.9 cm below the matching trunk pivot.
    expect(g.accessors[p.indices].count).toBe(60);expect(Math.abs(a.min[1])).toBeLessThan(.025);
    expect(Math.abs(a.max[1]-descriptors[i].height)).toBeLessThan(descriptors[i].height*.06);
    expect(g.materials[i].alphaMode).toBe('MASK');expect(g.materials[i].pbrMetallicRoughness.metallicFactor).toBe(0);expect(g.materials[i].normalTexture).toBeUndefined();
  }
});
test('far stage stays beyond the native near LOD transition',()=>{
  expect(firImpostorBand(8,5)).toEqual({start:24,end:32});expect(firImpostorBand(40,12)).toEqual({start:60,end:68});
  expect(firImpostorBand(8,5,9).start).toBeCloseTo(38.7);
});
