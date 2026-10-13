import {expect,it} from 'vitest';
import {WaterMotion} from '../src/water-motion';
import {WindState,WIND_DEFAULTS} from '../src/wind-settings';

it('builds and settles water wind gradually without restarting wave phase',()=>{
  const wind=new WindState({...WIND_DEFAULTS,speed:0,gustStrength:0}),water=new WaterMotion(wind);
  wind.update({...wind.settings,speed:10});
  for(let i=0;i<20;i++){wind.advance(.1);water.advance(.1,wind);}
  expect(water.speed).toBeGreaterThan(0);expect(water.speed).toBeLessThan(wind.current.speed*.5);
  const phase=water.phase;wind.update({...wind.settings,enabled:false});
  for(let i=0;i<600;i++){wind.advance(.1);water.advance(.1,wind);}
  expect(water.speed).toBeLessThan(.001);expect(water.phase).toBeGreaterThan(phase);
});

it('turns through the shortest bearing path and preserves finite phase',()=>{
  const wind=new WindState({...WIND_DEFAULTS,direction:350}),water=new WaterMotion(wind);
  wind.current.direction=10;water.advance(.1,wind);
  expect(water.direction).toBeGreaterThan(350);expect(water.direction).toBeLessThan(360);
  const phase=water.phase;water.advance(NaN,wind);water.advance(-1,wind);expect(water.phase).toBe(phase);
});
