import {expect,it} from 'vitest';
import {addLoot,canPlace,transferLoot,quickTransferLoot,lootSize,lootWeightGrams,formatLootWeight,type LootGrid} from '../src/loot-inventory';
const grid=(id:string,width=6,height=5):LootGrid=>({id,name:id,width,height,items:[]});
it('keeps transfers atomic when occupied or out of bounds',()=>{
  const a=grid('a'),b=grid('b',2,2);addLoot(a,{id:'case',type:'parts'});addLoot(b,{id:'food',type:'ration'});
  expect(transferLoot(a,b,'case',0,0)).toBe(false);expect(a.items).toHaveLength(1);expect(b.items).toHaveLength(1);
  expect(transferLoot(a,b,'case',-1,0)).toBe(false);expect(transferLoot(a,a,'case',3,3)).toBe(true);
  expect(a.items[0]).toMatchObject({x:3,y:3});
});
it('places different sizes and rotations without overlap or duplication',()=>{
  const a=grid('a',4,1),b=grid('b',4,4);
  expect(addLoot(a,{id:'tool',type:'tool'})).toBe(true);expect(a.items[0].rotated).toBe(true);
  expect(lootSize('tool',true)).toEqual({width:4,height:1});expect(addLoot(a,{id:'tool',type:'tool'})).toBe(false);
  expect(quickTransferLoot(a,b,'tool')).toBe(true);expect(a.items).toHaveLength(0);expect(b.items).toHaveLength(1);
  expect(canPlace(b,{id:'food',type:'ration'},0,0)).toBe(false);
  expect(transferLoot(b,b,'tool',0,0,false)).toBe(true);expect(b.items[0].rotated).toBe(false);
});
it('fits the supply crate starter contents',()=>{
  const a=grid('supply');for(const [i,type] of (['ration','water','bandage','battery','tool','parts','bandage'] as const).entries())expect(addLoot(a,{id:`i${i}`,type})).toBe(true);
  expect(a.items).toHaveLength(7);
  expect(lootWeightGrams(a)).toBe(4470);expect(formatLootWeight(lootWeightGrams(a))).toBe('4.47 kg');
});
it('updates weight after transfers without counting rotation or rejected drops twice',()=>{
  const a=grid('a'),b=grid('b',1,1);
  expect(lootWeightGrams(a)).toBe(0);addLoot(a,{id:'water',type:'water'});addLoot(a,{id:'bandage',type:'bandage'});
  expect(lootWeightGrams(a)).toBe(1150);
  expect(quickTransferLoot(a,b,'water')).toBe(false);expect(lootWeightGrams(a)).toBe(1150);expect(lootWeightGrams(b)).toBe(0);
  expect(quickTransferLoot(a,b,'bandage')).toBe(true);expect(lootWeightGrams(a)).toBe(1100);expect(lootWeightGrams(b)).toBe(50);
  expect(transferLoot(a,a,'water',0,0,true)).toBe(true);expect(lootWeightGrams(a)).toBe(1100);
  b.items.splice(0,1);expect(formatLootWeight(lootWeightGrams(b))).toBe('0.00 kg');
});
