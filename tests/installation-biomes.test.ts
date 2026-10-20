import {it,expect} from 'vitest';
import {createInstallationBiomes} from '../src/installation-biomes';
import {INSTALLATION_GROUND} from '../src/installation-terrain';
import {installationDryVegetation} from '../src/installation-lake';
import {distanceOutsideYard,installationRockCoverage,INSTALLATION_ROCK_REGIONS} from '../src/installation-rock-regions';

it('allocates the yard to the requested biome proportions without untextured holes',()=>{
  const map=createInstallationBiomes(256);
  expect(map.coverage.grass).toBeCloseTo(.5,2);
  expect(map.coverage.forest).toBeCloseTo(.5,2);
  expect(map.coverage.rock).toBeCloseTo(0,2);
  for(let i=0;i<map.mask.length;i+=4){
    expect(map.mask[i]).toBe(255);
    const grass=map.mask[i+3]/255,rock=map.mask[i+2]/255;
    const cell=i/4,col=cell%map.size,row=Math.floor(cell/map.size),area=INSTALLATION_GROUND;
    const x=area.minX+col/(map.size-1)*(area.maxX-area.minX),z=area.maxZ-row/(map.size-1)*(area.maxZ-area.minZ);
    if(distanceOutsideYard(x,z)<=.8)expect(map.mask[i+2]).toBe(0);
    if(installationDryVegetation(x,z)===1)expect(Math.abs((1-grass)*(1-rock)-map.mask[i+1]/255)).toBeLessThan(2/255);
  }
});

it('keeps six separated curved outcrops, with coastal patches trimmed by the island shore',()=>{
  const map=createInstallationBiomes(256),seen=new Set<number>(),components:number[][]=[];
  for(let cell=0;cell<map.size*map.size;cell++){
    if(seen.has(cell)||map.mask[cell*4+2]<128)continue;
    const queue=[cell];seen.add(cell);
    for(let i=0;i<queue.length;i++){
      const p=queue[i],col=p%map.size,row=Math.floor(p/map.size);
      for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
        const x=col+dx,z=row+dz,next=z*map.size+x;
        if(x<0||x>=map.size||z<0||z>=map.size||seen.has(next)||map.mask[next*4+2]<128)continue;
        seen.add(next);queue.push(next);
      }
    }
    components.push(queue);
  }
  expect(components).toHaveLength(6);
  const pixelArea=(INSTALLATION_GROUND.maxX-INSTALLATION_GROUND.minX)*(INSTALLATION_GROUND.maxZ-INSTALLATION_GROUND.minZ)/(map.size-1)**2;
  for(const cells of components)expect(cells.length*pixelArea).toBeGreaterThan(65);
  for(const {path:[a,b,c]} of INSTALLATION_ROCK_REGIONS)for(let t=0;t<=1;t+=.05){
    const s=1-t;
    expect(installationRockCoverage(s*s*a[0]+2*s*t*b[0]+t*t*c[0],s*s*a[1]+2*s*t*b[1]+t*t*c[1])).toBe(1);
  }
  const positions=components.map(cells=>cells.map(cell=>[(cell%map.size)*115/(map.size-1),Math.floor(cell/map.size)*118/(map.size-1)]));
  for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++){
    let gap=Infinity;
    for(const a of positions[i])for(const b of positions[j])gap=Math.min(gap,Math.hypot(a[0]-b[0],a[1]-b[1]));
    expect(gap).toBeGreaterThan(4);
  }
});
