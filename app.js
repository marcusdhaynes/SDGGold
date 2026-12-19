"use strict";
// SDGGold: standalone client-only progression tree. No cross-app/network access.
const $=id=>document.getElementById(id),mk=(t,c,s)=>{const e=document.createElement(t);if(c)e.className=c;if(s!==undefined)e.textContent=String(s);return e};
const STORE="sdggold.v4.progress",COURSE_STORE="sdggold.v4.course";
const MAX_LEVEL=10;
const labels=["Learn","Recall","Practice","Drill","Scenario","Distinguish","Apply","Test","Mixed Drill","Mastery Review"];
function make(id,tier,lane,title,icon,parents,lesson,example,summary,right,wrong,kind="concept"){
return {id,tier,lane,title,icon,prerequisites:parents,subject:"Thinking Skills",kind,learn:lesson,example,
reinforce:{question:"Explain "+title.toLowerCase()+" in your own words.",answer:summary},
practice:{question:"Which description makes sense?",choices:[right,wrong,"It is impossible to learn this skill."],correct:0,explanation:summary},
test:{question:"Choose the accurate statement.",choices:[wrong,right,"We should not check our reasoning."],correct:1,explanation:summary},
review:{question:"Which answer shows understanding?",choices:["Only experts can think this way.",wrong,right],correct:2,explanation:summary}};
}
const SAMPLE={version:4,title:"Understanding How We Know",subtitle:"A structured path to build your thinking and learning skills",nodes:[
make("observation",0,2.55,"Observation","◉",[],"We learn by noticing the world. Look closely, listen carefully, and describe what is there before making a guess.","A puddle is smaller this afternoon than this morning.","Observation means collecting what you notice using senses or tools.","We look carefully before deciding what happened.","We decide the answer without looking."),
make("questions",1,1.42,"Questions","?",["observation"],"A good question asks about something you want to understand. It is clear enough that you could look for an answer.","Why did that puddle shrink?","A clear question guides learning.","A question helps us investigate something we notice.","Every question must already have a known answer."),
make("comparison",1,4.26,"Comparison","◌",["observation"],"Compare things by looking at what is alike and different. Compare the same feature fairly.","One seed grows two inches, another grows four.","Comparison finds meaningful similarities and differences.","We compare measurements made the same way.","We can fairly compare any two unrelated numbers."),
make("evidence",2,.70,"Evidence","▱",["questions"],"Evidence is information that helps answer a question. Check it and record it instead of guessing.","You measure the puddle every hour.","Evidence is information supporting or challenging an idea.","We use observations and measurements to check ideas.","Our first guess is always the evidence."),
make("logic",2,2.02,"Logic","⚖",["questions"],"Logic checks whether a conclusion follows from its reasons. A confident claim can still be wrong.","A dark house does not prove nobody is home.","Logic connects reasons to conclusions correctly.","We ask whether our reasons actually prove a claim.","If a person sounds certain, their reasoning must be right."),
make("synthesis",2,3.75,"Synthesis","✣",["comparison"],"Synthesis joins ideas into a more complete explanation. Understand each part before combining them.","Connect what you know about warmth, water, and time.","Synthesis brings compatible ideas together.","We join related ideas without losing their meaning.","We combine ideas by forgetting their differences."),
make("patterns",2,5.24,"Patterns","⠿",["comparison"],"A pattern is something that happens repeatedly. Look for several examples rather than treating one event as a rule.","Wet pavement often dries faster on sunny days.","Patterns are repeated regularities in observations.","We look for repeated relationships in evidence.","One odd event proves a rule for everything."),
make("argument",3,1.98,"Argument","▤",["evidence","logic"],"An argument is a conclusion supported by reasons and evidence. It helps others check your thinking.","Explain why the puddle dried and show what you measured.","A strong argument joins evidence and valid reasoning.","We support conclusions with evidence and clear reasons.","Loudness is stronger than evidence."),
make("generalization",3,5.24,"Generalization","⌁",["patterns"],"A generalization extends a repeated pattern to other cases. Always remember the limits of your observations.","Many plants grow toward light, but not all grow alike.","A careful generalization considers exceptions.","We extend a reliable pattern cautiously.","One example proves a universal rule."),
make("analysis",4,3.05,"Analysis","▥",["argument","synthesis"],"Analysis looks closely at each piece of an idea and how the pieces work together. Look for hidden assumptions.","Separate a scientific explanation into observations, reasons, and conclusions.","Analysis examines components and their relationships.","We study each part and its role in the whole.","We decide without examining the details.","skill"),
make("application",4,5.24,"Application","▧",["generalization"],"Application means using what you understand in a new situation. Check that it fits the new situation first.","Use what you learned about sunlight to grow a seedling.","Application transfers knowledge thoughtfully.","We use a learned idea in an appropriate new case.","Every rule works in every situation without checking.","skill"),
make("mastery",5,3.90,"Mastery","♜",["analysis","application"],"Mastery joins all the required skills: observing, questioning, comparing, reasoning, testing, analyzing, and applying. It also means knowing when to learn more.","Investigate something new and explain each step clearly.","Mastery combines the complete chain of understanding.","We connect every required skill and continue improving.","Mastery means never asking questions again.","milestone")
]};
function quizOK(q){return q&&typeof q.question==="string"&&Array.isArray(q.choices)&&q.choices.length>=2&&q.choices.length<=10&&q.choices.every(x=>typeof x==="string")&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<q.choices.length}
function validate(data){
if(!data||typeof data.title!=="string"||!data.title.trim()||!Array.isArray(data.nodes)||data.nodes.length<1||data.nodes.length>1000)throw Error("Course requires a title and 1–1000 concepts.");
const by=new Map();
for(const n of data.nodes){
 if(!n||typeof n.id!=="string"||!n.id||by.has(n.id)||typeof n.title!=="string"||!n.title.trim()||!Number.isInteger(n.tier)||n.tier<0||n.tier>1000||typeof n.learn!=="string"||!n.learn.trim()||!Array.isArray(n.prerequisites)||!n.reinforce||typeof n.reinforce.question!=="string"||typeof n.reinforce.answer!=="string"||!quizOK(n.test)||n.practice&&!quizOK(n.practice)||n.review&&!quizOK(n.review))throw Error("Invalid or duplicate concept: "+(n&&n.id));
 by.set(n.id,n);
}
const children=new Map([...by.keys()].map(id=>[id,[]]));
for(const n of data.nodes){
 if(!n.prerequisites.length&&!(n.recommended_prerequisites||[]).length&&n.tier!==0)throw Error("Every later concept must lead back to a foundation: "+n.title);
 if(new Set(n.prerequisites).size!==n.prerequisites.length)throw Error("Duplicate prerequisite: "+n.title);
 for(const id of n.prerequisites){const p=by.get(id);if(!p)throw Error("Missing prerequisite "+id);if(p.tier>=n.tier)throw Error("Prerequisites must occur at earlier stages: "+n.title);children.get(id).push(n.id)}
}
const recParents=new Set(data.nodes.flatMap(n=>n.recommended_prerequisites||[]));
const ends=data.nodes.filter(n=>children.get(n.id).length===0&&!recParents.has(n.id));
if(ends.length!==1)throw Error("Every branch must converge on exactly one final mastery concept.");
const visited=new Set();function walk(id){if(visited.has(id))return;visited.add(id);const n=by.get(id);[...n.prerequisites,...(n.recommended_prerequisites||[])].forEach(walk)}walk(ends[0].id);
if(visited.size!==data.nodes.length)throw Error("All concepts must connect to the final mastery concept.");
return data;
}
function stored(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
let course=(()=>{try{return validate(stored(COURSE_STORE))}catch{return SAMPLE}})();
let store=stored(STORE),progress=store&&store.title===course.title?store.levels||{}:course===SAMPLE?{observation:10,questions:10,comparison:10,evidence:6,synthesis:4}:{};
let viewOffset={x:0,y:0};
let saved=stored("sdggold.saved.v4")||[],recent=stored("sdggold.recent.v4")||[],zoom=1,section="all",current=null,revealed=false;
const emptyStudy=()=>({seen:{},provisional:{},retest:{},review:{},mocks:[],checkpoints:0,updated:0,tenStage:true});
let study=store&&store.title===course.title&&store.study?{...emptyStudy(),...store.study}:emptyStudy();
if(store&&store.title===course.title&&!study.tenStage){for(const k in progress)progress[k]=Math.min(10,(Number(progress[k])||0)*2);study.tenStage=true}
const E=()=>window.SDGStudyEngine;
function save(){study.updated=Date.now();try{localStorage.setItem(STORE,JSON.stringify({title:course.title,levels:progress,study}));localStorage.setItem("sdggold.saved.v4",JSON.stringify(saved));localStorage.setItem("sdggold.recent.v4",JSON.stringify(recent))}catch(e){console.warn("Local storage unavailable",e)}if(window.SDGGoldProgressSync)window.SDGGoldProgressSync.queue()}
function level(id){return Math.max(0,Math.min(MAX_LEVEL,Number(progress[id])||0))}
function get(id){return course.nodes.find(n=>n.id===id)}
function unlocked(n){return n.prerequisites.every(id=>level(id)===MAX_LEVEL)}
function state(n){return level(n.id)===MAX_LEVEL?"mastered":level(n.id)>0?"started":unlocked(n)?"available":"locked"}
function focus(){return course.nodes.filter(n=>unlocked(n)&&level(n.id)<MAX_LEVEL).sort((a,b)=>a.tier-b.tier||level(b.id)-level(a.id)) /* ground-up: lowest tier first, foundations before advanced roots */[0]}
function filters(){
const subject=$("subject"),prev=subject.value;
subject.replaceChildren(new Option("▤ All Subjects","all"));
[...new Set(course.nodes.map(n=>n.subject||"General"))].sort().forEach(x=>subject.add(new Option(x,x)));
subject.value=[...subject.options].some(o=>o.value===prev)?prev:"all";
const lev=$("level"),old=lev.value;lev.replaceChildren(new Option("▥ All Levels","all"));
[...new Set(course.nodes.map(n=>n.tier))].sort((a,b)=>a-b).forEach(x=>lev.add(new Option("Stage "+(x+1),String(x))));
lev.value=[...lev.options].some(o=>o.value===old)?old:"all";
}
function showNode(n){
const cb=document.querySelector('.checkline input[data-state="'+state(n)+'"]');
if(cb&&!cb.checked)return false;
if($("search").value.trim()&&!(n.title+" "+n.learn).toLowerCase().includes($("search").value.toLowerCase().trim()))return false;
if($("subject").value!=="all"&&(n.subject||"General")!==$("subject").value)return false;
if($("level").value!=="all"&&String(n.tier)!==$("level").value)return false;
if($("type").value!=="all"&&(n.kind||"concept")!==$("type").value)return false;
if(section==="progress"&&level(n.id)===0)return false;
if(section==="saved"&&!saved.includes(n.id))return false;
if(section==="recent"&&!recent.includes(n.id))return false;
return true;
}
let showAllConnections=false;
function positions(){return window.SDGGraphLayout.layout(course)}
function linkPath(a,b){
 const x=a.x+235,y=a.y+39,tx=b.x,ty=b.y+39,mid=(x+tx)/2;
 if(tx-x<80)return "M "+x+" "+y+" C "+mid+" "+y+","+mid+" "+ty+","+tx+" "+ty;
 const curve=Math.max(42,Math.min(100,(tx-x)/3));
 return "M "+x+" "+y+" C "+(x+curve)+" "+y+","+(tx-curve)+" "+ty+","+tx+" "+ty;
}
function treeGuide(layout){
 const view=$("viewport"),parent=document.querySelector(".canvas-view");
 let panel=$("treeNavigator");
 if(!panel){panel=mk("div","tree-navigator");panel.id="treeNavigator";parent.append(panel)}
 const counts=mk("span","tree-node-count",layout.nodes+" / "+course.nodes.length+" concepts · "+layout.bands.filter(b=>!b.shared).length+" tracks");
 const select=mk("select","tree-jump");select.setAttribute("aria-label","Jump to a conceptual track");
 select.add(new Option("Jump to a track…",""));
 for(const band of layout.bands)select.add(new Option(band.title+" · "+band.count+" concepts",band.id));
 select.add(new Option("Integrated Mastery","__mastery"));
 select.addEventListener("change",()=>{
  const band=layout.bands.find(x=>x.id===select.value);
  const dest=band?band.top:layout.pos.get(course.course?.mastery_node_id)?.y||0;
  view.scrollTop=Math.max(0,Math.round(dest*zoom-view.clientHeight*.18));
  if(select.value==="__mastery")view.scrollLeft=Math.max(0,Math.round((layout.pos.get(course.course?.mastery_node_id)?.x||0)*zoom-view.clientWidth*.45));
  else view.scrollLeft=0;
 });
 const toggle=mk("button","tree-connections",showAllConnections?"All links · ON":"All links · OFF");
 toggle.type="button";toggle.title="Toggle all exact prerequisite links. Default groups final mastery prerequisites into track-readiness collectors.";
 toggle.setAttribute("aria-pressed",String(showAllConnections));
 toggle.addEventListener("click",()=>{showAllConnections=!showAllConnections;renderGraph()});
 const hint=mk("span","tree-scroll-hint","Drag to pan · Scroll or pinch to zoom · Double-click to zoom in");
 panel.replaceChildren(counts,select,toggle,hint);
}
function renderGraph(){
 const layout=positions(),{pos,width,height,bands,collectors}=layout,view=$("viewport"),ox=view.scrollLeft,oy=view.scrollTop;
 const graph=$("graph"),spacer=$("spacer"),svg=$("lines"),root=$("nodes");
 graph.style.width=width+"px";graph.style.height=height+"px";graph.style.transform="translate("+viewOffset.x+"px,"+viewOffset.y+"px) scale("+zoom+")";
 graph.classList.toggle("show-all-links",showAllConnections);
 spacer.style.width=Math.ceil(viewOffset.x+width*zoom)+"px";spacer.style.height=Math.ceil(viewOffset.y+height*zoom)+"px";
 svg.setAttribute("viewBox","0 0 "+width+" "+height);svg.replaceChildren();root.replaceChildren();
 for(const previous of graph.querySelectorAll(".track-band,.tree-stage-marker"))previous.remove();
 const milestone=course.nodes.find(n=>n.id===course.course?.mastery_node_id);
 const milestoneId=milestone?.id||null;
 const lastTier=Math.max(...course.nodes.map(n=>n.tier));
 const lastX=milestoneId?pos.get(milestoneId)?.x:width-60;
 const tierSet=[...new Set(course.nodes.map(n=>n.tier))].sort((a,b)=>a-b);
 for(const tier of tierSet){
  const starts=course.nodes.filter(n=>n.tier===tier).map(n=>pos.get(n.id)?.x).filter(Number.isFinite);
  if(!starts.length)continue;
  const title=mk("div","tree-stage-marker",(tier===lastTier?"FINAL MASTERY":"STAGE "+(tier+1)));
  title.style.left=Math.min(...starts)+"px";title.style.top="85px";
  graph.append(title);
 }
 function drawWire(from,to,classes,fromId,toId){
  const d=linkPath(from,to);
  for(const cls of ["wire-back "+classes,"wire "+classes]){
   const p=document.createElementNS("http://www.w3.org/2000/svg","path");
   p.setAttribute("d",d);p.setAttribute("class",cls);
   p.dataset.from=fromId;p.dataset.to=toId;svg.append(p);
  }
 }
 for(const node of course.nodes){
  for(const parentId of node.prerequisites){
   const a=pos.get(parentId),b=pos.get(node.id);
   if(!a||!b)continue;
   const isFinal=milestoneId===node.id&&collectors.length>0;
   const classes=(isFinal?"mastery-link ":"")+(level(parentId)===MAX_LEVEL?"complete":unlocked(node)?"ready":"");
   drawWire(a,b,classes,parentId,node.id);
  }
 }
 for(const collector of collectors){
  const end=pos.get(milestoneId);
  const ready=collector.required.every(id=>level(id)===MAX_LEVEL);
  drawWire({x:collector.x-8,y:collector.y-14},end,"collector-link "+(ready?"complete":"ready"),"collector:"+collector.id,milestoneId);
  const mastered=collector.required.filter(id=>level(id)===MAX_LEVEL).length;
  const gate=mk("button","track-collector"+(ready?" ready":""));
  gate.type="button";gate.style.left=collector.x+"px";gate.style.top=collector.y+"px";
  gate.style.setProperty("--track-accent",collector.color);gate.dataset.track=collector.id;
  gate.title="Track readiness · "+collector.title+" · "+mastered+"/"+collector.required.length+" terminal requirements mastered. Not an additional learning step.";
  gate.append(mk("strong",null,collector.title),mk("span",null,mastered+" / "+collector.required.length+" ready"));
  gate.addEventListener("click",()=>modal(collector.title+" · Track Readiness",body=>{
   body.append(mk("p",null,"This is a visual summary, not an extra lesson. The final mastery milestone still requires every original prerequisite. Complete these "+collector.required.length+" concepts:"));
   for(const id of collector.required){
    const n=get(id);if(n)body.append(btn((level(id)===MAX_LEVEL?"✓ ":"○ ")+n.title+" · "+level(id)+"/"+MAX_LEVEL,()=>{closeModal();open(id)},true));
   }
  }));
  root.append(gate);
 }
 function focusLinks(nodeId){
  const focused=!!nodeId;
  graph.classList.toggle("focus-links",focused);
  for(const p of svg.querySelectorAll("path")){
   const incident=p.dataset.from===nodeId||p.dataset.to===nodeId;
   const collectorId=collectors.find(c=>c.required.includes(nodeId))?.id;
   const related=incident&&(p.dataset.to!==milestoneId||nodeId!==milestoneId||p.classList.contains("collector-link"))||
    (collectorId&&p.dataset.from==="collector:"+collectorId);
   p.classList.toggle("related",focused&&!!related);
  }
  for(const btn of root.querySelectorAll(".node"))btn.classList.toggle("linked",focused&&(btn.dataset.node===nodeId||get(nodeId)?.prerequisites.includes(btn.dataset.node)||get(btn.dataset.node)?.prerequisites.includes(nodeId)));
  for(const gate of root.querySelectorAll(".track-collector"))gate.classList.toggle("linked",focused&&collectors.some(c=>c.id===gate.dataset.track&&c.required.includes(nodeId)));
 }
 for(const n of course.nodes){
  const p=pos.get(n.id),st=state(n),v=level(n.id),b=mk("button","node "+st+(showNode(n)?"":" hide-filter"));
  if(!p)continue;
  b.type="button";b.style.left=p.x+"px";b.style.top=p.y+"px";b.dataset.node=n.id;
  const band=bands.find(x=>x.id===p.group);b.style.setProperty("--track-accent",band?.color||"#caa760");
  b.title=n.title+" · "+(st==="locked"?"Locked: finish all immediate prerequisites":v+" of "+MAX_LEVEL+" mastery checkpoints");
  b.setAttribute("aria-label",b.title);
  b.append(mk("span","node-icon",n.icon||"◈"));
  const core=mk("span","node-core");core.append(mk("span","node-name",n.title));
  const dots=mk("span","node-dots");for(let i=0;i<MAX_LEVEL;i++)dots.append(mk("span","node-dot"+(i<v?" filled":"")));
  core.append(dots);b.append(core,mk("span","node-corner",st==="mastered"?"✓":st==="locked"?"🔒":v?v+"/"+MAX_LEVEL:""));
  if(st==="mastered")b.append(mk("span","laurel","❧"));
  b.addEventListener("mouseenter",()=>focusLinks(n.id));b.addEventListener("mouseleave",()=>focusLinks(null));
  b.addEventListener("focus",()=>focusLinks(n.id));b.addEventListener("blur",()=>focusLinks(null));
  b.addEventListener("click",()=>open(n.id));root.append(b);
 }
 treeGuide(layout);
 view.scrollLeft=ox;view.scrollTop=oy;
}
function refresh(){
filters();renderGraph();
const c={mastered:0,started:0,available:0,locked:0};course.nodes.forEach(n=>c[state(n)]++);
for(const k in c)$("count-"+k).textContent=({mastered:"Mastered",started:"In Progress",available:"Available",locked:"Locked"})[k]+" ("+c[k]+")";
const total=course.nodes.length,pct=Math.round(100*c.mastered/total);
$("progressDetail").textContent=c.mastered+" / "+total+" concepts";$("overallPct").textContent=pct+"%";$("overallBar").style.width=pct+"%";
const f=focus();$("focusDetail").textContent=f?f.title+" · "+level(f.id)+" / "+MAX_LEVEL+" mastery":"All concepts mastered";
const next=course.nodes.filter(n=>state(n)==="locked").sort((a,b)=>a.tier-b.tier)[0];
$("milestoneDetail").textContent=next?"Unlock "+next.title+" ("+next.prerequisites.filter(id=>level(id)<MAX_LEVEL).length+" concepts)":"Continue toward mastery";

}
function open(id){const n=get(id);if(!n)return;current=n;revealed=false;recent=[id,...recent.filter(x=>x!==id)].slice(0,30);save();renderPanel();$("panelLayer").classList.add("open");$("panelLayer").setAttribute("aria-hidden","false");$("closePanel").focus()}
function closePanel(){$("panelLayer").classList.remove("open");$("panelLayer").setAttribute("aria-hidden","true");current=null;renderGraph()}
function btn(text,action,alt=false){const b=mk("button","action"+(alt?" alt":""),text);b.addEventListener("click",action);return b}
function advance(n,step){if(level(n.id)!==step)return;if(!unlocked(n)&&level(n.id)===0)return;
 progress[n.id]=step+1;study.checkpoints++;
 if(step===MAX_LEVEL-1){study.provisional[n.id]=true;
  study.retest[n.id]={dueCheckpoints:study.checkpoints+3,dueTime:Date.now()+30*60000};}
 save();revealed=false;refresh();renderPanel()}
function markSeen(n,q){study.seen[E().questionKey(n.id,q)]=Date.now()}
function retestDue(n){const r=study.retest[n.id];return !!r&&(study.checkpoints>=r.dueCheckpoints||Date.now()>=r.dueTime)}
function reviewDue(n){const r=study.review[n.id];return !!r&&Date.now()>=r.due&&level(n.id)===MAX_LEVEL&&!study.provisional[n.id]}
function decay(n){progress[n.id]=6;delete study.provisional[n.id];delete study.retest[n.id];
 study.review[n.id]=E().nextReview(study.review[n.id],false,Date.now());save();refresh()}
function quiz(n,source,step,body,exclude){
const pick=E().pickQuestion(n,study.seen,exclude||[],source);
const q=pick.question,box=mk("div","lesson-box"),feedback=mk("div");
box.append(mk("h3",null,String(step+1).padStart(2,"0")+" · "+labels[step].toUpperCase()),mk("p",null,q.question));
if(pick.exhausted)box.append(mk("small",null,"Unseen-question supply for this concept is exhausted; this is a repeat. Add more pool questions to the course package."));
let submitted=false;
const order=q.choices.map((_,i)=>i);
for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
order.forEach(i=>{const option=q.choices[i];const b=mk("button","option-answer",option);b.addEventListener("click",()=>{
if(submitted)return;const good=i===q.correct;
if(!good){b.disabled=true;b.classList.add("wrong");markSeen(n,q);save();
 feedback.replaceChildren(mk("div","notice bad","✗ Wrong. "+(q.explanation||"")+" Tap another answer, or retry a new question."),
  btn("Retry with a different question",()=>{body.replaceChildren();quiz(n,source,step,body,[E().questionKey(n.id,q)])},true));
 const rem=mk("div","lesson-box");rem.append(mk("h3",null,"Review this part again"),mk("p",null,n.learn));
 if(n.example)rem.append(mk("p",null,n.example));feedback.append(rem);return}
submitted=true;b.classList.add("chosen");markSeen(n,q);save();
feedback.replaceChildren(mk("div","notice good","✓ Correct! "+(q.explanation||"")));
feedback.append(btn(step===MAX_LEVEL-1?"Fill Gold · Provisional ✦":"Continue →",()=>advance(n,step)));
});box.append(b)});body.append(box,feedback);
}
function renderPanel(){
if(!current)return;const n=current,v=level(n.id),body=$("panelBody");body.replaceChildren();
$("panelTitle").textContent=n.title;$("panelTag").textContent="STAGE "+(n.tier+1)+" · "+(unlocked(n)?"UNLOCKED":"LOCKED");
$("panelDots").replaceChildren(...Array.from({length:MAX_LEVEL},(_,i)=>mk("span",i<v?"done":"")));
if(unlocked(n)||v>0)body.append(btn(saved.includes(n.id)?"★ Saved":"☆ Save Concept",()=>{saved=saved.includes(n.id)?saved.filter(x=>x!==n.id):[...saved,n.id];save();renderPanel();renderGraph()},true));
if(!unlocked(n)&&v===0){
body.append(mk("div","notice","🔒 This path is locked. Finish EVERY required predecessor before continuing. Recommended prerequisites never lock a concept."));
const box=mk("div","lesson-box");box.append(mk("h3",null,"Required concepts"));
n.prerequisites.filter(id=>level(id)<MAX_LEVEL).forEach(id=>box.append(btn(get(id).title+" · "+level(id)+"/"+MAX_LEVEL,()=>open(id),true)));body.append(box);return;
}
if(v===MAX_LEVEL){
const box=mk("div","lesson-box");
if(study.provisional[n.id]){
 box.append(mk("h3",null,"✦ Provisional Gold"),mk("p",null,retestDue(n)?
  "Your delayed mixed retest is due. Answer one unseen question, mixed with other concepts, to make this mastery permanent. Failing returns this concept to Apply (6/10).":
  "All ten checkpoints are complete. Gold becomes permanent after a delayed mixed retest (after 3 more checkpoints or 30 minutes). Downstream concepts are unlocked meanwhile."));
 body.append(box);
 if(retestDue(n))body.append(btn("Take delayed retest →",()=>mixedSession([n],"retest")));
}else{
 box.append(mk("h3",null,"✦ Complete Mastery"),mk("p",null,"Permanent gold. Spaced review keeps it honest: a failed review returns this concept to Apply (6/10). Downstream concepts already started are never re-locked; unstarted ones wait until this is gold again."),mk("p",null,n.learn));
 const r=study.review[n.id];
 if(r)box.append(mk("small",null,reviewDue(n)?"Spaced review is due now.":"Next spaced review: "+new Date(r.due).toLocaleDateString()));
 body.append(box);
 if(reviewDue(n))body.append(btn("Take spaced review →",()=>mixedSession([n],"review")));
}
if(isSynthesisNode(n))body.append(btn("Take part exam for this part →",()=>runExam("part",E().domainOf(n,course.course?.exam_blueprint||{domains:[]})),true));
body.append(btn("Reset this path",()=>resetPath(n.id),true));return;
}
if(v===0){const box=mk("div","lesson-box");box.append(mk("h3",null,"01 · LEARN — FOUNDATIONS"),mk("p",null,n.learn));if(n.example)box.append(mk("h3",null,"Everyday example"),mk("p",null,n.example));
 const rec=(n.recommended_prerequisites||[]).map(id=>get(id)).filter(Boolean);
 if(rec.length)box.append(mk("small",null,"Recommended before this (not required): "+rec.map(x=>x.title+" "+level(x.id)+"/"+MAX_LEVEL).join(", ")));
 body.append(box);
 const check=E().learnCheck(n,course.nodes);
 if(check){const fb=mk("div");box.append(mk("h3",null,"Check your understanding"),mk("p",null,check.question));
  let done=false;check.choices.forEach((option,i)=>{const b=mk("button","option-answer",option);
   b.addEventListener("click",()=>{if(done)return;const good=i===check.correct;
    if(!good){b.disabled=true;b.classList.add("wrong");
     fb.replaceChildren(mk("div","notice bad","✗ Wrong — reread the lesson above, then tap another answer."));return}
    done=true;b.classList.add("chosen");
    fb.replaceChildren(mk("div","notice good","✓ Correct."));
    fb.append(btn("Continue to Recall →",()=>advance(n,0)));});
   box.append(b)});body.append(fb);}
 else body.append(btn("Continue to Recall →",()=>advance(n,0)));
 return}
if([1,3,5,8].includes(v)){
/* Dynamic Recall: fresh multiple-choice / matching / true-false each
   attempt. No typed exact text required. */
let seed=(window.__recallSeed=(window.__recallSeed||0)+1)*31+n.id.length*7+v*101;
let dyn=E().dynamicRecall(n,course.nodes,seed);
study.dynSeen=study.dynSeen||[];
for(let tries=0;dyn&&study.dynSeen.includes(dyn.signature)&&tries<24;tries++){
 seed+=997;dyn=E().dynamicRecall(n,course.nodes,seed)}
if(dyn){study.dynSeen=[dyn.signature,...study.dynSeen].slice(0,400);save()}
const box=mk("div","lesson-box");box.append(mk("h3",null,String(v+1).padStart(2,"0")+" · "+labels[v].toUpperCase()+" — "+(dyn?dyn.type.replace("-"," ").toUpperCase():"CHECK")));
const fb=mk("div");
const wrong=()=>{fb.replaceChildren(mk("div","notice bad","✗ Wrong. "+(dyn?dyn.explanation:"")));
 fb.append(btn("Try a new question →",()=>renderPanel()),btn("Reread the lesson",()=>showLesson(n),true))};
const right=()=>{fb.replaceChildren(mk("div","notice good","✓ Recalled."));
 fb.append(btn("Continue to "+labels[v+1]+" →",()=>advance(n,v)))};
if(!dyn){box.append(mk("p",null,n.reinforce.answer));body.append(box);
 body.append(btn("Continue to "+labels[v+1]+" →",()=>advance(n,v)));return}
box.append(mk("p",null,dyn.question));
if(dyn.statement)box.append(mk("p",null,"“"+dyn.statement+"”"));
body.append(box,fb);
if(dyn.type==="ordering"){
 let next=0;const list=mk("div");box.append(list);
 dyn.items.forEach(title=>{
  const b=mk("button","option-answer",title);
  b.addEventListener("click",()=>{
   if(b.disabled)return;
   if(title===dyn.order[next]){next++;b.disabled=true;b.classList.add("chosen");
    b.textContent=next+". "+title;
    if(next===dyn.order.length)right();
    else fb.replaceChildren(mk("div","notice good","✓ "+next+" of "+dyn.order.length+" in order."))}
   else wrong()});
  list.append(b)});
}else if(dyn.type==="matching"){
 let selected=null;const matched=new Set();
 const leftBox=mk("div"),rightBox=mk("div");
 box.append(mk("small",null,"Tap a concept, then tap its correct summary."),leftBox,rightBox);
 dyn.pairs.forEach(pair=>{
  const b=mk("button","option-answer",pair.left);
  b.addEventListener("click",()=>{if(matched.has(pair.left))return;selected=pair;
   leftBox.querySelectorAll("button").forEach(x=>x.classList.remove("chosen"));b.classList.add("chosen")});
  leftBox.append(b)});
 dyn.rights.forEach(rightText=>{
  const b=mk("button","option-answer",rightText);
  b.addEventListener("click",()=>{
   if(!selected||matched.has(selected.left))return;
   if(selected.right===rightText){matched.add(selected.left);b.classList.add("chosen");b.disabled=true;
    leftBox.querySelectorAll("button").forEach(x=>{if(x.textContent===selected.left)x.disabled=true});
    selected=null;
    if(matched.size===dyn.pairs.length)right();
    else fb.replaceChildren(mk("div","notice good","✓ Matched "+matched.size+" of "+dyn.pairs.length+"."))}
   else wrong()});
  rightBox.append(b)});
}else{
 let done=false;
 dyn.choices.forEach((option,i)=>{const b=mk("button","option-answer",option);
  b.addEventListener("click",()=>{if(done)return;
   if(i===dyn.correct){done=true;b.classList.add("chosen");right()}
   else{b.disabled=true;b.classList.add("wrong");wrong()}});
  box.append(b)});
}
return;
}
quiz(n,v===2?"practice":v===7?"test":v===9?"review":"pool",v,body);
}
function showLesson(n){modal(n.title+" — Lesson",b=>{b.append(mk("p",null,n.learn));if(n.example)b.append(mk("h3",null,"Everyday example"),mk("p",null,n.example));b.append(btn("Back to checkpoint",closeModal))})}
function resetPath(id){
const set=new Set([id]);let changed=true;while(changed){changed=false;for(const n of course.nodes)if(!set.has(n.id)&&n.prerequisites.some(p=>set.has(p))){set.add(n.id);changed=true}}
if(!confirm("Reset "+set.size+" concept(s), including all downstream dependents?"))return;
set.forEach(x=>{delete progress[x];delete study.provisional[x];delete study.retest[x];delete study.review[x]});save();refresh();renderPanel();
}
function mixedSession(nodes,kind){
 const queue=nodes.slice();let index=0;
 modal(kind==="retest"?"Delayed Mixed Retest":"Spaced Review",body=>{
  const render=()=>{
   body.replaceChildren();
   if(index>=queue.length){body.append(mk("p",null,"Session complete."),btn("Back to tree",closeModal));refresh();return}
   const n=queue[index],pick=E().pickQuestion(n,study.seen,[],"review"),q=pick.question;
   body.append(mk("p",null,(index+1)+" / "+queue.length+" · "+n.title));
   if(pick.exhausted)body.append(mk("small",null,"Unseen supply exhausted for this concept; this question is a repeat."));
   body.append(mk("p",null,q.question));
   const fb=mk("div");let done=false;
   q.choices.forEach((option,i)=>{const b=mk("button","option-answer",option);
    b.addEventListener("click",()=>{if(done)return;done=true;b.classList.add("chosen");markSeen(n,q);
     const good=i===q.correct;
     if(kind==="retest"){
      if(good){delete study.provisional[n.id];delete study.retest[n.id];
       study.review[n.id]=E().initialReview(Date.now());}
      else decay(n);
     }else{
      if(good)study.review[n.id]=E().nextReview(study.review[n.id],true,Date.now());
      else decay(n);
     }
     save();refresh();
     fb.replaceChildren(mk("div","notice"+(good?" good":""),
      (good?"✓ Correct. ":"Not quite. ")+(q.explanation||"")+
      (good?"":kind==="retest"?" This concept returns to Apply (6/10).":" This concept decays to Apply (6/10); started downstream concepts stay open.")));
     fb.append(btn(index+1>=queue.length?"Finish":"Next →",()=>{index++;render()}));
    });body.append(b)});
   body.append(fb);
  };render();
 });
}
function isSynthesisNode(n){return /synthesis/i.test(n.id)||/synthesis/i.test(n.title||"")}
function dueNodes(){return{
 retest:course.nodes.filter(n=>level(n.id)===MAX_LEVEL&&study.provisional[n.id]&&retestDue(n)),
 review:course.nodes.filter(n=>reviewDue(n))}}
function examDomains(blueprint){
 if(blueprint.domains&&blueprint.domains.length)return blueprint.domains;
 const seen=new Map();
 for(const n of course.nodes){const id=E().domainOf(n,blueprint);if(!seen.has(id))seen.set(id,{id,title:n.subject||id,weight:1})}
 return [...seen.values()];
}
function examsHub(){
 const blueprint=course.course?.exam_blueprint||{total_questions:37,minutes:90,domains:[]};
 const domains=examDomains(blueprint);
 modal("Exams",body=>{
  body.append(mk("p",null,"Quizzes live inside each concept's checkpoints. Bigger exams sit at the end of each part and grow in scope: a part exam covers one part, a cumulative exam covers everything up to that point (about 60% newest part, 40% earlier parts), and the full mock matches the real exam blueprint. Failing any of these routes you to the exact concepts to restudy; it never locks your progress."));
  body.append(mk("h3",null,"Full mock exam"));
  body.append(btn("Full mock · "+blueprint.total_questions+" questions · "+blueprint.minutes+" min",()=>runExam("full",null),true));
  body.append(mk("h3",null,"Part exams — end of each part"));
  domains.forEach(d=>{
   const past=study.mocks.filter(m=>m.kind==="part"&&m.domain===d.id);
   const best=past.length?Math.max(...past.map(m=>m.pct)):null;
   body.append(btn(d.title+(best===null?"":" · best "+best+"%"+(best>=80?" ✓ passed":"")),()=>runExam("part",d.id),true));
  });
  if(domains.length>1){
   body.append(mk("h3",null,"Cumulative exams — everything up to that point"));
   domains.forEach((d,i)=>{
    if(i===0)return;
    const past=study.mocks.filter(m=>m.kind==="cumulative"&&m.currentDomain===d.id);
    const best=past.length?Math.max(...past.map(m=>m.pct)):null;
    body.append(btn("Through "+d.title+" · "+E().cumulativeExamSize(i+1,blueprint)+" questions"+(best===null?"":" · best "+best+"%"+(best>=80?" ✓ passed":"")),()=>runExam("cumulative",domains.slice(0,i+1).map(x=>x.id)),true));
   });
  }
 });
}
function runExam(kind,scope){
 const blueprint=course.course?.exam_blueprint||{total_questions:37,minutes:90,domains:[]};
 const domains=examDomains(blueprint);
 const titleOf=id=>(domains.find(d=>d.id===id)||{}).title||id;
 let built,title,minutes;
 if(kind==="part"){built=E().buildPartExam(course.nodes,blueprint,study.seen,scope);title="Part Exam · "+titleOf(scope);minutes=built.minutes}
 else if(kind==="cumulative"){built=E().buildCumulativeExam(course.nodes,blueprint,study.seen,scope);title="Cumulative Exam · through "+titleOf(built.currentDomain);minutes=built.minutes}
 else{built=E().buildMock(course.nodes,blueprint,study.seen);title="Mock Exam";minutes=blueprint.minutes}
 if(!built.questions.length){modal(title,b=>b.append(mk("p",null,"This course has no questions to build this exam from yet.")));return}
 const answers=new Array(built.questions.length).fill(null),flagged=new Set();
 let index=0,remaining=minutes*60,timer=null,submitted=false;
 modal(title,body=>{
  const finish=()=>{
   if(submitted)return;submitted=true;clearInterval(timer);
   built.questions.forEach((q,i)=>{const n=get(q.node_id);if(n)markSeen(n,q)});
   const score=E().scoreMock(built.questions,answers,blueprint);
   study.mocks.push({at:Date.now(),kind,domain:kind==="part"?scope:null,currentDomain:kind==="cumulative"?built.currentDomain:null,...score});save();refresh();
   body.replaceChildren(mk("h3",null,"Score: "+score.correct+" / "+score.total+" · "+score.pct+"%"));
   if(kind==="full"){
    const ready=E().readiness(study.mocks);
    body.append(mk("p",null,ready.rule),mk("p",null,ready.ready?"✓ Exam-ready by that rule.":"Not exam-ready yet: "+ready.passes+" passing full mock(s) so far."));
   }else{
    body.append(mk("p",null,score.pct>=80?"✓ Passed (80% or higher).":"Below the 80% pass mark. Nothing is locked — restudy the missed concepts below, then retake with fresh questions when ready."));
   }
   for(const row of score.breakdown)body.append(mk("p",null,row.title+": "+row.correct+"/"+row.total+" · "+row.pct+"%"+(row.pct<80?" — weak area":"")));
   const missed=built.questions.map((q,i)=>[q,i]).filter(([q,i])=>answers[i]!==q.correct);
   if(missed.length){body.append(mk("h3",null,"Missed questions — study these concepts"));
    for(const [q] of missed){const n=get(q.node_id);if(n)body.append(btn(n.title+" · "+level(n.id)+"/"+MAX_LEVEL,()=>{closeModal();open(n.id)},true))}}
   body.append(btn("Back to exams",examsHub,true));
   body.append(btn("Back to tree",closeModal));
  };
  const render=()=>{
   body.replaceChildren();
   const q=built.questions[index];
   const meta=mk("div","mock-meta");
   const clock=mk("span",null,"⏱ "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"));
   clock.id="mockClock";
   meta.append(clock,mk("span",null,"Question "+(index+1)+" / "+built.questions.length),
    mk("span",null,"Answered "+answers.filter(a=>a!==null).length));
   body.append(meta);
   if(built.exhausted)body.append(mk("small",null,"Note: unseen-question supply ran out ("+built.reused+" repeat question(s) included). Treat this score as practice, not proof."));
   body.append(mk("p",null,q.question));
   q.choices.forEach((option,i)=>{const b=mk("button","option-answer"+(answers[index]===i?" chosen":""),option);
    b.addEventListener("click",()=>{answers[index]=i;render()});body.append(b)});
   const navRow=mk("div","mock-nav");
   built.questions.forEach((_,i)=>{const b=mk("button",(i===index?"current ":"")+(flagged.has(i)?"flagged ":"")+(answers[i]!==null?"answered":""),String(i+1));
    b.type="button";b.addEventListener("click",()=>{index=i;render()});navRow.append(b)});
   body.append(navRow);
   body.append(btn(flagged.has(index)?"Unflag":"Flag for review",()=>{flagged.has(index)?flagged.delete(index):flagged.add(index);render()},true));
   if(index>0)body.append(btn("← Previous",()=>{index--;render()},true));
   if(index+1<built.questions.length)body.append(btn("Next →",()=>{index++;render()}));
   const submitBtn=btn("Submit exam",()=>{
    const unanswered=answers.filter(a=>a===null).length;
    if(unanswered&&submitBtn.dataset.armed!=="1"){
     submitBtn.dataset.armed="1";
     submitBtn.textContent="Submit anyway? "+unanswered+" unanswered";
     return;
    }
    finish();
   });
   body.append(submitBtn);
  };
  timer=setInterval(()=>{remaining--;const c=$("mockClock");
   if(c)c.textContent="⏱ "+Math.floor(Math.max(0,remaining)/60)+":"+String(Math.max(0,remaining)%60).padStart(2,"0");
   if(remaining<=0)finish()},1000);
  render();
 });
}
function mockExam(){examsHub()}
function modal(title,fill){$("modalTitle").textContent=title;$("modalBody").replaceChildren();fill($("modalBody"));$("modalLayer").classList.add("open");$("modalLayer").setAttribute("aria-hidden","false")}
function closeModal(){$("modalLayer").classList.remove("open");$("modalLayer").setAttribute("aria-hidden","true")}
function exportCourse(){
const blob=new Blob([JSON.stringify({...course,progress},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=mk("a");a.href=url;a.download="SDGGold-course.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
// There is ONE supported course import entrypoint: Import Studio (sdggold-course-v2).
// Previous versions opened a legacy raw-JSON form here that rejected valid v2 packages
// because the title lives at course.title rather than title.
function importCourse(){
  closeModal();
  nav("studio");
  // Focus the modern file chooser once its asynchronously loaded panel is mounted.
  // The user can also paste a full JSON or import numbered JSONL batches there.
}
function options(){
modal("Tree Options",body=>{
body.append(mk("p",null,"Gold requires ten verified checkpoints plus a delayed mixed retest. Genuine prerequisites lock descendants; recommended prerequisites only suggest an order and never lock."));
body.append(btn("Settings · Templates & Examples",()=>{closeModal();window.SDGReferenceSettings?.open()}),btn("Import / Update Course",importCourse),btn("Export Course",exportCourse,true),btn("Fit to Screen",()=>{closeModal();fitTree()},true));
if(window.SDGVoice)window.SDGVoice.settingsUI(body);
body.append(btn("Reset All Progress",()=>{if(confirm("Clear all progress?")){progress={};study=emptyStudy();save();refresh();closeModal()}},true));
body.append(btn("Restore Sample Course",()=>{if(confirm("Restore sample course and demo progress?")){course=SAMPLE;progress={observation:10,questions:10,comparison:10,evidence:6,synthesis:4};study=emptyStudy();saved=[];recent=[];localStorage.removeItem(COURSE_STORE);save();refresh();closeModal();fitTree()}},true));
body.append(mk("p",null,"Sample gold progress is demonstration data. Course import runs through Import Studio with Somniel sign-in and versioned Supabase course storage. Progress syncs to your Somniel account when signed in and always works offline in this browser."));
if(window.__SDG_BUILD){body.append(mk("p",null,"App build "+window.__SDG_BUILD+" · Updates download and apply automatically — nothing to tap."));
 if(window.__SDG_SHELL_UPDATE&&window.SDGShell)body.append(btn("Install new app version "+window.__SDG_SHELL_UPDATE+" (downloaded)",()=>{window.SDGShell.installShell()}));}
});
}
function setSection(s){section=s;document.querySelectorAll(".sidebutton").forEach(b=>b.classList.toggle("active",b.dataset.section===s));renderGraph();if(s==="saved"&&!saved.length)modal("Saved Concepts",b=>b.append(mk("p",null,"Open a concept and click Save Concept to add it here.")))}
function nav(view){
document.querySelectorAll(".navbtn").forEach(b=>b.setAttribute("aria-current",b.dataset.view===view?"page":"false"));
if(view==="studio"){window.SDGCourseStudio?.open();return}
window.SDGCourseStudio?.close();
if(view==="progression"){closeModal();return}
if(view==="learn"||view==="practice"){const n=focus();if(n)open(n.id);else modal("Course Complete",b=>b.append(mk("p",null,"All concepts are mastered.")));return}
if(view==="mock"){mockExam();return}
if(view==="review"){const due=dueNodes();
 if(due.retest.length||due.review.length){mixedSession([...due.retest,...due.review],due.retest.length?"retest":"review");return}
 modal("Review",b=>{b.append(mk("p",null,"No retests or spaced reviews are due right now. Provisional gold becomes permanent after its delayed mixed retest; permanent gold returns for spaced review on an expanding schedule."));
  const list=course.nodes.filter(n=>level(n.id)>0);
  list.forEach(n=>b.append(btn(n.title+" · "+level(n.id)+"/"+MAX_LEVEL+(study.provisional[n.id]?" · provisional":""),()=>{closeModal();open(n.id)},true)))});return}
if(view==="insights")modal("Insights",b=>{const mastered=course.nodes.filter(n=>level(n.id)===MAX_LEVEL).length;
 const permanent=course.nodes.filter(n=>level(n.id)===MAX_LEVEL&&!study.provisional[n.id]).length;
 const due=dueNodes(),ready=E().readiness(study.mocks);
 b.append(mk("p",null,mastered+" of "+course.nodes.length+" concepts gold ("+permanent+" permanent). Every node follows Learn → Recall → Practice → Test → Mastery Review, then a delayed mixed retest."),
  mk("p",null,"Due now: "+due.retest.length+" retest(s), "+due.review.length+" spaced review(s)."),
  mk("p",null,ready.rule),
  mk("p",null,ready.attempts?("Full mock history: "+study.mocks.filter(m=>!m.kind||m.kind==="full").map(m=>m.pct+"%").join(", ")+". "+(ready.ready?"✓ Exam-ready.":"Not exam-ready yet.")):"No full mock exams taken yet."),
  mk("p",null,(()=>{const parts=study.mocks.filter(m=>m.kind==="part"),cums=study.mocks.filter(m=>m.kind==="cumulative");
   return "Part exams: "+(parts.length?parts.map(m=>m.pct+"%").join(", "):"none yet")+". Cumulative exams: "+(cums.length?cums.map(m=>m.pct+"%").join(", "):"none yet")+". Part and cumulative exams never lock progress and do not count toward exam readiness."})()))});
}
// Zoom transforms the already-rendered graph without rebuilding hundreds of nodes.
 // Wheel/pinch zoom stays anchored to the pointer. The Fit control resets the view.
function setZoom(value,anchor){
 const v=$("viewport"),graph=$("graph"),spacer=$("spacer"),G=window.SDGTreeGestures;
 const next=G.clampZoom(value),before=zoom;
 if(Math.abs(next-before)<.00001)return;
 const rect=v.getBoundingClientRect();
 const ax=Number.isFinite(anchor?.clientX)?anchor.clientX-rect.left:v.clientWidth/2;
 const ay=Number.isFinite(anchor?.clientY)?anchor.clientY-rect.top:v.clientHeight/2;
 const target=G.anchorZoom(before,next,v.scrollLeft,v.scrollTop,ax,ay);
 zoom=next;
 const width=parseFloat(graph.style.width)||positions().width;
 const height=parseFloat(graph.style.height)||positions().height;
 graph.style.transform="translate("+viewOffset.x+"px,"+viewOffset.y+"px) scale("+zoom+")";
 spacer.style.width=Math.ceil(viewOffset.x+width*zoom)+"px";
 spacer.style.height=Math.ceil(viewOffset.y+height*zoom)+"px";
 v.scrollLeft=target.left;v.scrollTop=target.top;
 const zp=$("zoomPct");if(zp)zp.textContent=Math.round(zoom*100)+"%";
 
}
function startView(){const vp=$("viewport");if(!vp||!layout.width)return;
 const z=Math.min(0.6,Math.max(0.3,vp.clientWidth/1600));setZoom(z,0,0);
 vp.scrollLeft=0;vp.scrollTop=Math.max(0,(layout.height*z-vp.clientHeight)/2)}
function fitTree(){
 const d=positions(),v=$("viewport"),pad=16;
 const _zp=$("zoomPct");
 const z=Math.max(.01,Math.min(1.15,Math.min((v.clientWidth-pad*2)/d.width,(v.clientHeight-pad*2)/d.height)));
 viewOffset={x:Math.max(0,(v.clientWidth-d.width*z)/2),y:Math.max(0,(v.clientHeight-d.height*z)/2)};
 zoom=z;renderGraph();v.scrollLeft=0;v.scrollTop=0;
 const zp2=$("zoomPct");if(zp2)zp2.textContent=Math.round(zoom*100)+"%";
}
const SIDEBAR_STATE_KEY="sdggold.sidebar.collapsed.v1";
function setSidebarCollapsed(collapsed,persist=true){
 const root=$("app"),toggle=$("sidebarToggle");
 root.classList.toggle("sidebar-collapsed",!!collapsed);
 toggle.setAttribute("aria-expanded",String(!collapsed));
 toggle.setAttribute("aria-label",collapsed?"Expand sidebar":"Collapse sidebar");
 toggle.title=collapsed?"Expand sidebar":"Collapse sidebar";
 const arrow=toggle.querySelector("span");
 if(arrow)arrow.textContent=collapsed?"›":"‹";
 if(persist)try{localStorage.setItem(SIDEBAR_STATE_KEY,collapsed?"1":"0")}catch(e){console.warn("Sidebar preference not persisted",e)}
}
function initSidebar(){
 let stored=null;
 try{stored=localStorage.getItem(SIDEBAR_STATE_KEY)}catch{}
 const defaultCollapsed=typeof matchMedia==="function"&&matchMedia("(max-width:650px)").matches;
 setSidebarCollapsed(stored==="1"||(stored===null&&defaultCollapsed),false);
 $("sidebarToggle").addEventListener("click",()=>setSidebarCollapsed(!$("app").classList.contains("sidebar-collapsed")));
 document.querySelectorAll(".sidebar-compact-control").forEach(button=>button.addEventListener("click",()=>{
   const target=button.dataset.expandControl;
   setSidebarCollapsed(false);
   requestAnimationFrame(()=>$(target)?.focus());
 }));
 document.querySelectorAll(".sidebutton").forEach(button=>{
   const name=button.querySelector(".side-label")?.textContent.trim();
   if(name){button.title=name;button.setAttribute("aria-label",name)}
 });
}
$("closePanel").addEventListener("click",closePanel);$("panelLayer").addEventListener("click",e=>{if(e.target===$("panelLayer"))closePanel()});
$("closeModal").addEventListener("click",closeModal);$("modalLayer").addEventListener("click",e=>{if(e.target===$("modalLayer"))closeModal()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeModal();closePanel()}});
document.querySelectorAll(".navbtn").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.view)));
document.querySelectorAll(".sidebutton").forEach(b=>b.addEventListener("click",()=>setSection(b.dataset.section)));
document.querySelectorAll(".checkline input").forEach(b=>b.addEventListener("change",renderGraph));
["search","subject","level","type"].forEach(id=>$(id).addEventListener(id==="search"?"input":"change",renderGraph));
$("treeOptions").addEventListener("click",options);
initSidebar();
window.SDGTreeGestures.attach({viewport:$("viewport"),getZoom:()=>zoom,setZoom});
$("zoomFit").addEventListener("click",fitTree);$("zoomIn")?.addEventListener("click",()=>setZoom(zoom*1.3));$("zoomOut")?.addEventListener("click",()=>setZoom(zoom/1.3));
$("settingsButton").addEventListener("click",()=>window.SDGReferenceSettings?.open());
$("account").addEventListener("click",()=>modal("Learning Profile",b=>{
 const sync=window.SDGGoldProgressSync;
 b.append(mk("p",null,sync?sync.statusText():"Progress is stored in this browser and syncs to your Somniel account when you sign in."));
 b.append(btn("Sign in with Somniel",()=>{closeModal();window.SDGGoldSomniel?.open()},true));
 if(sync)b.append(btn("Sync progress now",async()=>{await sync.syncNow(true);closeModal();refresh()},true));
}));
$("notifications").addEventListener("click",()=>modal("Notifications",b=>b.append(mk("p",null,"No new notifications. Your next milestone is shown in the progress footer."))));
function sanitizeProgress(){
  const previous=JSON.stringify(progress);
  for(const n of [...course.nodes].sort((a,b)=>a.tier-b.tier)){
    // Started concepts are never re-locked by a decayed prerequisite.
    if(level(n.id)===0&&n.prerequisites.some(id=>level(id)!==MAX_LEVEL))delete progress[n.id];
  }
  if(previous!==JSON.stringify(progress))save();
}
let activeCourseImportStarted=false;
window.SDGGoldAcceptCourse=async function(candidate){
  activeCourseImportStarted=true;
  if(candidate?.schema==="sdggold-course-v2"){
    const audit=window.SDGCoursePackage?.audit(candidate);
    if(!audit?.ok)throw Error("Course fails strict v2 validation ("+(audit?.errors.length||0)+" errors).");
  }
  const next={...candidate,version:4,title:candidate.title||candidate.course?.title,
    subtitle:candidate.subtitle||candidate.course?.subtitle||"",nodes:candidate.nodes};
  validate(next);
  const old=course,existing=progress;
  const oldId=old?.course?.course_id,nextId=next?.course?.course_id;
  const preserve=!!oldId&&oldId===nextId;
  const original=new Map((old.nodes||[]).map(n=>[n.id,n]));
  const accepted={};
  if(preserve){
    for(const node of next.nodes){
      const previous=original.get(node.id);
      if(previous&&JSON.stringify([previous.learn,previous.example,previous.reinforce,previous.practice,previous.test,previous.review,previous.prerequisites])===
           JSON.stringify([node.learn,node.example,node.reinforce,node.practice,node.test,node.review,node.prerequisites])){
        if(existing[node.id]>0)accepted[node.id]=existing[node.id];
      }
    }
  }
  // Large course volumes belong in IndexedDB; localStorage alone is too small for books.
  try{
    await window.SDGArchitectStore.put("jobs",{id:"active-course-v2",title:next.title,package:next,updated:new Date().toISOString()});
    localStorage.removeItem(COURSE_STORE);
  }catch(e){
    const serial=JSON.stringify(next);
    if(serial.length>2000000)throw Error("Browser storage cannot hold this large course. Enable IndexedDB or free browser storage and retry.");
    localStorage.setItem(COURSE_STORE,serial);
  }
  course=next;progress=accepted;if(!preserve)study=emptyStudy();
  saved=saved.filter(id=>next.nodes.some(n=>n.id===id));
  recent=recent.filter(id=>next.nodes.some(n=>n.id===id));
  sanitizeProgress();save();
  section="all";$("search").value="";
  refresh();requestAnimationFrame(startView);
};
async function restoreLargeCourse(){
  try{
    const entry=await window.SDGArchitectStore?.get("jobs","active-course-v2");
    if(!entry?.package||activeCourseImportStarted)return;
    const candidate=entry.package;
    if(candidate.schema==="sdggold-course-v2"&&!window.SDGCoursePackage?.audit(candidate).ok)return;
    validate(candidate);
    course=candidate;
    const cached=stored(STORE);
    progress=cached?.title===candidate.title?cached.levels||{}:{};
    if(cached?.title===candidate.title&&cached.study)study={...emptyStudy(),...cached.study};
    sanitizeProgress();refresh();requestAnimationFrame(startView);
  }catch(e){console.warn("IndexedDB course restoration unavailable",e)}
}
validate(SAMPLE);sanitizeProgress();refresh();requestAnimationFrame(startView);
void restoreLargeCourse();
if(new URLSearchParams(location.search).has("course"))requestAnimationFrame(()=>nav("studio"));
if("serviceWorker" in navigator&&location.protocol==="https:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js",{scope:"./"}).catch(e=>console.warn("Offline installation unavailable",e)))}

window.SDGGoldState={get course(){return course},get progress(){return progress},get study(){return study},
 applyRemote(remote){if(!remote||remote.title!==course.title)return false;
  progress=remote.levels||{};study={...emptyStudy(),...(remote.study||{})};
  sanitizeProgress();save();refresh();return true},
 snapshot(){return {title:course.title,course_id:course.course?.course_id||null,levels:progress,study,updated:study.updated||Date.now()}}};
