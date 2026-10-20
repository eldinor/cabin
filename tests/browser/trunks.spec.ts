import {test,expect} from '@playwright/test';

// Re-enable with INSTALLATION_TRUNKS_ENABLED when the trunks return to the world.
test.skip('two cut-trunk variants render as opaque thin instances with solid stem collision',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning'&&/Invalid|Error while parsing/.test(m.text()))errors.push(m.text());});
  await page.goto('/installations.html');
  await page.waitForFunction(()=>['Test ground ready','Unable to start'].includes(document.querySelector('#status')?.textContent??''),{timeout:60000});
  expect(await page.locator('#status').textContent(),errors.join('\n')).toBe('Test ground ready');
  await page.evaluate(`(async()=>{const {LiteCharacterController}=await import('/packages/LiteCC/src/index.ts'),step=LiteCharacterController.prototype.step;
    LiteCharacterController.prototype.step=function(...args){window.trunkCC=this;return step.apply(this,args);};})()`);
  await page.waitForFunction('window.trunkCC');
  const result=await page.evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/@babylonjs_lite.js')).name;
    const L=await import(url),scene=window.trunkCC.world._scene;
    const full=scene.meshes.filter(m=>m.name.startsWith('cut-trunk-chunk-')&&m.name.endsWith('-lod0'));
    const descriptors=await (await fetch('/trunks/trunks.json')).json();
    const count=full.reduce((sum,m)=>sum+m.thinInstances.count,0);
    let hits=0;for(const mesh of full){const variant=Number(mesh.name.split('-').at(-2)),d=descriptors[variant],thin=mesh.thinInstances;
      for(let i=0;i<thin.count;i++){const m=thin.matrices,offset=i*16,x=m[offset+12],y=m[offset+13],z=m[offset+14],scale=Math.hypot(m[offset],m[offset+2]);
        const hit=L.physicsRaycast(window.trunkCC.world,{x,y:y+d.height*scale+1,z},{x,y:y+.1,z});
        if(hit.hasHit&&hit.hitPoint.y>y+.3)hits++;
      }
    }
    const first=full.find(m=>m.thinInstances.count>0),m=first.thinInstances.matrices,x=m[12],y=m[13],z=m[14],camera=scene.camera;
    camera.position.set=()=>{};camera.target.set=()=>{};Object.assign(camera.position,{x:x+2,y:y+1.5,z:z+2});Object.assign(camera.target,{x,y:y+.3,z});
    const all=scene.meshes.filter(m=>m.name.startsWith('cut-trunk-chunk-'));
    return {count,hits,variants:descriptors.length,opaque:all.every(m=>!m.material.alphaBlend&&m.material.alpha===1&&m.material.baseColorFactor[3]===1&&m.material.doubleSided&&(L.getPbrAlphaCutoff(m.material)??0)===0&&m.material.metallicFactor===0),
      partners:full.every(m=>!!m.thinInstances._lodPartner),farSimple:scene.meshes.filter(m=>m.name.startsWith('cut-trunk-chunk-')&&m.name.endsWith('-lod1')).every(m=>!m.material.normalTexture&&!m.material.ormTexture),
      noWind:full.every(m=>!m.material.plugins?.some(p=>/Wind/.test(p.name)))};
  })()`);
  expect(result).toMatchObject({count:12,hits:12,variants:2,opaque:true,partners:true,farSimple:true,noWind:true});
  await page.waitForTimeout(400);await page.screenshot({path:'artifacts/cut-trunks-first-pass.png'});
  expect(errors).toEqual([]);
});
