/* Cross-engine responsive shell and camera smoke test. */
const {chromium,firefox,webkit}=require("playwright");
const assert=require("node:assert/strict");
const url=process.env.SDG_TEST_URL||"http://127.0.0.1:8765/";
(async()=>{
 for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
   await page.goto(url,{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>document.querySelector("#graph")?.style.transform.includes("translate3d"));
   await page.waitForSelector("#nodes .node",{state:"attached"});
   const account=await page.locator("#account").boundingBox(),gear=await page.locator("#settingsGear").boundingBox();
   assert(account&&gear&&account.x>gear.x&&account.x+account.width<=390,name+" pinned tools");
   const viewport=page.locator("#viewport"),width=(await viewport.boundingBox()).width;
   const toggle=page.locator("#sidebarToggle");
   await toggle.click();await page.waitForTimeout(200);
   assert.equal((await viewport.boundingBox()).width,width,name+" sidebar does not resize canvas");
   await toggle.click();await page.waitForTimeout(200);
   await page.locator("#zoomFit").click();
   await page.waitForTimeout(50);
   const before=await page.evaluate(()=>new DOMMatrix(getComputedStyle(document.querySelector("#graph")).transform).a);
   await page.evaluate(()=>{
    const v=document.querySelector("#viewport"),r=v.getBoundingClientRect(),x=r.left+r.width*.5,y=r.top+r.height*.4;
    const fire=(target,type,id,px,py)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:"touch",pointerId:id,clientX:px,clientY:py,button:0}));
    fire(v,"pointerdown",1,x-30,y);fire(v,"pointerdown",2,x+30,y);
    fire(window,"pointermove",1,x-65,y);fire(window,"pointermove",2,x+65,y);
    fire(window,"pointerup",1,x-65,y);fire(window,"pointerup",2,x+65,y);
   });
   await page.waitForFunction(z=>new DOMMatrix(getComputedStyle(document.querySelector("#graph")).transform).a>z*1.5,before);
   assert.equal(await page.locator("#spacer").evaluate(e=>e.style.width),"",name+" no gesture-time spacer width changes");
   await page.locator("#settingsGear").click();
   await page.locator("#modalLayer.open").waitFor({state:"visible"});
   assert.match(await page.locator("#modalTitle").innerText(),/Tree Options/);
   await page.locator("#closeModal").click();
   console.log(name+": mobile header, sidebar, pinch, settings passed");
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
