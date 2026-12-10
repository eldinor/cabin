import {readFileSync} from 'node:fs';
import HavokPhysics from '@babylonjs/havok';
import {createBankedFreeCamera,createHavokWorld,createNullEngine,createSceneContext,
  createPhysicsBody,createPhysicsShape,createTransformNode,PhysicsMotionType,PhysicsShapeType,
  setPhysicsBodyShape,disposePhysics,disposeScene} from '@babylonjs/lite';
import {describe,it,expect} from 'vitest';
import {LiteCharacterController} from './character-controller';
import {LiteCameraLean} from './camera-lean';

async function setup(){
  const wasmBinary=Uint8Array.from(readFileSync(new URL(import.meta.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')))).buffer;
  const havok=await HavokPhysics({wasmBinary}),engine=createNullEngine(),scene=createSceneContext(engine,{defaultRenderTask:false});
  const world=createHavokWorld(scene,havok,{x:0,y:-22,z:0});
  const character=new LiteCharacterController(world,{x:0,y:.9,z:0});
  const camera=createBankedFreeCamera({x:0,y:1.55,z:0},{x:0,y:1.55,z:1});
  const lean=new LiteCameraLean(world,camera,()=>character.physics.getBody(),{transitionTime:0});
  const input={origin:{x:0,y:1.55,z:0},yaw:0,pitch:0,amount:1};
  return {world,character,camera,lean,input,
    wall(){
      const body=createPhysicsBody(world,createTransformNode('wall',.3,1.55,0),PhysicsMotionType.STATIC);
      setPhysicsBodyShape(world,body,createPhysicsShape(world,{type:PhysicsShapeType.BOX,parameters:{extents:{x:.1,y:2,z:2}}}));
    },
    dispose(){lean.dispose();character.dispose();disposePhysics(world);disposeScene(scene);},
  };
}

describe('LiteCameraLean with Havok',()=>{
  it('leans both ways, rotates with yaw and pitch, and leaves the capsule unchanged',async()=>{
    const s=await setup();try{
      const before=s.character.snapshot();
      s.lean.update(1/60,s.input);expect(s.camera.position.x).toBeCloseTo(.35);expect(s.camera.upVector.x).toBeGreaterThan(.2);
      s.lean.update(1/60,{...s.input,amount:-1});expect(s.camera.position.x).toBeCloseTo(-.35);
      s.lean.update(1/60,{...s.input,yaw:Math.PI/2,pitch:.6});expect(s.camera.position.z).toBeCloseTo(-.35);
      const p=s.camera.position,t=s.camera.target,u=s.camera.upVector;
      expect((t.x-p.x)*u.x+(t.y-p.y)*u.y+(t.z-p.z)*u.z).toBeCloseTo(0);
      expect(s.character.snapshot()).toEqual(before);
    }finally{s.dispose();}
  });
  it('eases to neutral when released or disabled and resets without carrying lean across teleports',async()=>{
    const s=await setup();try{
      s.lean.config.transitionTime=.18;s.lean.update(1/60,s.input);
      expect(s.lean.amount).toBeGreaterThan(0);expect(s.lean.amount).toBeLessThan(1);
      for(let i=0;i<60;i++)s.lean.update(1/60,{...s.input,amount:0});
      expect(s.lean.amount).toBeLessThan(.0001);
      s.lean.config.transitionTime=0;s.lean.update(1/60,s.input);s.lean.config.enabled=false;s.lean.update(1/60,s.input);
      expect(s.camera.position.x).toBe(0);
      s.lean.config.enabled=true;s.lean.update(1/60,s.input);s.lean.reset();
      expect(s.lean.amount).toBe(0);expect(s.lean.obstructed).toBe(false);
      s.lean.dispose();s.lean.dispose();expect(()=>s.lean.update(1/60,s.input)).toThrow('disposed');
    }finally{s.dispose();}
  });
  it('immediately retracts from new obstacles, including composed headbob, while ignoring its own capsule',async()=>{
    const s=await setup();try{
      s.lean.update(1/60,s.input);expect(s.lean.obstructed).toBe(false);expect(s.camera.position.x).toBeCloseTo(.35);
      s.wall();s.lean.update(1/60,{...s.input,bob:{x:.03,y:.01,roll:.02}});
      expect(s.lean.obstructed).toBe(true);expect(s.camera.position.x).toBeGreaterThan(.05);expect(s.camera.position.x).toBeLessThan(.15);
      s.lean.update(1/60,{...s.input,amount:-1});expect(s.camera.position.x).toBeCloseTo(-.35);
    }finally{s.dispose();}
  });
});
