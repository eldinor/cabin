import {expect,it} from 'vitest';
import {aerialExtinction} from '../src/aerial-perspective';
import {LIGHTING_DEFAULTS,restoreLighting,validLighting} from '../src/lighting-settings';
it('preserves the clear foreground and disabled haze',()=>{
  expect(aerialExtinction(1,1,10,.004,.06,12,1)).toBe(0);
  expect(aerialExtinction(1,1,100,.004,.06,12,0)).toBe(0);
  expect(aerialExtinction(1,1,100,0,.06,12,1)).toBe(0);
});
it('matches homogeneous extinction at zero falloff and the horizontal-ray limit',()=>{
  expect(aerialExtinction(2,20,100,.004,0,12,1)).toBeCloseTo(1-Math.exp(-.004*88),10);
  const flat=aerialExtinction(2,2,100,.004,.06,12,1);
  expect(flat).toBeCloseTo(1-Math.exp(-.004*88*Math.exp(-.12)),10);
  expect(aerialExtinction(2,2.000001,100,.004,.06,12,1)).toBeCloseTo(flat,7);
  expect(aerialExtinction(20,20,100,.004,.06,12,1)).toBeLessThan(flat);
});
it('integrates only the segment beyond fog start, including rising and descending rays',()=>{
  for(const [a,b] of [[1,20],[20,1],[1,1]]){
    let integral=0;const count=10000,step=88/count;
    for(let i=0;i<count;i++){const distance=12+(i+.5)*step,y=a+(b-a)*distance/100;integral+=Math.exp(-.06*y)*step;}
    expect(aerialExtinction(a,b,100,.004,.06,12,1)).toBeCloseTo(1-Math.exp(-.004*integral),8);
  }
});
it('migrates previous lighting saves without losing tuned values',()=>{
  const {fogStart,fogHeightFalloff,aerialStrength,...old}=LIGHTING_DEFAULTS;
  expect(restoreLighting({version:1,lighting:{...old,hour:18,exposure:1.7}})).toEqual({...LIGHTING_DEFAULTS,hour:18,exposure:1.7});
  expect(restoreLighting({version:1,lighting:{...old,fogHeightFalloff:-1}})).toBeNull();
  expect(validLighting({...LIGHTING_DEFAULTS,fogHeightFalloff:0,aerialStrength:0})).toBe(true);
});
