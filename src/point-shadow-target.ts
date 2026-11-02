import type {EngineContext,RenderTarget,Texture2D} from '@babylonjs/lite';

/** Lite 1.33 compatibility boundary: public RTTs do not expose array-layer
 * attachments. Borrow the eager-target layout without changing the engine. */
export function createPointShadowTarget(engine:EngineContext,size:number,layers:number){
  const device=(engine as unknown as {_device:GPUDevice})._device;
  const texture=device.createTexture({label:'point-lamp-shadow-array',size:[size,size,layers],format:'depth32float',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  // Plugin samplers support float texture arrays at runtime. Store reverse-Z
  // in half-float colour; the depth array resolves nearest geometry normally.
  const color=device.createTexture({label:'point-lamp-shadow-depth-values',size:[size,size,layers],format:'rgba16float',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const sampler=device.createSampler({minFilter:'nearest',magFilter:'nearest',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge'});
  const sampled:Texture2D={texture:color,view:color.createView({dimension:'2d-array'}),sampler,width:size,height:size};
  const targets=Array.from({length:layers},(_,layer)=>({
    _descriptor:{lbl:`point-shadow-face-${layer}`,format:'rgba16float',dFormat:'depth32float',samples:1,size:{width:size,height:size},depthClearValue:0,depthCompare:'greater-equal'},
    _eager:true,_depthTexture:texture,_depthView:texture.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1}),
    _colorTexture:color,_colorView:color.createView({dimension:'2d',baseArrayLayer:layer,arrayLayerCount:1}),_width:size,_height:size,_ownsDepthTexture:false,
  } as unknown as RenderTarget));
  return {sampled,targets,dispose:()=>{texture.destroy();color.destroy();}};
}
