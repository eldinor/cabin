import {expect,it} from 'vitest';
import {advanceLightingHour,LIGHTING_DEFAULTS,lightingJSON,lightingProfile,validLighting} from '../src/lighting-settings';

it('uses one normalized sun path for dawn, noon, dusk and night',()=>{
  const profile=(hour:number)=>lightingProfile({...LIGHTING_DEFAULTS,hour});
  expect(profile(6).sunDirection[0]).toBeCloseTo(1);expect(profile(18).sunDirection[0]).toBeCloseTo(-1);
  expect(Math.asin(profile(12).sunDirection[1])*180/Math.PI).toBeCloseTo(55);
  expect(profile(0).sunIntensity).toBe(0);expect(profile(12).sunIntensity).toBeGreaterThan(.5);
  expect(profile(0).environmentIntensity).toBeLessThan(profile(12).environmentIntensity*.4);
  expect(profile(0).ambientIntensity).toBeGreaterThanOrEqual(.2);
  expect(profile(18).ambientIntensity).toBeGreaterThanOrEqual(.2);
  for(let hour=0;hour<=24;hour+=.25){const p=profile(hour);
    expect(Math.hypot(...p.sunDirection)).toBeCloseTo(1);
    for(const colors of [p.sunColor,p.horizon,p.zenith,p.cloudLight,p.cloudDark,p.ambientColor])for(const c of colors){expect(Number.isFinite(c)).toBe(true);expect(c).toBeGreaterThanOrEqual(0);}
  }
  expect(profile(0)).toEqual(profile(24));
});

it('clouds soften sunlight while increasing ambient fill; weather and exposure remain tunable',()=>{
  const clear=lightingProfile({...LIGHTING_DEFAULTS,hour:12,cloudCover:0}),cloudy=lightingProfile({...LIGHTING_DEFAULTS,hour:12,cloudCover:1});
  expect(cloudy.sunIntensity).toBeLessThan(clear.sunIntensity*.4);expect(cloudy.ambientIntensity).toBeGreaterThan(clear.ambientIntensity);
  const haze=lightingProfile({...LIGHTING_DEFAULTS,haze:1});expect(haze.fogDensity).toBeGreaterThan(lightingProfile(LIGHTING_DEFAULTS).fogDensity);
  expect(lightingProfile({...LIGHTING_DEFAULTS,exposure:2}).exposure).toBe(2);
});

it('wraps an adjustable day clock and exports validated settings',()=>{
  expect(advanceLightingHour(23.9,1,1)).toBeCloseTo(.3);
  expect(advanceLightingHour(15,600,10)).toBeCloseTo(15);
  expect(validLighting(LIGHTING_DEFAULTS)).toBe(true);
  for(const overrides of [{hour:25},{cycleMinutes:0},{haze:NaN},{sunStrength:-1},{contrast:2}])expect(validLighting({...LIGHTING_DEFAULTS,...overrides})).toBe(false);
  expect(JSON.parse(lightingJSON(LIGHTING_DEFAULTS))).toMatchObject({version:1,timeUnits:'hours',lighting:LIGHTING_DEFAULTS});
});
