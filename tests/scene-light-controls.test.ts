import {expect,it} from 'vitest';
import {createPointLight,createHemisphericLight} from '@babylonjs/lite';
import {adjustSceneLight,lightAdjustment,updateSceneLight,updateSceneLightPosition,validLightAdjustment} from '../src/scene-light-controls';

it('keeps edited offsets when model positions update and resets to the source position',()=>{
  const light=createPointLight([0,0,0],1);
  updateSceneLightPosition(light,[2,3,4]);
  adjustSceneLight(light,{...lightAdjustment(light),offset:[1,.5,-2]});
  for(let i=0;i<10;i++)updateSceneLightPosition(light,[2,3,4]);
  expect([light.position.x,light.position.y,light.position.z]).toEqual([3,3.5,2]);
  updateSceneLightPosition(light,[4,5,6]);expect([light.position.x,light.position.y,light.position.z]).toEqual([5,5.5,4]);
  adjustSceneLight(light,{...lightAdjustment(light),offset:[0,0,0]});expect([light.position.x,light.position.y,light.position.z]).toEqual([4,5,6]);
  const ambient=createHemisphericLight([0,1,0],1);ambient.name='outdoor-ambient';updateSceneLight(ambient,{intensity:.5});
  expect(ambient.intensity).toBe(0);
});

it('recovers the original colour after repeated tint edits and automatic intensity updates',()=>{
  const light=createPointLight([0,0,0],12);light.diffuse=[1,.72,.43];light.specular=[1,.8,.58];
  const baseline={intensity:12,diffuse:[1,.72,.43] as [number,number,number]};
  updateSceneLight(light,{intensity:12});
  for(const tint of [[1,0,0],[0,1,0],[0,0,1],[0,0,0],[1,1,1]] as [number,number,number][]){
    adjustSceneLight(light,{enabled:true,strength:2,tint,range:6});
    updateSceneLight(light,{intensity:12});
    expect(light.diffuse).toEqual(baseline.diffuse.map((v,i)=>v*tint[i]));
  }
  expect(baseline.diffuse).toEqual([1,.72,.43]);
  expect(light.diffuse).toEqual([1,.72,.43]);expect(light.intensity).toBe(24);expect(light.range).toBe(6);
});

it('adjusts automatic output without accumulating brightness or overriding night shutoff',()=>{
  const light=createPointLight([0,0,0],12);
  adjustSceneLight(light,{enabled:true,strength:2,tint:[1,.5,.25],range:6});
  for(let i=0;i<5;i++)updateSceneLight(light,{intensity:12,diffuse:[1,.8,.6],range:9});
  expect(light.intensity).toBe(24);expect(light.diffuse).toEqual([1,.4,.15]);expect(light.range).toBe(6);
  updateSceneLight(light,{intensity:0});expect(light.intensity).toBe(0);
  updateSceneLight(light,{intensity:12});expect(light.intensity).toBe(24);
  adjustSceneLight(light,{enabled:false,strength:2,tint:[1,1,1],range:null});
  updateSceneLight(light,{intensity:8});expect(light.intensity).toBe(0);expect(light.range).toBe(9);
  adjustSceneLight(light,{enabled:true,strength:1,tint:[1,1,1],range:null});expect(light.intensity).toBe(8);
});

it('tints ambient sky and ground and validates saved adjustments',()=>{
  const light=createHemisphericLight([0,1,0],1);
  updateSceneLight(light,{intensity:.5,diffuse:[.8,.9,1],ground:[.2,.2,.2]});
  adjustSceneLight(light,{enabled:true,strength:.5,tint:[1,.5,.5],range:null});
  expect(light.intensity).toBe(.25);expect(light.diffuseColor).toEqual([.8,.45,.5]);expect(light.groundColor).toEqual([.2,.1,.1]);
  expect(validLightAdjustment(lightAdjustment(light))).toBe(true);
  expect(validLightAdjustment({...lightAdjustment(light),strength:Infinity})).toBe(false);
  expect(validLightAdjustment({...lightAdjustment(light),range:-1})).toBe(false);
});
