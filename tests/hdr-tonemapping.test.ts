import {expect,it} from 'vitest';
import {linearToSrgb} from '../src/hdr-tonemapping';
it('uses one IEC sRGB display encode, with the correct linear toe',()=>{
  expect(linearToSrgb(0)).toBe(0);expect(linearToSrgb(-1)).toBe(0);
  expect(linearToSrgb(.0031308)).toBeCloseTo(.040449936,8);
  expect(linearToSrgb(.18)).toBeCloseTo(.4613561295,8);
  expect(linearToSrgb(1)).toBeCloseTo(1,10);
  let previous=0;for(let i=0;i<=1000;i++){const v=linearToSrgb(i/1000);expect(v).toBeGreaterThanOrEqual(previous);previous=v;}
});
