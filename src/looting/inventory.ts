import type {LootDefinition,LootItem,LootGrid} from './types';
export type * from './types';
export function formatLootWeight(grams:number){return `${(grams/1000).toFixed(2)} kg`;}
export function createLootInventory<D extends LootDefinition>(catalog:Readonly<Record<string,D>>){
  for(const [type,d] of Object.entries(catalog))if(!Number.isInteger(d.width)||d.width<1||!Number.isInteger(d.height)||d.height<1||!Number.isSafeInteger(d.weightGrams)||d.weightGrams<0)throw Error(`Invalid loot definition: ${type}`);
  for(const [type,d] of Object.entries(catalog))if(d.orientation){
    const {front}=d.orientation;
    if(![front.x,front.y,front.z].every(Number.isFinite)||front.y!==0||Math.hypot(front.x,front.z)<.00001)throw Error(`Invalid loot front direction: ${type}`);
  }
  function definition(type:string):D {if(!Object.hasOwn(catalog,type))throw Error(`Unknown loot type: ${type}`);return catalog[type];}
/** Gameplay weight is counted in whole grams, independently of rigid-body mass. */
function lootWeightGrams(grid:LootGrid){return grid.items.reduce((sum,item)=>sum+definition(item.type).weightGrams,0);}
function lootSize(type:string,rotated=false){const d=definition(type);return rotated?{width:d.height,height:d.width}:{width:d.width,height:d.height};}
function canPlace(grid:LootGrid,item:LootItem,x:number,y:number,rotated=false,ignoreId?:string){
  if(!Number.isInteger(x)||!Number.isInteger(y))return false;
  const s=lootSize(item.type,rotated);
  return x>=0&&y>=0&&x+s.width<=grid.width&&y+s.height<=grid.height&&grid.items.every(other=>{
    if(other.id===ignoreId)return true;
    const o=lootSize(other.type,other.rotated);
    return x+s.width<=other.x||other.x+o.width<=x||y+s.height<=other.y||other.y+o.height<=y;
  });
}
function firstLootSpace(grid:LootGrid,item:LootItem,rotated=false,ignoreId?:string){
  for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++)if(canPlace(grid,item,x,y,rotated,ignoreId))return {x,y};
  return null;
}
function addLoot(grid:LootGrid,item:LootItem){
  if(grid.items.some(i=>i.id===item.id))return false;
  for(const rotated of [false,true]){const p=firstLootSpace(grid,item,rotated);if(p){grid.items.push({id:item.id,type:item.type,...p,rotated});return true;}}
  return false;
}
/** Validate before removing from the source: rejected drops never lose items. */
function transferLoot(source:LootGrid,target:LootGrid,id:string,x:number,y:number,rotated?:boolean){
  const item=source.items.find(i=>i.id===id);if(!item)return false;
  const rotation=rotated??item.rotated;
  if(source!==target&&target.items.some(i=>i.id===id))return false;
  if(!canPlace(target,item,x,y,rotation,source===target?id:undefined))return false;
  source.items.splice(source.items.indexOf(item),1);target.items.push({...item,x,y,rotated:rotation});return true;
}
function quickTransferLoot(source:LootGrid,target:LootGrid,id:string){
  if(source===target)return false;
  const item=source.items.find(i=>i.id===id);if(!item)return false;
  for(const rotated of [item.rotated,!item.rotated]){const p=firstLootSpace(target,item,rotated);if(p)return transferLoot(source,target,id,p.x,p.y,rotated);}
  return false;
}

return {catalog,definition,lootWeightGrams,lootSize,canPlace,firstLootSpace,addLoot,transferLoot,quickTransferLoot};
}
export type LootInventory=ReturnType<typeof createLootInventory>;
