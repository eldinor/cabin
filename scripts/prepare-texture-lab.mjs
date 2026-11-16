import fs from 'node:fs';
import path from 'node:path';
import {PNG} from 'pngjs';

const root=path.resolve('public/texture-lab');fs.mkdirSync(root,{recursive:true});
const sets={forest:'forrest_ground_01',grass:'leafy_grass'},channels={color:'diff',normal:'nor_gl',orm:'arm',height:'disp'};
const linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
const srgb=v=>Math.round(255*(v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055));
const manifest={version:1,format:'RGBA8 PNG; generated consistently from the supplied 16-bit 2K sources',textures:{}};
for(const [key,set]of Object.entries(sets)){
  manifest.textures[key]={};fs.mkdirSync(path.join(root,key),{recursive:true});
  for(const [channel,suffix]of Object.entries(channels)){
    const source=path.resolve(`public/roads/add/${set}_2k/textures/${set}_${suffix}_2k.png`);
    const input=PNG.sync.read(fs.readFileSync(source));
    if(input.width!==2048||input.height!==2048)throw Error(`Expected 2048 square: ${source}`);
    const small=Buffer.alloc(1024*1024*4);
    for(let y=0;y<1024;y++)for(let x=0;x<1024;x++){
      const sum=[0,0,0];
      for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
        const i=((y*2+dy)*2048+x*2+dx)*4;
        for(let c=0;c<3;c++)sum[c]+=channel==='color'?linear(input.data[i+c]):channel==='normal'?input.data[i+c]/255*2-1:input.data[i+c]/255;
      }
      const i=(y*1024+x)*4,normalLength=channel==='normal'?Math.hypot(...sum):1;
      for(let c=0;c<3;c++)small[i+c]=channel==='color'?srgb(sum[c]/4):channel==='normal'?Math.round((sum[c]/Math.max(normalLength,1e-8)*.5+.5)*255):Math.round(sum[c]/4*255);
      small[i+3]=255;
    }
    // Both tiers use the same browser/GPU bit depth; resolution is the variable.
    const full=Buffer.from(input.data);for(let i=3;i<full.length;i+=4)full[i]=255;
    manifest.textures[key][channel]={};
    for(const [size,data]of [[2048,full],[1024,small]]){
      const filename=path.join(root,key,`${channel}-${size}.png`),bytes=PNG.sync.write({width:size,height:size,data},{colorType:6,bitDepth:8});
      fs.writeFileSync(filename,bytes);manifest.textures[key][channel][size]={file:`texture-lab/${key}/${channel}-${size}.png`,bytes:bytes.length,width:size,height:size};
    }
    console.log(`${key}: ${channel} 2048 / 1024 ready`);
  }
}
fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify(manifest,null,2));
