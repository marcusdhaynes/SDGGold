/* Deterministic camera regression checks; no DOM or external dependencies. */
const G=require("../tree-gestures.js");
function assert(value,label){if(!value)throw Error(label)}
const near=(a,b)=>Math.abs(a-b)<1e-8;
let checks=0;
for(let i=0;i<10000;i++){
 const c={z:.1+(i%200)/100,x:-200+i%80,y:-500+i%60},p={x:i%400,y:i%700},q={x:p.x+15,y:p.y-8};
 const v=G.zoomAt(c,c.z*1.1,p,q);
 assert(near((p.x-c.x)/c.z,(q.x-v.x)/v.z),"horizontal anchor");
 assert(near((p.y-c.y)/c.z,(q.y-v.y)/v.z),"vertical anchor");checks+=2;
}
assert(G.boundAxis(-1500,1000,300)===-700,"lower bound");
assert(G.boundAxis(100,1000,300)===0,"upper bound");
assert(G.boundAxis(99,100,300)===100,"center");
assert(G.clampZoom(0)===G.MIN_ZOOM&&G.clampZoom(100)===G.MAX_ZOOM,"zoom bounds");
function target(){
 const handlers=new Map();
 return {addEventListener(type,fn){if(!handlers.has(type))handlers.set(type,new Set());handlers.get(type).add(fn)},
 removeEventListener(type,fn){handlers.get(type)?.delete(fn)},
 send(type,props={}){const e={type,target:this,pointerType:"touch",button:0,detail:1,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...props};for(const fn of handlers.get(type)||[])fn(e);return e}};
}
let time=0,nextId=0;
const frames=new Map(),win=Object.assign(target(),{
 performance:{now:()=>time},matchMedia:()=>({matches:false}),
 requestAnimationFrame(fn){const id=++nextId;frames.set(id,fn);return id},
 cancelAnimationFrame(id){frames.delete(id)}
});
function tick(ms=16){time+=ms;const tasks=[...frames.entries()];for(const [id,fn] of tasks){if(frames.delete(id))fn(time)}}
const captured=new Set(),classes=new Set();
const vp=Object.assign(target(),{clientWidth:400,clientHeight:300,
 ownerDocument:{defaultView:win},getBoundingClientRect:()=>({left:0,top:0}),
 classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)},
 setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)});
const graph={style:{}},C=G.attach({viewport:vp,graph});
C.setSize(2000,1600);C.jump(300,300);tick();
const base=graph.style.transform;
vp.send("pointerdown",{pointerId:1,clientX:100,clientY:100});time+=16;
win.send("pointermove",{pointerId:1,clientX:140,clientY:150});
assert(C.state.x===-260&&C.state.y===-250,"one-finger pan");
assert(graph.style.transform===base,"transform writes coalesced");
tick();assert(graph.style.transform!==base,"frame paints camera");
win.send("pointerup",{pointerId:1,clientX:140,clientY:150});
assert(vp.send("click").prevented,"drag click blocked");
vp.send("pointerdown",{pointerId:2,clientX:100,clientY:100});
const stopped=C.state;tick();tick();assert(C.state.x===stopped.x&&C.state.y===stopped.y,"new touch cancels inertia");
win.send("pointerup",{pointerId:2});assert(!vp.send("click").prevented,"tap still opens a node");
C.jump(300,300,1);tick();
vp.send("pointerdown",{pointerId:3,clientX:100,clientY:100});
vp.send("pointerdown",{pointerId:4,clientX:200,clientY:100});
win.send("pointermove",{pointerId:4,clientX:250,clientY:100});
assert(near(C.state.z,1.5)&&near(C.state.x,-500)&&near(C.state.y,-500),"pinch anchor and translation");
win.send("pointerup",{pointerId:3});
const before=C.state;win.send("pointermove",{pointerId:4,clientX:260,clientY:110});
assert(near(C.state.x,before.x+10)&&near(C.state.y,before.y+10),"pinch to pan without jump");
win.send("pointerup",{pointerId:4});
assert(vp.send("click").prevented,"pinch click blocked");
assert(!vp.send("click",{detail:0}).prevented,"keyboard activation preserved");
C.fit();assert(C.state.z<1&&C.state.x>=0&&C.state.y>=0,"fit centers graph");
C.jump(100,100,1);vp.clientWidth=500;win.send("resize");
assert(near(C.state.x,-50),"viewport resize preserves center");
C.destroy();assert(!classes.has("is-panning"),"cleanup");
console.log("Camera regressions passed:",checks,"anchor assertions plus bounds, tap, pan, pinch, cancellation, fit, resize and cleanup.");
