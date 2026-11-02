import {addToScene,addAxisLockedBillboardSystem,addFacingBillboardSystem,addBillboardSpriteIndex,
  createAxisLockedBillboardSystem,createFacingBillboardSystem,createBillboardCustomShader,createGridSpriteAtlas,
  createTexture2DFromPixels,createPointLight,disposeSpriteAtlas,onSceneDispose,getViewMatrix,getCameraPosition,
  setBillboardShaderParams,updateBillboardSpriteIndex,billboardBlendAdditive,billboardBlendAlpha,
  type EngineContext,type SceneContext,type SceneNode} from '@babylonjs/lite';
import {sampleHeight,type TerrainData} from './terrain';
import type {WindState} from './wind-settings';
import {updateSceneLight,updateSceneLightPosition} from './scene-light-controls';

/** Small native Lite billboard systems: no full-screen pass or shadow map. */
export function createBonfireEffect(engine:EngineContext,scene:SceneContext,root:SceneNode,terrain:TerrainData,wind:WindState){
  const pixels=new Uint8Array(64*64*4);let seed=94127;
  for(let i=0;i<pixels.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const value=seed>>>24;pixels.set([value,value,value,255],i);}
  const texture=createTexture2DFromPixels(engine,pixels,64,64,{minFilter:'linear',magFilter:'linear'});
  const atlas=createGridSpriteAtlas(texture,{cellWidthPx:64,cellHeightPx:64});
  const flameShader=createBillboardCustomShader({fragment:`
    let h=1.0-in.uv.y;let phase=in.tint.r*19.0;let t=fx.params.x;
    let n0=textureSampleLevel(atlasTex,atlasSamp,fract(vec2f(in.uv.x*.32+phase*.03,h*.3-t*.22)),0.0).r;
    let n1=textureSampleLevel(atlasTex,atlasSamp,fract(vec2f(in.uv.x*.15+t*.02,h*.14-t*.13+phase)),0.0).r;
    let noise=n0*.35+n1*.65;
    let center=.5+sin(t*2.2+phase+h*7.0)*(.02+h*.045)+fx.params.z*h*.1;
    let width=.35*pow(max(0.0,1.0-h),.75)+.015;
    let edge=abs(in.uv.x-center)+(noise-.5)*.14;
    let shape=(1.0-smoothstep(width*.55,width,edge))*smoothstep(0.0,.07,h);
    let tip=.72+noise*.25+sin(t*2.8+phase)*.025;
    let fade=1.0-smoothstep(tip-.18,tip,h);
    let core=(1.0-smoothstep(.04,.22,abs(in.uv.x-center)))*(1.0-smoothstep(.1,.65,h));
    let color=mix(vec3f(1.0,.19,.015),vec3f(1.0,.83,.32),core);
    let distanceFade=1.0-smoothstep(25.0,35.0,in.viewDist);
    return vec4f(pow(color,vec3f(2.2))*5.0,shape*fade*.48*fx.params.y*distanceFade*in.tint.a);
  `});
  const smokeShader=createBillboardCustomShader({fragment:`
    let p=in.uv*2.0-1.0;
    let noise=textureSampleLevel(atlasTex,atlasSamp,fract(in.uv*.16+vec2f(in.tint.r,fx.params.x*.015)),0.0).r;
    let shape=1.0-smoothstep(.3,.95,length(p)+(noise-.5)*.25);
    return vec4f(pow(vec3f(.22,.20,.18),vec3f(2.2)),shape*in.tint.a*fx.params.y*.09*(1.0-smoothstep(18.0,30.0,in.viewDist)));
  `});
  const emberShader=createBillboardCustomShader({fragment:`
    let r=length((in.uv-.5)*2.0);let alpha=(1.0-smoothstep(.15,1.0,r))*in.tint.a*fx.params.y;
    return vec4f(pow(vec3f(1.0,.42,.06),vec3f(2.2))*8.0,alpha*(1.0-smoothstep(18.0,30.0,in.viewDist)));
  `});
  const flames=createAxisLockedBillboardSystem(atlas,[0,1,0],{capacity:7,blendMode:billboardBlendAdditive,customShader:flameShader,visible:false,order:65});
  const smoke=createFacingBillboardSystem(atlas,{capacity:5,blendMode:billboardBlendAlpha,customShader:smokeShader,visible:false,order:66});
  const embers=createFacingBillboardSystem(atlas,{capacity:14,blendMode:billboardBlendAdditive,customShader:emberShader,visible:false,order:67});
  // Lite billboards use top-down local Y; V=1 is the bottom anchor.
  for(let i=0;i<7;i++)addBillboardSpriteIndex(flames,{position:[0,0,0],sizeWorld:[.25,.5],pivot:[.5,1],color:[i*.137,1,1,1]});
  for(let i=0;i<5;i++)addBillboardSpriteIndex(smoke,{position:[0,0,0],sizeWorld:[.5,.5]});
  for(let i=0;i<14;i++)addBillboardSpriteIndex(embers,{position:[0,0,0],sizeWorld:[.012,.025]});
  addAxisLockedBillboardSystem(scene,flames);addFacingBillboardSystem(scene,smoke);addFacingBillboardSystem(scene,embers);
  const light=createPointLight([0,0,0],0);light.name='bonfire-warm-light';light.diffuse=[1,.35,.075];light.specular=[1,.52,.16];light.range=4;addToScene(scene,light);
  // Bottom-centred fire pit: start flames among its logs, following editor TRS.
  const local=[0,.1,0];
  const originalScale=root.scaling.x;let time=0;
  // Three distributed flames and two smoke puffs survive the LOD transition.
  // Hidden cards have zero area and need no animation updates.
  const flameVisible=new Array<boolean>(7).fill(true),smokeVisible=new Array<boolean>(5).fill(true);
  function detailWeight(distance:number){const t=Math.max(0,Math.min(1,(distance-10)/4));return 1-t*t*(3-2*t);}
  function update(dt:number,intensity:number){
    time+=dt;const visible=intensity>.001;flames.visible=smoke.visible=embers.visible=visible;
    if(!visible){updateSceneLight(light,{intensity:0});return;}
    const m=root.worldMatrix,x=m[0]*local[0]+m[4]*local[1]+m[8]*local[2]+m[12],z=m[2]*local[0]+m[6]*local[1]+m[10]*local[2]+m[14];
    // Cull before terrain sampling, wind and sprite animation.
    // Two metres of margin lets every elevated sprite finish its shader fade.
    const camera=scene.camera?getCameraPosition(scene.camera):undefined;
    const distance=camera?Math.hypot(camera.x-x,camera.y-(m[1]*local[0]+m[5]*local[1]+m[9]*local[2]+m[13]),camera.z-z):0;
    if(distance>=37){flames.visible=smoke.visible=embers.visible=false;updateSceneLight(light,{intensity:0});return;}
    const detail=detailWeight(distance);
    smoke.visible=distance<32;embers.visible=detail>0;
    const y=Math.max(sampleHeight(terrain,x,z)+.06,m[1]*local[0]+m[5]*local[1]+m[9]*local[2]+m[13]);
    const scale=root.scaling.x/originalScale,w=wind.sample(x,z);
    const view=scene.camera?getViewMatrix(scene.camera):undefined;
    const lean=view?Math.max(-.35,Math.min(.35,(view[0]*w.x+view[8]*w.z)*.06)):0;
    setBillboardShaderParams(flames,[time,intensity,lean,0]);
    if(smoke.visible)setBillboardShaderParams(smoke,[time,intensity,lean,0]);
    if(embers.visible)setBillboardShaderParams(embers,[time,intensity,lean,0]);
    for(let i=0;i<7;i++){const angle=i*2.39996,radius=(i? .07+.025*(i%3):0)*scale;
      const alpha=i===0||i===2||i===4?1:detail;
      if(alpha===0){if(flameVisible[i])updateBillboardSpriteIndex(flames,i,{visible:false});flameVisible[i]=false;continue;}
      updateBillboardSpriteIndex(flames,i,{visible:true,position:[x+Math.cos(angle)*radius,y,z+Math.sin(angle)*radius],
        sizeWorld:[(.28+.05*(i%3))*scale,(.65+.15*(i%3)+.035*Math.sin(time*2.3+i))*scale],color:[i*.137,1,1,alpha]});flameVisible[i]=true;}
    if(smoke.visible)for(let i=0;i<5;i++){const age=(time*.19+i*.211)%1,size=(.25+age*.65)*scale;
      const alpha=i===0||i===3?1:detail;
      if(alpha===0){if(smokeVisible[i])updateBillboardSpriteIndex(smoke,i,{visible:false});smokeVisible[i]=false;continue;}
      updateBillboardSpriteIndex(smoke,i,{position:[x+w.x*age*age*.055*scale+.06*Math.sin(i*3.2),y+(.3+age*1.5)*scale,z+w.z*age*age*.055*scale],
        visible:true,sizeWorld:[size,size*1.3],color:[i*.17,1,1,Math.sin(Math.PI*age)*alpha]});smokeVisible[i]=true;}
    if(embers.visible)for(let i=0;i<14;i++){const age=(time*(.36+(i%3)*.04)+i*.371)%1,angle=i*2.39996,radius=.06+age*.1;
      updateBillboardSpriteIndex(embers,i,{position:[x+(Math.cos(angle)*radius+w.x*age*age*.035)*scale,y+(.07+age*1.3)*scale,z+(Math.sin(angle)*radius+w.z*age*age*.035)*scale],
        sizeWorld:[.009*scale,.022*scale],color:[1,.5,.1,Math.sin(Math.PI*age)*.7*detail]});}
    updateSceneLightPosition(light,[x,y+.28*scale,z]);
    const lightFade=Math.max(0,Math.min(1,(35-distance)/10));
    updateSceneLight(light,{intensity:intensity*lightFade*(1.8+.12*Math.sin(time*4.3)+.06*Math.sin(time*7.1)),range:4*scale});
  }
  onSceneDispose(scene,()=>disposeSpriteAtlas(atlas));
  return {update,flames,smoke,embers,light};
}
