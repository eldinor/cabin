export interface GrassSettings{
  enabled:boolean;density:number;forestDensity:number;scaleMin:number;scaleMax:number;
  fresh:number;aged:number;dry:number;tall:number;jitter:number;patchiness:number;colorVariation:number;
  lodDistance:number;lodBand:number;drawDistance:number;seed:number;
  flowerDensity:number;flowerScale:number;
  cloverDensity:number;cloverScale:number;
  thinningStart:number;thinningEnd:number;farDensity:number;
}
export const GRASS_DEFAULTS:GrassSettings={enabled:true,density:20,forestDensity:.1333,scaleMin:.8,scaleMax:1.25,
  fresh:75,aged:17,dry:6,tall:2,jitter:.78,patchiness:.3,colorVariation:.08,lodDistance:12,lodBand:3,drawDistance:35,seed:718923,flowerDensity:.15,flowerScale:1,cloverDensity:1.6,cloverScale:1,
  thinningStart:8,thinningEnd:28,farDensity:.3};
export const VEGETATION_STORAGE='installation-vegetation-settings';
export const GRASS_DENSITY_REVISION='double-grass-and-clover-v2';
export function validGrass(s:GrassSettings){
  if(!s||typeof s.enabled!=='boolean')return false;
  const ranges:Record<Exclude<keyof GrassSettings,'enabled'>,[number,number]>={density:[0,20],forestDensity:[0,1],scaleMin:[.1,3],scaleMax:[.1,3],
    fresh:[0,100],aged:[0,100],dry:[0,100],tall:[0,100],jitter:[0,1],patchiness:[0,1],colorVariation:[0,.5],lodDistance:[1,100],lodBand:[0,20],drawDistance:[2,150],seed:[0,4294967295],flowerDensity:[0,3],flowerScale:[.1,3],cloverDensity:[0,5],cloverScale:[.1,3],
    thinningStart:[0,100],thinningEnd:[1,150],farDensity:[.05,1]};
  return Object.entries(ranges).every(([key,[min,max]])=>{const value=s[key as keyof typeof ranges];return Number.isFinite(value)&&value>=min&&value<=max;})
    &&s.scaleMax>=s.scaleMin&&s.drawDistance>s.lodDistance&&s.thinningEnd>s.thinningStart&&s.fresh+s.aged+s.dry+s.tall>0&&Number.isInteger(s.seed);
}
export function vegetationJSON(grass:GrassSettings){return JSON.stringify({version:1,grass},null,2);}
