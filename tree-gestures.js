/* SDGGold camera: one composited transform per frame, no scroll/layout writes during gestures. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;else root.SDGTreeGestures=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
 "use strict";
 const MIN_ZOOM=.01,MAX_ZOOM=2.5;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 function clampZoom(value){return clamp(Number.isFinite(value)?value:1,MIN_ZOOM,MAX_ZOOM)}
 function anchorZoom(before,after,left,top,anchorX,anchorY){
  const ratio=after/before;
  return {left:Math.max(0,(left+anchorX)*ratio-anchorX),top:Math.max(0,(top+anchorY)*ratio-anchorY)};
 }
 function wheelFactor(deltaY,deltaMode=0,viewportHeight=800){
  return Math.exp(-clamp(deltaY*(deltaMode===1?18:deltaMode===2?viewportHeight:1),-800,800)*.002);
 }
 function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
 function midpoint(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2}}
 // Camera coordinates are screen pixels; the graph remains at its natural size.
 function boundAxis(offset,content,viewport){
  return content<=viewport?(viewport-content)/2:clamp(offset,viewport-content,0);
 }
 function constrain(camera,size,viewport){
  return {z:camera.z,x:boundAxis(camera.x,size.width*camera.z,viewport.width),
   y:boundAxis(camera.y,size.height*camera.z,viewport.height)};
 }
 function zoomAt(camera,next,from,to=from){
  const z=clampZoom(next),ratio=z/camera.z;
  return {z,x:to.x-(from.x-camera.x)*ratio,y:to.y-(from.y-camera.y)*ratio};
 }
 function attach({viewport,graph,onChange=()=>{}}){
  if(!viewport||!graph)throw Error("Tree camera requires a viewport and graph.");
  const win=viewport.ownerDocument.defaultView;
  const raf=win.requestAnimationFrame.bind(win),caf=win.cancelAnimationFrame.bind(win);
  const now=()=>win.performance.now();
  const pointers=new Map(),listeners=[];
  let size={width:0,height:0},area={width:viewport.clientWidth,height:viewport.clientHeight};
  let rect=viewport.getBoundingClientRect(),camera={z:1,x:0,y:0},frame=0,inertia=0;
  let origin=null,last=null,pinch=null,dragged=false,everPinched=false,velocity={x:0,y:0},lastMove=0,suppressUntil=0;
  const reduced=()=>win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const blocked=t=>!!t?.closest?.("input,select,textarea,[contenteditable],.tree-navigator,.zoomtools");
  const record=e=>({x:e.clientX-rect.left,y:e.clientY-rect.top});
  const center=()=>({x:area.width/2,y:area.height/2});
  const listen=(target,type,fn,opts)=>{target.addEventListener(type,fn,opts);listeners.push(()=>target.removeEventListener(type,fn,opts))};
  function paint(){
   frame=0;
   graph.style.transform="translate3d("+camera.x+"px,"+camera.y+"px,0) scale("+camera.z+")";
   onChange({...camera});
  }
  function update(next){
   camera=constrain(next,size,area);
   if(!frame)frame=raf(paint);
  }
  function stop(){if(inertia)caf(inertia);inertia=0;velocity={x:0,y:0}}
  function measure(){
   const old=center();rect=viewport.getBoundingClientRect();
   area={width:viewport.clientWidth,height:viewport.clientHeight};
   const next=center();
   update({...camera,x:camera.x+next.x-old.x,y:camera.y+next.y-old.y});
  }
  function setSize(width,height){
   size={width:Math.max(0,width),height:Math.max(0,height)};
   update(camera);
  }
  function setZoom(z,anchor){
   stop();
   const at=Number.isFinite(anchor?.clientX)&&Number.isFinite(anchor?.clientY)
    ?{x:anchor.clientX-rect.left,y:anchor.clientY-rect.top}:center();
   update(zoomAt(camera,z,at));
  }
  function jump(x,y,z=camera.z){stop();update({x:-x,y:-y,z:clampZoom(z)})}
  function fit(pad=16){measure();const z=clampZoom(Math.min(1.15,
   Math.max(1,area.width-2*pad)/Math.max(1,size.width),
   Math.max(1,area.height-2*pad)/Math.max(1,size.height)));stop();
   update({z,x:(area.width-size.width*z)/2,y:(area.height-size.height*z)/2});
  }
  function reveal(x,y,w,h){
   const left=x*camera.z+camera.x,top=y*camera.z+camera.y;
   const right=left+w*camera.z,bottom=top+h*camera.z;
   let dx=0,dy=0;
   if(left<12)dx=12-left;else if(right>area.width-12)dx=area.width-12-right;
   if(top<12)dy=12-top;else if(bottom>area.height-12)dy=area.height-12-bottom;
   if(dx||dy){stop();update({...camera,x:camera.x+dx,y:camera.y+dy})}
  }
  const pan=(dx,dy)=>update({...camera,x:camera.x+dx,y:camera.y+dy});
  const capture=id=>{try{viewport.setPointerCapture(id)}catch{}};
  const release=id=>{try{if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id)}catch{}};
  const pair=()=>{const [a,b]=pointers.values();return a&&b?{middle:midpoint(a,b),distance:distance(a,b)}:null};
  const active=()=>viewport.classList.add("is-panning");
  function down(e){
   if((e.pointerType==="mouse"&&e.button!==0)||blocked(e.target))return;
   stop();rect=viewport.getBoundingClientRect();
   if(!pointers.size){origin=last=record(e);dragged=false;everPinched=false;pinch=null;suppressUntil=0}
   pointers.set(e.pointerId,record(e));lastMove=now();
   if(pointers.size>=2){
    dragged=everPinched=true;pinch=pair();active();
    for(const id of pointers.keys())capture(id);
   }
  }
  function move(e){
   if(!pointers.has(e.pointerId))return;
   const p=record(e);pointers.set(e.pointerId,p);
   if(pointers.size>=2){
    e.preventDefault();const next=pair();
    if(pinch&&next&&pinch.distance>2&&next.distance>2)
     update(zoomAt(camera,camera.z*next.distance/pinch.distance,pinch.middle,next.middle));
    pinch=next;dragged=everPinched=true;active();return;
   }
   if(!last||!origin)return;
   if(!dragged&&distance(p,origin)<(e.pointerType==="mouse"?4:5))return;
   if(!dragged){dragged=true;capture(e.pointerId);active()}
   e.preventDefault();
   const t=now(),dt=clamp(t-lastMove,4,64),dx=p.x-last.x,dy=p.y-last.y;
   velocity={x:velocity.x*.35+clamp(dx/dt,-3,3)*.65,y:velocity.y*.35+clamp(dy/dt,-3,3)*.65};
   pan(dx,dy);last=p;lastMove=t;
  }
  function end(e){
   if(!pointers.has(e.pointerId))return;
   pointers.delete(e.pointerId);release(e.pointerId);
   if(dragged)suppressUntil=now()+500;
   if(pointers.size>=2){pinch=pair();return}
   if(pointers.size===1){origin=last=pointers.values().next().value;pinch=null;velocity={x:0,y:0};lastMove=now();return}
   const glide=dragged&&!everPinched&&e.type==="pointerup"&&e.pointerType!=="mouse"&&!reduced()&&now()-lastMove<90;
   let v={...velocity},tick=now();
   origin=last=pinch=null;dragged=false;viewport.classList.remove("is-panning");
   velocity={x:0,y:0};
   if(glide&&Math.hypot(v.x,v.y)>.12){
    const step=t=>{
     const dt=clamp(t-tick,0,32);tick=t;const before=camera;
     pan(v.x*dt,v.y*dt);
     const decay=Math.exp(-dt/145);
     v.x=camera.x===before.x?0:v.x*decay;v.y=camera.y===before.y?0:v.y*decay;
     inertia=Math.hypot(v.x,v.y)>.025?raf(step):0;
    };
    inertia=raf(step);
   }
  }
  function wheel(e){
   if(blocked(e.target))return;
   const dx=e.deltaX||0,dy=e.deltaY||0;
   if(!dx&&!dy)return;
   e.preventDefault();stop();rect=viewport.getBoundingClientRect();
   const unit=e.deltaMode===1?18:e.deltaMode===2?area.height:1;
   if(!e.ctrlKey&&(e.shiftKey||Math.abs(dx)>Math.abs(dy))){
    pan(-(e.shiftKey?(dy||dx):dx)*unit,e.shiftKey?0:-dy*unit);return;
   }
   update(zoomAt(camera,camera.z*wheelFactor(dy,e.deltaMode,area.height),record(e)));
  }
  function key(e){
   if(blocked(e.target))return;
   const step=e.shiftKey?240:80;stop();
   if(e.key==="ArrowLeft")pan(step,0);else if(e.key==="ArrowRight")pan(-step,0);
   else if(e.key==="ArrowUp")pan(0,step);else if(e.key==="ArrowDown")pan(0,-step);
   else if(e.key==="+"||e.key==="=")setZoom(camera.z*1.25);
   else if(e.key==="-"||e.key==="_")setZoom(camera.z/1.25);else return;
   e.preventDefault();
  }
  function click(e){
   if(e.detail!==0&&now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation()}
  }
  listen(viewport,"pointerdown",down);
  listen(win,"pointermove",move,{passive:false});
  listen(win,"pointerup",end);listen(win,"pointercancel",end);
  listen(viewport,"lostpointercapture",end);
  listen(viewport,"wheel",wheel,{passive:false});
  listen(viewport,"dblclick",e=>{if(blocked(e.target)||e.target.closest?.(".node,.track-collector"))return;e.preventDefault();setZoom(camera.z*(e.altKey?1/1.6:1.6),e)});
  listen(viewport,"keydown",key);listen(viewport,"click",click,true);
  listen(viewport,"contextmenu",e=>{if(dragged||now()<suppressUntil)e.preventDefault()});
  // CSS touch-action owns touch gestures. Prevent Safari's separate gesture events;
  // leave the rest of the app and browser's accessibility zoom untouched.
  for(const name of ["gesturestart","gesturechange"])listen(viewport,name,e=>e.preventDefault(),{passive:false});
  listen(win,"blur",()=>{stop();pointers.clear();origin=last=pinch=null;dragged=false;viewport.classList.remove("is-panning")});
  const nativePinch=(factor,cx,cy)=>{
   // Old Android shells send native callbacks as well as PointerEvents.
   // Prefer the web gesture and never apply the same pinch twice.
   if(!Number.isFinite(factor)||factor<=0||pointers.size||now()<suppressUntil)return;
   const ratio=win.__SDG_NATIVE_PINCH?(win.devicePixelRatio||1):1;
   const x=cx/ratio,y=cy/ratio;
   if(!Number.isFinite(x)||!Number.isFinite(y)||x<rect.left||x>rect.left+area.width||y<rect.top||y>rect.top+area.height)return;
   stop();setZoom(camera.z*factor,{clientX:x,clientY:y});
  };
  win.SDGNativePinch=nativePinch;
  const observer=typeof win.ResizeObserver==="function"?new win.ResizeObserver(measure):null;
  observer?.observe(viewport);listen(win,"resize",measure);
  return {setSize,setZoom,jump,fit,reveal,get state(){return {...camera}},destroy(){
   stop();if(frame)caf(frame);observer?.disconnect();listeners.forEach(fn=>fn());pointers.clear();
   if(win.SDGNativePinch===nativePinch)delete win.SDGNativePinch;
   viewport.classList.remove("is-panning");
  }};
 }
 return {MIN_ZOOM,MAX_ZOOM,clampZoom,anchorZoom,wheelFactor,distance,midpoint,boundAxis,constrain,zoomAt,attach};
});
