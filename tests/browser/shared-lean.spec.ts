import {test,expect} from '@playwright/test';

for(const [pagePath,source,player,walk] of [
  ['inst_1k.html','installations.ts','character','enter'],
  ['controller.html','controller-test.ts','player','walk'],
  ['footsteps.html','footsteps-test.ts','character','walk'],
  ['looting.html','looting-test.ts','player','walk'],
]){
  test(`${pagePath} uses package lean without moving the character`,async({page})=>{
    test.setTimeout(90000);const errors:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(`**/src/${source}*`,async route=>{
      const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
      expect(body).toContain(marker);
      await route.fulfill({response,body:body.replace(marker,`window.leanProbe={lean,camera,player:${player}};${marker}`)});
    });
    await page.goto(`/${pagePath}`);await expect(page.locator('#status')).toContainText('ready',{timeout:60000});
    await page.waitForFunction('window.leanProbe.player.snapshot().grounded');
    await page.locator(`#${walk}`).click();
    const body=await page.evaluate(()=>(window as any).leanProbe.player.snapshot().position);
    for(const [key,sign] of [['q',-1],['e',1]] as const){
      await page.keyboard.down(key);
      await page.waitForFunction(sign=>Math.sign((window as any).leanProbe.lean.amount)===sign&&Math.abs((window as any).leanProbe.lean.amount)>.2,sign);
      await page.keyboard.up(key);await page.waitForFunction('Math.abs(window.leanProbe.lean.amount)<.01');
    }
    await page.keyboard.down('q');await page.keyboard.down('e');
    await page.waitForFunction('Math.abs(window.leanProbe.lean.amount)<.01');
    await page.keyboard.up('q');await page.keyboard.up('e');
    const after=await page.evaluate(()=>(window as any).leanProbe.player.snapshot().position);
    expect(Math.hypot(body.x-after.x,body.z-after.z)).toBeLessThan(.02);
    await page.keyboard.down('q');await page.waitForFunction('window.leanProbe.lean.amount<-.2');
    await page.keyboard.press('Escape');await page.keyboard.up('q');
    await page.waitForFunction('Math.abs(window.leanProbe.lean.amount)<.01');
    expect(errors).toEqual([]);
  });
}
