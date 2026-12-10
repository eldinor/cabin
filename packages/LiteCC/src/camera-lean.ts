import {
  createPhysicsShape, PhysicsShapeType, releasePhysicsShape, shapeCast,
  type BankedFreeCamera, type PhysicsBody, type PhysicsShape, type PhysicsWorld, type Vec3,
} from '@babylonjs/lite';

export interface LiteCameraLeanConfig {
  enabled:boolean;
  /** Maximum sideways displacement in metres. */
  distance:number;
  angleDegrees:number;
  /** Approximate time to reach 90% of the requested lean; zero is immediate. */
  transitionTime:number;
  /** Eye drop at full lean, in metres. */
  drop:number;
}

export const DEFAULT_LITE_CAMERA_LEAN_CONFIG:Readonly<LiteCameraLeanConfig>=Object.freeze({
  enabled:true,distance:.35,angleDegrees:12,transitionTime:.18,drop:.04,
});

export interface LiteCameraLeanInput {
  /** Unleaned eye position, including stance and step smoothing. */
  origin:Vec3;
  yaw:number;
  pitch:number;
  /** -1 left, 0 neutral, +1 right. Key bindings remain the host's responsibility. */
  amount:number;
  /** Optional camera motion composed with lean and included in the head sweep. */
  bob?:{x:number;y:number;roll:number};
}

/** First-person camera lean. Does not move, rotate or resize the character capsule. */
export class LiteCameraLean {
  readonly config:LiteCameraLeanConfig;
  private readonly shape:PhysicsShape;
  private lean=0;
  private blocked=false;
  private disposed=false;

  constructor(
    readonly world:PhysicsWorld,
    readonly camera:BankedFreeCamera,
    private readonly ignoreBody:()=>PhysicsBody,
    config:Partial<LiteCameraLeanConfig>={},
  ){
    this.config={...DEFAULT_LITE_CAMERA_LEAN_CONFIG,...config};
    for(const key of ['distance','angleDegrees','transitionTime','drop'] as const){
      if(!Number.isFinite(this.config[key])||this.config[key]<0)throw new RangeError(`${key} must be finite and nonnegative`);
    }
    this.shape=createPhysicsShape(world,{type:PhysicsShapeType.SPHERE,parameters:{radius:.1}});
  }

  get amount():number{return this.lean;}
  get obstructed():boolean{return this.blocked;}

  update(deltaSeconds:number,input:LiteCameraLeanInput):void{
    if(this.disposed)throw new Error('LiteCameraLean has been disposed');
    const dt=Number.isFinite(deltaSeconds)?Math.min(.1,Math.max(0,deltaSeconds)):0;
    const {origin,yaw,pitch}=input,bob=input.bob??{x:0,y:0,roll:0};
    const requested=this.config.enabled?Math.max(-1,Math.min(1,input.amount)):0;
    const blend=this.config.transitionTime===0?1:1-Math.exp(-2.2/this.config.transitionTime*dt);
    this.lean+=(requested-this.lean)*blend;
    const right={x:Math.cos(yaw),z:-Math.sin(yaw)};
    const lateral=this.lean*this.config.distance+bob.x,vertical=bob.y-this.lean*this.lean*this.config.drop;
    const end={x:origin.x+right.x*lateral,y:origin.y+vertical,z:origin.z+right.z*lateral};
    const distance=Math.hypot(lateral,vertical);let clearance=1;this.blocked=false;
    if(distance>.0001){
      const hit=shapeCast(this.world,{shape:this.shape,rotation:{x:0,y:0,z:0,w:1},
        startPosition:origin,endPosition:end,ignoreBody:this.ignoreBody()});
      if(hit.hasHit){
        this.blocked=true;clearance=Math.max(0,Math.min(1,hit.fraction-.02/distance));
        // Clamp after easing so a moving obstacle retracts the view immediately.
        this.lean*=clearance;
      }
    }
    const camera=this.camera;
    camera.position.set(origin.x+right.x*lateral*clearance,origin.y+vertical*clearance,origin.z+right.z*lateral*clearance);
    camera.target.set(camera.position.x+Math.sin(yaw)*Math.cos(pitch),camera.position.y+Math.sin(pitch),camera.position.z+Math.cos(yaw)*Math.cos(pitch));
    const roll=this.lean*this.config.angleDegrees*Math.PI/180+bob.roll*clearance,c=Math.cos(roll),s=Math.sin(roll);
    camera.upVector.set(-Math.sin(yaw)*Math.sin(pitch)*c+right.x*s,Math.cos(pitch)*c,-Math.cos(yaw)*Math.sin(pitch)*c+right.z*s);
  }

  /** Call after teleports or when changing camera modes; update() applies the neutral pose. */
  reset():void{this.lean=0;this.blocked=false;}

  /** Release before disposing the physics world. Safe to call more than once. */
  dispose():void{
    if(this.disposed)return;
    this.disposed=true;this.reset();releasePhysicsShape(this.world,this.shape);
  }
}
