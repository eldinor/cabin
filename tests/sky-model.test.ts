import {expect,it} from 'vitest';
import {bakeSky,float16,skyRGBE,skyRadiance} from '../src/sky-model';
import {LIGHTING_DEFAULTS,lightingProfile} from '../src/lighting-settings';

it('keeps a complete finite sky across day, twilight and night without baking exposure',()=>{
  for(const hour of [0,6.5,12,18,23]){
    const p=lightingProfile({...LIGHTING_DEFAULTS,hour}),bake=bakeSky(p,64,32);
    expect([...bake.data,...bake.sh,...bake.polynomial].every(Number.isFinite)).toBe(true);
    expect([...bake.data].every(v=>v>=0&&v<=1)).toBe(true);
    expect(skyRadiance(p,0,1,0).slice(0,3).some(v=>v>0)).toBe(true);
    const exposed=bakeSky(lightingProfile({...LIGHTING_DEFAULTS,hour,exposure:2.5}),64,32);
    expect(exposed.data).toEqual(bake.data);expect(exposed.sh).toEqual(bake.sh);
  }
});
it('keeps panorama longitude seamless and the ground hemisphere darker than the sky',()=>{
  const p=lightingProfile(LIGHTING_DEFAULTS);
  const a=skyRadiance(p,1e-9,.3,-Math.sqrt(.91)),b=skyRadiance(p,-1e-9,.3,-Math.sqrt(.91));
  a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],6));
  const up=skyRadiance(p,0,1,0),down=skyRadiance(p,0,-1,0);
  expect(down[0]+down[1]+down[2]).toBeLessThan(up[0]+up[1]+up[2]);
});
it('encodes radiance for Lite HDR loading and half-float texture upload without display gamma',()=>{
  const bake=bakeSky(lightingProfile(LIGHTING_DEFAULTS),32,16),bytes=skyRGBE(bake);
  const header=new TextDecoder().decode(bytes.slice(0,bytes.length-32*16*4));
  expect(header).toContain('-Y 16 +X 32');
  const offset=bytes.length-32*16*4;
  for(let i=0;i<32*16;i++)for(let ch=0;ch<3;ch++){
    const at=offset+i*4,scale=2**(bytes[at+3]-136),decoded=bytes[at+ch]*scale;
    expect(Math.abs(decoded-bake.data[i*4+ch])).toBeLessThanOrEqual(scale+.000001);
  }
  expect([0,1,.5,2].map(float16)).toEqual([0,0x3c00,0x3800,0x4000]);
});
