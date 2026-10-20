import {createOutdoorLighting,readLightingSettings,skyEnvironmentOptions,type OutdoorLightingControl} from './outdoor-lighting';
import {AcesToneMapping,addTask,addToScene,createBloomPostProcessTask,
  createCsmDirectionalShadowGenerator,createDirectionalLight,createHemisphericLight,
  createRenderTarget,createRenderTask,enableRenderTaskTransmission,createDepthResolveTask,createSmaaPostProcessTask,createScreenSpaceContactShadowsPostProcessTask,
  createSurfaceRenderTargetTexture,disposeRenderTargetTexture,onSceneDispose,
  createTaaPostProcessTask,loadProceduralSkyEnvironment,onBeforeRender,setFog,
  setShadowTaskCasterMeshes,type EngineContext,type SceneContext} from '@babylonjs/lite';
import {addCloudSky} from './sky';
import {createOutdoorColorGrade} from './color-grading';
import {addRockMeshBlending} from './mesh-blending';

/** Shared first outdoor preset. Parameters are metres and linear-light intensities. */
export async function addOutdoorAtmosphere(engine:EngineContext,scene:SceneContext){
  scene.clearColor={r:.64,g:.69,b:.72,a:1};
  scene.imageProcessing={exposure:1.2,contrast:1.08,toneMappingEnabled:true,toneMapping:AcesToneMapping};
  setFog(scene,{mode:2,density:.0045,start:35,end:160,color:[.64,.69,.72]});
  const ambient=createHemisphericLight([0,1,0],.24);
  ambient.diffuseColor=[.78,.86,1];ambient.groundColor=[.24,.26,.22];addToScene(scene,ambient);
  const sun=createDirectionalLight([-.55,-.62,.35],1.55);
  sun.diffuse=[1,.94,.84];sun.specular=[1,.96,.9];addToScene(scene,sun);
  const lightingSettings=readLightingSettings();
  const environment=await loadProceduralSkyEnvironment(scene,{brdfUrl:`${import.meta.env.BASE_URL}lighting/brdf-lut.png`,
    ...skyEnvironmentOptions(lightingSettings)});
  const sky=addCloudSky(engine,scene);
  const shadows=createCsmDirectionalShadowGenerator(engine,sun,{mapSize:2048,numCascades:2,
    stabilizeCascades:true,shadowMaxZ:75,lambda:.65,cascadeBlendPercentage:.12,
    worldSpaceBias:.015,darkness:.16});sun.shadowGenerator=shadows;
  const lighting=createOutdoorLighting(scene,sun,ambient,sky,shadows,environment,lightingSettings);
  let meshes:typeof scene.meshes=[];
  function refreshShadows(){
    if(meshes.length===scene.meshes.length&&meshes.every((mesh,i)=>mesh===scene.meshes[i]))return;
    meshes=[...scene.meshes];
    for(const mesh of meshes)if(mesh!==sky)mesh.receiveShadows=true;
    // Grass receives the tree/building shadows but does not multiply the caster workload.
    const casters=meshes.filter(mesh=>mesh!==sky&&mesh.name!=='installation-lake-water'&&!mesh.name.startsWith('grass-chunk-')
      &&!mesh.name.includes('ground')&&!mesh.name.endsWith('mesh-decal')&&mesh.name!=='future-fence-footprint'
      &&(!mesh.name.startsWith('fir-chunk-')||mesh.name.endsWith('-lod0'))
      &&!mesh.name.startsWith('fir-impostor-')
      &&(!mesh.name.startsWith('maple-chunk-')||!mesh.name.endsWith('-lod3'))
      &&(!mesh.name.startsWith('cut-trunk-chunk-')||mesh.name.endsWith('-lod0'))
      &&(!mesh.name.startsWith('green-bush-chunk-')||mesh.name.endsWith('-lod0'))
      &&(!mesh.name.startsWith('lilac-chunk-')||mesh.name.endsWith('-lod0')));
    setShadowTaskCasterMeshes(shadows,casters);
  }
  onBeforeRender(scene,refreshShadows);
  return {refreshShadows,lighting};
}

/** Call before scene registration, with its default swapchain task disabled. */
export function addOutdoorPipeline(engine:EngineContext,scene:SceneContext,lighting?:OutdoorLightingControl,water?:{bindRefraction(grab:ReturnType<typeof enableRenderTaskTransmission>):void},blendRocks=false){
  // Lite PBR applies ACES in the material shader, so these targets contain display colours.
  const color=createRenderTarget({lbl:'outdoor-scene-color',format:engine.format,dFormat:'depth24plus',samples:1,size:engine});
  const multisampled=createRenderTarget({lbl:'outdoor-scene-msaa',format:engine.format,dFormat:'depth24plus',samples:4,size:engine});
  const render=createRenderTask({name:'outdoor-scene',rt:multisampled,rst:color,clrColor:scene.clearColor},engine,scene);
  if(water)water.bindRefraction(enableRenderTaskTransmission(render,engine,{linear:false,generateMipmaps:false,copyCount:1}));
  const depthResolve=createDepthResolveTask({name:'outdoor-depth-resolve',sourceTexture:multisampled,targetTexture:color},engine,scene);
  const contactTarget=createSurfaceRenderTargetTexture(engine,{lbl:'outdoor-contact-color',format:engine.format,samples:1,size:engine});
  const meshBlending=blendRocks?addRockMeshBlending(engine,scene,color):undefined;
  const contacts=createScreenSpaceContactShadowsPostProcessTask({name:'outdoor-contact-shadows',sourceTexture:meshBlending?.blend.outputTexture??color,depthTexture:color,
    targetTexture:contactTarget.rt,camera:scene.camera!,lightDirection:lighting?.lightDirection??{x:-.55,y:-.62,z:.35},
    resolutionScale:.5,intensity:.2,tint:[.48,.49,.52],stepCount:6,maxDistance:.2,
    thickness:.055,bias:.008,normalBias:.015,temporalWeight:.2,temporalSamples:8,spatialRadius:1,composition:'multiply'},engine,scene);
  lighting?.bindContacts(contacts);
  const grading=createOutdoorColorGrade(engine,scene,contactTarget);
  onSceneDispose(scene,()=>disposeRenderTargetTexture(contactTarget));
  const smaa=createSmaaPostProcessTask({name:'outdoor-smaa',sourceTexture:grading.output,threshold:.05,maxSearchSteps:24},engine,scene);
  const bloom=createBloomPostProcessTask({name:'outdoor-bloom',sourceTexture:smaa.outputTexture,
    threshold:.9,weight:.035,kernel:32,bloomScale:.5},engine,scene);
  // Lite's TAA has no motion reprojection: it resets history while walking,
  // exposing cycling offsets as flicker on fine needle coverage. Use a fixed
  // sample. Water and sky also use scene.viewProjection so their depth/silhouette
  // match PBR geometry, including the fixed subpixel offset.
  // MSAA + SMAA provide spatial AA; TAA still smooths history while stationary.
  const taa=createTaaPostProcessTask({name:'outdoor-taa',sourceTexture:bloom.outputTexture,
    sourceRenderTask:render,factor:.15,samples:1,disableOnCameraMove:true},engine,scene);
  for(const task of [render,depthResolve,...meshBlending?[meshBlending.geometry,meshBlending.blend]:[],contacts,grading.task,smaa,bloom,taa])addTask(scene,task);
  return {render,depthResolve,contacts,grading,smaa,bloom,taa,meshBlending};
}
