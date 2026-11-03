import {expect,it} from 'vitest';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {createFootsteps,type FootstepEvent,type FootstepMotion,type FootstepSettings} from '../src/footsteps';
import {createDemoFootstepBanks} from '../src/footsteps-demo-banks';

const motion:FootstepMotion={distance:.05,moving:true,grounded:true,active:true,sprinting:false,stance:'standing'};
function fixture(settings:Partial<FootstepSettings>={}){
  let surface='grass',calls=0,seed=123;const events:FootstepEvent[]=[];
  const gait=createFootsteps({banks:{grass:{walk:['g1','g2','g3'],run:['r1','r2'],land:['land'],gain:.8},wood:{walk:['w1','w2']}},
    fallbackSurface:'grass',resolveSurface:()=>{calls++;return surface;},play:event=>events.push(event),settings,
    random:()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}});
  return {gait,events,get calls(){return calls;},surface:(value:string)=>{surface=value;}};
}
it('drives cadence from real travel consistently across physics rates',()=>{
  const a=fixture(),b=fixture();
  for(let i=0;i<99;i++)a.gait.advance(1/30,{...motion,distance:.1});
  for(let i=0;i<396;i++)b.gait.advance(1/120,{...motion,distance:.025});
  expect(a.events).toHaveLength(8);expect(b.events).toHaveLength(8);
  expect(a.events.map(e=>e.sample)).toEqual(b.events.map(e=>e.sample));
  expect(a.events.map(e=>e.side)).toEqual(['left','right','left','right','left','right','left','right']);
  expect(a.calls).toBe(a.events.length);
});
it('does not step against a wall, in the air, on a moving support without input, while sliding or crawling',()=>{
  for(const patch of [{distance:0},{moving:false},{grounded:false},{active:false},{sliding:true},{stance:'crawling' as const}]){
    const f=fixture();for(let i=0;i<120;i++)f.gait.advance(1/60,{...motion,...patch});expect(f.events).toHaveLength(0);expect(f.calls).toBe(0);
  }
});
it('uses run samples/spacing and quieter walk samples for crouching',()=>{
  const run=fixture({volumeVariation:0}),crouch=fixture({volumeVariation:0});
  for(let i=0;i<120;i++){
    run.gait.advance(1/60,{...motion,distance:5.5/60,sprinting:true});
    crouch.gait.advance(1/60,{...motion,distance:1.8/60,sprinting:true,stance:'crouching'});
  }
  expect(run.events.every(e=>e.kind==='run'&&e.sample.startsWith('r'))).toBe(true);expect(run.events.length).toBeGreaterThan(crouch.events.length);
  expect(crouch.events.every(e=>e.kind==='walk'&&e.volume===.8*.4)).toBe(true);
});
it('shuffles variations without immediate repetitions, including across bag boundaries',()=>{
  const f=fixture({walkDistance:1});for(let i=0;i<30;i++)f.gait.advance(.2,{...motion,distance:1});
  expect(f.events).toHaveLength(30);
  for(let i=1;i<f.events.length;i++)expect(f.events[i].sample).not.toBe(f.events[i-1].sample);
  for(let i=0;i<30;i+=3)expect(new Set(f.events.slice(i,i+3).map(e=>e.sample)).size).toBe(3);
});
it('does not restart running phase for brief support gaps or tiny recontacts',()=>{
  const f=fixture({runDistance:1,volumeVariation:0});
  const run={...motion,sprinting:true,distance:.1};
  // Half a cycle initially; advance close to the next footfall.
  f.gait.advance(.02,{...run,distance:.4});
  f.gait.advance(.02,{...run,grounded:false});expect(f.events).toHaveLength(0);
  f.gait.land(.2); // Contact chatter isn't a real landing.
  f.gait.advance(.02,run);expect(f.events).toHaveLength(1);
  f.gait.advance(.2,{...run,grounded:false});
  f.gait.advance(.02,run);expect(f.events).toHaveLength(1); // Real air time reset.
});
it('resolves current surfaces at impact and falls back safely for unknown tags',()=>{
  const f=fixture({walkDistance:1});f.surface('wood');f.gait.advance(.2,{...motion,distance:1});
  expect(f.events[0].surface).toBe('wood');expect(f.events[0].sample).toMatch(/^w/);
  f.surface('unknown');f.gait.advance(.2,{...motion,distance:1});expect(f.events[1].surface).toBe('grass');
});
it('ignores tiny landings, scales real impacts and suppresses duplicate landing ticks',()=>{
  const f=fixture({volumeVariation:0});f.gait.land(1);expect(f.events).toHaveLength(0);
  f.gait.land(4);expect(f.events[0]).toMatchObject({kind:'land',sample:'land',side:'both'});
  const quiet=f.events[0].volume;f.gait.land(9);expect(f.events).toHaveLength(1);
  f.gait.advance(.3,{...motion,moving:false});f.gait.land(9);expect(f.events).toHaveLength(2);expect(f.events[1].volume).toBeGreaterThan(quiet);
});
it('rejects teleports and avoids accumulated footsteps after pausing or disabling sound',()=>{
  const f=fixture();f.gait.advance(.1,{...motion,distance:100});expect(f.events).toHaveLength(0);
  f.gait.advance(.1,{...motion,distance:.4});f.gait.advance(.1,{...motion,active:false});
  f.gait.advance(.1,{...motion,distance:.3});expect(f.events).toHaveLength(0);
  f.gait.update({enabled:false});for(let i=0;i<30;i++)f.gait.advance(.1,{...motion,distance:.3});f.gait.land(8);expect(f.events).toHaveLength(0);
  f.gait.update({enabled:true});f.gait.reset();f.gait.advance(.1,{...motion,distance:.1});expect(f.events).toHaveLength(0);
  f.gait.dispose();f.gait.dispose();expect(()=>f.gait.advance(.1,motion)).toThrow('disposed');
});
it('validates settings and keeps pitch/volume variation within the requested bounds',()=>{
  expect(()=>fixture({walkDistance:0})).toThrow('Invalid footstep setting');expect(()=>fixture({pitchVariation:1})).toThrow('Invalid footstep setting');
  const f=fixture({walkDistance:1});expect(()=>f.gait.update({volume:NaN})).toThrow('Invalid footstep setting');
  for(let i=0;i<20;i++)f.gait.advance(.2,{...motion,distance:1});
  for(const event of f.events){expect(event.playbackRate).toBeGreaterThanOrEqual(.975);expect(event.playbackRate).toBeLessThanOrEqual(1.025);expect(event.volume).toBeGreaterThanOrEqual(.8*.92);expect(event.volume).toBeLessThanOrEqual(.8*1.08);}
});
it('selects only 54 existing short WAVs rather than scanning/loading the full pack',()=>{
  const banks=createDemoFootstepBanks('public/footsteps/'),files=Object.values(banks).flatMap(b=>[...b.walk,...b.run!,...b.land!]);
  expect(Object.keys(banks)).toHaveLength(9);expect(new Set(files).size).toBe(54);
  let bytes=0;
  for(const file of files){expect(existsSync(file),file).toBe(true);const b=readFileSync(file);expect(b.toString('ascii',0,4)).toBe('RIFF');bytes+=statSync(file).size;}
  expect(bytes).toBeLessThan(6_000_000);console.log('Selected footsteps:',files.length,'WAVs,',(bytes/1e6).toFixed(2),'MB');
});
