/** Display transform adapted from our Exalted reference; input is exposed linear HDR. */
export const HDR_TONEMAPPING_WGSL=`
  const AGX_IN=mat3x3f(.8424790623,.0423282423,.0423756549,.0784336,.8784686365,.0784336,.0792237451,.0791661275,.8791429738);
  const AGX_OUT=mat3x3f(1.1968790051,-.0528968518,-.0529716355,-.0980208811,1.1519031299,-.0980434501,-.0990297441,-.0989611768,1.1510736726);
  fn agxCurve(x:vec3f)->vec3f{let x2=x*x;let x4=x2*x2;return 15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;}
  fn islandAgx(c:vec3f)->vec3f{
    let ev=clamp(log2(max(AGX_IN*max(c,vec3f(0)),vec3f(1e-10))),vec3f(-12.47393),vec3f(4.026069));
    var v=agxCurve((ev+12.47393)/16.499999);
    let l=dot(v,vec3f(.2126,.7152,.0722));v=max(vec3f(0),vec3f(l)+(v-vec3f(l))*1.08);
    return pow(max(AGX_OUT*v,vec3f(0)),vec3f(2.2));
  }
  // Same fitted ACES matrices as Lite's former material-level ACES, for comparison.
  fn islandAces(c:vec3f)->vec3f{
    let input=mat3x3f(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);
    let output=mat3x3f(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
    let v=input*max(c,vec3f(0));let a=v*(v+.0245786)-.000090537;let b=v*(.983729*v+.432951)+.238081;
    return clamp(output*(a/b),vec3f(0),vec3f(1));
  }
  fn islandSrgb(c:vec3f)->vec3f{
    let positive=max(c,vec3f(0));return select(1.055*pow(positive,vec3f(1.0/2.4))-.055,positive*12.92,positive<=vec3f(.0031308));
  }`;

export function linearToSrgb(value:number){const c=Math.max(0,value);return c<=.0031308?c*12.92:1.055*c**(1/2.4)-.055;}
