import fs from 'node:fs';
import {createServer} from 'vite';
import {PNG} from 'pngjs';
const server=await createServer({server:{middlewareMode:true,hmr:false},logLevel:'error'});
try{
  const {createInstallationBiomes}=await server.ssrLoadModule('/src/installation-biomes.ts');
  const maps=createInstallationBiomes();
  const packedColors=Buffer.from(maps.colors);
  for(let i=0;i<packedColors.length;i+=4)packedColors[i+3]=maps.shore[i];
  const directory=new URL('../public/installations/biomes/',import.meta.url);fs.mkdirSync(directory,{recursive:true});
  for(const [name,data] of [['forest-mask',maps.mask],['biome-colors',packedColors],['biome-preview',maps.preview],['lakebed-mask',maps.shore]]){
    fs.writeFileSync(new URL(`${name}.png`,directory),PNG.sync.write({width:maps.size,height:maps.size,data:Buffer.from(data)}));
  }
  fs.writeFileSync(new URL('biomes.json',directory),JSON.stringify({resolution:maps.size,worldMetres:[115,118],yardMetres:[15,18],target:{grass:.5,forest:.5,rock:0},measuredDominantYardCoverage:maps.coverage,
    rockRegions:maps.rockRegions,rockLayout:'Six larger separated curved outcrops clipped by the island coast, with a rock-free yard and one-metre apron',materials:['leafy_grass_2k','forrest_ground_01_2k','rock_ground_02_2k','ganges_river_pebbles_2k'],lake:{side:'all sides (island)',waterLevelMetres:-.8,maximumDepthMetres:2,shore:'Irregular rounded island; original east coast beside the cabin; water surrounds all terrain borders'},orientation:'top = north (+Z)',mask:{R:'forest base coverage',G:'dry forest weight',B:'dry rock overlay',A:'dry grass overlay conditional on rock'},relief:'Forest 6 cm, grass 6 cm, rock 8 cm, shore pebbles; tunable in Parallax panel; physical yard stays flat'},null,2));
  console.log('Saved installation biome maps:',maps.coverage);
}finally{await server.close();}
