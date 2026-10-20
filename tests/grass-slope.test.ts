import {expect,it} from 'vitest';
import {composeMat4} from '@babylonjs/lite';
import {shearGrassMatrix} from '../src/grass-slope';
import {type TerrainData} from '../src/terrain';

function plane(gx:number,gz:number){
  const size=11,heights=new Float32Array(size*size);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++)heights[z*size+x]=gx*(x-5)+gz*(5-z);
  return {size,heights,bounds:{minX:-5,maxX:5,minZ:-5,maxZ:5}} as TerrainData;
}
it('fits bases to a slope across yaw and scale while every stem stays vertical',()=>{
  const terrain=plane(.35,-.2);
  for(const yaw of [0,.7,2.4])for(const scale of [.8,1.25]){
    const result=shearGrassMatrix(composeMat4(0,0,0,0,Math.sin(yaw/2),0,Math.cos(yaw/2),scale,scale,scale),terrain,.4),m=result.matrix;
    expect(result.pad).toBeGreaterThan(0);
    for(const [x,z] of [[-.2,-.1],[.2,.1],[0,.3]]){
      const wx=m[0]*x+m[8]*z,wz=m[2]*x+m[10]*z,wy=m[1]*x+m[9]*z;
      expect(wy).toBeCloseTo(.35*wx-.2*wz,6);
      expect(m[4]).toBe(0);expect(m[6]).toBe(0);expect(m[5]).toBeCloseTo(scale);
    }
  }
});
it('leaves flat-yard transforms unchanged and keeps the root translation',()=>{
  const m=composeMat4(-1,0,-2,0,Math.sin(.6),0,Math.cos(.6),1,1,1),before=Array.from(m);
  const result=shearGrassMatrix(m,plane(0,0),.5);
  expect(result.pad).toBe(0);expect(Array.from(result.matrix)).toEqual(before);expect(Array.from(m)).toEqual(before);
});
