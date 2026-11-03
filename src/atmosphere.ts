import {createOutdoorLighting,readLightingSettings,type OutdoorLightingControl} from './outdoor-lighting';
import {addTask,addToScene,createBloomPostProcessTask,
  createCsmDirectionalShadowGenerator,createDirectionalLight,createHemisphericLight,
  createRenderTarget,createRenderTask,enableRenderTaskTransmission,createDepthResolveTask,createSmaaPostProcessTask,createScreenSpaceContactShadowsPostProcessTask,
  createSurfaceRenderTargetTexture,disposeRenderTargetTexture,onSceneDispose,
  createTaaPostProcessTask,onBeforeRender,setFog,
  setShadowTaskCasterMeshes,type EngineContext,type SceneContext} from '@babylonjs/lite';
import {addCloudSky} from './sky';
import {createHdrDisplay} from './hdr-display';
import {addRockMeshBlending} from './mesh-blending';
import {createSharedSky} from './shared-sky';
import {lightingProfile} from './lighting-settings';
import {createAerialPerspective} from './aerial-perspective';
import {createGrassMaterialVariant} from './grass-material-variants';
import {initializeCsmReceiver} from './initialize-csm-receiver';

/** Shared first outdoor preset. Parameters are metres and linear-light intensities. */
export async function addOutdoorAtmosphere(engine:EngineContext,scene:SceneContext){
  scene.clearColor={r:.64,g:.69,b:.72,a:1};
  scene.imageProcessing={exposure:1,contrast:1,toneMappingEnabled:false};
  setFog(scene,{mode:2,density:.0045,start:35,end:160,color:[.64,.69,.72]});
  const ambient=createHemisphericLight([0,1,0],.24);
  ambient.name='outdoor-ambient';
  ambient.diffuseColor=[.78,.86,1];ambient.groundColor=[.24,.26,.22];addToScene(scene,ambient);
  const sun=createDirectionalLight([-.55,-.62,.35],1.55);
  sun.name='outdoor-sun';
  sun.diffuse=[1,.94,.84];sun.specular=[1,.96,.9];addToScene(scene,sun);
  const lightingSettings=readLightingSettings();
  const environment=await createSharedSky(engine,scene,lightingProfile(lightingSettings));
  const sky=addCloudSky(engine,scene);
  const shadows=createCsmDirectionalShadowGenerator(engine,sun,{mapSize:2048,numCascades:2,
    stabilizeCascades:true,shadowMaxZ:75,lambda:.65,cascadeBlendPercentage:.12,
    worldSpaceBias:.015,darkness:.16});sun.shadowGenerator=shadows;
  const moon=createDirectionalLight([.55,-.62,-.35],0);moon.name='outdoor-moon';addToScene(scene,moon);
  const moonShadows=createCsmDirectionalShadowGenerator(engine,moon,{mapSize:1024,numCascades:2,
    stabilizeCascades:true,shadowMaxZ:55,lambda:.65,cascadeBlendPercentage:.15,worldSpaceBias:.018,darkness:.2});
  moon.shadowGenerator=moonShadows;
  initializeCsmReceiver(engine,shadows);initializeCsmReceiver(engine,moonShadows);
  const lighting=createOutdoorLighting(scene,sun,ambient,sky,shadows,environment,lightingSettings,{light:moon,shadows:moonShadows});
  const aerial=createAerialPerspective(scene,lighting);
  let meshes:typeof scene.meshes=[];
  function refreshShadows(){
    if(meshes.length===scene.meshes.length&&meshes.every((mesh,i)=>mesh===scene.meshes[i]))return;
    meshes=[...scene.meshes];
    for(const mesh of meshes)if(mesh!==sky)mesh.receiveShadows=true;
    // Grass receives the tree/building shadows but does not multiply the caster workload.
    const casters=meshes.filter(mesh=>mesh!==sky&&mesh.name!=='installation-lake-water'&&!mesh.name.startsWith('grass-chunk-')
      &&!mesh.name.includes('ground')&&!mesh.name.endsWith('mesh-decal')&&mesh.name!=='future-fence-footprint'&&!mesh.name.startsWith('entrance-debris-')
      &&(!mesh.name.startsWith('fir-chunk-')||mesh.name.endsWith('-lod0'))
      &&!mesh.name.startsWith('fir-impostor-')
      &&(!mesh.name.startsWith('maple-chunk-')||!mesh.name.endsWith('-lod3'))
      &&(!mesh.name.startsWith('cut-trunk-chunk-')||mesh.name.endsWith('-lod0'))
      &&(!mesh.name.startsWith('green-bush-chunk-')||mesh.name.endsWith('-lod0'))
      &&(!mesh.name.startsWith('lilac-chunk-')||mesh.name.endsWith('-lod0')));
    setShadowTaskCasterMeshes(shadows,casters);
    setShadowTaskCasterMeshes(moonShadows,casters);
  }
  onBeforeRender(scene,refreshShadows);
  return {refreshShadows,lighting,aerial,grassShadowFilter:createGrassMaterialVariant(scene,sun)};
}

