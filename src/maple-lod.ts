import type {TreeSettings} from './tree-placement';

/** Match the fir switch distance and centered transition width. Keep CPU/shader bounds identical. */
export function mapleNearBand(settings:Pick<TreeSettings,'lodDistance'|'lodBand'>){
  const start=Math.max(0,settings.lodDistance-settings.lodBand/2);
  return {start,end:Math.max(start+.001,settings.lodDistance+settings.lodBand/2)};
}
