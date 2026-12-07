import {smoothstep} from './terrain';
import {type LightingProfile} from './lighting-settings';
export const SKY_WIDTH=512,SKY_HEIGHT=256;
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const fract=(v:number)=>v-Math.floor(v);
function noise(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y),fx=fract(x),fy=fract(y),tx=fx*fx*(3-2*fx),ty=fy*fy*(3-2*fy);
  const hash=(x:number,y:number)=>fract(Math.sin(x*127.1+y*311.7)*43758.5453);
  return mix(mix(hash(ix,iy),hash(ix+1,iy),tx),mix(hash(ix,iy+1),hash(ix+1,iy+1),tx),ty);
}
function fbm(x:number,y:number){let value=0,amplitude=.52;
  for(let i=0;i<5;i++){value+=amplitude*noise(x,y);const nx=x*.8-y*.6,ny=x*.6+y*.8;x=nx*2.03+17.3;y=ny*2.03+9.2;amplitude*=.48;}
  return value;
}
/** Linear radiance without exposure or solar disk: shared by the LUT and IBL.
 * The analytic disk stays separate; direct sunlight is supplied by the sun light. */
export function skyRadiance(p:LightingProfile,x:number,y:number,z:number):[number,number,number,number]{
  const elevation=Math.max(y,0),toward=Math.max(x*p.sunDirection[0]+y*p.sunDirection[1]+z*p.sunDirection[2],0);
  const px=x/(elevation+.18)*2.4,pz=z/(elevation+.18)*2.4;
  const wx=fbm(px*.55+11.2,pz*.55+3.4)-.5,wz=fbm(px*.55+2.8,pz*.55+21.7)-.5;
  const n=fbm(px+wx*.85,pz+wz*.85),cloud=smoothstep(mix(.68,.28,p.cloudCover),mix(.82,.52,p.cloudCover),n)*smoothstep(.015,.16,elevation);
  const shade=fbm(px+wx*.85+p.sunDirection[0]*.16,pz+wz*.85+p.sunDirection[2]*.16);
  const light=Math.max(0,Math.min(1,.48+(shade-n)*2.4+(1-cloud)*.2+toward*.12));
  const ground=smoothstep(-.02,-.25,y);
  const color=p.horizon.map((h,i)=>{
    let color=mix(h,p.zenith[i],elevation**.42)+p.sunColor[i]*.1*toward**12*(1-elevation*.4)*p.day;
    color=mix(color,mix(p.cloudDark[i],p.cloudLight[i],light),cloud*.94);
    const radiance=Math.max(0,color)**2.2;
    return mix(radiance,[.045,.05,.033][i]*(.12+.88*p.day),ground);
  });
  return [color[0],color[1],color[2],cloud];
}
export function bakeSky(p:LightingProfile,width=SKY_WIDTH,height=SKY_HEIGHT){
  const data=new Float32Array(width*height*4),harmonics=new Float64Array(27);let weightSum=0;
  for(let row=0;row<height;row++){
    const theta=(row+.5)/height*Math.PI,y=Math.cos(theta),s=Math.sin(theta),weight=s*2*Math.PI*Math.PI/(width*height);
    for(let col=0;col<width;col++){
      const phi=((col+.5)/width-.5)*2*Math.PI,x=s*Math.sin(phi),z=s*Math.cos(phi),color=skyRadiance(p,x,y,z),at=(row*width+col)*4;
      data.set(color,at);weightSum+=weight;
      const basis=[.2820947918,.4886025119*y,.4886025119*z,.4886025119*x,1.0925484306*x*y,1.0925484306*y*z,.3153915653*(3*z*z-1),1.0925484306*x*z,.5462742153*(x*x-y*y)];
      for(let ch=0;ch<3;ch++)for(let b=0;b<9;b++)harmonics[ch*9+b]+=color[ch]*basis[b]*weight;
    }
  }
  // Lite's environment convention uses irradiance/pi; convolution by band.
  const scales=[1,2/3,2/3,2/3,.25,.25,.25,.25,.25];
  for(let ch=0;ch<3;ch++)for(let b=0;b<9;b++)harmonics[ch*9+b]*=scales[b]*4*Math.PI/weightSum;
  const polynomial=new Float32Array(27),sh=new Float32Array(36);
  for(let ch=0;ch<3;ch++){
    const h=harmonics.subarray(ch*9,ch*9+9),k=1/Math.PI;
    const [l00,ly,lz,lx,lxy,lyz,l20,lzx,l22]=h;
    const x=lx*1.02333*k,y=ly*1.02333*k,z=lz*1.02333*k;
    const xx=(l00*.886227-l20*.247708+l22*.429043)*k,yy=(l00*.886227-l20*.247708-l22*.429043)*k,zz=(l00*.886227+l20*.495417)*k;
    const yz=lyz*.858086*k,zx=lzx*.858086*k,xy=lxy*.858086*k;
    [x,y,z,xx,yy,zz,yz,zx,xy].forEach((v,i)=>polynomial[i*3+ch]=v);
    const coefficients=[(xx+yy)*.3333338747897695+zz*.33333298856284405,y*1.4999984284682104,z*1.4999984284682104,x*1.4999984284682104,
      xy*3.999982863580422,yz*3.999982863580422,zz*1.3333326611423701-(xx+yy)*.6666653397393608,zx*3.999982863580422,(xx-yy)*1.999991431790211];
    coefficients.forEach((v,b)=>sh[b*4+ch]=v);
  }
  return {data,width,height,polynomial,sh};
}
/** RGBE panorama for the initial public Lite HDR loader. No disk asset required. */
export function skyRGBE(bake:ReturnType<typeof bakeSky>){
  const header=new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${bake.height} +X ${bake.width}\n`),bytes=new Uint8Array(header.length+bake.width*bake.height*4);bytes.set(header);
  for(let i=0;i<bake.width*bake.height;i++){
    const at=i*4,max=Math.max(...bake.data.subarray(at,at+3)),exp=max>1e-32?Math.floor(Math.log2(max))+1:0,scale=max>1e-32?256/2**exp:0;
    for(let ch=0;ch<3;ch++)bytes[header.length+at+ch]=Math.floor(bake.data[at+ch]*scale);
    bytes[header.length+at+3]=scale?exp+128:0;
  }
  return bytes;
}
export function float16(value:number){
  if(value===0)return 0;
  const exp=Math.floor(Math.log2(Math.abs(value))),sign=value<0?32768:0;
  if(exp < -14)return sign+Math.min(1023,Math.round(Math.abs(value)*2**24));
  return sign+Math.min(31743,((exp+15)<<10)+Math.round((Math.abs(value)/2**exp-1)*1024));
}
