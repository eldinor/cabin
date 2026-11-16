import {expect,it} from 'vitest';
import {WindState,WIND_DEFAULTS,validWind,windJSON} from '../src/wind-settings';
import {windBendResponse,WIND_BEND_LIMIT,WIND_BEND_KNEE} from '../src/wind-response';

it('preserves light wind and keeps high-speed bend responsive below its safety limit',()=>{
  expect(windBendResponse(0)).toBe(0);expect(windBendResponse(.105)).toBe(.105);
  expect(windBendResponse(WIND_BEND_KNEE+1e-6)-windBendResponse(WIND_BEND_KNEE)).toBeCloseTo(1e-6,8);
  expect(windBendResponse(18*.035)).toBeGreaterThan(windBendResponse(9*.035)*1.25);
  for(const response of [.035,.045,.06]){
    let previous=-1;
    for(let speed=0;speed<=20;speed++){const angle=windBendResponse(speed*response);expect(angle).toBeGreaterThan(previous);expect(angle).toBeLessThan(WIND_BEND_LIMIT);previous=angle;}
  }
});

it('shares repeatable travelling gusts with plant and future water consumers',()=>{
  const a=new WindState({...WIND_DEFAULTS,turbulence:0}),b=new WindState({...WIND_DEFAULTS,turbulence:0});a.advance(1);b.advance(1);
  expect(a.sample(-20,10)).toEqual(b.sample(-20,10));
  for(let t=0;t<20;t++){
    a.advance(.1);const sample=a.sample(0,0);
    expect(sample.speed).toBeGreaterThanOrEqual(3);expect(sample.speed).toBeLessThanOrEqual(5);
    expect(sample.x).toBeCloseTo(sample.speed);expect(sample.z).toBeCloseTo(0);
    expect(Math.abs(sample.speed-a.sample(.01,0).speed)).toBeLessThan(.01);
  }
  expect(a.sample(-20,10).speed).not.toBeCloseTo(a.sample(-10,10).speed,3);
  const west=new WindState({...WIND_DEFAULTS,direction:270,gustStrength:0,turbulence:0});
  expect(west.sample(0,0).x).toBe(-3);expect(west.sample(0,0).z).toBeCloseTo(0);
  const turbulent=new WindState();expect(turbulent.sample(0,0).z).not.toBe(0);
  const v=turbulent.sample(0,0);expect(Math.hypot(v.x,v.z)).toBeCloseTo(v.speed);
});

it('blends settings without clock jumps, takes the shortest bearing path and settles to calm',()=>{
  const wind=new WindState({...WIND_DEFAULTS,direction:350});
  wind.update({...WIND_DEFAULTS,direction:10,speed:10});wind.advance(.1);
  expect(wind.current.direction).toBeGreaterThan(350);expect(wind.current.direction).toBeLessThan(360);
  expect(wind.current.speed).toBeGreaterThan(3);expect(wind.current.speed).toBeLessThan(10);
  wind.update({...wind.settings,enabled:false});wind.advance(10);expect(wind.sample(0,0).speed).toBeLessThan(1e-6);
  expect(wind.time).toBeCloseTo(10.1);expect(wind.travel).toBeGreaterThan(0);
  const calm=new WindState({...WIND_DEFAULTS,enabled:false});expect(calm.sample(0,0).speed).toBe(0);
});

it('validates shared settings and exports explicit wind units',()=>{
  expect(validWind(WIND_DEFAULTS)).toBe(true);
  for(const overrides of [{speed:-1},{gustSize:0},{gustInterval:NaN},{trees:3},{seed:.5},{direction:361}])expect(validWind({...WIND_DEFAULTS,...overrides})).toBe(false);
  expect(JSON.parse(windJSON(WIND_DEFAULTS))).toMatchObject({version:1,speedUnits:'metres/second',wind:WIND_DEFAULTS});
});
