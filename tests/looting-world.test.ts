import {expect,it,vi} from 'vitest';
// Import the public core in Node: no DOM, Babylon, Havok or LiteCC is loaded.
import {createLootInventory,createLootWorld,lootCameraRotation,lootRelativeRotation,multiplyLootRotation,type LootGrid,type LootPose,type LootWorldAdapter,type LootOrientation,type LootSettings} from '../src/looting';

const catalog={medicine:{name:'Medicine',width:1,height:2,weightGrams:75}};
const grid=(id='character',width=3,height=3):LootGrid=>({id,name:id,width,height,items:[]});
interface Handle {key:string;pose:LootPose;visible:boolean;motion:string}
const handle=(key:string):Handle=>({key,pose:{position:{x:0,y:1,z:2},rotation:lootCameraRotation(.3)},visible:true,motion:'dynamic'});
function fixture(orientation?:LootOrientation,settings:Partial<LootSettings>={}){
  const character=grid(),inventory=createLootInventory({medicine:{...catalog.medicine,orientation}}),onEvent=vi.fn();
  let ray:string|undefined='medicine',blocked=false,penetrating=false,yaw=0;
  const adapter:LootWorldAdapter<Handle,string>={
    key:h=>h.key,pose:h=>structuredClone(h.pose),
    setPose(h,p,q){h.pose={position:{...p},rotation:{...q}};},
    stash(h){h.visible=false;h.motion='static';},hold(h){h.motion='held';},
    release(h,p,q){h.visible=true;h.motion='dynamic';h.pose={position:{...p},rotation:{...q}};},
    raycast:()=>ray,
    sweep:()=>({hasHit:blocked,fraction:blocked?.2:1,hitNormal:{x:0,y:0,z:-1}}),
    proximity:()=>({hasHit:penetrating,distance:penetrating?-.01:1}),dispose:vi.fn(),
  };
  const world=createLootWorld({inventory,character,adapter,onEvent,settings,view:()=>({position:{x:0,y:1,z:0},forward:{x:Math.sin(yaw),y:0,z:Math.cos(yaw)},yaw})});
  const item=world.registerItem({id:'medicine',type:'medicine'},handle('medicine'));
  return {world,item,character,inventory,adapter,onEvent,aim:(key?:string)=>{ray=key;},block:(v:boolean)=>{blocked=v;},penetrate:()=>{penetrating=true;},turn:(v:number)=>{yaw=v;}};
}
it('uses a custom catalog and keeps saved inventory free of engine handles',()=>{
  const f=fixture();expect(f.world.interact().type).toBe('picked-up');
  expect(f.character.items).toEqual([{id:'medicine',type:'medicine',x:0,y:0,rotated:false}]);
  expect(f.inventory.lootWeightGrams(f.character)).toBe(75);expect(f.item.state).toBe('inventory');expect(f.item.visible).toBe(false);
  expect(f.world.dropFromInventory('medicine')).toBe(true);expect(f.character.items).toHaveLength(0);
  expect(f.item.state).toBe('world');expect(f.item.visible).toBe(true);expect(f.item.motion).toBe('dynamic');
});
it('rejects full-grid pickup and blocked inventory drops without losing ownership',()=>{
  const f=fixture();f.character.width=1;f.character.height=1;
  expect(f.world.interact().type).toBe('full');expect(f.item.state).toBe('world');
  f.character.height=2;f.world.interact();f.block(true);
  expect(f.world.dropFromInventory('medicine')).toBe(false);expect(f.character.items).toHaveLength(1);expect(f.item.state).toBe('inventory');
});
it('keeps container transfers independent of UI and restores the same world handle',()=>{
  const f=fixture(),container=grid('locker');
  const stored=f.world.registerItem({id:'stored',type:'medicine'},handle('stored'),'inventory');
  f.inventory.addLoot(container,stored);f.world.registerContainer(container,handle('locker'));f.aim('locker');
  expect(f.world.interact()).toMatchObject({type:'container',container:{grid:container}});
  expect(f.inventory.quickTransferLoot(container,f.character,'stored')).toBe(true);
  expect(f.world.dropFromInventory('stored')).toBe(true);expect(f.world.items.get('stored')).toBe(stored);
  expect(container.items).toHaveLength(0);expect(stored.visible).toBe(true);
});
it('preserves yaw-relative orientation and configurable holding distance',()=>{
  const f=fixture();f.world.grab();for(let i=0;i<3;i++)f.world.update(.1);const first={...f.item.pose.rotation};
  f.turn(.8);f.world.update(.1);
  const relative=lootRelativeRotation(lootCameraRotation(.8),f.item.pose.rotation);
  expect(relative.y).toBeCloseTo(first.y,6);expect(relative.w).toBeCloseTo(first.w,6);
  expect(f.item.pose.rotation.x).toBe(0);expect(f.item.pose.rotation.z).toBe(0);
  f.world.adjustHeldDistance(-100);expect(f.world.heldDistance).toBe(.7);
  f.world.adjustHeldDistance(100);expect(f.world.heldDistance).toBe(3);
  expect(f.world.interact().type).toBe('holding');f.world.grab();expect(f.world.held).toBeUndefined();expect(f.item.motion).toBe('dynamic');
});
it('retains pickup grace but drops on penetration after it expires',()=>{
  const f=fixture();f.world.grab();f.penetrate();
  expect(f.world.update(.1).state).toBe('grace');expect(f.world.held).toBe(f.item);
  for(let i=0;i<11;i++)f.world.update(.1);
  expect(f.world.held).toBeUndefined();expect(f.item.state).toBe('world');
  expect(f.onEvent).toHaveBeenLastCalledWith({type:'dropped',item:f.item,onContact:true});
});
it('supports independent sessions and idempotent cleanup without destroying host assets',()=>{
  const a=fixture(),b=fixture();a.world.grab();
  expect(b.world.held).toBeUndefined();expect(b.item.state).toBe('world');
  expect(()=>a.world.registerItem({id:'medicine',type:'medicine'},handle('other'))).toThrow('Duplicate');
  a.world.dispose();a.world.dispose();expect(a.adapter.dispose).toHaveBeenCalledTimes(1);
  expect(a.item.visible).toBe(true);expect(a.item.motion).toBe('dynamic');expect(a.world.items.size).toBe(0);
  expect(()=>a.world.grab()).toThrow('disposed');expect(b.world.interact().type).toBe('picked-up');
});
it('validates foreign catalog entries and does not accept prototype properties as item types',()=>{
  const inventory=createLootInventory(catalog);
  expect(()=>inventory.definition('toString')).toThrow('Unknown loot type');
  expect(()=>createLootInventory({bad:{name:'bad',width:0,height:1,weightGrams:1}})).toThrow('Invalid loot definition');
});
it('faces each authored front toward the viewer while held and when dropped from inventory',()=>{
  for(const front of [{x:0,y:0,z:1},{x:0,y:0,z:-1},{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:1,y:0,z:1}]){
    const f=fixture({front});f.turn(.4);f.world.grab();
    const facing=(yaw:number)=>{
      const q=f.item.pose.rotation,angle=2*Math.atan2(q.y,q.w),length=Math.hypot(front.x,front.z);
      expect((Math.cos(angle)*front.x+Math.sin(angle)*front.z)/length).toBeCloseTo(-Math.sin(yaw),6);
      expect((-Math.sin(angle)*front.x+Math.cos(angle)*front.z)/length).toBeCloseTo(-Math.cos(yaw),6);
      expect(q.x).toBe(0);expect(q.z).toBe(0);
    };
    for(let i=0;i<3;i++)f.world.update(.1);facing(.4);f.turn(-2.1);f.world.update(.1);facing(-2.1);
    f.world.dropHeld();f.world.interact();expect(f.world.dropFromInventory('medicine')).toBe(true);facing(-2.1);
  }
});
it('rejects vertical, zero and nonfinite authored fronts',()=>{
  for(const front of [{x:0,y:0,z:0},{x:0,y:1,z:0},{x:NaN,y:0,z:1}]){
    expect(()=>fixture({front})).toThrow('Invalid loot front direction');
  }
});

