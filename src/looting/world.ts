import type {LootGrid,LootItem,LootVector as Vec3,LootRotation as Quat} from './types';
import type {LootInventory} from './inventory';
import {lootCameraRotation,lootFacingRotation,multiplyLootRotation,lootRelativeRotation,interpolateLootRotation} from './orientation';

export type LootState='world'|'inventory'|'held';
export type WorldLoot<H> = H & LootItem & {state:LootState};
export type LootContainer<H> = H & {grid:LootGrid};
export interface LootPose {position:Vec3;rotation:Quat}
export interface LootView {position:Vec3;forward:Vec3;yaw:number}
export interface LootSweep {hasHit:boolean;fraction:number;hitNormal:Vec3}
/** The host owns meshes/bodies. Only optional adapter-created resources are disposed. */
export interface LootWorldAdapter<H,K> {
  key(handle:H):K;
  pose(handle:H):LootPose;
  setPose(handle:H,position:Vec3,rotation:Quat):void;
  stash(handle:H):void;
  hold(handle:H):void;
  release(handle:H,position:Vec3,rotation:Quat):void;
  raycast(start:Vec3,end:Vec3):K|undefined;
  sweep(handle:H,rotation:Quat,start:Vec3,end:Vec3):LootSweep;
  proximity(handle:H,rotation:Quat,position:Vec3,maxDistance:number):{hasHit:boolean;distance:number};
  dispose?(handle:H):void;
}
export interface LootSettings {
  reach:number;contactGrace:number;holdMin:number;holdMax:number;holdDistance:number;
  inventoryDropDistance:number;inventoryDropClearance:number;
  /** Seconds to ease pickup and manual held-item turns. Zero disables animation. */
  grabTurnDuration:number;
}
export const DEFAULT_LOOT_SETTINGS:Readonly<LootSettings>={reach:3.5,contactGrace:1,holdMin:.7,holdMax:3,holdDistance:1.3,inventoryDropDistance:1.2,inventoryDropClearance:.65,grabTurnDuration:.3};
export type LootEvent<H>={type:'grabbed'|'dropped'|'picked-up'|'inventory-dropped';item:WorldLoot<H>;onContact?:boolean};
const identity=():Quat=>({x:0,y:0,z:0,w:1});

