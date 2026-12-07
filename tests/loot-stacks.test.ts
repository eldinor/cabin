import {expect,it} from 'vitest';
import {createLootInventory,createLootWorld,type LootGrid,type LootWorldAdapter,type LootPose} from '../src/looting';
const catalog={
  matches:{name:'Matches',weightGrams:1,width:1,height:1,maxStack:100,splitSize:20},
  ammo:{name:'Ammo',weightGrams:12,width:1,height:2,maxStack:120,splitSize:30},
  food:{name:'Food',weightGrams:250,width:1,height:1,maxStack:5,splitSize:1,consumable:true},
  tool:{name:'Tool',weightGrams:900,width:1,height:3},
};
function fixture(){let next=0;return createLootInventory(catalog,{createId:()=>`split-${++next}`});}
const grid=(id='a',width=4,height=4):LootGrid=>({id,name:id,width,height,items:[]});

it('fills matching stacks and places remaining units without duplicating inventory IDs',()=>{
  const inv=fixture(),a=grid();inv.addLoot(a,{id:'a',type:'matches',quantity:80});inv.addLoot(a,{id:'b',type:'matches',quantity:70});
  expect(a.items.map(inv.quantity)).toEqual([100,50]);expect(a.items.map(i=>i.id)).toEqual(['a','b']);expect(inv.lootWeightGrams(a)).toBe(150);
  const before=structuredClone(a);expect(inv.addLoot(a,{id:'a',type:'matches',quantity:10})).toBe(false);expect(a).toEqual(before);
});
it('does not partly modify stacks when a pickup or quick transfer cannot fully fit',()=>{
  const inv=fixture(),a=grid('a',1,1),b=grid('b',1,1);inv.addLoot(a,{id:'one',type:'matches',quantity:90});inv.addLoot(b,{id:'two',type:'matches',quantity:20});
  const before=structuredClone({a,b});expect(inv.addLoot(a,{id:'three',type:'matches',quantity:20})).toBe(false);
  expect(inv.quickTransferLoot(b,a,'two')).toBe(false);expect({a,b}).toEqual(before);
});
it('can quick-transfer a whole stack into matching stacks even when no grid cell is free',()=>{
  const inv=fixture(),a=grid('a',1,1),b=grid('b',1,1);inv.addLoot(a,{id:'one',type:'matches',quantity:70});inv.addLoot(b,{id:'two',type:'matches',quantity:20});
  expect(inv.quickTransferLoot(b,a,'two')).toBe(true);expect(b.items).toHaveLength(0);expect(a.items[0].quantity).toBe(90);
});
it('targeted merging leaves excess at source and conserves weight within and between grids',()=>{
  const inv=fixture(),a=grid(),b=grid('b');inv.addLoot(a,{id:'one',type:'matches',quantity:80});inv.addLoot(b,{id:'two',type:'matches',quantity:70});
  expect(inv.transferLoot(b,a,'two',0,0)).toBe(true);expect(a.items[0].quantity).toBe(100);expect(b.items[0].quantity).toBe(50);
  expect(inv.lootWeightGrams(a)+inv.lootWeightGrams(b)).toBe(150);
  const split=inv.splitLoot(a,'one')!;expect(split.quantity).toBe(20);
  expect(inv.transferLoot(a,a,split.id,0,0)).toBe(true);expect(a.items).toHaveLength(1);expect(a.items[0].quantity).toBe(100);
});
it('splits exactly the configured amount and preserves stack count, weight and footprint rotation',()=>{
  const inv=fixture(),a=grid();inv.addLoot(a,{id:'ammo',type:'ammo',quantity:90});
  const total=inv.lootWeightGrams(a),split=inv.splitLoot(a,'ammo')!;
  expect(split).toMatchObject({id:'split-1',type:'ammo',quantity:30});expect(a.items[0].quantity).toBe(60);expect(inv.lootWeightGrams(a)).toBe(total);
  expect(inv.canSplit(split)).toBe(false);expect(inv.splitLoot(a,split.id)).toBeUndefined();
  expect(inv.splitLoot(a,'ammo')?.quantity).toBe(30);expect(a.items.map(inv.quantity)).toEqual([30,30,30]);
});
it('rejects splitting when there is no space or the generated identity is already used',()=>{
  const inv=fixture(),a=grid('a',1,1);inv.addLoot(a,{id:'one',type:'matches',quantity:80});const before=structuredClone(a);
  expect(inv.splitLoot(a,'one')).toBeUndefined();expect(a).toEqual(before);
  a.width=2;const duplicate=createLootInventory(catalog,{createId:()=> 'one'});
  expect(duplicate.splitLoot(a,'one')).toBeUndefined();expect(a.items).toHaveLength(1);expect(a.items[0].quantity).toBe(80);
});
it('consumes only consumables, one unit at a time, deleting the stack after its last unit',()=>{
  const inv=fixture(),a=grid();inv.addLoot(a,{id:'food',type:'food',quantity:2});inv.addLoot(a,{id:'matches',type:'matches',quantity:40});
  expect(inv.useLoot(a,'matches')).toBeUndefined();expect(inv.useLoot(a,'food')).toEqual({id:'food',type:'food'});
  expect(inv.quantity(a.items[0])).toBe(1);expect(a.items[0].quantity).toBeUndefined();expect(inv.lootWeightGrams(a)).toBe(290);
  inv.useLoot(a,'food');expect(a.items.map(i=>i.id)).toEqual(['matches']);expect(inv.lootWeightGrams(a)).toBe(40);
});
it('validates stack capacities, split amounts and incoming quantities',()=>{
  for(const patch of [{maxStack:0},{maxStack:1.5},{splitSize:0},{splitSize:101}])expect(()=>createLootInventory({bad:{...catalog.matches,...patch}})).toThrow('Invalid loot definition');
  const inv=fixture();for(const count of [0,-1,1.5,101,NaN])expect(()=>inv.addLoot(grid(),{id:'bad',type:'matches',quantity:count})).toThrow('Invalid loot quantity');
});

