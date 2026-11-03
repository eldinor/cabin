// Compatibility entrypoint for the looting lab's default catalog.
import {createLootInventory} from './looting/inventory';
import {LOOT_TYPES} from './looting-test-items';
export {LOOT_TYPES,type LootType} from './looting-test-items';
export type {LootItem,LootPlacement,LootGrid} from './looting/types';
export {formatLootWeight} from './looting/inventory';
export const labInventory=createLootInventory(LOOT_TYPES);
export const {quantity,stackLimit,itemWeightGrams,lootWeightGrams,lootSize,canPlace,firstLootSpace,addLoot,canMerge,transferLoot,quickTransferLoot,canSplit,splitLoot,useLoot}=labInventory;