/** Reusable looting session: no renderer, input bindings, UI or character-controller dependency. */
export function createLootWorld<H extends object,K>(options:{
  inventory:LootInventory;character:LootGrid;adapter:LootWorldAdapter<H,K>;
  view:()=>LootView;settings?:Partial<LootSettings>;onEvent?:(event:LootEvent<H>)=>void;
  /** Lazily creates a host-owned handle for split stacks when first dropped. */
  createItemHandle?:(item:LootItem)=>H;
}){
  const {inventory,character,adapter,view}=options,settings={...DEFAULT_LOOT_SETTINGS,...options.settings};
  if(![settings.reach,settings.holdMin,settings.holdMax,settings.holdDistance,settings.inventoryDropDistance,settings.inventoryDropClearance].every(v=>Number.isFinite(v)&&v>0)||
    !Number.isFinite(settings.contactGrace)||settings.contactGrace<0||!Number.isFinite(settings.grabTurnDuration)||settings.grabTurnDuration<0||settings.holdMax<settings.holdMin)throw Error('Invalid looting settings');
  const items=new Map<string,WorldLoot<H>>(),containers:LootContainer<H>[]=[],targets=new Map<K,WorldLoot<H>|LootContainer<H>>();
  let held:WorldLoot<H>|undefined,heldRotation=identity(),relativeRotation=identity(),pickupRelativeRotation=identity();
  let heldAge=0,turnAge=0,clearedContact=false,contactFlash=0,disposed=false;
  let heldDistance=clamp(settings.holdDistance);
  function clamp(value:number){return Math.max(settings.holdMin,Math.min(settings.holdMax,value));}
  function alive(){if(disposed)throw Error('Looting session is disposed');}
  function emit(type:LootEvent<H>['type'],item:WorldLoot<H>,onContact?:boolean){options.onEvent?.({type,item,onContact});}
  function aim(){
    alive();const {position:p,forward:f}=view(),key=adapter.raycast(p,{x:p.x+f.x*settings.reach,y:p.y+f.y*settings.reach,z:p.z+f.z*settings.reach});
    const target=key===undefined?undefined:targets.get(key);
    return target&&('grid' in target||target.state==='world')?target:undefined;
  }
  function release(item:WorldLoot<H>,position:Vec3,rotation:Quat){adapter.release(item,position,rotation);item.state='world';}
  function heldPosition(item:WorldLoot<H>,distance:number,rotation:Quat=heldRotation){
    const {position:origin,forward:f}=view(),end={x:origin.x+f.x*distance,y:origin.y+f.y*distance,z:origin.z+f.z*distance};
    const cast=adapter.sweep(item,rotation,origin,end);
    const fraction=cast.hasHit?Math.max(0,cast.fraction-.03/distance):1;
    return {position:{x:origin.x+(end.x-origin.x)*fraction,y:origin.y+(end.y-origin.y)*fraction,z:origin.z+(end.z-origin.z)*fraction},
      distance:distance*fraction,blocked:cast.hasHit&&cast.fraction<.995};
  }
  function dropHeld(onContact=false){
    alive();if(!held)return;const item=held,pose=adapter.pose(item);held=undefined;contactFlash=onContact?.75:0;
    release(item,pose.position,pose.rotation);emit('dropped',item,onContact);return item;
  }
  function interact(){
    alive();if(held)return {type:'holding' as const};const target=aim();if(!target)return {type:'none' as const};
    if('grid' in target)return {type:'container' as const,container:target};
    if(!inventory.addLoot(character,target))return {type:'full' as const};
    adapter.stash(target);target.state='inventory';emit('picked-up',target);return {type:'picked-up' as const,item:target};
  }
  function grab(){
    alive();if(held){dropHeld();return;}
    const target=aim();if(!target||'grid' in target)return;
    held=target;held.state='held';const pose=adapter.pose(held);heldRotation={...pose.rotation};
    clearedContact=false;heldAge=0;turnAge=0;contactFlash=0;
    relativeRotation=lootFacingRotation(inventory.definition(held.type).orientation);
    pickupRelativeRotation=lootRelativeRotation(lootCameraRotation(view().yaw),heldRotation);
    const p=view().position;heldDistance=clamp(Math.hypot(pose.position.x-p.x,pose.position.y-p.y,pose.position.z-p.z));
    adapter.hold(held);emit('grabbed',held);return held;
  }
  /** Add a local-axis turn; restarting a turn never resets contact grace. */
  function rotateHeld(axis:'x'|'z',angle:number){
    alive();if(!held||!Number.isFinite(angle))return false;
    pickupRelativeRotation=lootRelativeRotation(lootCameraRotation(view().yaw),adapter.pose(held).rotation);
    relativeRotation=multiplyLootRotation(relativeRotation,{x:axis==='x'?Math.sin(angle/2):0,y:0,z:axis==='z'?Math.sin(angle/2):0,w:Math.cos(angle/2)});
    turnAge=0;return true;
  }
  function rotateHeldX(angle=Math.PI/2){return rotateHeld('x',angle);}
  function rotateHeldZ(angle=Math.PI/2){return rotateHeld('z',angle);}
  function registerItem(item:LootItem,handle:H,state:'world'|'inventory'='world'){
    alive();inventory.quantity(item);
    if(items.has(item.id)||targets.has(adapter.key(handle)))throw Error(`Duplicate loot registration: ${item.id}`);
    const entry=Object.assign(handle,{...item,state}) as WorldLoot<H>;items.set(item.id,entry);targets.set(adapter.key(handle),entry);
    if(state==='inventory')adapter.stash(entry);return entry;
  }
  function dropFromInventory(id:string){
    alive();const entry=character.items.find(i=>i.id===id);if(!entry)return false;
    inventory.quantity(entry);
    let item=items.get(id);
    if(!item&&options.createItemHandle)item=registerItem(entry,options.createItemHandle(entry),'inventory');
    if(!item||item.state!=='inventory')return false;
    if(entry.quantity===undefined)delete item.quantity;else item.quantity=entry.quantity;
    const rotation=multiplyLootRotation(lootCameraRotation(view().yaw),lootFacingRotation(inventory.definition(item.type).orientation));
    const spot=heldPosition(item,settings.inventoryDropDistance,rotation);if(spot.distance<settings.inventoryDropClearance)return false;
    release(item,spot.position,rotation);character.items.splice(character.items.indexOf(entry),1);emit('inventory-dropped',item);return true;
  }
  function update(dt:number,enabled=true){
    alive();dt=Math.max(0,Math.min(.1,Number.isFinite(dt)?dt:0));contactFlash=Math.max(0,contactFlash-dt);let nearSurface=false;
    if(held){
      const item=held;heldAge+=dt;turnAge+=dt;const canAutoDrop=heldAge>=settings.contactGrace;
      const progress=settings.grabTurnDuration===0?1:Math.min(1,turnAge/settings.grabTurnDuration);
      const ease=progress*progress*(3-2*progress);
      const facing=progress===1?relativeRotation:interpolateLootRotation(pickupRelativeRotation,relativeRotation,ease);
      heldRotation=multiplyLootRotation(lootCameraRotation(view().yaw),facing);
      const spot=heldPosition(item,heldDistance);
      if(spot.distance>.4){
        const start=adapter.pose(item).position,path=adapter.sweep(item,heldRotation,start,spot.position);
        const dx=spot.position.x-start.x,dy=spot.position.y-start.y,dz=spot.position.z-start.z,length=Math.hypot(dx,dy,dz);
        const t=path.hasHit?Math.max(0,path.fraction-.02/Math.max(.001,length)):1;
        const position={x:start.x+dx*t,y:start.y+dy*t,z:start.z+dz*t};
        // Translation sweeps cannot detect rotation into a nearby surface.
        const overlap=adapter.proximity(item,heldRotation,position,.15);
        const touching=overlap.hasHit&&overlap.distance<=.008,penetrating=overlap.hasHit&&overlap.distance<-.001;
        nearSurface=spot.blocked||overlap.hasHit;
        const approaching=path.hasHit&&dx*path.hitNormal.x+dy*path.hitNormal.y+dz*path.hitNormal.z<-.00001;
        if(!penetrating)adapter.setPose(item,position,heldRotation);
        if(canAutoDrop&&(penetrating||approaching||spot.blocked&&clearedContact||touching&&clearedContact))dropHeld(true);
        else if(!touching)clearedContact=true;
      }else if(spot.blocked){nearSurface=true;if(canAutoDrop)dropHeld(true);}
    }
    const target=enabled&&!held?aim():undefined,grace=!!held&&heldAge<settings.contactGrace;
    const state=!enabled?'none':held?(grace?'grace':nearSurface?'near':'held'):contactFlash>0?'dropped':target?'target':'none';
    return {state,target,held,grace,nearSurface,graceRemaining:Math.max(0,settings.contactGrace-heldAge),heldDistance} as const;
  }
  return {
    items:items as ReadonlyMap<string,WorldLoot<H>>,containers:containers as readonly LootContainer<H>[],settings:settings as Readonly<LootSettings>,
    get held(){return held;},get heldDistance(){return heldDistance;},
    adjustHeldDistance(delta:number){alive();if(Number.isFinite(delta))heldDistance=clamp(heldDistance+delta);},
    registerItem,
    registerContainer(grid:LootGrid,handle:H){
      alive();if(containers.some(c=>c.grid.id===grid.id)||targets.has(adapter.key(handle)))throw Error(`Duplicate container registration: ${grid.id}`);
      const entry=Object.assign(handle,{grid}) as LootContainer<H>;containers.push(entry);targets.set(adapter.key(handle),entry);return entry;
    },
    aim,interact,grab,rotateHeldX,rotateHeldZ,dropHeld,dropFromInventory,update,
    /** Host policy, e.g. recovery after falling beyond a test scene's bounds. */
    moveWorldItem(id:string,position:Vec3,rotation:Quat=identity()){
      alive();const item=items.get(id);if(!item||item.state!=='world')return false;release(item,position,rotation);return true;
    },
    dispose(){if(disposed)return;dropHeld();for(const item of items.values())adapter.dispose?.(item);items.clear();containers.length=0;targets.clear();disposed=true;},
  };
}
