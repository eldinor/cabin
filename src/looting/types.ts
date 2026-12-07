export interface LootVector {x:number;y:number;z:number}
export interface LootRotation extends LootVector {w:number}
/** Model-local front direction. Loot currently stays upright with local +Y up. */
export interface LootOrientation {front:LootVector}
export interface LootDefinition {
  name:string;weightGrams:number;width:number;height:number;
  /** Defaults to local +Z. Shared by all instances of this item type. */
  orientation?:LootOrientation;
  /** Per-stack capacity; omitted means a single item. Weight is per unit. */
  maxStack?:number;
  /** Number moved into a new stack by Split. Defaults to one. */
  splitSize?:number;
  /** Use consumes one unit; the host supplies any gameplay effects. */
  consumable?:boolean;
}
export interface LootItem {id:string;type:string;quantity?:number}
export interface LootPlacement extends LootItem {x:number;y:number;rotated:boolean}
export interface LootGrid {id:string;name:string;width:number;height:number;items:LootPlacement[]}
