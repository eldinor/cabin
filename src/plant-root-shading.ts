import {createPbrMaterial,type MaterialPlugin,type PbrMaterialProps} from '@babylonjs/lite';

/** Small soil-colored root band in local plant space. It follows slope shear
 * and wind without depending on the camera, world elevation or texture alpha. */
export function createPlantRootShading(){
  const cache=new Map<PbrMaterialProps,Map<number,PbrMaterialProps>>();
  return (source:PbrMaterialProps,height:number)=>{
    const fadeHeight=Math.max(.005,Math.min(.06,height*.2));
    let variants=cache.get(source);if(!variants){variants=new Map();cache.set(source,variants);}
    let material=variants.get(fadeHeight);if(material)return material;
    const plugin:MaterialPlugin={name:'plant-root-shading',priority:450,
      getVaryings:()=>[{name:'plantRootHeight',type:'f32'}],
      getCustomCode:stage=>stage==='vertex'?{CUSTOM_VERTEX_MAIN_END:`
        out.plantRootHeight=position.y/${fadeHeight.toFixed(8)};
      `}:{CUSTOM_FRAGMENT_UPDATE_DIFFUSE:`
        let plantRootAmount=1.0-smoothstep(0.0,1.0,max(input.plantRootHeight,0.0));
        let plantRootLuma=dot(baseColor,vec3f(0.2126,0.7152,0.0722));
        let plantRootSoil=plantRootLuma*vec3f(0.78,0.60,0.40);
        baseColor=mix(baseColor,plantRootSoil,plantRootAmount*0.3);
      `},
    };
    material=createPbrMaterial({...source,plugins:[...(source.plugins??[]),plugin]});variants.set(fadeHeight,material);return material;
  };
}
