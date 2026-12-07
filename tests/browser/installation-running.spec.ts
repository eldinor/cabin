import {expect,test} from '@playwright/test';

test('running cadence remains continuous over installation slopes',async({page})=>{
  test.setTimeout(120000);
  await page.route('**/src/installations.ts*',async route=>{
    const response=await route.fetch(),body=await response.text(),marker='await registerSceneWithShadowSupport(scene);';
    await route.fulfill({response,body:body.replace(marker,`window.runningProbe={character,footsteps,trace:[],
      warp(x,z,heading){footsteps.reset();character.teleport({x,y:sampleHeight(terrain,x,z)+.9,z});snapshot=character.snapshot();yaw=heading;}
    };
    const runAdvance=footsteps.advance;footsteps.advance=(dt,previous,snapshot,moving,sprinting)=>{
      runAdvance(dt,previous,snapshot,moving,sprinting);
      if(active)window.runningProbe.trace.push({dt,g:snapshot.grounded,distance:Math.hypot(snapshot.position.x-previous.position.x,snapshot.position.z-previous.position.z),steps:footsteps.stats.steps});
    };
    character.events.on('landed',({velocity})=>{if(active)window.runningProbe.trace.push({land:velocity});});
    ${marker}`)});
  });
  await page.goto('/installations.html');await expect(page.locator('#status')).toHaveText('Test ground ready',{timeout:90000});
  for(const [x,z,heading] of [[-25,-20,Math.PI],[-5,15,Math.PI],[-26,2,0],[-26,22,Math.PI]]){
    await page.evaluate(([x,z,heading])=>{const p=(window as any).runningProbe;p.warp(x,z,heading);p.trace=[];},[x,z,heading]);
    await page.locator('#enter').click();await page.waitForFunction(()=>(window as any).runningProbe.character.snapshot().grounded);
    await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');await page.waitForTimeout(4000);await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');await page.keyboard.press('Escape');
    const trace=await page.evaluate(()=>(window as any).runningProbe.trace);
    let time=0,last=-1,count=trace.find((t:any)=>t.dt)?.steps??0,continuous=true;const gaps:number[]=[];
    for(const t of trace){
      if(t.land!==undefined){continuous=false;continue;}time+=t.dt;
      if(!t.g||t.distance/t.dt<4.5)continuous=false;
      if(t.steps!==count){if(last>=0&&continuous)gaps.push(time-last);last=time;count=t.steps;continuous=true;}
    }
    // Real collisions/slowdowns are excluded; sustained unobstructed sprinting is rhythmic.
    expect(gaps.length).toBeGreaterThan(3);
    for(const gap of gaps){expect(gap).toBeGreaterThan(.25);expect(gap).toBeLessThan(.5);}
  }
});
