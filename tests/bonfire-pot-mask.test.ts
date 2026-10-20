import {test,expect} from 'vitest';
import {composeMat4,multiplyMat4} from '@babylonjs/lite';
import {POT_TO_MESH} from '../src/bonfire-pot-fit';
import {writePotMask} from '../src/bonfire-pot-mask';

test('GPU mask data follows translated, rotated and scaled pot geometry',()=>{
  for(const scale of [.002,.004]){
    const world=composeMat4(-2,-.26,-9,0,Math.sin(.7),0,Math.cos(.7),scale,scale,scale);
    const potWorld=multiplyMat4(world,POT_TO_MESH),bytes=new Uint8Array(64);
    expect(writePotMask(world,bytes)).toBe(true);
    // Decode exactly as WGSL: bytes -> u32 -> bitcast<f32>, then row dots.
    const view=new DataView(bytes.buffer),inverse=Array.from({length:16},(_,i)=>{
      const b=bytes.subarray(i*4,i*4+4),bits=(b[0]|b[1]<<8|b[2]<<16|b[3]<<24)>>>0;
      const value=new DataView(new ArrayBuffer(4));value.setUint32(0,bits,true);
      expect(value.getFloat32(0,true)).toBe(view.getFloat32(i*4,true));return value.getFloat32(0,true);
    });
    for(const p of [[0,0,0],[0,1,0],[1,.5,0],[0,-.3,1.08]]){
      const q=[0,1,2].map(i=>potWorld[i]*p[0]+potWorld[i+4]*p[1]+potWorld[i+8]*p[2]+potWorld[i+12]);
      for(let i=0;i<3;i++)expect(inverse[i]*q[0]+inverse[i+4]*q[1]+inverse[i+8]*q[2]+inverse[i+12]).toBeCloseTo(p[i],3);
    }
  }
});
