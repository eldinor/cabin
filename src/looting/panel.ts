import {formatLootWeight,type LootInventory} from './inventory';
import type {LootDefinition,LootGrid} from './types';

export interface LootPanelOptions {
  inventory:LootInventory;character:LootGrid;parent:HTMLElement;
  onClose:(resume:boolean)=>void;onDrop:(id:string)=>boolean;signal?:AbortSignal;title?:string;
}
export function createLootPanel({inventory,character,parent,onClose,onDrop,signal,title='Inventory'}:LootPanelOptions){
  const document=parent.ownerDocument;
  const {lootSize,lootWeightGrams,canPlace,firstLootSpace,transferLoot,quickTransferLoot}=inventory;
  const lifetime=new AbortController();
  let itemEvents=new AbortController();
  const dispose=()=>{lifetime.abort();itemEvents.abort();modal.remove();signal?.removeEventListener('abort',dispose);};
  const modal=document.createElement('section');modal.id='loot-panel';modal.className='loot-inventory-panel';modal.hidden=true;modal.setAttribute('role','dialog');
  modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Loot inventory');
  modal.innerHTML=`<div class="inventory-window"><header><div><small data-title></small><h1>Inventory</h1></div><button id="inventory-close" aria-label="Close inventory">Close · Tab</button></header>
    <div class="inventory-columns"><section id="container-column"><h2 id="container-name"></h2><p class="inventory-weight">Contents weight <strong id="container-weight" aria-live="polite"></strong></p><div id="container-grid" class="loot-grid"></div><button id="take-all">Take all</button></section>
    <section><h2>Character <small>${character.width} × ${character.height}</small></h2><p class="inventory-weight">Carried weight <strong id="character-weight" aria-live="polite"></strong></p><div id="character-grid" class="loot-grid"></div>
    <div class="inventory-actions"><button id="rotate-item">Rotate selected</button><button id="drop-item">Drop selected</button></div></section></div>
    <footer><span id="inventory-hint" role="status">Drag items between grids. Double-click to transfer quickly.</span></footer></div>`;
  modal.querySelector('[data-title]')!.textContent=title;
  parent.append(modal);
  signal?.addEventListener('abort',dispose,{once:true});
  const el=(id:string)=>modal.querySelector<HTMLElement>(`#${id}`)!;
  const options={signal:lifetime.signal};let container:LootGrid|undefined,selection:{grid:LootGrid;id:string}|undefined;
  let drag:{grid:LootGrid;id:string;offsetX:number;offsetY:number}|undefined;
  const hint=(text:string)=>{el('inventory-hint').textContent=text;};
  function clearPreview(){modal.querySelectorAll('.drop-preview').forEach(e=>e.remove());}
  function renderGrid(grid:LootGrid,root:HTMLElement){
    root.style.setProperty('--columns',String(grid.width));root.style.setProperty('--rows',String(grid.height));
    root.setAttribute('aria-label',`${grid.name} inventory grid`);root.replaceChildren();
    for(const item of grid.items){
      const def=inventory.definition(item.type) as LootDefinition & {color?:string;shape?:string},size=lootSize(item.type,item.rotated),button=document.createElement('button');
      button.className='loot-item';button.draggable=true;button.dataset.itemId=item.id;
      button.style.cssText=`--item-color:${def.color??'#8ca08b'};left:calc(var(--cell)*${item.x});top:calc(var(--cell)*${item.y});width:calc(var(--cell)*${size.width});height:calc(var(--cell)*${size.height})`;
      button.title=`${def.name} · ${size.width} × ${size.height} · ${formatLootWeight(def.weightGrams)}`;button.setAttribute('aria-label',button.title);
      const symbol=document.createElement('span'),name=document.createElement('span'),sizeLabel=document.createElement('small');
      symbol.className='item-symbol '+(def.shape??'box');name.textContent=def.name;sizeLabel.textContent=`${size.width} × ${size.height}`;button.append(symbol,name,sizeLabel);
      button.classList.toggle('selected',selection?.grid===grid&&selection.id===item.id);
      button.addEventListener('click',()=>{
        selection={grid,id:item.id};modal.querySelectorAll('.loot-item.selected').forEach(e=>e.classList.remove('selected'));button.classList.add('selected');
        (el('rotate-item') as HTMLButtonElement).disabled=false;(el('drop-item') as HTMLButtonElement).disabled=grid!==character;
        hint(`${def.name} · ${formatLootWeight(def.weightGrams)} · ${size.width} × ${size.height}`);
      },{signal:itemEvents.signal});
      button.addEventListener('dblclick',()=>{if(!container)return;const target=grid===character?container:character;
        const ok=quickTransferLoot(grid,target,item.id);selection=undefined;render();hint(ok?`${def.name} transferred.`:'No space in the destination grid.');},{signal:itemEvents.signal});
      button.addEventListener('dragstart',event=>{
        const rect=root.getBoundingClientRect(),cell=rect.width/grid.width;
        drag={grid,id:item.id,offsetX:Math.max(0,Math.min(size.width-1,Math.floor((event.clientX-rect.left)/cell)-item.x)),offsetY:Math.max(0,Math.min(size.height-1,Math.floor((event.clientY-rect.top)/cell)-item.y))};
        selection={grid,id:item.id};event.dataTransfer!.effectAllowed='move';event.dataTransfer!.setData('text/plain',item.id);
      },{signal:itemEvents.signal});
      button.addEventListener('dragend',()=>{drag=undefined;clearPreview();},{signal:itemEvents.signal});root.append(button);
    }
  }
  function render(){
    itemEvents.abort();itemEvents=new AbortController();
    el('container-column').hidden=!container;
    if(container){el('container-name').textContent=`${container.name} · ${container.width} × ${container.height}`;el('container-weight').textContent=formatLootWeight(lootWeightGrams(container));renderGrid(container,el('container-grid'));}
    el('character-weight').textContent=formatLootWeight(lootWeightGrams(character));
    renderGrid(character,el('character-grid'));
    (el('rotate-item') as HTMLButtonElement).disabled=!selection;
    (el('drop-item') as HTMLButtonElement).disabled=selection?.grid!==character;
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
      const valid=canPlace(target,item,p.x,p.y,item.rotated,drag.grid===target?item.id:undefined);
      preview.className=`drop-preview ${valid?'valid':'invalid'}`;preview.style.cssText=`left:calc(var(--cell)*${p.x});top:calc(var(--cell)*${p.y});width:calc(var(--cell)*${size.width});height:calc(var(--cell)*${size.height})`;root.append(preview);
      event.dataTransfer!.dropEffect=valid?'move':'none';
    },options);
    root.addEventListener('dragleave',event=>{if(!root.contains(event.relatedTarget as Node))clearPreview();},options);
    root.addEventListener('drop',event=>{
      event.preventDefault();clearPreview();if(!drag||!grid())return;
      const p=dropPosition(event,grid()!,root),ok=transferLoot(drag.grid,grid()!,drag.id,p.x,p.y);
      drag=undefined;selection=undefined;render();hint(ok?'Item moved.':'That space is blocked or outside the grid.');
    },options);
  }
  el('inventory-close').addEventListener('click',()=>onClose(true),options);
  el('take-all').addEventListener('click',()=>{
    if(!container)return;let count=0;for(const item of [...container.items])if(quickTransferLoot(container,character,item.id))count++;
    selection=undefined;render();hint(`${count} items transferred.${container.items.length?' Some items remain; make more room.':''}`);
  },options);
  el('rotate-item').addEventListener('click',()=>{
    if(!selection)return;const {grid,id}=selection,item=grid.items.find(i=>i.id===id);if(!item)return;
    const rotated=!item.rotated,p=canPlace(grid,item,item.x,item.y,rotated,id)?{x:item.x,y:item.y}:firstLootSpace(grid,item,rotated,id);
    if(p){transferLoot(grid,grid,id,p.x,p.y,rotated);render();hint('Item rotated.');}else hint('Not enough space to rotate this item.');
  },options);
  el('drop-item').addEventListener('click',()=>{
    if(selection?.grid!==character)return;
    if(onDrop(selection.id)){selection=undefined;render();hint('Item dropped into the world.');}else hint('No clear space in front of you to drop this item.');
  },options);
  if(signal?.aborted)dispose();
  return {
    get opened(){return !modal.hidden;},
    open(source?:LootGrid){container=source;selection=undefined;drag=undefined;render();modal.hidden=false;
      hint('Drag to arrange items. Double-click to transfer. Select an item to rotate it.');el('inventory-close').focus();},
    close(){modal.hidden=true;container=undefined;selection=undefined;drag=undefined;clearPreview();},
    dispose,
  };
}
