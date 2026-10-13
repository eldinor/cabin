import fs from 'node:fs';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';
const files=['forest_rock_kit_pbr_game_ready-opt.glb','pine_wood_stone_1-opt.glb','pine_wood_stone_3-opt.glb'];
const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
server.middlewares.use('/__rocks',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><style>body{margin:0;background:#889784}canvas{width:100vw;height:100vh;display:block}</style><canvas id="world"></canvas>');});
let browser;
try{
 await server.listen();browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-webgpu']});
 const errors=[];
 const inventory=[];
 for(const file of files){
  const page=await browser.newPage({viewport:{width:1200,height:800}});
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Error while parsing|Invalid Shader/.test(m.text()))errors.push(m.text());});
  await page.route('**/__rocks',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;background:#889784}canvas{width:100vw;height:100vh;display:block}</style><canvas id="world"></canvas>'}));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__rocks`);
  const result=await page.evaluate(async file=>{
   if(window.rockDispose)window.rockDispose();
   const L=await import('/node_modules/@babylonjs/lite/lib/index.js');
   const engine=await L.createEngine(document.querySelector('canvas')),scene=L.createSceneContext(engine);scene.clearColor={r:.53,g:.59,b:.52,a:1};
   L.addToScene(scene,L.createHemisphericLight([0,1,0],.9));L.addToScene(scene,L.createDirectionalLight([-.5,-1,.3],.8));
   const asset=await L.loadGltf(engine,`/glb/${file}`),root=L.createTransformNode('rock-inspection');
   asset.entities.forEach(n=>{n.parent=root;root.children.push(n);});
   function link(n){n.children.forEach(c=>{c.parent=n;link(c);});}link(root);
   const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],meshes=[];
   function visit(n){if(n.boundMin&&n.boundMax){meshes.push(n);const m=n.worldMatrix;
    for(const x of [n.boundMin[0],n.boundMax[0]])for(const y of [n.boundMin[1],n.boundMax[1]])for(const z of [n.boundMin[2],n.boundMax[2]]){
     const p=[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
     for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}}
   }n.children.forEach(visit);}visit(root);
   const dimensions=max.map((v,i)=>v-min[i]);root.position.set(-(min[0]+max[0])/2,-min[1],-(min[2]+max[2])/2);L.addToScene(scene,root);
   const ground=L.createGround(engine,{width:30,height:30}),mat=L.createStandardMaterial();mat.diffuseColor=[.35,.43,.27];ground.material=mat;ground.position.y=-.02;L.addToScene(scene,ground);
   const radius=Math.max(...dimensions),camera=L.createFreeCamera({x:radius*.9,y:radius*.65,z:radius*.9},{x:0,y:dimensions[1]*.35,z:0});camera.fov=.9;camera.nearPlane=.02;scene.camera=camera;
   await L.registerScene(scene);await L.startEngine(engine);
   const textureStats=[];
   const response=await fetch(`/glb/${file}`),buffer=await response.arrayBuffer(),view=new DataView(buffer),json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,view.getUint32(12,true))));
   const binStart=28+view.getUint32(12,true);
   for(const img of json.images??[]){const bv=json.bufferViews[img.bufferView],blob=new Blob([buffer.slice(binStart+(bv.byteOffset??0),binStart+(bv.byteOffset??0)+bv.byteLength)],{type:img.mimeType});
    const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let alphaMin=255;for(let i=3;i<pixels.length;i+=4)alphaMin=Math.min(alphaMin,pixels[i]);textureStats.push({width:bitmap.width,height:bitmap.height,alphaMin});bitmap.close();}
   window.rockDispose=()=>{L.stopEngine(engine);L.disposeScene(scene);L.disposeEngine(engine);};
   return {file,dimensions,meshCount:meshes.length,materials:meshes.map(m=>({name:m.material?.name,alphaBlend:m.material?.alphaBlend,metallic:m.material?.metallicFactor,roughness:m.material?.roughnessFactor})),textureStats,sourceMaterials:json.materials,sourceTextures:json.textures};
  },file);
  await page.waitForTimeout(400);await page.screenshot({path:`artifacts/${file.replace('.glb','')}-inspection.png`});inventory.push(result);
  await page.close();
 }
 fs.writeFileSync('artifacts/forest-rock-inspection.json',JSON.stringify({inventory,errors},null,2));console.log(JSON.stringify({inventory,errors},null,2));
}finally{await browser?.close();await server.close();}
