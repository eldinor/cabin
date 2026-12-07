// Legacy lab signature; new consumers supply their own catalog and DOM parent.
import {createLootPanel as createPanel} from './looting/panel';
import {labInventory,type LootGrid} from './loot-inventory';
export function createLootPanel(character:LootGrid,onClose:(resume:boolean)=>void,onDrop:(id:string)=>boolean,signal:AbortSignal){
 return createPanel({inventory:labInventory,character,parent:document.body,onClose,onDrop,signal,title:'Looting lab'});
}
