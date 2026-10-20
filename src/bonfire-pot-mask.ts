// Unit pot coordinates: underside Y=0, rim Y=1, bowl radius=1.
// Keep the central column above the rim clear as well: tall fire rises beside
// the bowl instead of appearing to originate inside it. No simulation/collider.
export const potMaskFragment=Array.from({length:12},(_,i)=>{
  const index=[0,4,8,12,1,5,9,13,2,6,10,14][i];
  return `let pb${i}=vec4u(round(textureLoad(potMaskTex,vec2i(${index%4},${Math.floor(index/4)}),0)*255.0));
    let pm${i}=bitcast<f32>(pb${i}.x|(pb${i}.y<<8u)|(pb${i}.z<<16u)|(pb${i}.w<<24u));`;
}).join('\n')+`
  let potP=vec3f(dot(vec4f(pm0,pm1,pm2,pm3),vec4f(in.vWorldPos,1.0)),
    dot(vec4f(pm4,pm5,pm6,pm7),vec4f(in.vWorldPos,1.0)),
    dot(vec4f(pm8,pm9,pm10,pm11),vec4f(in.vWorldPos,1.0)));
  let potVisibility=1.0-(1.0-smoothstep(.95,1.08,length(potP.xz)))*smoothstep(-.3,0.0,potP.y);
`;
import {invertMat4,multiplyMat4} from '@babylonjs/lite';
import {POT_TO_MESH} from './bonfire-pot-fit';

/** Encode affine world -> unit-pot coordinates losslessly into RGBA8 texels. */
export function writePotMask(meshWorld:Parameters<typeof multiplyMat4>[0],bytes:Uint8Array){
  const inverse=invertMat4(multiplyMat4(meshWorld,POT_TO_MESH));
  if(!inverse)return false;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=0;i<16;i++)view.setFloat32(i*4,inverse[i],true);
  return true;
}

