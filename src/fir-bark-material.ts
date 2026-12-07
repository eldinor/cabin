import {setAlphaToCoverage,setPbrAlphaCutoff,type PbrMaterialProps} from '@babylonjs/lite';

/** Bark is a solid surface, including authored branch junctions and reverse faces. */
export function createFirBarkMaterials(){
  const prepared=new WeakSet<PbrMaterialProps>();
  return (source:PbrMaterialProps)=>{
    if(prepared.has(source))return source;
    const factor=source.baseColorFactor??[1,1,1,1];
    // Keep the existing Lite material/LOD/wind bindings instead of rebuilding it.
    source.alpha=1;source.alphaBlend=false;source.doubleSided=true;
    source.baseColorFactor=[factor[0],factor[1],factor[2],1];
    setPbrAlphaCutoff(source,0);setAlphaToCoverage(source,false);
    prepared.add(source);return source;
  };
}
