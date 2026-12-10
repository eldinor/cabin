import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {preview} from 'vite';
import {chromium} from '@playwright/test';

const pages=['inst_1k.html','controller.html','footsteps.html','looting.html'];
const assets=JSON.parse(readFileSync(new URL('./four-page-assets.json',import.meta.url),'utf8'));
const files=directory=>readdirSync(directory).flatMap(name=>{
  const path=join(directory,name);return statSync(path).isDirectory()?files(path):[path.replaceAll('\\','/')];
});
const output=files('dist');
assert.deepEqual(output.filter(path=>path.endsWith('.html')).map(path=>path.slice(5)).sort(),[...pages].sort());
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
  for(const name of pages){
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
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
    for(const other of pages.filter(other=>other!==name))assert(links.includes(other),`${name} has no navigation to ${other}`);
    await page.locator(name==='inst_1k.html'?'#enter':'#walk').click();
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
    // Follow one header link per page, covering a complete cycle through the build.
    const next=pages[(pages.indexOf(name)+1)%pages.length];
    await page.locator(`header a[href="./${next}"]`).click();
    await page.waitForFunction(()=>/ready|Unable to start|failed/i.test(document.querySelector('#status')?.textContent??''),{timeout:60000});
    assert.match(await page.locator('#status').textContent(),/ready/i);
    assert.deepEqual(errors,[],`${name} reported errors`);
    console.log(`Passed: ${name} startup, movement and navigation`);await page.close();
  }
  assert.deepEqual(assets.filter(path=>!requested.has(path)),[],'Build list contains assets not requested by these pages');
  console.log(`Verified ${pages.length} pages and ${assets.length} public assets; total build ${(output.reduce((sum,path)=>sum+statSync(path).size,0)/1024/1024).toFixed(1)} MiB.`);
}finally{
  await browser?.close();await new Promise((resolve,reject)=>server.httpServer.close(error=>error?reject(error):resolve()));
}
