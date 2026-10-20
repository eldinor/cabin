import {chromium} from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';

const materialOnly=process.argv.includes('--forest-materials'),forest=process.argv.includes('--forest')||materialOnly,infoOnly=process.argv.includes('--info'),probe=process.argv.includes('--probe')||infoOnly,paired=process.argv.includes('--paired'),isolation=process.argv.includes('--isolation');
const rounds=Number(process.argv.find(a=>a.startsWith('--rounds='))?.slice(9))||(probe||isolation||paired?1:3),frames=Number(process.argv.find(a=>a.startsWith('--samples='))?.slice(10))||(infoOnly?1:probe?60:150);
const modes=materialOnly?['forest-baseline','forest-materials-only']:forest?['forest-baseline','forest-optimized']:probe||paired?['optimized']:isolation?['optimized','grass-off','vegetation-off']:['baseline','optimized-no-thinning','optimized'];
const views=probe?['meadow']:['yard','meadow'];
const folder='artifacts/plant-benchmark';fs.mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args:['--enable-unsafe-webgpu','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const report={date:'2026-10-14',browser:browser.version(),host:{platform:os.platform(),cpu:os.cpus()[0]?.model,memoryGB:Math.round(os.totalmem()/2**30)},
  viewport:[1440,900],framesPerBlock:frames,rounds,conditions:'Vite development server; fixed camera, wind phase and noon lighting; MSAA4/SMAA/TAA/bloom/contact shadows unchanged',runs:[]};
