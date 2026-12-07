import {expect,it} from 'vitest';
import {bakeColorLut,gradeLutColor,COLOR_LUT_SIZE} from '../src/color-lut';

it('uses a red-fastest identity cube with all colour corners preserved',()=>{
  const size=COLOR_LUT_SIZE,pixels=bakeColorLut(0);
  expect(pixels.length).toBe(size**3*4);
  for(const [r,g,b] of [[0,0,0],[32,0,0],[0,32,0],[0,0,32],[32,32,32],[7,19,25]]){
    const i=((b*size+g)*size+r)*4;
    expect(Array.from(pixels.subarray(i,i+4))).toEqual([r,g,b].map(v=>Math.round(v/32*255)).concat(255));
  }
});
it('keeps night black and peak white neutral while gently separating shadow and highlight colour',()=>{
  for(const preset of [1,2]){
    expect(gradeLutColor([0,0,0],preset)).toEqual([0,0,0]);
    expect(gradeLutColor([1,1,1],preset)).toEqual([1,1,1]);
    const shadow=gradeLutColor([.15,.15,.15],preset),highlight=gradeLutColor([.7,.7,.7],preset);
    expect(shadow[2]).toBeGreaterThan(shadow[0]);expect(highlight[0]).toBeGreaterThan(highlight[2]);
    let previous=-1;
    for(let i=0;i<=100;i++){
      const rgb=gradeLutColor([i/100,i/100,i/100],preset),luma=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
      expect(luma).toBeGreaterThanOrEqual(previous);previous=luma;
      for(const v of rgb)expect(v>=0&&v<=1).toBe(true);
    }
  }
});
