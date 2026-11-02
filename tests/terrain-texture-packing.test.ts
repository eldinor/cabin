import fs from 'node:fs';
import {PNG} from 'pngjs';
import {expect,it} from 'vitest';

it('packs shoreline coverage into biome colour alpha for both terrain pages',()=>{
  for(const folder of ['public/terrain','public/installations/biomes']){
    const colors=PNG.sync.read(fs.readFileSync(`${folder}/biome-colors.png`)),shore=PNG.sync.read(fs.readFileSync(`${folder}/lakebed-mask.png`));
    expect([colors.width,colors.height]).toEqual([shore.width,shore.height]);
    let landColours=0;for(let i=0;i<colors.data.length;i+=4){expect(colors.data[i+3]).toBe(shore.data[i]);if(colors.data[i+3]===0&&colors.data[i]+colors.data[i+1]+colors.data[i+2]>0)landColours++;}
    expect(landColours).toBeGreaterThan(0);
  }
});
