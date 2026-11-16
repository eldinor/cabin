import {createPbrMaterial,getOrCreateSampler,loadTexture2D,type EngineContext,type MaterialPlugin,type Texture2D} from '@babylonjs/lite';

interface TerrainLayer{
  name:string;albedo:string;normal:string;mask:string|null;tileMetres:[number,number];
  st:[number,number,number,number];normalscale:number;metallic:number;smoothness:number;
  diffuseremapscale:[number,number,number,number];maskremapscale:[number,number,number,number];maskremapoffset:[number,number,number,number];
  dimensions:Record<string,[number,number]>;
  sourceTileMetres?:[number,number];
}
interface LayerMaps{layer:TerrainLayer;color:Texture2D;normal:Texture2D;mask?:Texture2D}
const wg=(value:number)=>{if(!Number.isFinite(value))throw Error('Invalid terrain layer parameter');return value.toFixed(8);};
const vector=(values:number[])=>`vec${values.length}f(${values.map(wg).join(',')})`;

/** Original exported JPEG maps; Grass A currently trials a denser 4 m repeat. */
export async function createPGTerrainMaterials(engine:EngineContext){
  const base=`${import.meta.env.BASE_URL}pg-plants/terrain/`,response=await fetch(base+'layers.json');
  if(!response.ok)throw Error('PG terrain layers are missing. Run npm run terrain:pg.');
  const {layers:sourceLayers}=await response.json() as {layers:TerrainLayer[]};
  const layers=sourceLayers.map(layer=>({...layer,sourceTileMetres:layer.tileMetres,
    tileMetres:layer.name==='Grass_A'?[4,4] as [number,number]:layer.tileMetres}));
  const terrainSampler=getOrCreateSampler(engine,{label:'PG terrain · 8x anisotropic',
    addressModeU:'repeat',addressModeV:'repeat',minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',maxAnisotropy:8});
  const textures=new Set<Texture2D>(),pending=new Map<string,Promise<Texture2D>>();
  function texture(file:string,srgb=false){
    let task=pending.get(file);if(!task){task=loadTexture2D(engine,base+file,{mipMaps:true,srgb,invertY:false,
      addressModeU:'repeat',addressModeV:'repeat',minFilter:'linear',magFilter:'linear'}).then(t=>{t.sampler=terrainSampler;textures.add(t);return t;});pending.set(file,task);}return task;
  }
  const maps=await Promise.all(layers.map(async layer=>{
    const [color,normal,mask]=await Promise.all([texture(layer.albedo,true),texture(layer.normal),layer.mask?texture(layer.mask):undefined]);
    return {layer,color,normal,mask};
  }));
  function sample(m:LayerMaps,index:number){
    const l=m.layer,p=`pg${index}`,color=index?'pgBColor':'baseColorTexture',normal=index?'pgBNormal':'normalTexture',mask=index?'pgBMask':'ormTexture';
    return `
      let ${p}uv=input.worldPos.xz/${vector(l.tileMetres)}+${vector([l.st[2],l.st[3]])};
      let ${p}dx=dpdx(${p}uv);let ${p}dy=dpdy(${p}uv);
      let ${p}color=textureSampleGrad(${color},${index?'pgBColorSampler':'baseColorSampler'},${p}uv,${p}dx,${p}dy).rgb*${vector(l.diffuseremapscale.slice(0,3))};
      // The exported Unity normal maps store tangent XY in RG; B is not positive Z.
      let ${p}normalXY=textureSampleGrad(${normal},${index?'pgBNormalSampler':'normalSampler_'},${p}uv,${p}dx,${p}dy).rg*2.0-1.0;
      let ${p}normal=normalize(vec3f(${p}normalXY*${wg(l.normalscale)},sqrt(max(.0001,1.0-dot(${p}normalXY,${p}normalXY)))));
      ${m.mask?`let ${p}mask=textureSampleGrad(${mask},${index?'pgBMaskSampler':'ormSampler'},${p}uv,${p}dx,${p}dy)*${vector(l.maskremapscale)}+${vector(l.maskremapoffset)};
      let ${p}ao=clamp(${p}mask.g,0.0,1.0);let ${p}rough=clamp(1.0-${p}mask.a,.05,1.0);`:
      `let ${p}ao=1.0;let ${p}rough=${wg(1-l.smoothness)};`}
    `;
  }
  function material(first:LayerMaps,second?:LayerMaps,third?:LayerMaps){
    const extra=[second,third].filter((m):m is LayerMaps=>!!m).flatMap((m,i)=>[
      {name:`pg${i+1}Color`,texture:m.color},{name:`pg${i+1}Normal`,texture:m.normal},...(m.mask?[{name:`pg${i+1}Mask`,texture:m.mask}]:[]),
    ]);
    // Reuse the same generated sample code with distinct layer sampler names.
    const sampled=(m:LayerMaps,i:number)=>sample(m,i).replaceAll('pgBColor',`pg${i}Color`).replaceAll('pgBNormal',`pg${i}Normal`).replaceAll('pgBMask',`pg${i}Mask`);
    const plugin:MaterialPlugin={name:second?'pg-meadow-terrain-blend':`pg-terrain-${first.layer.name}`,priority:350,
      getSamplers:()=>extra.map(({name})=>({texture:name,sampler:`${name}Sampler`})),
      bindTextures:out=>extra.forEach(({texture})=>out.push({texture})),getActiveTextures:out=>extra.forEach(({texture})=>out.push(texture)),
      getCustomCode:stage=>stage==='fragment'?{CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        ${sampled(first,0)}
        ${second&&third?`
        ${sampled(second,1)}${sampled(third,2)}
        // Smooth meadow/soil patches for this small test field, not the 4 km source splat layout.
        let pgNoise=.5+.5*sin(input.worldPos.x*.17+sin(input.worldPos.z*.13)*1.7)*cos(input.worldPos.z*.11);
        let pgSoil=.12+.3*smoothstep(.25,.85,.5+.5*sin(input.worldPos.z*.21+cos(input.worldPos.x*.14)));
        let pgB=.25+.35*pgNoise;var pgWeights=vec3f(max(.05,1.0-pgB-pgSoil),pgB,pgSoil);pgWeights/=dot(pgWeights,vec3f(1.0));
        baseColor=pg0color*pgWeights.x+pg1color*pgWeights.y+pg2color*pgWeights.z;
        roughness=pg0rough*pgWeights.x+pg1rough*pgWeights.y+pg2rough*pgWeights.z;
        occlusion=pg0ao*pgWeights.x+pg1ao*pgWeights.y+pg2ao*pgWeights.z;
        N=normalize(TBN*normalize(pg0normal*pgWeights.x+pg1normal*pgWeights.y+pg2normal*pgWeights.z));
        `:`baseColor=pg0color;roughness=pg0rough;occlusion=pg0ao;N=normalize(TBN*pg0normal);`}
        metallic=0.0;
      `}:null};
    return createPbrMaterial({name:second?'PG meadow terrain blend':first.layer.name,baseColorTexture:first.color,normalTexture:first.normal,
      ormTexture:first.mask,metallicFactor:0,roughnessFactor:1,reflectance:.04,enableSpecularAA:true,plugins:[plugin]});
  }
  const materials=new Map(maps.map(m=>[m.layer.name,material(m)]));
  const find=(name:string)=>{const result=maps.find(m=>m.layer.name===name);if(!result)throw Error(`Missing terrain layer ${name}`);return result;};
  materials.set('blend',material(find('Grass_A'),find('Grass_B'),find('Grass_Soil_A')));
  return {materials,textures,layers};
}
