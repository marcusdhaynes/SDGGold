// Native WebView2 real UI fixture: only original public synthetic example, never private course materials.
import {writeFile,readFile,mkdir,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const mode=process.argv[2], out=resolve(process.argv[3]), fixturePath=resolve(process.argv[4]), PORT=19224;
const raw=await readFile(fixturePath),ex=JSON.parse(raw);
assert.equal(ex.course.course_id,'understanding-fair-investigations');assert.equal(ex.nodes.length,10);
const digest=b=>createHash('sha256').update(b).digest('hex');
const root=ex.nodes.find(n=>n.id==='observe'),locked=ex.nodes.find(n=>n.id==='compare');
assert.ok(root&&!root.prerequisites.length&&locked.prerequisites.includes(root.id));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const poll=async(fn,ms=45000)=>{const end=Date.now()+ms;let last;do{try{const v=await fn();if(v)return v}catch(e){last=e}await sleep(250)}while(Date.now()<end);throw Error('wait expired '+(last?.message||''));};
const target=await poll(async()=>{let a=await (await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();return a.find(x=>x.url==='http://sur.localhost/index.html'&&x.webSocketDebuggerUrl)});
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((ok,no)=>{ws.addEventListener('open',ok,{once:true});ws.addEventListener('error',no,{once:true});});
let id=0,pending=new Map();const diagnostics=[];
ws.addEventListener('message',e=>{let m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')diagnostics.push({kind:'exception',text:m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text});if(m.method==='Log.entryAdded')diagnostics.push({kind:'log',text:m.params.entry?.text});if(!pending.has(m.id))return;let {ok,no}=pending.get(m.id);pending.delete(m.id);m.error?no(Error(JSON.stringify(m.error))):ok(m.result);});
async function call(method,params={}){let n=++id;return await Promise.race([new Promise((ok,no)=>{pending.set(n,{ok,no});ws.send(JSON.stringify({id:n,method,params}));}),sleep(15000).then(()=>{throw Error('CDP timeout '+method)})]);}
async function evalUI(expression){let r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const visible="e=>!!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&!e.closest('[aria-hidden=true]')";
const select=selector=>"Array.from(document.querySelectorAll("+JSON.stringify(selector)+")).find("+visible+")";
const byText=(selector,text)=>"Array.from(document.querySelectorAll("+JSON.stringify(selector)+")).find(e=>("+visible+")(e)&&e.textContent.trim()==="+JSON.stringify(text)+")";
async function clickExpr(expr){const p=await poll(async()=>await evalUI("(()=>{let e="+expr+";if(!e||e.disabled)return null;e.scrollIntoView({block:'center'});let b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()"));await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});}
const click=selector=>clickExpr(select(selector));
const snap=async name=>writeFile(join(out,name),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const waitText=async(selector,text)=>poll(()=>evalUI("("+select(selector)+")?.textContent.includes("+JSON.stringify(text)+")"));
await mkdir(out,{recursive:true});
try{
 await call('Page.enable');await call('DOM.enable');await call('Runtime.enable');await call('Log.enable');
 try { await poll(()=>evalUI("document.readyState==='complete'&&!!window.SDGGoldState&&!!document.querySelector('.node')"),10000); }
 catch {
  await call('Page.reload',{ignoreCache:true});
  try { await poll(()=>evalUI("document.readyState==='complete'&&!!window.SDGGoldState&&!!document.querySelector('.node')"),20000); }
  catch(e) {
   console.log('Native boot diagnostic',await evalUI("({url:location.href,ready:document.readyState,root:!!document.querySelector('#app'),nodes:document.querySelectorAll('.node').length,engine:typeof window.SDGStudyEngine,state:typeof window.SDGGoldState,graph:typeof window.SDGGraphLayout,scripts:Array.from(document.scripts).map(s=>s.src),text:document.body?.innerText.slice(0,500)})"));
   console.log('Boot exceptions',JSON.stringify(diagnostics.map(d=>({kind:d.kind,text:String(d.text).slice(0,300)})).slice(-20)));await snap('boot-failed.png');throw e;
  }
 }
 assert.equal(await evalUI("location.origin"),'http://sur.localhost');
 assert.equal(await evalUI("window.isSecureContext"),true);
 assert.equal(await evalUI("typeof window.__SDG_BUILD"),'undefined');assert.equal(await evalUI("typeof window.SDGShell"),'undefined');
 assert.equal(await evalUI("fetch('/sw.js').then(r=>r.status)"),404);assert.equal(await evalUI("fetch('/C715-test-forbidden.json').then(r=>r.status)"),404);
 assert.equal(await evalUI("fetch('/state.json').then(r=>r.status)"),404);
 const embedded=await evalUI("fetch('/EXAMPLE_COMPLETE_COURSE.json').then(r=>r.text())");
 assert.equal(digest(Buffer.from(embedded)),digest(raw));
 const deny=await evalUI("new Promise(resolve=>{let seen=false;const timer=setTimeout(()=>resolve(seen),3000);document.addEventListener('securitypolicyviolation',e=>{if(e.violatedDirective.startsWith('connect-src')&&e.blockedURI.includes('example.invalid')){seen=true;clearTimeout(timer);resolve(true)}},{once:true});fetch('https://example.invalid/offline-fixture').catch(()=>{});})");
 assert.equal(deny,true,'CSP did not demonstrably block external connect');
 console.log('PASS immutable public example bytes, no SW/native updater/state/private fixture route; CSP denies external connect');
 if(mode==='verify-restart'){
   await poll(()=>evalUI("window.SDGGoldState.course.course?.course_id==="+JSON.stringify(ex.course.course_id)));
   assert.equal(await evalUI("window.SDGGoldState.course.nodes.length"),10);
   assert.equal(await evalUI("window.SDGGoldState.progress.observe"),1);
   assert.equal(await evalUI("document.querySelector('#sidebarToggle').getAttribute('aria-expanded')"),'false');
   await click('[data-node="observe"]');await waitText('#panelTitle',root.title);
   assert.equal(await evalUI("document.querySelectorAll('#panelDots .done').length"),1);
   await waitText('#panelBody','Saved');
   await snap('reopened-progress.png');
   await click('#closePanel');
   await click('[data-view="studio"]');await poll(()=>evalUI("!!document.querySelector('#studio-use')&&!document.querySelector('#studio-use').disabled"));
   await waitText('#studio-course-title',ex.course.title);
   await snap('reopened-studio.png');
   console.log('PASS real native reopen: IndexedDB course and Studio import retained, exact root checkpoint/bookmark + sidebar preference persisted');
 }else{
   await snap('initial.png');
   await click('[data-view="studio"]');await poll(()=>evalUI("!!document.querySelector('#studio-files')"));
   const {root:dom}=await call('DOM.getDocument');const {nodeId}=await call('DOM.querySelector',{nodeId:dom.nodeId,selector:'#studio-files'});
   assert.ok(nodeId);await call('DOM.setFileInputFiles',{nodeId,files:[fixturePath]});
   await poll(()=>evalUI("!!document.querySelector('#studio-use')&&!document.querySelector('#studio-use').disabled"));
   await waitText('#studio-message','Structural checks passed');await waitText('#studio-course-title',ex.course.title);
   assert.equal(await evalUI("document.querySelector('#studio-nodes').textContent.trim()"),'10');
   assert.equal(await evalUI("document.querySelector('#studio-errors').children.length"),0);
   await snap('validated-studio.png');
   const down=join(out,'downloads');await mkdir(down,{recursive:true});
   await call('Page.setDownloadBehavior',{behavior:'allow',downloadPath:down});
   await click('#studio-export');
   const exported=join(down,'SDGGold_'+ex.course.course_id+'.json');
   const bytes=await poll(async()=>{const s=await stat(exported);return s.size>0&&await readFile(exported)});
   assert.deepEqual(JSON.parse(bytes),ex);assert.deepEqual(await readFile(fixturePath),raw);
   console.log('PASS actual user file input, deterministic validation and actual exported JSON deep-equal public source; source_sha256='+digest(raw)+' export_sha256='+digest(bytes));
   await click('#studio-use');
   await poll(()=>evalUI("window.SDGGoldState.course.course?.course_id==="+JSON.stringify(ex.course.course_id)+"&&document.querySelectorAll('.node').length===10"));
   assert.equal(await evalUI("window.SDGGoldState.progress.observe||0"),0);
   await click('[data-node="compare"]');await waitText('#panelBody','This path is locked');await click('#closePanel');
   await click('[data-node="observe"]');await waitText('#panelTitle',root.title);await waitText('#panelBody','Check your understanding');
   const wrong=await evalUI("Array.from(document.querySelectorAll('#panelBody .option-answer')).find(b=>b.textContent.trim()!=="+JSON.stringify(root.reinforce.answer)+")?.textContent.trim()");
   assert.ok(wrong);await clickExpr(byText('#panelBody .option-answer',wrong));await waitText('#panelBody','Wrong');
   assert.equal(await evalUI("window.SDGGoldState.progress.observe||0"),0);
   await clickExpr(byText('#panelBody .option-answer',root.reinforce.answer));await waitText('#panelBody','Correct');await clickExpr(byText('#panelBody button','Continue to Recall →'));
   await poll(()=>evalUI("window.SDGGoldState.progress.observe===1"));
   assert.equal(await evalUI("document.querySelectorAll('#panelDots .done').length"),1);
   await clickExpr(byText('#panelBody button','☆ Save Concept'));await waitText('#panelBody','Saved');await snap('checkpoint.png');
   await click('#closePanel');await click('[data-node="compare"]');await waitText('#panelBody','This path is locked');await click('#closePanel');
   await click('#sidebarToggle');await poll(()=>evalUI("document.querySelector('#sidebarToggle').getAttribute('aria-expanded')==='false'"));
   assert.equal(await evalUI("JSON.parse(localStorage.getItem('sdggold.v4.progress')).levels.observe"),1);
   assert.equal(await evalUI("localStorage.getItem('sdggold.sidebar.collapsed.v1')"),'1');
   console.log('PASS true prerequisite lock before/after partial progress, wrong answer cannot advance, correct Learn checkpoint advances exactly one, saved concept and sidebar preference');
 }
}finally{ws.close();}
