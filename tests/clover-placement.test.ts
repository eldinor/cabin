import {expect,it} from 'vitest';
import {createInstallationTerrain} from '../src/installation-terrain';
import {createGrassPlacement} from '../src/grass-placement';
import {GRASS_DEFAULTS} from '../src/vegetation-settings';
import {sampleHeight} from '../src/terrain';

it('adds all six clovers without changing grass or flowers and honours exclusions',()=>{
  const terrain=createInstallationTerrain(),excluded={minX:-12,maxX:-4,minZ:-20,maxZ:2};
  const mixed=createGrassPlacement(terrain,[excluded]),base=createGrassPlacement(terrain,[excluded],{...GRASS_DEFAULTS,cloverDensity:0});
  expect(mixed.map(c=>c.tufts.filter(t=>t.variant<9))).toEqual(base.map(c=>c.tufts));
  expect(mixed).toEqual(createGrassPlacement(terrain,[excluded]));
  const clovers=mixed.flatMap(c=>c.tufts).filter(t=>t.variant>=9);
  expect(clovers.length).toBeGreaterThan(50);expect(clovers.length).toBeLessThan(800);
  expect(new Set(clovers.map(t=>t.variant)).size).toBe(6);
  for(const t of clovers){
    expect(t.x>excluded.minX&&t.x<excluded.maxX&&t.z>excluded.minZ&&t.z<excluded.maxZ).toBe(false);
    expect(t.y-sampleHeight(terrain,t.x,t.z)).toBeCloseTo(.002,6);
    expect(Math.hypot(...t.rotation!)).toBeCloseTo(1,6);
    const [qx,qy,qz,qw]=t.rotation!,up=[2*(qx*qy-qz*qw),1-2*(qx*qx+qz*qz),2*(qy*qz+qx*qw)],r=.22*t.scale;
    const normal=[(sampleHeight(terrain,t.x-r,t.z)-sampleHeight(terrain,t.x+r,t.z))/(2*r),1,(sampleHeight(terrain,t.x,t.z-r)-sampleHeight(terrain,t.x,t.z+r))/(2*r)];
    const length=Math.hypot(...normal);normal.forEach((v,i)=>expect(up[i]).toBeCloseTo(v/length,6));
  }
});

it('tunes clover density and scale independently while retaining lower-density patches',()=>{
  const terrain=createInstallationTerrain(),settings={...GRASS_DEFAULTS,density:0,flowerDensity:0};
  const low=createGrassPlacement(terrain,[],{...settings,cloverDensity:.4}).flatMap(c=>c.tufts);
  const high=createGrassPlacement(terrain,[],{...settings,cloverDensity:2,cloverScale:2}).flatMap(c=>c.tufts);
  const positions=new Set(high.map(t=>`${t.x},${t.z}`));
  expect(high.length).toBeGreaterThan(low.length);
  low.forEach(t=>expect(positions.has(`${t.x},${t.z}`)).toBe(true));
  expect(high.every(t=>t.variant>=9&&t.scale>=1.7&&t.scale<=2.3)).toBe(true);
});