/** Call before scene registration, with its default swapchain task disabled. */
export function addOutdoorPipeline(engine:EngineContext,scene:SceneContext,lighting?:OutdoorLightingControl,water?:{bindRefraction(grab:ReturnType<typeof enableRenderTaskTransmission>):void},blendRocks=false){
  if(!lighting)throw new Error('HDR outdoor pipeline requires lighting controls');
  const color=createRenderTarget({lbl:'outdoor-scene-color',format:'rgba16float',dFormat:'depth24plus',samples:1,size:engine});
  const multisampled=createRenderTarget({lbl:'outdoor-scene-msaa',format:'rgba16float',dFormat:'depth24plus',samples:4,size:engine});
  const render=createRenderTask({name:'outdoor-scene',rt:multisampled,rst:color,clrColor:scene.clearColor},engine,scene);
  // Explicit HDR targets and material plugins own linear output. Do not invoke
  // Lite's automatic transmission retargeting (which would remove our MSAA resolve).
  if(water)water.bindRefraction(enableRenderTaskTransmission(render,engine,{linear:false,generateMipmaps:false,copyCount:1}));
  const depthResolve=createDepthResolveTask({name:'outdoor-depth-resolve',sourceTexture:multisampled,targetTexture:color},engine,scene);
  const contactTarget=createSurfaceRenderTargetTexture(engine,{lbl:'outdoor-contact-color',format:'rgba16float',samples:1,size:engine});
  const meshBlending=blendRocks?addRockMeshBlending(engine,scene,color):undefined;
  const contacts=createScreenSpaceContactShadowsPostProcessTask({name:'outdoor-contact-shadows',sourceTexture:meshBlending?.blend.outputTexture??color,depthTexture:color,
    targetTexture:contactTarget.rt,camera:scene.camera!,lightDirection:lighting?.lightDirection??{x:-.55,y:-.62,z:.35},
    resolutionScale:.5,intensity:.2,tint:[.48,.49,.52],stepCount:6,maxDistance:.2,
    thickness:.055,bias:.008,normalBias:.015,temporalWeight:.2,temporalSamples:8,spatialRadius:1,composition:'multiply'},engine,scene);
  lighting?.bindContacts(contacts);
  onSceneDispose(scene,()=>disposeRenderTargetTexture(contactTarget));
  const bloomTarget=createSurfaceRenderTargetTexture(engine,{lbl:'outdoor-hdr-bloom-color',format:'rgba16float',samples:1,size:engine});
  onSceneDispose(scene,()=>disposeRenderTargetTexture(bloomTarget));
  const bloom=createBloomPostProcessTask({name:'outdoor-bloom',sourceTexture:contactTarget.rt,targetTexture:bloomTarget.rt,
    threshold:1.05**2.2,exposure:lighting.profile.exposure,weight:.035,kernel:32,bloomScale:.5},engine,scene);
  const bloomControls={get weight(){return bloom.weight;},set weight(v:number){bloom.weight=v;},
    get threshold(){return bloom.threshold**(1/2.2);},set threshold(v:number){bloom.threshold=v**2.2;},
    get kernel(){return bloom.kernel;},set kernel(v:number){bloom.kernel=v;},exposure:1,
    updateUniforms(){bloom.exposure=lighting.profile.exposure*bloomControls.exposure;bloom.updateUniforms();}};
  let bloomExposure=bloom.exposure;
  onBeforeRender(scene,()=>{const next=lighting.profile.exposure*bloomControls.exposure;if(next!==bloomExposure){bloomExposure=next;bloomControls.updateUniforms();}});
  const grading=createHdrDisplay(engine,scene,bloomTarget,lighting);
  const smaa=createSmaaPostProcessTask({name:'outdoor-smaa',sourceTexture:grading.output,threshold:.05,maxSearchSteps:24},engine,scene);
  // Lite's TAA has no motion reprojection: it resets history while walking,
  // exposing cycling offsets as flicker on fine needle coverage. Use a fixed
  // sample. Water and sky also use scene.viewProjection so their depth/silhouette
  // match PBR geometry, including the fixed subpixel offset.
  // MSAA + SMAA provide spatial AA; TAA still smooths history while stationary.
  const taa=createTaaPostProcessTask({name:'outdoor-taa',sourceTexture:smaa.outputTexture,
    sourceRenderTask:render,factor:.15,samples:1,disableOnCameraMove:true},engine,scene);
  // A new display transform must not blend with history from the previous one.
  // Use the public current-frame weight for one execution, retaining the user's setting.
  let displayHistory='';const executeTaa=taa.execute!.bind(taa);
  taa.execute=()=>{const version=`${grading.revision}:${lighting.sky.revision}`,factor=taa.factor;
    if(version!==displayHistory){displayHistory=version;taa.factor=1;}
    try{return executeTaa();}finally{taa.factor=factor;}};
  for(const task of [render,depthResolve,...meshBlending?[meshBlending.geometry,meshBlending.blend]:[],contacts,bloom,grading.task,smaa,taa])addTask(scene,task);
  return {render,depthResolve,contacts,grading,smaa,bloom,bloomControls,taa,meshBlending};
}
