import {formatLootWeight,type LootInventory} from './inventory';
import type {LootDefinition,LootGrid,LootItem} from './types';

export interface LootPanelOptions {
  inventory:LootInventory;character:LootGrid;parent:HTMLElement;
  onClose:(resume:boolean)=>void;onDrop:(id:string)=>boolean;
  /** Called after one unit has been consumed; the host can apply health/other effects. */
  onUse?:(event:{item:LootItem;grid:LootGrid})=>void;
  signal?:AbortSignal;title?:string;
}
export function createLootPanel({inventory,character,parent,onClose,onDrop,onUse,signal,title='Inventory'}:LootPanelOptions){
  const document=parent.ownerDocument;
  const {lootSize,lootWeightGrams,canPlace,canMerge,firstLootSpace,transferLoot,quickTransferLoot,quantity}=inventory;
  const lifetime=new AbortController();let itemEvents=new AbortController(),menuEvents=new AbortController();
  const modal=document.createElement('section');modal.id='loot-panel';modal.className='loot-inventory-panel';modal.hidden=true;
  modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Loot inventory');
  modal.innerHTML=`<div class="inventory-window"><header><div><small data-title></small><h1>Inventory</h1></div><button id="inventory-close" aria-label="Close inventory">Close · Tab</button></header>
    <div class="inventory-columns"><section id="container-column"><h2 id="container-name"></h2><p class="inventory-weight">Contents weight <strong id="container-weight" aria-live="polite"></strong></p><div id="container-grid" class="loot-grid"></div><button id="take-all">Take all</button></section>
    <section><h2>Character <small>${character.width} × ${character.height}</small></h2><p class="inventory-weight">Carried weight <strong id="character-weight" aria-live="polite"></strong></p><div id="character-grid" class="loot-grid"></div>
    <div class="inventory-actions"><button id="rotate-item">Rotate selected</button><button id="drop-item">Drop selected</button></div></section></div>
    <footer><span id="inventory-hint" role="status">Right-click items for actions. Drag matching stacks together to merge.</span></footer></div>`;
  modal.querySelector('[data-title]')!.textContent=title;
  const menu=document.createElement('div');menu.className='loot-context-menu';menu.id='loot-context-menu';menu.hidden=true;menu.setAttribute('role','menu');modal.append(menu);
  parent.append(modal);
  const el=(id:string)=>modal.querySelector<HTMLElement>(`#${id}`)!;
  const options={signal:lifetime.signal};let container:LootGrid|undefined,selection:{grid:LootGrid;id:string}|undefined;
  let drag:{grid:LootGrid;id:string;offsetX:number;offsetY:number}|undefined;
  const hint=(text:string)=>{el('inventory-hint').textContent=text;};
  function closeMenu(){menu.hidden=true;menuEvents.abort();}
  function clearPreview(){modal.querySelectorAll('.drop-preview').forEach(e=>e.remove());}
  function select(grid:LootGrid,id:string,button:HTMLButtonElement){
    selection={grid,id};modal.querySelectorAll('.loot-item.selected').forEach(e=>e.classList.remove('selected'));button.classList.add('selected');
    (el('rotate-item') as HTMLButtonElement).disabled=false;(el('drop-item') as HTMLButtonElement).disabled=grid!==character;
    const item=grid.items.find(i=>i.id===id)!;hint(`${inventory.definition(item.type).name} · ${quantity(item)} unit(s) · ${formatLootWeight(inventory.itemWeightGrams(item))}`);
  }
  function transfer(grid:LootGrid,id:string){
    if(!container)return;const target=grid===character?container:character;
    const ok=quickTransferLoot(grid,target,id);selection=undefined;render();
    hint(ok?'Transferred; matching stacks were filled first.':'Not enough space for the whole stack. Nothing moved.');
  }
  function drop(id:string){
    if(onDrop(id)){selection=undefined;render();hint('Item dropped into the world.');}
    else hint('No clear space in front of you to drop this item.');
  }
  function openMenu(event:MouseEvent,grid:LootGrid,id:string,button:HTMLButtonElement){
    event.preventDefault();event.stopPropagation();closeMenu();select(grid,id,button);
    const item=grid.items.find(i=>i.id===id);if(!item)return;
    const def=inventory.definition(item.type);menuEvents=new AbortController();menu.replaceChildren();
    menu.setAttribute('aria-label',`${def.name} actions`);
    const heading=document.createElement('strong');heading.textContent=`${def.name} ×${quantity(item)}`;menu.append(heading);
    function action(name:string,label:string,callback:()=>void){
      const entry=document.createElement('button');entry.type='button';entry.dataset.action=name;entry.setAttribute('role','menuitem');entry.textContent=label;
      entry.addEventListener('click',()=>{closeMenu();callback();},{signal:menuEvents.signal});menu.append(entry);
    }
    if(inventory.canSplit(item))action('split',`Split (${def.splitSize??1})`,()=>{
      const split=inventory.splitLoot(grid,id);selection=undefined;render();
      hint(split?`Split ${quantity(split)} ${def.name} into a new stack.`:'Make room in this grid before splitting.');
    });
    if(def.consumable)action('use','Use',()=>{
      const used=inventory.useLoot(grid,id);selection=undefined;render();
      if(used){hint(`${def.name} used (1 unit).`);onUse?.({item:used,grid});}
    });
    if(container)action('transfer',grid===character?'Transfer to container':'Transfer to inventory',()=>transfer(grid,id));
    if(grid===character)action('drop','Drop',()=>drop(id));
    if(!menu.querySelector('button')){const text=document.createElement('span');text.textContent='No actions available';menu.append(text);}
    menu.hidden=false;
    const rect=button.getBoundingClientRect(),x=event.clientX||rect.left,y=event.clientY||rect.bottom;
    const bounds=menu.getBoundingClientRect(),view=document.defaultView;
    menu.style.left=`${Math.max(8,Math.min(x,(view?.innerWidth??document.documentElement.clientWidth)-bounds.width-8))}px`;
    menu.style.top=`${Math.max(8,Math.min(y,(view?.innerHeight??document.documentElement.clientHeight)-bounds.height-8))}px`;
    menu.querySelector<HTMLButtonElement>('button')?.focus();
  }
  function renderGrid(grid:LootGrid,root:HTMLElement){
    root.style.setProperty('--columns',String(grid.width));root.style.setProperty('--rows',String(grid.height));
    root.setAttribute('aria-label',`${grid.name} inventory grid`);root.replaceChildren();
    for(const item of grid.items){
      const def=inventory.definition(item.type) as LootDefinition & {color?:string;shape?:string},size=lootSize(item.type,item.rotated),count=quantity(item),button=document.createElement('button');
      button.className='loot-item';button.draggable=true;button.dataset.itemId=item.id;button.dataset.quantity=String(count);
      button.style.cssText=`--item-color:${def.color??'#8ca08b'};left:calc(var(--cell)*${item.x});top:calc(var(--cell)*${item.y});width:calc(var(--cell)*${size.width});height:calc(var(--cell)*${size.height})`;
      button.title=`${def.name} · ${size.width} × ${size.height} · ${count} unit(s) · ${formatLootWeight(inventory.itemWeightGrams(item))}`;button.setAttribute('aria-label',button.title);button.setAttribute('aria-haspopup','menu');
      const symbol=document.createElement('span'),name=document.createElement('span'),sizeLabel=document.createElement('small');
      symbol.className='item-symbol '+(def.shape??'box');name.textContent=def.name;sizeLabel.textContent=`${size.width} × ${size.height}`;button.append(symbol,name,sizeLabel);
      if(inventory.stackLimit(item.type)>1){const badge=document.createElement('b');badge.className='loot-stack-count';badge.textContent=`×${count}`;button.append(badge);}
      button.classList.toggle('selected',selection?.grid===grid&&selection.id===item.id);
      const listener={signal:itemEvents.signal};
      button.addEventListener('click',()=>{closeMenu();select(grid,item.id,button);},listener);
      button.addEventListener('contextmenu',event=>openMenu(event,grid,item.id,button),listener);
      button.addEventListener('dblclick',()=>transfer(grid,item.id),listener);
      button.addEventListener('dragstart',event=>{
        closeMenu();const rect=root.getBoundingClientRect(),cell=rect.width/grid.width;
        drag={grid,id:item.id,offsetX:Math.max(0,Math.min(size.width-1,Math.floor((event.clientX-rect.left)/cell)-item.x)),offsetY:Math.max(0,Math.min(size.height-1,Math.floor((event.clientY-rect.top)/cell)-item.y))};
        selection={grid,id:item.id};event.dataTransfer!.effectAllowed='move';event.dataTransfer!.setData('text/plain',item.id);
      },listener);
      button.addEventListener('dragend',()=>{drag=undefined;clearPreview();},listener);root.append(button);
    }
  }
  function render(){
    closeMenu();itemEvents.abort();itemEvents=new AbortController();
    el('container-column').hidden=!container;
    if(container){el('container-name').textContent=`${container.name} · ${container.width} × ${container.height}`;el('container-weight').textContent=formatLootWeight(lootWeightGrams(container));renderGrid(container,el('container-grid'));}
    el('character-weight').textContent=formatLootWeight(lootWeightGrams(character));renderGrid(character,el('character-grid'));
    (el('rotate-item') as HTMLButtonElement).disabled=!selection;(el('drop-item') as HTMLButtonElement).disabled=selection?.grid!==character;
  }
  function dropPosition(event:DragEvent,grid:LootGrid,root:HTMLElement){
    const rect=root.getBoundingClientRect(),cell=rect.width/grid.width;
    return {x:Math.floor((event.clientX-rect.left)/cell)-(drag?.offsetX??0),y:Math.floor((event.clientY-rect.top)/cell)-(drag?.offsetY??0)};
  }
  for(const id of ['container-grid','character-grid']){
    const root=el(id),grid=()=>id==='character-grid'?character:container;
    root.addEventListener('dragover',event=>{
      if(!drag||!grid())return;event.preventDefault();clearPreview();const target=grid()!,item=drag.grid.items.find(i=>i.id===drag!.id);if(!item)return;
      const p=dropPosition(event,target,root),size=lootSize(item.type,item.rotated),preview=document.createElement('div');
      const valid=canMerge(drag.grid,target,item.id,p.x,p.y)||canPlace(target,item,p.x,p.y,item.rotated,drag.grid===target?item.id:undefined);
      preview.className=`drop-preview ${valid?'valid':'invalid'}`;preview.style.cssText=`left:calc(var(--cell)*${p.x});top:calc(var(--cell)*${p.y});width:calc(var(--cell)*${size.width});height:calc(var(--cell)*${size.height})`;root.append(preview);
      event.dataTransfer!.dropEffect=valid?'move':'none';
    },options);
    root.addEventListener('dragleave',event=>{if(!root.contains(event.relatedTarget as Node))clearPreview();},options);
    root.addEventListener('drop',event=>{
      event.preventDefault();clearPreview();if(!drag||!grid())return;
      const p=dropPosition(event,grid()!,root),ok=transferLoot(drag.grid,grid()!,drag.id,p.x,p.y);
      drag=undefined;selection=undefined;render();hint(ok?'Items moved or stacked. Any remainder stays at the source.':'That space is blocked or outside the grid.');
    },options);
  }
  document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target as Node))closeMenu();},options);
  modal.addEventListener('keydown',event=>{
    if(menu.hidden)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu();modal.querySelector<HTMLButtonElement>('.loot-item.selected')?.focus();}
    else if(event.key==='Tab'){event.stopPropagation();closeMenu();}
    else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
      event.preventDefault();event.stopPropagation();const buttons=Array.from(menu.querySelectorAll<HTMLButtonElement>('button'));
      const index=buttons.indexOf(document.activeElement as HTMLButtonElement),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();
    }
  },options);
  el('inventory-close').addEventListener('click',()=>onClose(true),options);
  el('take-all').addEventListener('click',()=>{
    if(!container)return;let count=0;for(const item of [...container.items])if(quickTransferLoot(container,character,item.id))count++;
    selection=undefined;render();hint(`${count} stacks transferred.${container.items.length?' Some items remain; make more room.':''}`);
  },options);
  el('rotate-item').addEventListener('click',()=>{
    if(!selection)return;const {grid,id}=selection,item=grid.items.find(i=>i.id===id);if(!item)return;
    const rotated=!item.rotated,p=canPlace(grid,item,item.x,item.y,rotated,id)?{x:item.x,y:item.y}:firstLootSpace(grid,item,rotated,id);
    if(p){transferLoot(grid,grid,id,p.x,p.y,rotated);render();hint('Item rotated.');}else hint('Not enough space to rotate this item.');
  },options);
  el('drop-item').addEventListener('click',()=>{
    if(selection?.grid!==character)return;
    drop(selection.id);
  },options);
  function dispose(){lifetime.abort();itemEvents.abort();menuEvents.abort();modal.remove();signal?.removeEventListener('abort',dispose);}
  signal?.addEventListener('abort',dispose,{once:true});if(signal?.aborted)dispose();
  return {
    get opened(){return !modal.hidden;},
    open(source?:LootGrid){container=source;selection=undefined;drag=undefined;render();modal.hidden=false;
      hint('Right-click for Split / Use / Transfer. Drag matching stacks together to merge.');el('inventory-close').focus();},
    close(){closeMenu();modal.hidden=true;container=undefined;selection=undefined;drag=undefined;clearPreview();},
    dispose,
  };
}
