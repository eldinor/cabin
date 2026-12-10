import {copyFileSync, existsSync, mkdirSync, readFileSync, statSync} from 'node:fs';
import {dirname, extname, resolve} from 'node:path';

/** Copy assets for the four-page build, preferring the installation's prepared assets. */
export function buildPublicAssets(){
  let publicDir,outDir;
  return {
    name:'cabin-build-public-assets',
    apply:'build',
    configResolved(config){
      publicDir=config.publicDir;
      outDir=resolve(config.root,config.build.outDir);
    },
    closeBundle(){
      const readManifest=path=>JSON.parse(readFileSync(resolve(publicDir,path),'utf8'));
      const profile=readManifest('inst-1k/manifest.json');
      const models=readManifest('inst-1k/model-webp-manifest.json');
      const replaced=new Set();
      for(const entry of [...profile.textures,profile.rockModel,...models.models]){
        const source=entry.source.split('#')[0],output=entry.output.split('#')[0];
        if(!existsSync(resolve(publicDir,output)))throw new Error(`Missing prepared build asset: ${output}`);
        replaced.add(source);
      }
      // Reviewed against scene loading code and requests from all four production pages.
      // Keep this explicit: copying a directory silently includes source packs and experiments.
      const assets=JSON.parse(readFileSync(new URL('./four-page-assets.json',import.meta.url),'utf8'));
      for(const path of assets){
        if(path.startsWith('/')||path.includes('\\')||path.split('/').includes('..'))throw new Error(`Invalid build asset path: ${path}`);
        if(extname(path).toLowerCase()==='.exr'||replaced.has(path))throw new Error(`Unused/replaced asset in build list: ${path}`);
        if(!existsSync(resolve(publicDir,path)))throw new Error(`Missing required build asset: ${path}`);
      }
      let bytes=0;
      for(const path of assets){
        const source=resolve(publicDir,path),destination=resolve(outDir,path);
        mkdirSync(dirname(destination),{recursive:true});
        copyFileSync(source,destination);bytes+=statSync(source).size;
      }
      console.log(`Build assets: copied ${assets.length} required files (${(bytes/1024/1024).toFixed(1)} MiB).`);
    },
  };
}
