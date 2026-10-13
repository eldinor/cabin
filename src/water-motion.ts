import {type WindState} from './wind-settings';

/** Water retains momentum when wind changes; wave phase is integrated. */
export class WaterMotion{
  speed=0;gustStrength=0;direction=90;phase=0;
  constructor(wind:WindState){this.speed=wind.current.speed;this.gustStrength=wind.current.gustStrength;this.direction=wind.current.direction;}
  advance(dt:number,wind:WindState){
    if(!Number.isFinite(dt)||dt<=0)return;
    const blend=1-Math.exp(-dt/5);
    this.speed+=(wind.current.speed-this.speed)*blend;
    this.gustStrength+=(wind.current.gustStrength-this.gustStrength)*blend;
    const turn=((wind.current.direction-this.direction+540)%360)-180;
    this.direction=(this.direction+turn*blend+360)%360;
    this.phase+=dt*(.45+this.speed*.08);
  }
}
