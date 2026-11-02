import {smoothstep} from './terrain';
type RGB=[number,number,number];
export interface LightingSettings{
  hour:number;autoCycle:boolean;cycleMinutes:number;cloudCover:number;haze:number;sunStrength:number;ambientStrength:number;
  environmentStrength:number;exposure:number;contrast:number;fogDensity:number;sunElevation:number;northRotation:number;
  fogStart:number;fogHeightFalloff:number;aerialStrength:number;
}
export const LIGHTING_STORAGE='installation-lighting-settings';
export const LIGHTING_WEATHER={
  sunny:{cloudCover:.25,haze:.25,sunStrength:1.35,ambientStrength:.8,environmentStrength:.95,northRotation:35},
  overcast:{cloudCover:.65,haze:.4,sunStrength:1,ambientStrength:1,environmentStrength:1,northRotation:0},
} as const;
export function withLightingWeather(settings:LightingSettings,weather:keyof typeof LIGHTING_WEATHER):LightingSettings{
  return {...settings,...LIGHTING_WEATHER[weather]};
}
export const LIGHTING_DEFAULTS:LightingSettings={hour:12,autoCycle:false,cycleMinutes:10,...LIGHTING_WEATHER.sunny,
  exposure:1.2,contrast:1.04,fogDensity:.0035,sunElevation:55,
  fogStart:12,fogHeightFalloff:.065,aerialStrength:1};
export function validLighting(s:LightingSettings){return !!s&&typeof s.autoCycle==='boolean'&&Object.entries({hour:[0,24],cycleMinutes:[1,120],cloudCover:[0,1],haze:[0,1],
  sunStrength:[0,3],ambientStrength:[0,3],environmentStrength:[0,3],exposure:[.25,3],contrast:[.8,1.2],fogDensity:[0,.02],sunElevation:[20,80],northRotation:[0,360],
  fogStart:[0,100],fogHeightFalloff:[0,.3],aerialStrength:[0,3]})
  .every(([key,[min,max]])=>Number.isFinite(s[key as keyof LightingSettings])&&Number(s[key as keyof LightingSettings])>=min&&Number(s[key as keyof LightingSettings])<=max);}
const mix=(a:RGB,b:RGB,t:number)=>a.map((v,i)=>v+(b[i]-v)*t) as RGB;
export function lightingProfile(s:LightingSettings){
  const phase=(s.hour%24-6)*Math.PI/12,tilt=s.sunElevation*Math.PI/180,rotation=s.northRotation*Math.PI/180;
  // +X is east, +Z north. A northern-hemisphere daytime arc passes south
  // at noon; mirroring Z would make its compass azimuth run backwards.
  const x=Math.cos(phase),z=-Math.sin(phase)*Math.cos(tilt);
  const sunDirection:RGB=[x*Math.cos(rotation)+z*Math.sin(rotation),Math.sin(phase)*Math.sin(tilt),z*Math.cos(rotation)-x*Math.sin(rotation)];
  const elevation=sunDirection[1],day=smoothstep(-.12,.18,elevation),sunVisible=smoothstep(0,.18,elevation);
  // First moon preset: a full-moon arc opposite the sun, sharing the clock.
  const moonDirection=sunDirection.map(v=>-v) as RGB,moonColor:RGB=[.5,.65,1];
  const moonVisible=smoothstep(0,.15,moonDirection[1])*(1-day);
  const twilight=(1-smoothstep(.05,.35,Math.abs(elevation)))*smoothstep(-.2,-.02,elevation);
  const warmth=1-smoothstep(.03,.45,elevation),cloud=s.cloudCover;
  const sunColor=mix(mix(mix([1,.96,.88],[1,.55,.3],warmth),[1,.96,.92],cloud*.4),[1,.43,.16],twilight*.4);
  const horizonDay=mix([.64,.71,.78],[.7,.72,.73],cloud*.7+s.haze*.2);
  // Twilight warmth has its own envelope: daylight fading must not wash it out.
  const sunset=twilight*(1-cloud*.25);
  const horizon=mix(mix([.08,.12,.18],horizonDay,day),[.78,.39,.17],sunset*.75);
  const zenith=mix(mix([.035,.065,.11],mix([.25,.4,.59],[.43,.51,.59],cloud),day),[.35,.19,.24],sunset*.25);
  const cloudDark=mix(mix([.055,.08,.12],[.47,.53,.6],day),[.4,.19,.12],sunset*.6);
  const cloudLight=mix(mix([.12,.17,.24],[.84,.86,.86],day),[.85,.46,.23],sunset*.7);
  return {sunDirection,sunColor,moonDirection,moonColor,moonVisible,
    moonIntensity:.055*Math.sqrt(Math.max(moonDirection[1],0))*moonVisible*(1-cloud*.75),
    day,twilight,horizon,zenith,cloudDark,cloudLight,
    sunIntensity:1.8*Math.sqrt(Math.max(elevation,0))*sunVisible*(1-cloud*.72)*s.sunStrength,
    // Night fill is a navigation floor, not a second daylight source. Both sky
    // and ground hemispheres follow the clock so soil/props lose warm daylight.
    ambientIntensity:(.035*(1-day)+day*(.235+cloud*.12)+twilight*.06)*s.ambientStrength,
    ambientColor:mix(mix([.38,.52,.78],[.76,.85,1],day),[.95,.66,.42],sunset*.45),
    groundColor:mix([.035,.05,.085],[.23,.24,.19],day),
    environmentIntensity:(.12*(1-day)+day*(.605+cloud*.1))*s.environmentStrength,
    fogDensity:s.fogDensity*(.7+s.haze*.75+twilight*.3),exposure:s.exposure*(1+(1-day)*.2),cloudCover:cloud};
}
export type LightingProfile=ReturnType<typeof lightingProfile>;
export function advanceLightingHour(hour:number,seconds:number,cycleMinutes:number){return ((hour+seconds*24/(cycleMinutes*60))%24+24)%24;}
export function lightingJSON(settings:LightingSettings){return JSON.stringify({version:1,timeUnits:'hours',cycleUnits:'minutes per full day',lighting:settings},null,2);}
export function restoreLighting(value:unknown):LightingSettings|null{
  if(!value||typeof value!=='object'||!('version' in value)||value.version!==1||!('lighting' in value)||!value.lighting||typeof value.lighting!=='object')return null;
  const candidate={fogStart:LIGHTING_DEFAULTS.fogStart,fogHeightFalloff:LIGHTING_DEFAULTS.fogHeightFalloff,aerialStrength:LIGHTING_DEFAULTS.aerialStrength,...value.lighting} as LightingSettings;
  return validLighting(candidate)?candidate:null;
}
