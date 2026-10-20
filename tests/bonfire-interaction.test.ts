import {test,expect} from 'vitest';
import {createPbrMaterial,createTransformNode,getPbrEmissiveColor,setPbrEmissive,type Texture2D} from '@babylonjs/lite';
import {createBonfireInteraction} from '../src/bonfire-interaction';

test('both emissive maps start at 0.1, ramp together and remain at 1',()=>{
  const root=createTransformNode('bonfire');
  const materials=[createPbrMaterial({emissiveTexture:{} as Texture2D}),createPbrMaterial({emissiveTexture:{} as Texture2D})];
  materials.forEach((material,i)=>{setPbrEmissive(material,[i?7.53:1,1,1]);root.children.push(Object.assign(createTransformNode(`part-${i}`),{material}));});
  const fire=createBonfireInteraction(root);expect(fire.materialCount).toBe(2);
  materials.forEach(m=>expect(getPbrEmissiveColor(m)).toEqual([.1,.1,.1]));
  fire.update(10);expect(fire.level).toBe(.1);
  fire.ignite();fire.update(.5);expect(fire.level).toBeGreaterThan(.1);expect(fire.level).toBeLessThan(1);
  fire.ignite();fire.update(.5);expect(fire.level).toBeCloseTo(.55);
  materials.forEach(m=>expect(getPbrEmissiveColor(m)).toEqual([fire.level,fire.level,fire.level]));
  fire.update(1);expect(fire.level).toBe(1);fire.update(10);expect(fire.level).toBe(1);
});

test('E-style toggles reverse smoothly and return to the dim default',()=>{
  const fire=createBonfireInteraction(createTransformNode('bonfire'));
  fire.toggle();fire.update(1);const halfway=fire.level;
  fire.toggle();expect(fire.ignited).toBe(false);expect(fire.level).toBe(halfway);
  fire.update(.5);expect(fire.level).toBeLessThan(halfway);expect(fire.level).toBeGreaterThan(.1);
  fire.update(2);expect(fire.level).toBeCloseTo(.1);expect(fire.intensity).toBeCloseTo(0);
  fire.toggle();fire.update(2);expect(fire.level).toBe(1);expect(fire.intensity).toBe(1);
});