try{
  for(let round=0;round<rounds;round++)for(const mode of round%2?[...modes].reverse():modes){
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
    let materialPatch=false,thinningPatch=false,assetPatch=false;
    let forestMaterials=0,forestAssets=0,forestThinning=false;
    const forestMaterialModules=new Set(),forestAssetKinds=new Set();
    if(mode==='forest-baseline'||mode==='forest-materials-only'){
      await page.route('**/src/tree-placement.ts*',async route=>{
        const response=await route.fetch(),body=(await response.text()).replace(/lodDistance:\s*6\b/,'lodDistance:8').replace(/lodBand:\s*4\b/,'lodBand:5');await route.fulfill({response,body});
      });
      for(const [kind,name] of [['trees','firs-lod0-lod1'],['bushes','lilacs-lod0-lod2']]){
        await page.route(`**/${kind}/${name}-optimized.glb`,async route=>{forestAssets++;forestAssetKinds.add(kind);await route.fulfill({path:`public/${kind}/${name}.glb`,contentType:'model/gltf-binary'});});
      }
      for(const module of ['trees','bushes'])await page.route(`**/src/${module}.ts*`,async route=>{
        const response=await route.fetch(),body=await response.text();let replaced=mode==='forest-baseline'?body.replace(/low\.material\s*=\s*distantMaterial\(low\.material\);/g,''):body;if(replaced!==body){forestMaterials++;forestMaterialModules.add(module);}
        if(module==='trees'&&mode==='forest-baseline')replaced=replaced
          .replace(/setMeshVisible\((full|low),\s*chunk\.visible\s*&&\s*selected\.length\s*>\s*0\);/g,'')
          .replace(/visible\s*&&\s*populated/g,'visible');
        if(module==='trees')replaced=replaced.replace(/if\s*\(settings\.lodDistance\s*===\s*8\s*&&\s*settings\.lodBand\s*===\s*5\)/,'if(false)');
        if(module==='bushes'){const next=replaced.replace(/const fraction\s*=\s*grassDensityFraction\([^;]*;/,'const fraction=1;');forestThinning=next!==replaced;replaced=next;}
        await route.fulfill({response,body:replaced});
      });
    }
    if(mode==='baseline'){
      await page.route('**/grass/grass-lods.glb',async route=>{assetPatch=true;await route.fulfill({path:'artifacts/plant-benchmark-baseline/grass-lods.glb',contentType:'model/gltf-binary'});});
      await page.route('**/src/grass.ts*',async route=>{const response=await route.fetch(),body=await response.text();
        const replaced=body.replace(/low\.material\s*=\s*distantMaterial\(low\.material\);/g,'');materialPatch=replaced!==body;
        await route.fulfill({response,body:replaced});});
    }
    const noThinning=mode==='baseline'||mode==='optimized-no-thinning';
    if(noThinning)await page.route('**/src/grass-thinning.ts*',async route=>{const response=await route.fetch(),body=await response.text();
      const replaced=body.replace(/function grassDensityFraction\([^)]*\)\s*\{[^}]*\}/,'function grassDensityFraction(){return 1;}');thinningPatch=replaced!==body;
      await route.fulfill({response,body:replaced});});
    await page.addInitScript(()=>{
      localStorage.clear();localStorage.setItem('installation-lighting-settings',JSON.stringify({version:1,lighting:{hour:12,autoCycle:false,cycleMinutes:10,cloudCover:.65,haze:.4,sunStrength:1,ambientStrength:1,environmentStrength:1,exposure:1.1,contrast:1.04,fogDensity:.0035,sunElevation:55,northRotation:0}}));
    });
    await page.goto(process.env.CABIN_TEST_URL??'http://127.0.0.1:4173/installations.html');
    await page.locator('#status').filter({hasText:'Test ground ready'}).waitFor({timeout:60000});
    if(mode==='baseline'&&(!materialPatch||!assetPatch)||noThinning&&!thinningPatch)throw Error(`Baseline fixture patch failed: ${mode}`);
    if(mode==='forest-baseline'&&(forestMaterialModules.size!==2||forestAssetKinds.size!==2||!forestThinning))throw Error(`Forest baseline fixtures did not apply: materials=${forestMaterials}, assets=${forestAssets}, thinning=${forestThinning}`);
    await page.evaluate(`(async()=>{const u=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;window.benchLite=await import(u);
      const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
      LiteCharacterController.prototype.step=function(...args){window.benchCharacter=this;return step.apply(this,args);};
      const wu=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/wind-settings.ts').name,{WindState}=await import(wu);
      WindState.prototype.advance=function(){};
    })()`);
    await page.waitForFunction('window.benchCharacter');
    const info=await page.evaluate(`(async()=>{
      window.benchScene=window.benchCharacter.world._scene;window.benchEngine=window.benchScene.surface.engine;
      const lite=window.benchLite;lite.setGpuTimingEnabled(window.benchEngine,true);await lite.setRenderTaskGpuTimingEnabled(window.benchEngine,true);
      const adapterInfo=window.benchEngine._device.adapterInfo;
      const adapter=adapterInfo?null:await navigator.gpu.requestAdapter({powerPreference:'high-performance'});const info=adapterInfo??adapter?.info;
      window.benchScene.fixedDeltaMs=16.6667;
      const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname==='/src/installation-terrain.ts').name;
      const {createInstallationTerrain}=await import(url),{sampleHeight}=await import('/src/terrain.ts');window.benchTerrain=createInstallationTerrain();window.benchHeight=sampleHeight;
      const camera=window.benchScene.camera;
      // Prevent the usual controller camera callback from replacing benchmark poses.
      camera.position.set=()=>camera.position;camera.target.set=()=>camera.target;
      document.getElementById('app').style.visibility='hidden';
      return {gpuSupported:lite.isGpuTimingSupported(window.benchEngine),taskSupported:lite.isRenderTaskGpuTimingSupported(window.benchEngine),
        adapter:info?{vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description}:null,
        canvas:[window.benchEngine.canvas.width,window.benchEngine.canvas.height]};
    })()`);
    if(mode==='grass-off'||mode==='vegetation-off')await page.evaluate(mode=>{
      const meshes=window.benchScene.meshes.filter(m=>m.name.startsWith('grass-chunk-')||(mode==='vegetation-off'&&(m.name.startsWith('fir-chunk-')||m.name.startsWith('lilac-chunk-'))));
      window.benchLite.onBeforeRender(window.benchScene,()=>{for(const mesh of meshes)if(mesh.visible!==false)window.benchLite.setMeshVisible(mesh,false);});
    },mode);
    for(const view of views){
      await page.evaluate(view=>{const camera=window.benchScene.camera,x=view==='yard'?-8:-18,z=view==='yard'?-3:-5;
        const h=window.benchHeight(window.benchTerrain,x,z);camera.position.x=x;camera.position.y=h+1.65;camera.position.z=z;
        camera.target.x=view==='yard'?-8:-20;camera.target.y=h+.3;camera.target.z=view==='yard'?-19:-27;
      },view);
      await page.waitForTimeout(2500);
      const block=await page.evaluate(async frames=>{
        window.benchCapture=async frames=>{
        const lite=window.benchLite,engine=window.benchEngine,raf=[],gpu=[],whole=[],tasks={},draws=[];let previous=0,lastFrame=-1;
        await new Promise(resolve=>{let n=0;function sample(time){if(previous)raf.push(time-previous);previous=time;draws.push(engine.drawCallCount);
          const timing=lite.getRenderTaskGpuTimings(engine);
          if(timing.status==='error')throw Error(timing.error);
          if(timing.status==='available'&&timing.frameIndex!==lastFrame){lastFrame=timing.frameIndex;gpu.push(timing.totalDurationMs);whole.push(engine.gpuFrameTimeMs);
            for(const t of timing.tasks)(tasks[t.name]??=[]).push(t.durationMs);
          }
          if(++n<frames)requestAnimationFrame(sample);else resolve();}requestAnimationFrame(sample);
        });
        const plants=window.benchScene.meshes.filter(m=>m.name.startsWith('grass-chunk-')&&m.name.endsWith('-lod0'));
        const count=plants.reduce((s,m)=>s+(m.visible===false?0:m.thinInstances.count),0),capacity=plants.reduce((s,m)=>s+m.thinInstances._capacity,0);
        const percentile=(a,p)=>a.toSorted((x,y)=>x-y)[Math.floor((a.length-1)*p)]??null;
        return {rafMs:{median:percentile(raf,.5),p95:percentile(raf,.95)},gpuMs:{median:percentile(gpu,.5),p95:percentile(gpu,.95)},
          wholeGpuMs:{median:percentile(whole,.5),p95:percentile(whole,.95)},taskMedians:Object.fromEntries(Object.entries(tasks).map(([name,v])=>[name,percentile(v,.5)])),
          medianDrawCalls:percentile(draws,.5),submittedPlants:count,totalPlants:capacity,gpuSamples:gpu.length,
          forestCounts:Object.fromEntries(['fir-chunk-','lilac-chunk-'].map(prefix=>[prefix,window.benchScene.meshes.filter(m=>m.name.startsWith(prefix)&&m.name.includes('-foliage-lod0')).reduce((s,m)=>s+(m.visible===false?0:m.thinInstances.count),0)])),
          pose:{position:[window.benchScene.camera.position.x,window.benchScene.camera.position.y,window.benchScene.camera.position.z],target:[window.benchScene.camera.target.x,window.benchScene.camera.target.y,window.benchScene.camera.target.z]},raw:{raf,gpu,whole,tasks}};
        };return window.benchCapture(frames);
      },frames);
      if(errors.length)throw Error(errors.join('\n'));
      report.runs.push({round:round+1,mode,view,...info,...block});
      if(round===0)await page.screenshot({path:`${folder}/${mode}-${view}.png`});
      fs.writeFileSync(`${folder}/results${materialOnly?'-forest-materials':forest?'-forest':infoOnly?'-info':probe?'-probe':paired?'-paired':isolation?'-isolation':''}.json`,JSON.stringify(report,null,2));
      console.log(JSON.stringify({round:round+1,mode,view,gpu:block.gpuMs,frame:block.rafMs,plants:block.submittedPlants,total:block.totalPlants,samples:block.gpuSamples,adapter:info.adapter}));
      if(paired)for(const state of ['grass-off','vegetation-off','optimized-restored']){
        const measured=await page.evaluate(async({state,frames})=>{
          const meshes=window.benchScene.meshes.filter(m=>m.name.startsWith('grass-chunk-')||m.name.startsWith('fir-chunk-')||m.name.startsWith('lilac-chunk-'));
          const visible=meshes.map(m=>m.visible!==false);
          for(const mesh of meshes)if(state==='vegetation-off'||state==='grass-off'&&mesh.name.startsWith('grass-chunk-'))window.benchLite.setMeshVisible(mesh,false);
          await new Promise(resolve=>setTimeout(resolve,2500));const result=await window.benchCapture(frames);
          meshes.forEach((mesh,i)=>window.benchLite.setMeshVisible(mesh,visible[i]));return result;
        },{state,frames});
        if(errors.length)throw Error(errors.join('\n'));report.runs.push({round:round+1,mode:state,view,...info,...measured});
        fs.writeFileSync(`${folder}/results-paired.json`,JSON.stringify(report,null,2));
        console.log(JSON.stringify({mode:state,view,gpu:measured.gpuMs,whole:measured.wholeGpuMs,plants:measured.submittedPlants}));
      }
    }
    await context.close();
  }
}finally{await browser.close();}
