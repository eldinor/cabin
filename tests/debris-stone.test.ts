import {expect,it} from 'vitest';
import {debrisStoneData} from '../src/debris-stone';
import {entranceDetailLayout} from '../src/entrance-detail-layout';
it('builds three distinct bounded stone meshes with finite unit normals',()=>{
  const variants=[0,1,2].map(debrisStoneData);
  expect(new Set(variants.map(d=>Array.from(d.positions).join(','))).size).toBe(3);
  for(const data of variants){
    expect(Array.from(data.positions).every(v=>Number.isFinite(v)&&Math.abs(v)<1)).toBe(true);
    for(let i=0;i<data.normals.length;i+=3)expect(Math.hypot(data.normals[i],data.normals[i+1],data.normals[i+2])).toBeCloseTo(1,5);
  }
});
it('preserves the approved wood placement sequence while regrouping stones',()=>{
  const door={center:{x:0,y:1,z:0},normal:{x:0,y:0,z:-1},right:{x:1,y:0,z:0},up:{x:0,y:1,z:0},halfWidth:.5,halfHeight:1};
  let seed=73129;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<46*6;i++)random();
  const expected=[];
  for(let i=0;i<23;i++){const board=i<5,along=3.05+random()*1.8,side=-1.05-random()*.65;
    expected.push({kind:'wood',x:side,z:along,width:board?.035+random()*.035:.012+random()*.02,height:board?.012+random()*.012:.006+random()*.008,
      depth:board?.16+random()*.20:.04+random()*.075,yaw:(random()-.5)*(board?1.6:5)});
  }
  const debris=entranceDetailLayout(door).debris;
  expect(debris.filter(p=>p.kind==='wood').slice(0,23)).toEqual(expected);
  expect(debris.filter(p=>p.kind==='wood')).toHaveLength(45);
  expect(debris.filter(p=>p.kind==='stone')).toHaveLength(92);
});
