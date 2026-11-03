/** Stabilize running distance across slope solver jitter; walking remains unfiltered. */
export function createRunningStepTravel(){
  let speed:number|undefined;
  return {
    reset(){speed=undefined;},
    advance(dt:number,m:{distance:number;surfaceRise:number;onTerrain:boolean;running:boolean;grounded:boolean;moving:boolean;active:boolean}){
      if(!m.running){speed=undefined;return m.distance;}
      if(!Number.isFinite(dt)||dt<=0)return 0;
      if(!m.active||!m.moving||!Number.isFinite(m.distance)||m.distance<.12*dt){speed=undefined;return 0;}
      if(m.distance>12*dt*2+.05){speed=undefined;return m.distance;} // Let the gait reject teleports.
      if(!m.grounded)return 0; // No estimated footsteps during flight.
      // Sample terrain rise, not capsule Y: stair/depenetration/stance corrections
      // must not count as extra walking distance. Limit slope compensation to 45 degrees.
      const rise=m.onTerrain?Math.min(m.distance,Math.abs(m.surfaceRise)):0;
      const target=Math.hypot(m.distance,rise)/dt;
      if(speed===undefined){speed=target;return target*dt;}
      const tau=.12,decay=Math.exp(-dt/tau),previous=speed;
      speed=target+(previous-target)*decay;
      return target*dt+(previous-target)*tau*(1-decay);
    },
  };
}
