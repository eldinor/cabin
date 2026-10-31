export const LOOT_TYPES={
  ration:{name:'Ration box',weightGrams:450,width:2,height:2,color:'#d69b56',shape:'box',size:[.26,.22,.22]},
  water:{name:'Water bottle',weightGrams:1100,width:1,height:3,color:'#72b5d1',shape:'cylinder',size:[.13,.34,.13]},
  bandage:{name:'Bandage',weightGrams:50,width:1,height:1,color:'#dbd7bb',shape:'box',size:[.14,.09,.12]},
  battery:{name:'Battery',weightGrams:120,width:1,height:2,color:'#9bad69',shape:'cylinder',size:[.1,.2,.1]},
  tool:{name:'Tool',weightGrams:900,width:1,height:4,color:'#a8b1ba',shape:'box',size:[.09,.12,.48]},
  parts:{name:'Parts case',weightGrams:1800,width:3,height:2,color:'#ac8274',shape:'box',size:[.38,.16,.26]},
} as const;
export type LootType=keyof typeof LOOT_TYPES;
export interface LootItem {id:string;type:LootType}
export interface LootPlacement extends LootItem {x:number;y:number;rotated:boolean}
export interface LootGrid {id:string;name:string;width:number;height:number;items:LootPlacement[]}
/** Gameplay weight is counted in whole grams, independently of rigid-body mass. */
export function lootWeightGrams(grid:LootGrid){return grid.items.reduce((sum,item)=>sum+LOOT_TYPES[item.type].weightGrams,0);}
export function formatLootWeight(grams:number){return `${(grams/1000).toFixed(2)} kg`;}
export function lootSize(type:LootType,rotated=false){const d=LOOT_TYPES[type];return rotated?{width:d.height,height:d.width}:{width:d.width,height:d.height};}
export function canPlace(grid:LootGrid,item:LootItem,x:number,y:number,rotated=false,ignoreId?:string){
  if(!Number.isInteger(x)||!Number.isInteger(y))return false;
  const s=lootSize(item.type,rotated);
  return x>=0&&y>=0&&x+s.width<=grid.width&&y+s.height<=grid.height&&grid.items.every(other=>{
    if(other.id===ignoreId)return true;
    const o=lootSize(other.type,other.rotated);
    return x+s.width<=other.x||other.x+o.width<=x||y+s.height<=other.y||other.y+o.height<=y;
  });
}
export function firstLootSpace(grid:LootGrid,item:LootItem,rotated=false,ignoreId?:string){
  for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++)if(canPlace(grid,item,x,y,rotated,ignoreId))return {x,y};
  return null;
}
export function addLoot(grid:LootGrid,item:LootItem){
  if(grid.items.some(i=>i.id===item.id))return false;
  for(const rotated of [false,true]){const p=firstLootSpace(grid,item,rotated);if(p){grid.items.push({...item,...p,rotated});return true;}}
  return false;
}
/** Validate before removing from the source: rejected drops never lose items. */
export function transferLoot(source:LootGrid,target:LootGrid,id:string,x:number,y:number,rotated?:boolean){
  const item=source.items.find(i=>i.id===id);if(!item)return false;
  const rotation=rotated??item.rotated;
  if(source!==target&&target.items.some(i=>i.id===id))return false;
  if(!canPlace(target,item,x,y,rotation,source===target?id:undefined))return false;
  source.items.splice(source.items.indexOf(item),1);target.items.push({...item,x,y,rotated:rotation});return true;
}
export function quickTransferLoot(source:LootGrid,target:LootGrid,id:string){
  if(source===target)return false;
  const item=source.items.find(i=>i.id===id);if(!item)return false;
  for(const rotated of [item.rotated,!item.rotated]){const p=firstLootSpace(target,item,rotated);if(p)return transferLoot(source,target,id,p.x,p.y,rotated);}
  return false;
}
