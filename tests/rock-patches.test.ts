import {expect,it} from 'vitest';
import {joinRockPatches} from '../src/rock-patches';
import {installationRockPlacements} from '../src/rock-placement';
import {createInstallationBiomes} from '../src/installation-biomes';
import {INSTALLATION_GROUND} from '../src/installation-terrain';
import {FENCE_YARD} from '../src/fence';

it('moves a nearest pair of separate rock patches into dense contact',()=>{
  const size=48,source=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)source[y*size+x]=Math.max(0,1-Math.min(Math.hypot(x-12,y-24),Math.hypot(x-32,y-24))/6);
  expect(source[24*size+22]).toBe(0);
  const joined=joinRockPatches(source,size);expect(joined.joins).toHaveLength(1);expect(joined.rock[joined.joins[0]]).toBe(1);
  const dense=Array.from(joined.rock.keys()).filter(i=>joined.rock[i]>.5),visited=new Set<number>([dense[0]]),queue=[dense[0]];
  for(let i=0;i<queue.length;i++)for(const neighbor of [queue[i]-1,queue[i]+1,queue[i]-size,queue[i]+size])if(neighbor>=0&&neighbor<source.length&&joined.rock[neighbor]>.5&&!visited.has(neighbor)){visited.add(neighbor);queue.push(neighbor);}
  expect(visited.size).toBe(dense.length);
});

it('puts the four existing pine rocks on dense rocky texture and keeps access clear',()=>{
  const placements=installationRockPlacements(),map=createInstallationBiomes(),area=INSTALLATION_GROUND;
  expect(placements.map(p=>p.index)).toEqual([0,4,8,12]);
  for(const p of placements){const col=Math.round((p.x-area.minX)/(area.maxX-area.minX)*(map.size-1)),row=Math.round((area.maxZ-p.z)/(area.maxZ-area.minZ)*(map.size-1));
    expect(map.mask[(row*map.size+col)*4+2]/255).toBeGreaterThanOrEqual(.85);
    expect(p.x>-12&&p.x<-4&&p.z>-20&&p.z<-5).toBe(false);
    expect(p.x>-16.5&&p.x<-11&&p.z>-6&&p.z<0).toBe(false);
    // Include the stone's litter skirt, rather than checking just its pivot.
    expect(p.x+2<FENCE_YARD.minX||p.x-2>FENCE_YARD.maxX||p.z+2<FENCE_YARD.minZ||p.z-2>FENCE_YARD.maxZ).toBe(true);
  }
  for(let i=0;i<placements.length;i++)for(let j=i+1;j<placements.length;j++)expect(Math.hypot(placements[i].x-placements[j].x,placements[i].z-placements[j].z)).toBeGreaterThanOrEqual(10);
});
