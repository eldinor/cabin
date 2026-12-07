export type FootstepKind='walk'|'run'|'land';
export type FootstepStance='standing'|'crouching'|'crawling';
export interface FootstepBank {
  walk:readonly string[];run?:readonly string[];land?:readonly string[];
  /** Relative surface gain; calibrate by ear rather than normalizing every impact. */
  gain?:number;
}
export type FootstepBanks=Readonly<Record<string,FootstepBank>>;
export interface FootstepEvent {
  kind:FootstepKind;surface:string;sample:string;volume:number;playbackRate:number;
  side:'left'|'right'|'both';
}
export interface FootstepMotion {
  /** Actual horizontal travel during this physics tick, relative to the support. */
  distance:number;
  /** Grounded motion input, not camera rotation or movement of a supporting platform. */
  moving:boolean;grounded:boolean;active:boolean;sprinting:boolean;stance:FootstepStance;
  sliding?:boolean;
}
export interface FootstepSettings {
  enabled:boolean;volume:number;walkDistance:number;runDistance:number;crouchDistance:number;
  crouchGain:number;runGain:number;pitchVariation:number;volumeVariation:number;
  minSpeed:number;minInterval:number;maxSpeed:number;landingMinSpeed:number;
}
