import {createPbrMaterial,type MaterialPlugin,type PbrMaterialProps,type Mat4} from '@babylonjs/lite';
import {sampleHeight,type TerrainData} from './terrain';

/** A local tangent-plane fit across the tuft footprint. Applied after yaw/scale,
 * it shifts each vertical blade by the same amount at its base and tip. */
export function shearGrassMatrix(source:Mat4,terrain:TerrainData,radius:number){
  const matrix=new Float32Array(Array.from(source));
  const r=Math.max(.05,radius),x=matrix[12],z=matrix[14];
  const gx=(sampleHeight(terrain,x+r,z)-sampleHeight(terrain,x-r,z))/(2*r);
  const gz=(sampleHeight(terrain,x,z+r)-sampleHeight(terrain,x,z-r))/(2*r);
  matrix[1]+=gx*matrix[0]+gz*matrix[2];
  matrix[9]+=gx*matrix[8]+gz*matrix[10];
  return {matrix,pad:Math.hypot(gx,gz)*r};
}

/** Lite transforms tangent-frame normals directly by the instance matrix.
 * Undo that direct shear and apply inverse-transpose before wind rotates the
 * completed normal. No additional textures, uniforms or vertex buffers. */
export function createGrassSlopeNormals(){
  const cache=new Map<PbrMaterialProps,PbrMaterialProps>();
  const plugin:MaterialPlugin={name:'grass-slope-normals',priority:400,
    getVaryings:()=>[{name:'grassSlope',type:'vec2f'}],
    getCustomCode:stage=>stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
      let grassDet=finalWorld[0].x*finalWorld[2].z-finalWorld[2].x*finalWorld[0].z;
      out.grassSlope=vec2f(
        finalWorld[0].y*finalWorld[2].z-finalWorld[2].y*finalWorld[0].z,
        finalWorld[0].x*finalWorld[2].y-finalWorld[2].x*finalWorld[0].y)/grassDet;
    `}:{CUSTOM_FRAGMENT_DEFINITIONS:`
      fn grassShearNormal(n:vec3f,g:vec2f)->vec3f{
        let unSheared=vec3f(n.x,n.y-dot(g,n.xz),n.z);
        return normalize(vec3f(unSheared.x-g.x*unSheared.y,unSheared.y,unSheared.z-g.y*unSheared.y));
      }
    `,CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
      N=grassShearNormal(N,input.grassSlope);
      N_geom=grassShearNormal(N_geom,input.grassSlope);
      NdotVUnclamped=dot(N,V);NdotV=abs(NdotVUnclamped)+0.0000001;
    `},
  };
  return (source:PbrMaterialProps)=>{
    let material=cache.get(source);if(!material){material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});cache.set(source,material);}
    return material;
  };
}
