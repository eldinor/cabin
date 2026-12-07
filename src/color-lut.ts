/** Display-referred RGB LUTs: tone map + sRGB encode first, then sample these
 * non-sRGB textures without a second transfer function. R is the fastest axis. */
export const COLOR_LUT_SIZE=33;
export const COLOR_LUT_NAMES=['Off','Northern daylight','Warm film'] as const;
type RGB=[number,number,number];
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
export function gradeLutColor(rgb:RGB,preset:number):RGB{
  if(preset===0)return [...rgb];
  const luma=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  // Zero at black and white: preserve night blacks and neutral peak highlights.
  const envelope=4*luma*(1-luma),shadows=(1-smooth(.08,.5,luma))*envelope,
    highlights=smooth(.3,.85,luma)*envelope;
  const cool:RGB=preset===1?[-.018,-.002,.025]:[-.008,-.003,.012];
  const warm:RGB=preset===1?[.035,.012,-.016]:[.055,.016,-.025];
  return rgb.map((v,i)=>{
    const saturated=luma+(v-luma)*(preset===1?.98:.96);
    const curved=saturated+(saturated-.5)*saturated*(1-saturated)*(preset===1?.08:.12);
    return clamp(curved+cool[i]*shadows+warm[i]*highlights);
  }) as RGB;
}
export function bakeColorLut(preset:number,size=COLOR_LUT_SIZE){
  const pixels=new Uint8Array(size**3*4);
  for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++){
    const rgb=gradeLutColor([r/(size-1),g/(size-1),b/(size-1)],preset),i=((b*size+g)*size+r)*4;
    pixels.set([...rgb.map(v=>Math.round(v*255)),255],i);
  }
  return pixels;
}
