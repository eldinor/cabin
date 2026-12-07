import type {LootDefinition,LootItem,LootPlacement,LootGrid} from './types';
export type * from './types';
export function formatLootWeight(grams:number){return `${(grams/1000).toFixed(2)} kg`;}

export function createLootInventory<D extends LootDefinition>(catalog:Readonly<Record<string,D>>,options:{createId?:()=>string}={}){
  for(const [type,d] of Object.entries(catalog)){
    const max=d.maxStack??1,split=d.splitSize??1;
    if(!Number.isInteger(d.width)||d.width<1||!Number.isInteger(d.height)||d.height<1||!Number.isSafeInteger(d.weightGrams)||d.weightGrams<0||
      !Number.isSafeInteger(max)||max<1||!Number.isSafeInteger(split)||split<1||split>max)throw Error(`Invalid loot definition: ${type}`);
    if(d.orientation){const {front}=d.orientation;
      if(![front.x,front.y,front.z].every(Number.isFinite)||front.y!==0||Math.hypot(front.x,front.z)<.00001)throw Error(`Invalid loot front direction: ${type}`);
    }
  }
  function definition(type:string):D {if(!Object.hasOwn(catalog,type))throw Error(`Unknown loot type: ${type}`);return catalog[type];}
  function stackLimit(type:string){return definition(type).maxStack??1;}
  function quantity(item:LootItem){
    const count=item.quantity??1;
    if(!Number.isSafeInteger(count)||count<1||count>stackLimit(item.type))throw Error(`Invalid loot quantity: ${item.id}`);
    return count;
  }
  function setQuantity(item:LootItem,count:number){if(count===1)delete item.quantity;else item.quantity=count;}
  function itemWeightGrams(item:LootItem){return definition(item.type).weightGrams*quantity(item);}
  function lootWeightGrams(grid:LootGrid){return grid.items.reduce((sum,item)=>sum+itemWeightGrams(item),0);}
  function lootSize(type:string,rotated=false){const d=definition(type);return rotated?{width:d.height,height:d.width}:{width:d.width,height:d.height};}
  function canPlace(grid:LootGrid,item:LootItem,x:number,y:number,rotated=false,ignoreId?:string){
    if(!Number.isInteger(x)||!Number.isInteger(y))return false;
    const s=lootSize(item.type,rotated);
    return x>=0&&y>=0&&x+s.width<=grid.width&&y+s.height<=grid.height&&grid.items.every(other=>{
      if(other.id===ignoreId)return true;const o=lootSize(other.type,other.rotated);
      return x+s.width<=other.x||other.x+o.width<=x||y+s.height<=other.y||other.y+o.height<=y;
    });
  }
  function firstLootSpace(grid:LootGrid,item:LootItem,rotated=false,ignoreId?:string){
    for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++)if(canPlace(grid,item,x,y,rotated,ignoreId))return {x,y};
    return null;
  }
  /** Plan everything before modifying stacks: failed pickups/quick transfers change nothing. */
  function addLoot(grid:LootGrid,item:LootItem,preferredRotation=false){
    if(grid.items.some(i=>i.id===item.id))return false;
    let remaining=quantity(item);const merges:{item:LootPlacement;count:number}[]=[];
    for(const other of grid.items){
      if(other.type!==item.type)continue;const count=Math.min(remaining,stackLimit(item.type)-quantity(other));
      if(count>0){merges.push({item:other,count});remaining-=count;}if(!remaining)break;
    }
    let placement:LootPlacement|undefined;
    if(remaining){
      for(const rotated of [preferredRotation,!preferredRotation]){
        const p=firstLootSpace(grid,item,rotated);if(p){placement={id:item.id,type:item.type,...p,rotated};setQuantity(placement,remaining);break;}
      }
      if(!placement)return false;
    }
    for(const merge of merges)setQuantity(merge.item,quantity(merge.item)+merge.count);
    if(placement)grid.items.push(placement);return true;
  }
  function stackTarget(grid:LootGrid,item:LootItem,x:number,y:number){
    return grid.items.find(other=>{const s=lootSize(other.type,other.rotated);
      return other.id!==item.id&&other.type===item.type&&x>=other.x&&x<other.x+s.width&&y>=other.y&&y<other.y+s.height;
    });
  }
  function canMerge(source:LootGrid,target:LootGrid,id:string,x:number,y:number){
    const item=source.items.find(i=>i.id===id);if(!item||!Number.isInteger(x)||!Number.isInteger(y))return false;
    if(source!==target&&target.items.some(i=>i.id===id))return false;
    const other=stackTarget(target,item,x,y);return !!other&&quantity(other)<stackLimit(item.type);
  }
  /** A targeted drag merges as much as fits; any remainder stays at source. */
  function transferLoot(source:LootGrid,target:LootGrid,id:string,x:number,y:number,rotated?:boolean){
    const item=source.items.find(i=>i.id===id);if(!item)return false;
    if(source!==target&&target.items.some(i=>i.id===id))return false;
    if(canMerge(source,target,id,x,y)){
      const other=stackTarget(target,item,x,y)!,count=Math.min(quantity(item),stackLimit(item.type)-quantity(other)),left=quantity(item)-count;
      setQuantity(other,quantity(other)+count);if(left)setQuantity(item,left);else source.items.splice(source.items.indexOf(item),1);return true;
    }
    const rotation=rotated??item.rotated;
    if(!canPlace(target,item,x,y,rotation,source===target?id:undefined))return false;
    source.items.splice(source.items.indexOf(item),1);target.items.push({...item,x,y,rotated:rotation});return true;
  }
  function quickTransferLoot(source:LootGrid,target:LootGrid,id:string){
    if(source===target)return false;const item=source.items.find(i=>i.id===id);if(!item)return false;
    if(!addLoot(target,item,item.rotated))return false;source.items.splice(source.items.indexOf(item),1);return true;
  }
  function canSplit(item:LootItem){return quantity(item)>(definition(item.type).splitSize??1);}
  function splitLoot(grid:LootGrid,id:string){
    const item=grid.items.find(i=>i.id===id);if(!item||!canSplit(item))return;
    const count=definition(item.type).splitSize??1;
    for(const rotated of [item.rotated,!item.rotated]){
      const p=firstLootSpace(grid,item,rotated);if(!p)continue;
      const newId=(options.createId??(()=>crypto.randomUUID()))();if(!newId||grid.items.some(i=>i.id===newId))return;
      const split:LootPlacement={id:newId,type:item.type,...p,rotated};setQuantity(split,count);
      setQuantity(item,quantity(item)-count);grid.items.push(split);return split;
    }
  }
  function useLoot(grid:LootGrid,id:string){
    const item=grid.items.find(i=>i.id===id);if(!item||!definition(item.type).consumable)return;
    const used:LootItem={id:item.id,type:item.type},left=quantity(item)-1;
    if(left)setQuantity(item,left);else grid.items.splice(grid.items.indexOf(item),1);
    return used;
  }
  return {catalog,definition,quantity,stackLimit,itemWeightGrams,lootWeightGrams,lootSize,canPlace,firstLootSpace,addLoot,canMerge,transferLoot,quickTransferLoot,canSplit,splitLoot,useLoot};
}
export type LootInventory=ReturnType<typeof createLootInventory>;
