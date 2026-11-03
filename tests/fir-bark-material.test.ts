import {expect,it} from 'vitest';
import {createPbrMaterial,getPbrAlphaCutoff,setPbrAlphaCutoff} from '@babylonjs/lite';
import {createFirBarkMaterials} from '../src/fir-bark-material';

it('makes near/far bark opaque and two-sided while retaining surface maps and LOD/wind plugins',()=>{
  const source=createPbrMaterial({alpha:.3,alphaBlend:true,doubleSided:false,baseColorFactor:[.6,.7,.8,.2],roughnessFactor:.9,
    plugins:[{name:'existing-wind-and-lod'}]});
  setPbrAlphaCutoff(source,.45);
  const fix=createFirBarkMaterials(),material=fix(source);
  expect(material.alpha).toBe(1);expect(material.alphaBlend).toBe(false);expect(material.doubleSided).toBe(true);
  expect(material.baseColorFactor).toEqual([.6,.7,.8,1]);expect(getPbrAlphaCutoff(material)).toBe(0);
  expect(material.plugins?.map(p=>p.name)).toEqual(['existing-wind-and-lod']);
  expect(material).toBe(source);expect(fix(source)).toBe(material);
});
