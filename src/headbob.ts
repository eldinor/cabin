/** Distance-driven gait with damped camera motion. No camera pitch/yaw changes. */
export class Headbob {
  private phase=0;
  private weight=0;
  private crouch=0;
  private sprint=0;
  private side={position:0,velocity:0};
  private height={position:0,velocity:0};
  private landing={position:0,velocity:0};

  advance(dt:number,input:{distance:number;grounded:boolean;active:boolean;crouching:boolean;sprinting:boolean}){
    if(dt<=0)return;
    const moving=input.active&&input.grounded&&input.distance>.1*dt;
    const blend=1-Math.exp(-10*dt);
    this.crouch+=(Number(input.crouching)-this.crouch)*blend;
    this.sprint+=(Number(input.sprinting&&!input.crouching)-this.sprint)*blend;
    // Longer sprint strides prevent the frantic frequency of speed-scaled sine bob.
    const stride=(2.8+1.4*this.sprint)*(1-this.crouch)+2.4*this.crouch;
    if(moving)this.phase=(this.phase+input.distance/stride*Math.PI*2)%(Math.PI*2);
    const nominalSpeed=input.crouching?1.8:input.sprinting?5.5:3;
    const desired=moving?Math.min(1,input.distance/dt/nominalSpeed):0;
    this.weight+=(desired-this.weight)*(1-Math.exp(-(moving?7:14)*dt));
  }

  land(verticalVelocity:number){
    // Small compression only for a real fall; no impact on ordinary tread contact.
    const impact=Math.max(0,-verticalVelocity-2);
    this.landing.velocity-=Math.min(.65,impact*.065);
  }

  sample(dt:number,intensity:number){
    const amount=Math.max(0,Math.min(100,intensity))/100;
    // Give the upper slider range real strength: 50% is a moderate gait,
    // 100% has three times the old maximum travel. Keep zero completely off.
    const scale=amount*(1+2*amount);
    const stance=1-.65*this.crouch;
    const amplitude=(.022+.012*this.sprint)*stance*this.weight;
    // Two weight transfers per stride; a small harmonic shapes the foot plant.
    // Motion sits below neutral eye height rather than bouncing above it.
    const dip=(Math.cos(2*this.phase)+.16*Math.cos(4*this.phase)-1.16)*.5;
    spring(this.height,amplitude*dip,24,dt);
    spring(this.side,Math.sin(this.phase)*.009*stance*(1+.25*this.sprint)*this.weight,18,dt);
    spring(this.landing,0,18,dt);
    return {x:this.side.position*scale,y:(this.height.position+this.landing.position)*scale,
      roll:-this.side.position*.22*scale};
  }

  reset(){
    this.phase=this.weight=this.crouch=this.sprint=0;
    for(const state of [this.side,this.height,this.landing])state.position=state.velocity=0;
  }
}

/** Exact critically damped solution for a constant target over this frame. */
function spring(state:{position:number;velocity:number},target:number,frequency:number,dt:number){
  const t=Math.max(0,dt),offset=state.position-target,j=state.velocity+frequency*offset,decay=Math.exp(-frequency*t);
  state.position=target+(offset+j*t)*decay;
  state.velocity=(state.velocity-frequency*j*t)*decay;
}
