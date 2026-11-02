export const LOOT_TYPES={
  ration:{name:'Ration box',weightGrams:450,width:2,height:2,color:'#d69b56',shape:'box',orientation:{front:{x:0,y:0,z:1}},size:[.26,.22,.22]},
  water:{name:'Water bottle',weightGrams:1100,width:1,height:3,color:'#72b5d1',shape:'cylinder',orientation:{front:{x:0,y:0,z:1}},size:[.13,.34,.13]},
  bandage:{name:'Bandage',weightGrams:50,width:1,height:1,color:'#dbd7bb',shape:'box',orientation:{front:{x:0,y:0,z:1}},size:[.14,.09,.12]},
  battery:{name:'Battery',weightGrams:120,width:1,height:2,color:'#9bad69',shape:'cylinder',orientation:{front:{x:0,y:0,z:1}},size:[.1,.2,.1]},
  tool:{name:'Tool',weightGrams:900,width:1,height:4,color:'#a8b1ba',shape:'box',orientation:{front:{x:0,y:0,z:1}},size:[.09,.12,.48]},
  parts:{name:'Parts case',weightGrams:1800,width:3,height:2,color:'#ac8274',shape:'box',orientation:{front:{x:0,y:0,z:1}},size:[.38,.16,.26]},
} as const;
export type LootType=keyof typeof LOOT_TYPES;
