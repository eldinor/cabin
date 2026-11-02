export interface LootVector {x:number;y:number;z:number}
export interface LootRotation extends LootVector {w:number}
/** Model-local front direction. Loot currently stays upright with local +Y up. */
export interface LootOrientation {front:LootVector}
export interface LootDefinition {
  name:string;weightGrams:number;width:number;height:number;
  /** Defaults to local +Z. Shared by all instances of this item type. */
  orientation?:LootOrientation;
}
export interface LootItem {id:string;type:string}
export interface LootPlacement extends LootItem {x:number;y:number;rotated:boolean}
export interface LootGrid {id:string;name:string;width:number;height:number;items:LootPlacement[]}
