import {type GrassSettings} from './vegetation-settings';

// Existing grass slots map to A, B, Dry B and C; flowers/clover keep their indices.
export const PG_GRASS_MESHES=['Grass_A','Grass_B','GrassDry_B','Grass_C'] as const;
export const PG_GRASS_STORAGE='installation-pg-vegetation-settings';
export function pgGrassDefaults(original:GrassSettings):GrassSettings{
  return {...original,density:4,scaleMin:1.04,scaleMax:1.56,fresh:35,aged:50,dry:4,tall:11};
}
