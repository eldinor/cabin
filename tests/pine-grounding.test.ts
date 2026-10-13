import {expect,it} from 'vitest';
import {buildTerrain,sampleHeight} from '../src/terrain';
import {isGroundedPine,pineGroundPose} from '../src/pine-grounding';

it('only opts the two pine scans into slope grounding',()=>{
  expect(isGroundedPine('glb/pine_wood_stone_1-opt.glb')).toBe(true);
  expect(isGroundedPine('pine_wood_stone_3-opt.glb')).toBe(true);
  expect(isGroundedPine('forest-rocks/forest-rock-kit.glb')).toBe(false);
});

it('aligns the grass base with a sloping plane at different headings',()=>{
  const size=21,heights=new Float32Array(size*size);
  for(let row=0;row<size;row++)for(let col=0;col<size;col++)heights[row*size+col]=.3*(col-10)-.2*(10-row);
  const data=buildTerrain(heights,size,{minX:-10,maxX:10,minZ:-10,maxZ:10});
  for(const yaw of [0,.7,Math.PI/2,Math.PI]){
    const pose=pineGroundPose(data,0,0,yaw,1.2,1),q=pose.rotation;
    const up=[2*(q.x*q.y-q.w*q.z),1-2*(q.x*q.x+q.z*q.z),2*(q.y*q.z+q.w*q.x)];
    up.forEach((v,i)=>expect(v).toBeCloseTo(pose.up[i],6));
    expect(up[0]/up[1]).toBeCloseTo(-.3,5);expect(up[2]/up[1]).toBeCloseTo(.2,5);
    expect(pose.y).toBeCloseTo(sampleHeight(data,0,0)-.035,5);
  }
});
