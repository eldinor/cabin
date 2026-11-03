import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {replaceMaplesWithFirs,type FirDimensions} from '../src/fir-replacements';
import {createMaplePlacement,type MapleDescriptor} from '../src/maple-placement';
import {createTreePlacement} from '../src/tree-placement';
import {createInstallationTerrain} from '../src/installation-terrain';

it('replaces every maple one-for-one with matching roots, heading and height including outer chunks',()=>{
  const terrain=createInstallationTerrain(),firs=createTreePlacement(terrain,[]);
  const mapleDimensions=JSON.parse(readFileSync('public/trees/maples.json','utf8')) as MapleDescriptor[];
  const firDimensions=JSON.parse(readFileSync('public/trees/firs.json','utf8')) as FirDimensions[];
  const maples=createMaplePlacement(terrain,[],firs,mapleDimensions),replacements=replaceMaplesWithFirs(maples,mapleDimensions,firDimensions);
  expect(replacements).toHaveLength(maples.length);expect(maples.length).toBeGreaterThan(0);
  expect(replacements).toEqual(replaceMaplesWithFirs(maples,mapleDimensions,firDimensions));
  replacements.forEach((tree,i)=>{
    const original=maples[i];expect([tree.x,tree.y,tree.z,tree.yaw]).toEqual([original.x,original.y,original.z,original.yaw]);
    expect(firDimensions[tree.variant].height*tree.scale).toBeCloseTo(mapleDimensions[original.variant].height*original.scale,8);
    expect(Math.abs(tree.x-tree.chunkX)).toBeLessThanOrEqual(8);expect(Math.abs(tree.z-tree.chunkZ)).toBeLessThanOrEqual(8);
    expect(tree.variant).toBeGreaterThanOrEqual(0);expect(tree.variant).toBeLessThan(9);
  });
  // Cover roots outside the old fixed fir grid, regardless of current island gaps.
  const outer=replaceMaplesWithFirs([{...maples[0],x:-60,z:-55}],mapleDimensions,firDimensions)[0];
  expect(outer.chunkX).toBe(-56);expect(outer.chunkZ).toBe(-56);
});
