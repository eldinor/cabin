import webpModels from './installation-webp-models.json';
/** Opt-in profile for the copied installation page; source URLs remain the default. */
let oneK=false;
let pgGrass=false;
export function useInstallation1kAssets(){oneK=true;}
export function useInstallationPgGrass(){pgGrass=true;}
export function installationPgGrassEnabled(){return pgGrass;}
export function installationTextureUrl(url:string){
  if(!oneK)return url;
  const base=import.meta.env.BASE_URL,relative=url.startsWith(base)?url.slice(base.length):url;
  return `${base}inst-1k/${relative.replace(/\.(png|jpe?g)$/i,'.webp')}`;
}
export function installationRockUrl(url:string){
  if(!oneK)return url;
  const base=import.meta.env.BASE_URL,relative=url.startsWith(base)?url.slice(base.length):url;
  return `${base}inst-1k/${relative}`;
}
export function installation1kEnabled(){return oneK;}
/** Repacked prop/plant GLBs keep source geometry and image resolution. */
export function installationModelUrl(url:string){
  if(!oneK)return url;
  const base=import.meta.env.BASE_URL,relative=url.startsWith(base)?url.slice(base.length):url;
  return webpModels.includes(relative)?`${base}inst-1k/${relative}`:url;
}
