export type WindPlant='grass'|'clover'|'flowers'|'bushes'|'trees';
export interface WindSettings{
  enabled:boolean;speed:number;direction:number;gustStrength:number;gustInterval:number;gustSize:number;turbulence:number;seed:number;
  grass:number;clover:number;flowers:number;bushes:number;trees:number;
}
export const WIND_STORAGE='installation-wind-settings';
export const WIND_DEFAULTS:WindSettings={enabled:true,speed:3,direction:90,gustStrength:2,gustInterval:8,gustSize:20,turbulence:.2,seed:62419,
  grass:1,clover:1,flowers:1,bushes:1,trees:1};
export function validWind(s:WindSettings){
  return !!s&&typeof s.enabled==='boolean'&&Object.entries({speed:[0,20],direction:[0,360],gustStrength:[0,10],gustInterval:[1,60],
    gustSize:[2,100],turbulence:[0,1],seed:[0,4294967295],grass:[0,2],clover:[0,2],flowers:[0,2],bushes:[0,2],trees:[0,2]})
    .every(([key,[min,max]])=>Number.isFinite(s[key as keyof WindSettings])&&Number(s[key as keyof WindSettings])>=min&&Number(s[key as keyof WindSettings])<=max)
    &&Number.isInteger(s.seed);
}
export function windJSON(settings:WindSettings){return JSON.stringify({version:1,speedUnits:'metres/second',directionConvention:'toward; 0 north (+Z), 90 east (+X)',wind:settings},null,2);}

/** Pure shared weather state: water can sample this same field later. */
export class WindState{
  settings:WindSettings;current:WindSettings;time=0;travel=0;
  constructor(settings:WindSettings=WIND_DEFAULTS){this.settings={...settings};this.current={...settings};if(!settings.enabled){this.current.speed=0;this.current.gustStrength=0;}}
  update(settings:WindSettings){if(!validWind(settings))throw new Error('Invalid wind settings');this.settings={...settings};}
  advance(dt:number){
    if(!Number.isFinite(dt)||dt<=0)return;
    const blend=1-Math.exp(-dt*2);
    for(const key of Object.keys(this.current) as Array<keyof WindSettings>){
      if(key==='enabled'||key==='seed'||key==='direction')continue;
      const target=(key==='speed'||key==='gustStrength')&&!this.settings.enabled?0:this.settings[key] as number;
      (this.current[key] as number)+=(target-(this.current[key] as number))*blend;
    }
    const angle=((this.settings.direction-this.current.direction+540)%360)-180;
    this.current.direction=(this.current.direction+angle*blend+360)%360;this.current.seed=this.settings.seed;
    this.time+=dt;this.travel+=this.current.speed*dt;
  }
  sample(x:number,z:number){
    const s=this.current,angle=s.direction*Math.PI/180,dx=Math.sin(angle),dz=Math.cos(angle);
    const phase=(x*dx+z*dz-this.travel)*Math.PI*2/s.gustSize+(s.seed%4096)*.01;
    const pulse=(.5+.5*Math.sin(this.time*Math.PI*2/s.gustInterval+(s.seed%4096)*.01))**2;
    const gust=pulse*(.5+.5*Math.sin(phase))**2;
    const speed=s.speed+s.gustStrength*gust;
    const turn=s.turbulence*.25*Math.sin(this.time*.7+x*.11+z*.17+(s.seed%4096)*.01);
    return {x:(dx*Math.cos(turn)-dz*Math.sin(turn))*speed,z:(dx*Math.sin(turn)+dz*Math.cos(turn))*speed,speed,gust};
  }
}