interface Handle {key:string;pose:LootPose;visible:boolean}
it('drops split stacks with lazy handles and round-trips the exact quantity through world pickup',()=>{
  const inv=fixture(),character=grid();let ray:string|undefined,created=0;
  const adapter:LootWorldAdapter<Handle,string>={key:h=>h.key,pose:h=>h.pose,
    setPose(h,p,q){h.pose={position:p,rotation:q};},stash:h=>{h.visible=false;},hold:()=>{},
    release(h,p,q){h.visible=true;h.pose={position:p,rotation:q};},raycast:()=>ray,
    sweep:()=>({hasHit:false,fraction:1,hitNormal:{x:0,y:1,z:0}}),proximity:()=>({hasHit:false,distance:1})};
  const world=createLootWorld({inventory:inv,character,adapter,view:()=>({position:{x:0,y:1,z:0},forward:{x:0,y:0,z:1},yaw:0}),
    createItemHandle:item=>{created++;return {key:item.id,visible:false,pose:{position:{x:0,y:-100,z:0},rotation:{x:0,y:0,z:0,w:1}}};}});
  inv.addLoot(character,{id:'ammo',type:'ammo',quantity:90});const split=inv.splitLoot(character,'ammo')!;
  expect(world.dropFromInventory(split.id)).toBe(true);expect(created).toBe(1);expect(world.items.get(split.id)).toMatchObject({state:'world',quantity:30,visible:true});
  ray=split.id;expect(world.interact().type).toBe('picked-up');expect(character.items).toHaveLength(1);expect(character.items[0].quantity).toBe(90);
  expect(world.dropFromInventory('ammo')).toBe(true);expect(created).toBe(2);expect(world.items.get('ammo')?.quantity).toBe(90);
  ray='ammo';world.interact();inv.splitLoot(character,'ammo');expect(world.dropFromInventory('ammo')).toBe(true);
  expect(created).toBe(2);expect(world.items.get('ammo')?.quantity).toBe(60);world.dispose();
});
