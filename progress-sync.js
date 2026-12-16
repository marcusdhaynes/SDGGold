/* SDGGold account progress sync: offline-first, explicit conflict handling.
   Local progress always works signed out. When signed in with Somniel,
   progress (levels, review schedule, mock history) syncs through the
   sdggold-courses Edge Function into app_sdggold only. */
(function(root){
"use strict";
let timer=null,lastStatus="Progress is stored in this browser. Sign in with Somniel to sync it to your account.",syncing=false;
function courseKey(){
 const c=root.SDGGoldState&&root.SDGGoldState.course;
 if(c&&c.course&&c.course.course_id)return c.course.course_id;
 const title=(c&&c.title)||"sample";
 return title.toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/^-|-$/g,"").slice(0,100)||"sample";
}
async function signedIn(){
 try{const s=await root.SDGCourseCloud.session();return !!(s&&s.access_token)}catch{return false}
}
async function syncNow(manual){
 if(syncing||!root.SDGCourseCloud||!root.SDGGoldState)return false;
 if(!(await signedIn())){lastStatus="Progress is stored in this browser. Sign in with Somniel to sync it to your account.";return false}
 syncing=true;
 try{
  const key=courseKey();
  const remote=await root.SDGCourseCloud.progressGet(key);
  const local=root.SDGGoldState.snapshot();
  const server=remote&&remote.progress;
  if(server&&server.snapshot&&(server.client_updated||0)>(local.updated||0)){
   try{localStorage.setItem("sdggold.progress.backup."+key,JSON.stringify(local))}catch{}
   root.SDGGoldState.applyRemote(server.snapshot);
   lastStatus="Progress restored from your Somniel account (newer copy won; this device's older copy was backed up locally).";
   return true;
  }
  const saved=await root.SDGCourseCloud.progressSave(key,local);
  lastStatus="Progress synced to your Somniel account"+(saved&&saved.updated_at?" at "+new Date(saved.updated_at).toLocaleTimeString():"")+".";
  return true;
 }catch(e){
  if(e&&e.status===409&&e.details&&e.details.progress){
   try{localStorage.setItem("sdggold.progress.backup."+courseKey(),JSON.stringify(root.SDGGoldState.snapshot()))}catch{}
   root.SDGGoldState.applyRemote(e.details.progress.snapshot);
   lastStatus="A newer progress copy from another device won; this device's copy was backed up locally, not silently overwritten.";
   return true;
  }
  lastStatus="Progress is safe in this browser; account sync will retry when connection/sign-in is available.";
  if(manual)console.warn("SDGGold progress sync",e);
  return false;
 }finally{syncing=false}
}
function queue(){
 clearTimeout(timer);
 timer=setTimeout(()=>{void syncNow(false)},2500);
}
root.SDGGoldProgressSync={queue,syncNow,statusText:()=>lastStatus,courseKey};
root.addEventListener("online",()=>queue());
root.addEventListener("somniel-login-change",()=>{setTimeout(()=>void syncNow(false),800)});
setTimeout(()=>void syncNow(false),2500);
})(window);
