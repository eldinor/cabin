import {expect,it} from 'vitest';
import {grassShadowAxis} from '../src/grass-shadow-filter';
it('normalises the compact tent filter and keeps stable bounded sample offsets',()=>{
  for(let i=0;i<=100;i++){
    const {weights,offsets}=grassShadowAxis(i/100);
    expect(weights[0]+weights[1]).toBeCloseTo(4);
    expect(weights.every(w=>w>=1&&w<=3)).toBe(true);
    expect(offsets[0]).toBeGreaterThanOrEqual(-1);expect(offsets[0]).toBeLessThanOrEqual(0);
    expect(offsets[1]).toBeGreaterThanOrEqual(1);expect(offsets[1]).toBeLessThanOrEqual(2);
    // Unit visibility remains exactly unit after the 2D weighted sum / 16.
    expect((weights[0]+weights[1])**2/16).toBeCloseTo(1);
  }
});
