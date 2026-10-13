export const TERRAIN_TEXTURES={forest:'Forest floor · forrest_ground_01',grass:'Grass · leafy_grass',rocky:'Rock · rock_ground_02',pebbles:'Shore · ganges_river_pebbles'} as const;
export type TerrainTexture=keyof typeof TERRAIN_TEXTURES;
export interface ParallaxSettings {enabled:boolean;relief:number;heightMin:number;heightMax:number;steps:number;fadeNear:number;fadeFar:number}
export interface TerrainParallaxControl {
  settings:Record<TerrainTexture,ParallaxSettings>;
  defaults:Record<TerrainTexture,ParallaxSettings>;
  update:()=>void;
}
export function defaultTerrainParallax(scale:number):Record<TerrainTexture,ParallaxSettings>{
  return Object.fromEntries(Object.entries({forest:[.06,0,.9725],grass:[.06,.0431,.9373],rocky:[.08,.0118,.9961],pebbles:[.06*scale,0,1]})
    .map(([name,[relief,heightMin,heightMax]])=>[name,{enabled:true,relief,heightMin,heightMax,steps:24,fadeNear:8,fadeFar:24}])) as Record<TerrainTexture,ParallaxSettings>;
}
export const TERRAIN_PARALLAX_PRESET='forest6-grass6-rock8-v1';
