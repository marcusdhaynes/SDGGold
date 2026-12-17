/* SDGGold Kokoro voice: natural on-device narration, no account, no API key.
   The 82M model downloads once on first play (WebGPU if available, else WASM)
   and is cached by the browser. Every text area gets a small speaker that
   expands into a minimalist scrubber with replay. */
(function(root){
 "use strict";
 const VOICES=[
  ["af_heart","Heart · American Female"],["af_bella","Bella · American Female"],
  ["af_nicole","Nicole · American Female"],["af_sarah","Sarah · American Female"],
  ["am_michael","Michael · American Male"],["am_fenrir","Fenrir · American Male"],
  ["am_puck","Puck · American Male"],["bf_emma","Emma · British Female"],
  ["bf_isabella","Isabella · British Female"],["bm_george","George · British Male"],
  ["bm_fable","Fable · British Male"]];
 const KEY="sdggold.voice.v1";
 let settings={voice:"af_heart",speed:1,autoplay:false};
 try{settings={...settings,...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{}
 const saveSettings=()=>{try{localStorage.setItem(KEY,JSON.stringify(settings))}catch{}};
 let ttsPromise=null;
 const cache=new Map();
 function loadTTS(onStatus){
  if(!ttsPromise){
   ttsPromise=(async()=>{
    onStatus&&onStatus("Downloading voice model (once)…");
    let mod;
    try{mod=await import("https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm")}
    catch(e){mod=await import("https://esm.run/kokoro-js@1.2.1")}
    let hasGPU=false;
    try{hasGPU=!!(navigator.gpu&&await navigator.gpu.requestAdapter())}catch{}
    const attempts=hasGPU?
     [{dtype:"q8",device:"webgpu"},{dtype:"q8",device:"wasm"},{dtype:"q8",device:"cpu"}]:
     [{dtype:"q8",device:"wasm"},{dtype:"q8",device:"cpu"}];
    let lastErr;
    for(const opts of attempts){
     try{return await mod.KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX",opts)}
     catch(e){lastErr=e}
    }
    throw lastErr;
   })();
   ttsPromise.catch(()=>{ttsPromise=null});
  }
  return ttsPromise;
 }
 async function synth(text,onStatus){
  const key=settings.voice+"|"+settings.speed+"|"+text;
  if(cache.has(key))return cache.get(key);
  const tts=await loadTTS(onStatus);
  onStatus&&onStatus("Generating…");
  const audio=await tts.generate(text,{voice:settings.voice,speed:settings.speed});
  const blob=audio.toBlob?audio.toBlob():new Blob([audio.audio],{type:"audio/wav"});
  const url=URL.createObjectURL(blob);
  cache.set(key,url);
  return url;
 }
 let current=null; /* {audio,ui} only one voice at a time */
 function stopCurrent(){
  if(current){current.audio.pause();current.ui.reset();current=null}
 }
 function attach(el){
  if(el.dataset.ttsDone)return;
  const text=(el.textContent||"").trim();
  if(text.length<2)return;
  el.dataset.ttsDone="1";
  const wrap=document.createElement("span");wrap.className="tts-wrap";
  const btn=document.createElement("button");btn.type="button";btn.className="tts-btn";
  btn.textContent="🔊";btn.title="Read aloud";btn.setAttribute("aria-label","Read aloud");
  const bar=document.createElement("span");bar.className="tts-bar";
  const scrub=document.createElement("input");scrub.type="range";scrub.min="0";scrub.max="1000";scrub.value="0";
  scrub.className="tts-scrub";scrub.setAttribute("aria-label","Seek");
  const replay=document.createElement("button");replay.type="button";replay.className="tts-replay";
  replay.textContent="↺";replay.title="Replay";replay.setAttribute("aria-label","Replay");
  const status=document.createElement("span");status.className="tts-status";
  bar.append(scrub,replay,status);
  wrap.append(btn,bar);
  el.prepend(wrap);
  const audio=new Audio();audio.preload="auto";
  const ui={reset(){btn.textContent="🔊";wrap.classList.remove("playing")}};
  let ready=false;
  async function ensure(){
   if(ready)return true;
   btn.textContent="…";wrap.classList.add("open");status.textContent="";
   try{
    audio.src=await synth(text,s=>{status.textContent=s});
    status.textContent="";ready=true;return true;
   }catch(e){
    btn.textContent="🔊";status.textContent="Voice unavailable: "+(e&&e.message?e.message:e);
    console.warn("Kokoro TTS failed",e);return false;
   }
  }
  async function play(fromStart){
   if(current&&current.audio!==audio)stopCurrent();
   if(!(await ensure()))return;
   if(fromStart)audio.currentTime=0;
   wrap.classList.add("open","playing");
   btn.textContent="⏸";
   current={audio,ui};
   try{await audio.play()}catch{btn.textContent="▶"}
  }
  btn.addEventListener("click",e=>{
   e.stopPropagation();
   if(!audio.paused){audio.pause();btn.textContent="▶";wrap.classList.remove("playing");return}
   play(audio.ended);
  });
  replay.addEventListener("click",e=>{e.stopPropagation();play(true)});
  scrub.addEventListener("input",()=>{
   if(audio.duration)audio.currentTime=scrub.value/1000*audio.duration;
  });
  scrub.addEventListener("click",e=>e.stopPropagation());
  audio.addEventListener("timeupdate",()=>{
   if(audio.duration)scrub.value=String(Math.round(audio.currentTime/audio.duration*1000));
  });
  audio.addEventListener("ended",()=>{
   btn.textContent="↺";wrap.classList.remove("playing");
   if(current&&current.audio===audio)current=null;
  });
  if(settings.autoplay&&el.closest(".lesson-box")&&el.tagName==="P"&&!root.__ttsAutoPlayed){
   root.__ttsAutoPlayed=true;setTimeout(()=>play(true),350);
  }
 }
 const SELECTOR=".lesson-box p,.lesson-box h3,.option-answer,.notice,#modalBody p";
 function scan(){
  document.querySelectorAll(SELECTOR).forEach(el=>{
   if(el.closest(".tts-wrap"))return;
   attach(el);
  });
 }
 function settingsUI(container){
  const box=document.createElement("div");box.className="lesson-box tts-settings";
  const h=document.createElement("h3");h.textContent="🔊 Voice (Kokoro, on-device)";
  const note=document.createElement("p");
  note.textContent="Natural narration with no account or API key. The voice model downloads once on first play, then works offline.";
  const voiceSel=document.createElement("select");voiceSel.setAttribute("aria-label","Voice");
  VOICES.forEach(([id,label])=>{
   const o=document.createElement("option");o.value=id;o.textContent=label;
   if(id===settings.voice)o.selected=true;voiceSel.append(o);
  });
  voiceSel.addEventListener("change",()=>{settings.voice=voiceSel.value;cache.clear();saveSettings()});
  const speed=document.createElement("input");speed.type="range";speed.min="0.7";speed.max="1.4";speed.step="0.05";
  speed.value=String(settings.speed);speed.setAttribute("aria-label","Speed");
  const speedLabel=document.createElement("span");speedLabel.textContent=settings.speed.toFixed(2)+"×";
  speed.addEventListener("input",()=>{
   settings.speed=Number(speed.value);speedLabel.textContent=settings.speed.toFixed(2)+"×";
   cache.clear();saveSettings();
  });
  const auto=document.createElement("label");auto.className="checkline";
  const autoBox=document.createElement("input");autoBox.type="checkbox";autoBox.checked=!!settings.autoplay;
  autoBox.addEventListener("change",()=>{settings.autoplay=autoBox.checked;saveSettings()});
  auto.append(autoBox,document.createTextNode(" Read lessons automatically"));
  const test=document.createElement("button");test.type="button";test.className="action alt";
  test.textContent="▶ Test voice";
  const testText=document.createElement("p");testText.textContent="This is your SDGGold narrator. Every lesson and question can be read aloud.";
  test.addEventListener("click",()=>{attach(testText);testText.querySelector(".tts-btn")?.click()});
  box.append(h,note,voiceSel,speed,speedLabel,auto,test,testText);
  container.append(box);
  scan();
 }
 root.SDGVoice={settingsUI,scan,VOICES,get settings(){return settings}};
 if(typeof MutationObserver!=="undefined"){
  new MutationObserver(()=>scan()).observe(document.documentElement,{childList:true,subtree:true});
 }
 if(document.readyState!=="loading")scan();
 else document.addEventListener("DOMContentLoaded",scan);
})(typeof globalThis!=="undefined"?globalThis:this);
