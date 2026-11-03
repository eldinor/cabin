/** Include the foot footprint and the shallow lapping/foam lip, without wetting dry banks. */
export function installationWaterContact(feetY:number,waterLevel:number,shoreDistance:number,footRadius=.25){
  // Waves rise up to 4 cm; the extra 6 cm covers controller support/skin clearance.
  return feetY<=waterLevel+.10&&shoreDistance>=-footRadius-.20;
}
/** Match installation biome packing and decal coverage, without reading GPU textures. */
export function installationTerrainSound(map:{size:number;mask:Uint8Array;shore:Uint8Array},area:{minX:number;maxX:number;minZ:number;maxZ:number},
  x:number,z:number,feetY:number,waterLevel:number,soilCoverage:number,shoreDistance=Infinity,footRadius=.25){
  if(installationWaterContact(feetY,waterLevel,shoreDistance,footRadius))return 'water';
  if(soilCoverage>.45)return 'dirt';
  const col=Math.max(0,Math.min(map.size-1,Math.round((x-area.minX)/(area.maxX-area.minX)*(map.size-1))));
  const row=Math.max(0,Math.min(map.size-1,Math.round((area.maxZ-z)/(area.maxZ-area.minZ)*(map.size-1))));
  const i=(row*map.size+col)*4;
  if(map.shore[i]/255>.45)return 'gravel';
  const rock=map.mask[i+2]/255,grass=map.mask[i+3]/255*(1-rock);
  if(rock>grass&&rock>.4)return 'rock';
  return grass>.5?'grass':'forest';
}
