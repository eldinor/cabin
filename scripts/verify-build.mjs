import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {preview} from 'vite';
import {chromium} from '@playwright/test';

const pages=['inst_1k.html','controller.html','footsteps.html','looting.html','newgrass.html','pg-plants.html'];
const assets=JSON.parse(readFileSync(new URL('./build-assets.json',import.meta.url),'utf8'));
// GPU-dependent transcoder choices: all are shipped, but only one path is used per device.
const platformDecoders=new Set(assets.filter(path=>/\/decoder\/(uastc_|msc_basis_)/.test(path)));
const files=directory=>readdirSync(directory).flatMap(name=>{
  const path=join(directory,name);return statSync(path).isDirectory()?files(path):[path.replaceAll('\\','/')];
});
const output=files('dist');
assert.deepEqual(output.filter(path=>path.endsWith('.html')).map(path=>path.slice(5)).sort(),['index.html',...pages].sort());
assert.deepEqual(output.filter(path=>!path.startsWith('dist/assets/')&&!path.endsWith('.html')).map(path=>path.slice(5)).sort(),[...assets].sort());
assert(!output.some(path=>/\.exr$/i.test(path)),'EXR in build');

const server=await preview({preview:{host:'127.0.0.1',port:4181,strictPort:true}});
let browser;
try{
  browser=await chromium.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:process.platform==='win32'?{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}:{}),
    args:['--enable-unsafe-webgpu'],
  });
  const requested=new Set(),base='http://127.0.0.1:4181/';
  // The navigation page must work without JavaScript or a GPU.
  const home=await browser.newPage({javaScriptEnabled:false,viewport:{width:1440,height:900}});
  const homeRequests=[];
  home.on('request',request=>homeRequests.push(request.url()));
  assert.equal((await home.goto(base)).status(),200);
  assert.equal(await home.locator('h1').count(),1);
  const cards=home.locator('.demo-card');assert.equal(await cards.count(),pages.length);
  const destinations=await cards.evaluateAll(nodes=>nodes.map(node=>new URL(node.href).pathname.slice(1)));
  assert.deepEqual([...destinations].sort(),[...pages].sort());
  assert(!homeRequests.some(url=>/\.(js|wasm|glb|ktx2)(\?|$)/i.test(url)),'Home loads a scene or scripts');
  for(const viewport of [{width:1440,height:900},{width:1366,height:768},{width:1280,height:720},{width:390,height:844}]){
    await home.setViewportSize(viewport);
    assert(await home.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Home overflows horizontally');
    assert(await home.evaluate(()=>document.documentElement.scrollHeight<=innerHeight),`Home does not fit one screen at ${viewport.width}x${viewport.height}`);
    await home.screenshot({path:`artifacts/home-${viewport.width}.png`,fullPage:true});
  }
  await home.close();console.log('Passed: home navigation without JavaScript, desktop and mobile layouts');
  for(const name of pages){
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(/^https?:/.test(url)&&!url.startsWith(base)){errors.push(`External dependency: ${url}`);void route.abort();}
      else void route.continue();
    });
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
    page.on('response',response=>{if(response.status()>=400)errors.push(`${response.status()} ${response.url()}`);});
    page.on('request',request=>{
      if(request.url().startsWith(base))requested.add(decodeURIComponent(new URL(request.url()).pathname.slice(1)));
    });
    const response=await page.goto(base+name);assert.equal(response.status(),200);
    await page.waitForFunction(()=>/ready|Unable to start|failed/i.test(document.querySelector('#status')?.textContent??''),{timeout:60000});
    assert.match(await page.locator('#status').textContent(),/ready/i);
    const links=await page.locator('header a').evaluateAll(nodes=>nodes.map(node=>new URL(node.href).pathname.slice(1)));
    assert(links.includes('index.html'),`${name} has no return link to the home page`);
    for(const other of pages.filter(other=>other!==name))assert(links.includes(other),`${name} has no navigation to ${other}`);
    await page.locator(['inst_1k.html','newgrass.html'].includes(name)?'#enter':'#walk').click();
    await page.keyboard.down('KeyW');await page.waitForTimeout(300);await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape');
    if(name==='footsteps.html'){
      for(const surface of ['dirt','grass','leaves','gravel','rock','mud','wood','metal','water']){
        await page.locator(`[data-surface="${surface}"]`).click();await page.keyboard.press('Escape');
      }
      assert.equal([...requested].filter(path=>path.endsWith('.wav')).length,57);
    }
    if(name==='looting.html'){
      assert.match(await page.locator('#loot-info').textContent(),/F.*take an item/);
      await page.keyboard.press('Tab');assert(await page.locator('#loot-panel').isVisible());
      await page.keyboard.press('Escape');
    }
    if(name==='pg-plants.html'){
      const grounds=await page.locator('#ground option').evaluateAll(options=>options.map(option=>option.value));
      for(const ground of grounds){await page.locator('#ground').selectOption(ground);
        await page.waitForFunction(()=>!document.querySelector('#ground').disabled);}
      for(const system of ['ours','pg'])await page.locator('#system').selectOption(system);
    }
    // Follow one header link per page, covering a complete cycle through the build.
    const next=pages[(pages.indexOf(name)+1)%pages.length];
    await page.locator(`header a[href="./${next}"]`).click();
    await page.waitForFunction(()=>/ready|Unable to start|failed/i.test(document.querySelector('#status')?.textContent??''),{timeout:60000});
    assert.match(await page.locator('#status').textContent(),/ready/i);
    assert.deepEqual(errors,[],`${name} reported errors`);
    console.log(`Passed: ${name} startup, movement and navigation`);await page.close();
  }
  assert.deepEqual(assets.filter(path=>!requested.has(path)&&!platformDecoders.has(path)),[],'Build list contains assets not requested by these pages');
  console.log(`Verified home, ${pages.length} demos and ${assets.length} public assets; total build ${(output.reduce((sum,path)=>sum+statSync(path).size,0)/1024/1024).toFixed(1)} MiB.`);
}finally{
  await browser?.close();await new Promise((resolve,reject)=>server.httpServer.close(error=>error?reject(error):resolve()));
}
