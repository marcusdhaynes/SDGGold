/* SDGGold tree gestures: wheel/trackpad zoom, pointer-anchored pinch, drag panning.
   Pure geometry can be tested in Node; the browser adapter is dependency-free. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 else root.SDGTreeGestures=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const MIN_ZOOM=.01,MAX_ZOOM=2.5;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 function clampZoom(value){return clamp(Number.isFinite(value)?value:1,MIN_ZOOM,MAX_ZOOM)}
 function anchorZoom(before,after,left,top,anchorX,anchorY){
  const ratio=after/before;
  return {left:Math.max(0,(left+anchorX)*ratio-anchorX),
    top:Math.max(0,(top+anchorY)*ratio-anchorY)};
 }
 function wheelFactor(deltaY,deltaMode=0,viewportHeight=800){
  const pixels=deltaY*(deltaMode===1?18:deltaMode===2?viewportHeight:1);
  return Math.exp(-clamp(pixels,-800,800)*.002);
 }
 function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
 function midpoint(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
 function attach({viewport,getZoom,setZoom}){
  if(!viewport||typeof getZoom!=="function"||typeof setZoom!=="function")throw Error("Tree gesture viewport and zoom methods are required.");
  const pointers=new Map();
  let dragId=null,dragOrigin=null,lastPoint=null,pinchLast=null,dragged=false,suppressClick=false,resetClickTask=null,velocity={x:0,y:0},lastMoveAt=0,glideTask=null;
  const isBlockedTarget=target=>{
   const element=target?.closest?.("input,select,textarea,[contenteditable],.tree-navigator,.zoomtools");
   return Boolean(element);
  };
  const relative=p=>{
   const r=viewport.getBoundingClientRect();
   return {x:p.x-r.left,y:p.y-r.top};
  };
  const record=e=>({x:e.clientX,y:e.clientY});
  const pinchValues=()=>{
   if(pointers.size<2)return null;
   const [a,b]=[...pointers.values()].slice(0,2);
   return {distance:distance(a,b),middle:midpoint(a,b)};
  };
  const capture=id=>{
   try{viewport.setPointerCapture?.(id)}catch{/* capture may be unsupported or target disposed */}
  };
  const onWheel=e=>{
   if(isBlockedTarget(e.target))return;
   const dx=Number.isFinite(e.deltaX)?e.deltaX:0,dy=Number.isFinite(e.deltaY)?e.deltaY:0;
   if(!dx&&!dy)return;
   e.preventDefault();
   /* Natural everywhere: two-finger trackpad swipe pans; shift+wheel pans
      sideways; wheel and ctrl+wheel (trackpad pinch) zoom at the pointer. */
   if(!e.ctrlKey&&Math.abs(dx)>Math.abs(dy)){viewport.scrollLeft+=dx;viewport.scrollTop+=dy;return}
   if(e.shiftKey&&!e.ctrlKey){viewport.scrollLeft+=dy||dx;return}
   const next=clampZoom(getZoom()*wheelFactor(dy,e.deltaMode,viewport.clientHeight));
   setZoom(next,{clientX:e.clientX,clientY:e.clientY});
  };
  const onDblClick=e=>{
   if(isBlockedTarget(e.target))return;
   e.preventDefault();
   const factor=e.altKey?1/1.6:1.6;
   setZoom(clampZoom(getZoom()*factor),{clientX:e.clientX,clientY:e.clientY});
  };
  const onKey=e=>{
   if(isBlockedTarget(e.target))return;
   const step=e.shiftKey?240:80;let used=true;
   if(e.key==="ArrowLeft")viewport.scrollLeft-=step;
   else if(e.key==="ArrowRight")viewport.scrollLeft+=step;
   else if(e.key==="ArrowUp")viewport.scrollTop-=step;
   else if(e.key==="ArrowDown")viewport.scrollTop+=step;
   else if(e.key==="+"||e.key==="=")setZoom(clampZoom(getZoom()*1.25));
   else if(e.key==="-"||e.key==="_")setZoom(clampZoom(getZoom()/1.25));
   else used=false;
   if(used)e.preventDefault();
  };
  const onDown=e=>{
   if(e.pointerType==="mouse"&&e.button!==0)return;
   if(isBlockedTarget(e.target))return;
   pointers.set(e.pointerId,record(e));
   if(pointers.size===1){
    dragId=e.pointerId;dragOrigin=record(e);lastPoint=record(e);
    pinchLast=null;dragged=false;
   }else if(pointers.size>=2){
    pinchLast=pinchValues();
    dragId=null;
    dragged=true;
    viewport.classList.add("is-panning");
    capture(e.pointerId);
   }
  };
  /* In the Android app the native shell detects pinch itself and calls
     SDGNativePinch; the page must not also pinch from pointer events. */
  const WIN=typeof window!=="undefined"?window:globalThis;
  WIN.SDGNativePinch=(factor,cx,cy)=>{
   if(!Number.isFinite(factor)||factor<=0)return;
   setZoom(clampZoom(getZoom()*factor),{clientX:cx,clientY:cy});
  };
  const onMove=e=>{
   if(!pointers.has(e.pointerId))return;
   const point=record(e);pointers.set(e.pointerId,point);
   if(pointers.size>=2&&WIN.__SDG_NATIVE_PINCH){dragged=true;return}
   if(pointers.size>=2){
    e.preventDefault();capture(e.pointerId);
    const next=pinchValues();
    if(pinchLast&&next&&pinchLast.distance>2&&next.distance>2){
     const anchor=relative(next.middle);
     setZoom(clampZoom(getZoom()*next.distance/pinchLast.distance),{clientX:next.middle.x,clientY:next.middle.y});
     viewport.scrollLeft-=next.middle.x-pinchLast.middle.x;
     viewport.scrollTop-=next.middle.y-pinchLast.middle.y;
    }
    pinchLast=next;dragged=true;viewport.classList.add("is-panning");
    return;
   }
   if(e.pointerId!==dragId||!lastPoint||!dragOrigin)return;
   if(!dragged&&distance(point,dragOrigin)<6)return;
   if(!dragged){
    dragged=true;
    viewport.classList.add("is-panning");
    capture(e.pointerId);
   }
   e.preventDefault();
   const now=Date.now(),dt=Math.max(1,now-lastMoveAt);lastMoveAt=now;
   velocity={x:(point.x-lastPoint.x)/dt*16,y:(point.y-lastPoint.y)/dt*16};
   viewport.scrollLeft-=point.x-lastPoint.x;
   viewport.scrollTop-=point.y-lastPoint.y;
   lastPoint=point;
  };
  const onEnd=e=>{
   if(!pointers.has(e.pointerId))return;
   pointers.delete(e.pointerId);
   try{if(viewport.hasPointerCapture?.(e.pointerId))viewport.releasePointerCapture(e.pointerId)}catch{}
   if(dragged){
    suppressClick=true;
    if(resetClickTask!==null)clearTimeout(resetClickTask);
    resetClickTask=setTimeout(()=>{suppressClick=false;resetClickTask=null},0);
   }
   if(pointers.size>=2){pinchLast=pinchValues();dragId=null}
   else if(pointers.size===1){
    const [id,point]=pointers.entries().next().value;
    dragId=id;dragOrigin=point;lastPoint=point;pinchLast=null;
   }else{
    const wasDragged=dragged;
    dragId=null;dragOrigin=null;lastPoint=null;pinchLast=null;dragged=false;
    viewport.classList.remove("is-panning");
    /* Natural glide: a flick keeps moving and eases out, like a map. */
    if(wasDragged&&(Math.abs(velocity.x)>2||Math.abs(velocity.y)>2)&&typeof requestAnimationFrame==="function"){
     if(glideTask!==null)cancelAnimationFrame(glideTask);
     let v={x:velocity.x,y:velocity.y};
     const glide=()=>{
      viewport.scrollLeft-=v.x;viewport.scrollTop-=v.y;
      v={x:v.x*.92,y:v.y*.92};
      glideTask=(Math.abs(v.x)>.4||Math.abs(v.y)>.4)?requestAnimationFrame(glide):null;
     };
     glideTask=requestAnimationFrame(glide);
    }
    velocity={x:0,y:0};
   }
  };
  const onClickCapture=e=>{
   if(!suppressClick)return;
   suppressClick=false;
   if(resetClickTask!==null){clearTimeout(resetClickTask);resetClickTask=null}
   e.preventDefault();e.stopImmediatePropagation?.();e.stopPropagation();
  };
  const onContext=e=>{if(dragged)e.preventDefault()};
  viewport.addEventListener("wheel",onWheel,{passive:false});
  viewport.addEventListener("dblclick",onDblClick);
  viewport.addEventListener("keydown",onKey);
  try{if(viewport.hasAttribute&&!viewport.hasAttribute("tabindex"))viewport.setAttribute("tabindex","0")}catch{}
  viewport.addEventListener("pointerdown",onDown);
  viewport.addEventListener("pointermove",onMove,{passive:false});
  viewport.addEventListener("pointerup",onEnd);
  viewport.addEventListener("pointercancel",onEnd);
  /* Mobile pinch: stop the browser/WebView from claiming two-finger
     gestures before pointer events can form a pinch. */
  viewport.addEventListener("touchstart",e=>{if(e.touches.length>1)e.preventDefault()},{passive:false});
  viewport.addEventListener("touchmove",e=>{if(e.touches.length>1)e.preventDefault()},{passive:false});
  viewport.addEventListener("gesturestart",e=>e.preventDefault());
  viewport.addEventListener("gesturechange",e=>e.preventDefault());
  viewport.addEventListener("lostpointercapture",e=>{if(pointers.has(e.pointerId))onEnd(e)});
  viewport.addEventListener("click",onClickCapture,true);
  viewport.addEventListener("contextmenu",onContext);
  return {destroy(){
   viewport.removeEventListener("wheel",onWheel);
   viewport.removeEventListener("dblclick",onDblClick);
   viewport.removeEventListener("keydown",onKey);
   viewport.removeEventListener("pointerdown",onDown);
   viewport.removeEventListener("pointermove",onMove);
   viewport.removeEventListener("pointerup",onEnd);
   viewport.removeEventListener("pointercancel",onEnd);
   viewport.removeEventListener("click",onClickCapture,true);
   viewport.removeEventListener("contextmenu",onContext);
   if(resetClickTask!==null)clearTimeout(resetClickTask);
   pointers.clear();viewport.classList.remove("is-panning");
  }};
 }
 return {MIN_ZOOM,MAX_ZOOM,clampZoom,anchorZoom,wheelFactor,distance,midpoint,attach};
});
