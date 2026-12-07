export const WIND_BEND_LIMIT=.42;
export const WIND_BEND_KNEE=.24;
/** Preserve light-wind response and approach the safe angle without a hard plateau. */
export function windBendResponse(raw:number){
  raw=Math.max(0,raw);
  return raw<=WIND_BEND_KNEE?raw:WIND_BEND_KNEE+(WIND_BEND_LIMIT-WIND_BEND_KNEE)*(1-Math.exp(-(raw-WIND_BEND_KNEE)/(WIND_BEND_LIMIT-WIND_BEND_KNEE)));
}
export const WIND_BEND_WGSL=`
  let windRawBend=max(windSpeed*material.windPlant.y*material.windState.z,0.0);
  let windBendExcess=max(windRawBend-${WIND_BEND_KNEE},0.0);
  let windBaseAngle=min(windRawBend,${WIND_BEND_KNEE})+${WIND_BEND_LIMIT-WIND_BEND_KNEE}*(1.0-exp(-windBendExcess/${WIND_BEND_LIMIT-WIND_BEND_KNEE}));
`;
