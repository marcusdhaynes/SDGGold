// Used only in disposable debug APK fixture, never reachable by release build.
import {execFileSync} from 'node:child_process';
const pkg='com.somniel.sdggold.android.fixture';
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8',timeout:25000}).trim();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function check(v,name){if(!v)throw Error(name)}
let socket,port=9222,counter=0,pending=new Map();
async function close(){try{socket?.close()}catch{};socket=null;try{adb('forward','--remove','tcp:'+port)}catch{}}
async function evalJS(expression){
 let id=++counter;
 let p=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('CDP timeout')),10000);pending.set(id,{resolve:m=>{clearTimeout(t);resolve(m)},reject});});
 socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
 let r=await p;check(!r.exceptionDetails,'JavaScript app fixture exception');return r.result.value;
}
async function connect(){
 const activity=adb('shell','cmd','package','resolve-activity','--brief','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',pkg).split('\n').at(-1);
 check(activity.startsWith(pkg+'/'),'fixture activity mismatch');
 adb('shell','am','start','-W','-n',activity);
 for(let i=0;i<40;i++){
  try{
   let pid=adb('shell','pidof',pkg).split(/\s+/)[0];
   check(/^\d+$/.test(pid),'fixture pid unavailable');
   adb('forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid);
   let targets=await (await fetch('http://127.0.0.1:'+port+'/json',{signal:AbortSignal.timeout(1500)})).json();
   let t=targets.find(t=>t.url==='https://appassets.androidplatform.net/factory-v2/index.html');
   if(!t){await sleep(1000);continue}
   const wsURL=new URL(t.webSocketDebuggerUrl);wsURL.hostname='127.0.0.1';wsURL.port=String(port);
   socket=new WebSocket(wsURL);
   await new Promise((resolve,reject)=>{let timer=setTimeout(()=>reject(Error('socket open timeout')),5000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('socket failed'))},{once:true});});
   socket.addEventListener('message',event=>{let m=JSON.parse(event.data);let p=pending.get(m.id);if(p){pending.delete(m.id);if(m.error)p.reject(Error('CDP error'));else p.resolve(m.result)}});
   for(let j=0;j<20;j++){
    if(await evalJS("document.readyState==='complete' && !!document.querySelector('.node')"))return;
    await sleep(500)
   }
   throw Error('Actual factory DOM missing')
  }catch(e){await close();if(i===39)throw e;await sleep(1000)}
 }
 throw Error('Fixture WebView unavailable')
}
try{
 await connect();
 check(await evalJS("typeof window.SDGShell==='undefined' && !window.__SDG_SHELL_UPDATE && document.title!=='LEGACY-UNSIGNED-SENTINEL' && location.origin==='https://appassets.androidplatform.net' && location.pathname==='/factory-v2/index.html'"),'unsafe legacy root/bridge active');
 check(await evalJS("(()=>{const b=document.querySelector('.node');b.click();return document.querySelector('#panelLayer').classList.contains('open');})()"),'actual app node panel did not open');
 check(await evalJS("(()=>{localStorage.setItem('sdg-held-fixture','synthetic-offline-marker');return localStorage.getItem('sdg-held-fixture')==='synthetic-offline-marker';})()"),'local storage write');
 console.log('PASS actual node panel and synthetic local data write; unsafe bridge absent');
 // WebView's DOM storage commit is asynchronous; allow normal foreground writeback and background lifecycle before a forced-process restart.
 await sleep(10000);check(await evalJS("localStorage.getItem('sdg-held-fixture')==='synthetic-offline-marker'"),'foreground local marker was unexpectedly removed');
 await close();adb('shell','input','keyevent','KEYCODE_HOME');await sleep(3000);adb('shell','am','force-stop',pkg);await connect();
 check(await evalJS("typeof window.SDGShell==='undefined' && document.title!=='LEGACY-UNSIGNED-SENTINEL'"),'legacy code after relaunch');
 check(await evalJS("localStorage.getItem('sdg-held-fixture')==='synthetic-offline-marker'"),'local marker not retained after normal background then restart');
 check(await evalJS("(()=>{localStorage.removeItem('sdg-held-fixture');return localStorage.getItem('sdg-held-fixture')===null;})()"),'synthetic data cleanup');
 console.log('PASS actual factory relaunch retained synthetic marker, legacy root never executed');
}finally{await close();adb('shell','am','force-stop',pkg)}
