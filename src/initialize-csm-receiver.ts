import type {EngineContext,ShadowGenerator} from '@babylonjs/lite';

/** Lite 1.33 compatibility boundary. Disabled CSMs skip the first matrix upload,
 * but their immutable receiver slots are still evaluated by PBR. An all-zero
 * matrix/count yields invalid coordinates; even a zero-intensity light can then
 * contaminate the accumulated colour. Seed finite, fully unshadowed data once.
 * The native generator overwrites this buffer normally when it first activates. */
export function initializeCsmReceiver(engine:EngineContext,generator:ShadowGenerator){
  const csm=generator as unknown as {_shadowType:string;_shadowUBO:GPUBuffer;_depthTexture:GPUTexture;_csmCascadeCount:number};
  if(csm._shadowType!=='csm'||!csm._shadowUBO||!csm._depthTexture)throw new Error('Expected Lite 1.33 CSM receiver layout');
  const data=new Float32Array(80);
  for(let cascade=0;cascade<4;cascade++)for(let axis=0;axis<4;axis++)data[cascade*16+axis*5]=1;
  data.fill(1e6,64,72); // Valid far splits and nonzero cascade lengths.
  data[72]=1;data[73]=csm._depthTexture.width;data[74]=1/csm._depthTexture.width;data[75]=.1;
  data[76]=csm._csmCascadeCount;data[77]=1;
  (engine as unknown as {_device:GPUDevice})._device.queue.writeBuffer(csm._shadowUBO,0,data);
}
