import {expect,it} from 'vitest';
import {advanceLightingHour,LIGHTING_DEFAULTS,lightingJSON,lightingProfile,validLighting,withLightingWeather} from '../src/lighting-settings';

it('uses a low-intensity cold moon opposite the sun at night only',()=>{
  const night=lightingProfile({...LIGHTING_DEFAULTS,hour:0}),day=lightingProfile({...LIGHTING_DEFAULTS,hour:12});
  expect(night.moonIntensity).toBeGreaterThan(0);expect(night.moonIntensity).toBeLessThan(.06);
  expect(day.moonIntensity).toBe(0);expect(day.moonVisible).toBe(0);
  expect(night.moonColor[2]).toBeGreaterThan(night.moonColor[0]);expect(night.moonDirection[1]).toBeGreaterThan(0);
  night.sunDirection.forEach((v,i)=>expect(night.moonDirection[i]).toBe(-v));
  for(let hour=0;hour<=24;hour+=.25){const p=lightingProfile({...LIGHTING_DEFAULTS,hour});expect(Math.hypot(...p.moonDirection)).toBeCloseTo(1);expect(Number.isFinite(p.moonIntensity)).toBe(true);}
  expect(lightingProfile({...LIGHTING_DEFAULTS,hour:0,cloudCover:1}).moonIntensity).toBeLessThan(night.moonIntensity);
});

it('uses one normalized sun path for dawn, noon, dusk and night',()=>{
  const profile=(hour:number)=>lightingProfile({...LIGHTING_DEFAULTS,hour});
  const rotation=LIGHTING_DEFAULTS.northRotation*Math.PI/180;
  expect(profile(6).sunDirection[0]).toBeCloseTo(Math.cos(rotation));expect(profile(18).sunDirection[0]).toBeCloseTo(-Math.cos(rotation));
  expect(profile(6).sunDirection[2]).toBeCloseTo(-Math.sin(rotation));
  expect(Math.asin(profile(12).sunDirection[1])*180/Math.PI).toBeCloseTo(55);
  expect(profile(0).sunIntensity).toBe(0);expect(profile(12).sunIntensity).toBeGreaterThan(.5);
  expect(profile(0).environmentIntensity).toBeLessThan(profile(12).environmentIntensity*.4);
  expect(profile(0).ambientIntensity).toBeGreaterThan(0);
  expect(profile(0).ambientIntensity).toBeLessThan(profile(12).ambientIntensity*.15);
  expect(profile(0).groundColor[2]).toBeGreaterThan(profile(0).groundColor[0]);
  expect(profile(0).groundColor.every((v,i)=>v<profile(12).groundColor[i])).toBe(true);
  expect(profile(18).ambientIntensity).toBeGreaterThan(profile(0).ambientIntensity);
  for(let hour=0;hour<=24;hour+=.25){const p=profile(hour);
    expect(Math.hypot(...p.sunDirection)).toBeCloseTo(1);
    for(const colors of [p.sunColor,p.horizon,p.zenith,p.cloudLight,p.cloudDark,p.ambientColor,p.groundColor])for(const c of colors){expect(Number.isFinite(c)).toBe(true);expect(c).toBeGreaterThanOrEqual(0);}
  }
  expect(profile(0)).toEqual(profile(24));
});

it('clouds soften sunlight while increasing ambient fill; weather and exposure remain tunable',()=>{
  const clear=lightingProfile({...LIGHTING_DEFAULTS,hour:12,cloudCover:0}),cloudy=lightingProfile({...LIGHTING_DEFAULTS,hour:12,cloudCover:1});
  expect(cloudy.sunIntensity).toBeLessThan(clear.sunIntensity*.4);expect(cloudy.ambientIntensity).toBeGreaterThan(clear.ambientIntensity);
  const haze=lightingProfile({...LIGHTING_DEFAULTS,haze:1});expect(haze.fogDensity).toBeGreaterThan(lightingProfile(LIGHTING_DEFAULTS).fogDensity);
  expect(lightingProfile({...LIGHTING_DEFAULTS,exposure:2}).exposure).toBe(2);
});

it('advances east through south to west in the northern daytime sky',()=>{
  const sun=(hour:number,rotation=0)=>lightingProfile({...LIGHTING_DEFAULTS,hour,northRotation:rotation}).sunDirection;
  expect(sun(6)[0]).toBeCloseTo(1);expect(sun(18)[0]).toBeCloseTo(-1);
  expect(sun(12)[2]).toBeLessThan(0);
  for(const rotation of [0,35,180,330]){
    let previous=90;
    for(let hour=6.25;hour<=18;hour+=.25){const [x,,z]=sun(hour,rotation);
      const bearing=((Math.atan2(x,z)*180/Math.PI-rotation)%360+360)%360;
      expect(bearing).toBeGreaterThan(previous);previous=bearing;
    }
    expect(previous).toBeCloseTo(270);
  }
});

it('wraps an adjustable day clock and exports validated settings',()=>{
  expect(advanceLightingHour(23.9,1,1)).toBeCloseTo(.3);
  expect(advanceLightingHour(15,600,10)).toBeCloseTo(15);
  expect(validLighting(LIGHTING_DEFAULTS)).toBe(true);
  for(const overrides of [{hour:25},{cycleMinutes:0},{haze:NaN},{sunStrength:-1},{contrast:2}])expect(validLighting({...LIGHTING_DEFAULTS,...overrides})).toBe(false);
  expect(JSON.parse(lightingJSON(LIGHTING_DEFAULTS))).toMatchObject({version:1,timeUnits:'hours',lighting:LIGHTING_DEFAULTS});
});

it('sunny weather increases directional separation without resetting the clock or exposure',()=>{
  const original={...LIGHTING_DEFAULTS,hour:15,exposure:1.7,autoCycle:true},sunny=withLightingWeather(original,'sunny'),overcast=withLightingWeather(original,'overcast');
  expect(sunny).toMatchObject({hour:15,exposure:1.7,autoCycle:true});
  expect(validLighting(sunny)&&validLighting(overcast)).toBe(true);
  const a=lightingProfile(sunny),b=lightingProfile(overcast);
  expect(a.sunIntensity).toBeGreaterThan(b.sunIntensity*1.8);
  expect(a.ambientIntensity).toBeLessThan(b.ambientIntensity);
  expect(a.environmentIntensity).toBeLessThan(b.environmentIntensity);
  expect(a.sunIntensity/a.ambientIntensity).toBeGreaterThan(b.sunIntensity/b.ambientIntensity*2);
});