it('animates the pickup rotation over time and releases the displayed pose when interrupted',()=>{
  const f=fixture(),start={...f.item.pose.rotation};f.world.grab();f.world.update(0);
  expect(f.item.pose.rotation.y).toBeCloseTo(start.y,8);
  f.world.update(.1);const intermediate={...f.item.pose.rotation};
  expect(intermediate.y).toBeGreaterThan(start.y);expect(intermediate.y).toBeLessThan(1);
  f.world.dropHeld();expect(f.item.pose.rotation).toEqual(intermediate);
  f.world.grab();for(let i=0;i<3;i++)f.world.update(.1);
  expect(f.item.pose.rotation.y).toBeCloseTo(1,8);expect(f.item.pose.rotation.w).toBeCloseTo(0,8);
});
it('keeps the pickup turn relative to camera yaw and independent of frame rate',()=>{
  const slow=fixture(),fast=fixture();slow.world.grab();fast.world.grab();
  slow.turn(.8);fast.turn(.8);
  for(let i=0;i<3;i++)slow.world.update(1/30);
  for(let i=0;i<12;i++)fast.world.update(1/120);
  for(const key of ['x','y','z','w'] as const)expect(slow.item.pose.rotation[key]).toBeCloseTo(fast.item.pose.rotation[key],8);
  for(let i=0;i<7;i++)slow.world.update(1/30);
  const relative=lootRelativeRotation(lootCameraRotation(.8),slow.item.pose.rotation);
  expect(relative.y).toBeCloseTo(1,8);expect(relative.w).toBeCloseTo(0,8);
});
it('keeps collision protection active throughout the turn and supports disabling the animation',()=>{
  const f=fixture(),start=structuredClone(f.item.pose);f.world.grab();f.penetrate();f.world.update(.1);
  expect(f.item.pose).toEqual(start);expect(f.world.held).toBe(f.item);
  const instant=fixture(undefined,{grabTurnDuration:0});instant.world.grab();instant.world.update(0);
  expect(instant.item.pose.rotation.y).toBeCloseTo(1,8);
  expect(()=>fixture(undefined,{grabTurnDuration:-1})).toThrow('Invalid looting settings');
});
it('adds animated 90-degree local-X turns and returns to the original pose after four presses',()=>{
  const f=fixture();expect(f.world.rotateHeldX()).toBe(false);
  f.world.grab();for(let i=0;i<3;i++)f.world.update(.1);
  const base={...f.item.pose.rotation},quarter={x:Math.SQRT1_2,y:0,z:0,w:Math.SQRT1_2};
  let expected=base;
  for(let turn=0;turn<4;turn++){
    const before={...f.item.pose.rotation};expect(f.world.rotateHeldX()).toBe(true);
    f.world.update(0);for(const k of ['x','y','z','w'] as const)expect(f.item.pose.rotation[k]).toBeCloseTo(before[k],8);
    expected=multiplyLootRotation(expected,quarter);
    f.world.update(.1);expect(Math.abs(f.item.pose.rotation.x*expected.x+f.item.pose.rotation.y*expected.y+f.item.pose.rotation.z*expected.z+f.item.pose.rotation.w*expected.w)).toBeLessThan(.999);
    for(let i=0;i<3;i++)f.world.update(.1);
    const q=f.item.pose.rotation;
    expect(Math.abs(q.x*expected.x+q.y*expected.y+q.z*expected.z+q.w*expected.w)).toBeCloseTo(1,8);
  }
  expect(Math.abs(f.item.pose.rotation.y*base.y+f.item.pose.rotation.w*base.w)).toBeCloseTo(1,8);
});
it('accumulates rapid X presses, follows camera yaw and retains the displayed rotation on drop',()=>{
  const f=fixture();f.world.grab();for(let i=0;i<3;i++)f.world.update(.1);
  f.world.rotateHeldX();f.world.update(.1);const before={...f.item.pose.rotation};
  f.world.rotateHeldX();f.world.update(0);
  for(const k of ['x','y','z','w'] as const)expect(f.item.pose.rotation[k]).toBeCloseTo(before[k],8);
  f.turn(.8);for(let i=0;i<3;i++)f.world.update(.1);
  const relative=lootRelativeRotation(lootCameraRotation(.8),f.item.pose.rotation);
  expect(Math.abs(relative.z)).toBeCloseTo(1,8);
  const pose=structuredClone(f.item.pose);f.world.dropHeld();expect(f.item.pose).toEqual(pose);
  expect(f.world.rotateHeldX()).toBe(false);
});
it('animates local Z turns and composes mixed X/Z turns in press order',()=>{
  const f=fixture();expect(f.world.rotateHeldZ()).toBe(false);
  f.world.grab();for(let i=0;i<3;i++)f.world.update(.1);
  let expected={...f.item.pose.rotation};
  for(const axis of ['z','x','z'] as const){
    const before={...f.item.pose.rotation};
    expect(axis==='x'?f.world.rotateHeldX():f.world.rotateHeldZ()).toBe(true);
    f.world.update(0);for(const k of ['x','y','z','w'] as const)expect(f.item.pose.rotation[k]).toBeCloseTo(before[k],8);
    expected=multiplyLootRotation(expected,{x:axis==='x'?Math.SQRT1_2:0,y:0,z:axis==='z'?Math.SQRT1_2:0,w:Math.SQRT1_2});
    for(let i=0;i<3;i++)f.world.update(.1);
    const q=f.item.pose.rotation;expect(Math.abs(q.x*expected.x+q.y*expected.y+q.z*expected.z+q.w*expected.w)).toBeCloseTo(1,8);
  }
  f.world.dropHeld();expect(f.world.rotateHeldZ()).toBe(false);
});
it('manual turns do not restart pickup grace or bypass contact dropping',()=>{
  const f=fixture();f.world.grab();for(let i=0;i<12;i++)f.world.update(.1);
  f.world.rotateHeldX();f.penetrate();expect(f.world.update(.01).state).toBe('dropped');
  expect(f.world.held).toBeUndefined();expect(f.item.state).toBe('world');
});
