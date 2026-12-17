/* SDGGold study engine: deterministic mastery, review and mock-exam logic. No AI, no network. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.SDGStudyEngine=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const REVIEW_INTERVALS_DAYS=[1,3,7,14,30,60];
const STOP=new Set("the a an and or of to in is are was were be been being that this it its as at by for with on from into than then so such can could should would may might must do does did done have has had having not no yes if when while who whom which what where why how all any each other more most less very".split(" "));
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9\s-]/g," ").replace(/\s+/g," ").trim();
function keyTerms(text){
 const seen=new Set(),out=[];
 for(const w of norm(text).split(" ")){
  if(w.length<4||STOP.has(w)||seen.has(w))continue;
  seen.add(w);out.push(w);
 }
 return out;
}
/* Typed recall is graded deterministically: the student must reproduce at
   least half of the answer's key terms (minimum two when available). */
function gradeRecall(typed,expected){
 const terms=keyTerms(expected),given=new Set(norm(typed).split(" ").filter(Boolean));
 if(!terms.length)return {pass:!!norm(typed),matched:[],missing:[],score:0};
 const matched=terms.filter(t=>given.has(t)||[...given].some(g=>g.length>=5&&t.length>=5&&(g.startsWith(t.slice(0,5))||t.startsWith(g.slice(0,5)))));
 const missing=terms.filter(t=>!matched.includes(t));
 const needed=Math.min(terms.length,Math.max(2,Math.ceil(terms.length/2)));
 return {pass:matched.length>=needed,matched,missing,score:matched.length/terms.length};
}
function questionKey(nodeId,q){return nodeId+"|"+norm(q&&q.question)}
function poolFor(node){
 const out=[],seen=new Set();
 const add=(q,stage)=>{
  if(!q||typeof q.question!=="string")return;
  const k=norm(q.question);if(seen.has(k))return;seen.add(k);
  out.push({id:q.id||null,question:q.question,choices:q.choices,correct:q.correct,explanation:q.explanation||"",stage:q.stage||stage||"pool",competency_id:q.competency_id||node.competency_id||null,node_id:node.id});
 };
 add(node.practice,"practice");add(node.test,"test");add(node.review,"review");
 for(const q of node.question_pool||[])add(q,q.stage||"pool");
 return out;
}
/* Prefer a question the student has never seen, and never repeat an excluded
   (just-failed) question. Falls back to least-recently-seen and says so. */
function pickQuestion(node,seen,exclude,stage){
 const pool=poolFor(node);if(!pool.length)return null;
 const ex=new Set(exclude||[]);
 const fresh=pool.filter(q=>!ex.has(questionKey(node.id,q))&&!(seen||{})[questionKey(node.id,q)]);
 const staged=fresh.filter(q=>q.stage===stage);
 const choices=staged.length?staged:fresh;
 if(choices.length)return {question:choices[0],unseen:true,exhausted:false};
 const rest=pool.filter(q=>!ex.has(questionKey(node.id,q)));
 const sorted=(rest.length?rest:pool).slice().sort((a,b)=>((seen||{})[questionKey(node.id,a)]||0)-((seen||{})[questionKey(node.id,b)]||0));
 return {question:sorted[0],unseen:false,exhausted:true};
}
/* Learn checkpoint check built deterministically from the course itself:
   pick this concept's true summary among other concepts' summaries. */
function learnCheck(node,allNodes){
 const correct=node.reinforce&&node.reinforce.answer;
 if(!correct)return null;
 /* Distractors only from material at or before this node's level, same
    track preferred: a beginner never faces untaught advanced terms. */
 const others=(allNodes||[]).filter(n=>n.id!==node.id&&n.reinforce&&n.reinforce.answer&&n.reinforce.answer!==correct)
  .sort((a,b)=>{
   const sameA=(a.track_ids||[]).some(t=>(node.track_ids||[]).includes(t))?0:1;
   const sameB=(b.track_ids||[]).some(t=>(node.track_ids||[]).includes(t))?0:1;
   const overA=(a.tier||0)>(node.tier||0)+1?1:0, overB=(b.tier||0)>(node.tier||0)+1?1:0;
   return overA-overB||sameA-sameB||Math.abs((a.tier||0)-(node.tier||0))-Math.abs((b.tier||0)-(node.tier||0))||(a.id<b.id?-1:1)});
 if(others.length<2)return null;
 const distractors=[others[0].reinforce.answer,others[1].reinforce.answer];
 let h=0;for(const ch of node.id)h=(h*31+ch.charCodeAt(0))>>>0;
 const choices=distractors.slice();choices.splice(h%3,0,correct);
 return {question:"Which statement accurately summarizes "+node.title+"?",choices,correct:h%3,
  explanation:correct,stage:"learn",node_id:node.id};
}

/* Nearby nodes for distractors: same track and at/before level first. */
function nearbyNodes(node,allNodes){
 return (allNodes||[]).filter(n=>n.id!==node.id&&n.reinforce&&n.reinforce.answer)
  .sort((a,b)=>{
   const sameA=(a.track_ids||[]).some(t=>(node.track_ids||[]).includes(t))?0:1;
   const sameB=(b.track_ids||[]).some(t=>(node.track_ids||[]).includes(t))?0:1;
   const overA=(a.tier||0)>(node.tier||0)+1?1:0, overB=(b.tier||0)>(node.tier||0)+1?1:0;
   return overA-overB||sameA-sameB||Math.abs((a.tier||0)-(node.tier||0))-Math.abs((b.tier||0)-(node.tier||0))||(a.id<b.id?-1:1)});
}
function seededShuffle(list,seed){
 const out=list.slice();let h=(seed*2654435761)>>>0;
 for(let i=out.length-1;i>0;i--){h=(h*1103515245+12345)>>>0;const j=h%(i+1);[out[i],out[j]]=[out[j],out[i]]}
 return out;
}
/* Dynamic Recall: no typed exact text. Each attempt generates a fresh
   multiple-choice, matching, or true/false question from the course,
   rotating type and reshuffling options by seed. */
function dynamicRecall(node,allNodes,seed){
 const answer=node.reinforce&&node.reinforce.answer;
 if(!answer)return null;
 const nearAll=nearbyNodes(node,allNodes).filter(n=>n.reinforce.answer!==answer);
 if(nearAll.length<2)return null;
 const sd=Math.abs(seed||0);
 /* Rotate which neighbors supply distractors so combinations keep changing. */
 const rot=sd%nearAll.length;
 const near=nearAll.slice(rot).concat(nearAll.slice(0,rot));
 const types=["multiple-choice","matching","true-false","reverse","not","odd-one-out","fill-blank","example","ordering"];
 const type=types[sd%types.length];
 const pick=(arr,off)=>seededShuffle(arr,seed+off);
 const finish=q=>{q.signature=[type,node.id,q.question,(q.choices||q.rights||[]).join("|")].join("::");return q};
 if(type==="matching"){
  const partners=near.slice(0,2);
  const pairs=pick([{left:node.title,right:answer},
   ...partners.map(n=>({left:n.title,right:n.reinforce.answer}))],11);
  return finish({type,question:"Match each concept to its correct summary.",
   pairs,rights:pick(pairs.map(p=>p.right),7),explanation:answer});
 }
 if(type==="true-false"){
  const truthy=Math.floor(sd/types.length)%2===0;
  const statement=truthy?answer:near[0].reinforce.answer;
  const stems=["True or false — this statement accurately describes ",
   "Judge it: does this correctly describe ","True or false, about "];
  return finish({type,question:stems[sd%stems.length]+node.title+":",
   statement,choices:["True","False"],correct:truthy?0:1,explanation:answer});
 }
 if(type==="reverse"){
  const choices=pick([node.title,near[0].title,near[1].title],5);
  return finish({type,question:"Which concept does this summary describe?",
   statement:answer,choices,correct:choices.indexOf(node.title),explanation:answer});
 }
 if(type==="not"){
  const choices=pick([answer,near[0].reinforce.answer,near[1].reinforce.answer],13);
  const wrong=choices.find(c=>c!==answer);
  return finish({type,question:"Which statement does NOT accurately describe "+node.title+"?",
   choices,correct:choices.indexOf(wrong),explanation:"The odd one out belongs to another concept. "+node.title+": "+answer});
 }
 if(type==="odd-one-out"){
  const choices=pick([answer,near[0].reinforce.answer,near[1].reinforce.answer],17);
  return finish({type,question:"Two of these describe other concepts. Which one is "+node.title+"?",
   choices,correct:choices.indexOf(answer),explanation:answer});
 }
 if(type==="fill-blank"){
  const words=answer.split(/\s+/).map(w=>w.replace(/[^A-Za-z'-]/g,"")).filter(w=>w.length>=5);
  if(words.length){
   const word=words[sd%words.length];
   const others=[];
   for(const n of near){for(const w of n.reinforce.answer.split(/\s+/)){const c=w.replace(/[^A-Za-z'-]/g,"");
    if(c.length>=5&&c.toLowerCase()!==word.toLowerCase()&&!others.includes(c))others.push(c)}if(others.length>=2)break}
   if(others.length>=2){
    const choices=pick([word,others[0],others[1]],19);
    return finish({type,question:"Fill the blank:",
     statement:answer.replace(new RegExp("\\b"+word+"\\b"),"_____"),
     choices,correct:choices.indexOf(word),explanation:answer});
   }
  }
 }
 if(type==="example"&&node.example){
  const choices=pick([node.title,near[0].title,near[1].title],23);
  return finish({type,question:"Which concept does this example show?",
   statement:node.example,choices,correct:choices.indexOf(node.title),explanation:answer});
 }
 if(type==="ordering"){
  const trio=[node,near[0],near[1]].sort((a,b)=>a.tier-b.tier||a.title.localeCompare(b.title));
  if(new Set(trio.map(n=>n.tier)).size===3){
   return finish({type,question:"Tap these in learning order, earliest foundation first.",
    items:pick(trio.map(n=>n.title),29),order:trio.map(n=>n.title),explanation:answer});
  }
 }
 const stems=["Which statement accurately summarizes ","Which summary is correct for ",
  "Pick the accurate description of ","Which of these is true of "];
 const choices=pick([answer,near[0].reinforce.answer,near[1].reinforce.answer],3);
 return finish({type:"multiple-choice",question:stems[sd%stems.length]+node.title+"?",
  choices,correct:choices.indexOf(answer),explanation:answer});
}
function blueprintAllocation(blueprint,total){
 const domains=(blueprint&&blueprint.domains)||[];
 if(!domains.length||!(total>0))return [];
 const raw=domains.map(d=>({id:d.id,title:d.title,weight:d.weight,exact:total*d.weight/100}));
 let assigned=raw.map(d=>Math.floor(d.exact));
 let left=total-assigned.reduce((a,b)=>a+b,0);
 const order=raw.map((d,i)=>[d.exact-Math.floor(d.exact),i]).sort((a,b)=>b[0]-a[0]);
 for(let k=0;left>0;k=(k+1)%order.length){assigned[order[k][1]]++;left--}
 return raw.map((d,i)=>({id:d.id,title:d.title,weight:d.weight,count:assigned[i]}));
}
function domainOf(node,blueprint){
 if(node.competency_id)return node.competency_id;
 const domains=(blueprint&&blueprint.domains)||[];
 const byTrack=domains.find(d=>(node.track_ids||[]).includes(d.id));
 if(byTrack)return byTrack.id;
 const bySubject=domains.find(d=>norm(d.title)===norm(node.subject));
 if(bySubject)return bySubject.id;
 /* Foundation/preparatory nodes outside the blueprint never enter exams. */
 return domains.length?null:"general";
}
/* Build a mock from unseen questions first, allocated by blueprint weights.
   Reports honestly when unseen supply runs out. */
function buildMock(nodes,blueprint,seen){
 const total=(blueprint&&blueprint.total_questions)||37;
 const alloc=blueprintAllocation(blueprint,total);
 const byDomain=new Map();
 for(const n of nodes){
  const d=domainOf(n,blueprint);if(!d)continue;
  if(!byDomain.has(d))byDomain.set(d,[]);
  for(const q of poolFor(n))byDomain.get(d).push(q);
 }
 const picked=[],used=new Set();let reused=0;
 const take=(list,count)=>{
  const fresh=list.filter(q=>!used.has(questionKey(q.node_id,q))&&!(seen||{})[questionKey(q.node_id,q)]);
  const stale=list.filter(q=>!used.has(questionKey(q.node_id,q))&&(seen||{})[questionKey(q.node_id,q)])
   .sort((a,b)=>seen[questionKey(a.node_id,a)]-seen[questionKey(b.node_id,b)]);
  let got=0;
  for(const q of fresh){if(got>=count)break;used.add(questionKey(q.node_id,q));picked.push(q);got++}
  for(const q of stale){if(got>=count)break;used.add(questionKey(q.node_id,q));picked.push(q);got++;reused++}
  return got;
 };
 if(alloc.length){
  let short=0;
  for(const a of alloc){const got=take(byDomain.get(a.id)||[],a.count);short+=a.count-got}
  if(short>0)for(const list of byDomain.values()){if(short<=0)break;short-=take(list,short)}
 }else{
  take([...byDomain.values()].flat(),total);
 }
 return {questions:picked.slice(0,total),requested:total,reused,
  exhausted:picked.length<total||reused>0,allocation:alloc};
}

/* Part exams sit at the end of each track/part: 15-20 questions drawn
   randomly, unseen first, from that part's whole pool. Cumulative gates
   grow with scope: everything up to that point, about 60% from the newest
   part and 40% from earlier parts. Failing routes to remediation; these
   exams never hard-lock progress and never count toward exam readiness. */
function shuffled(list){
 const out=list.slice();
 for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}
 return out;
}
function poolsByDomain(nodes,blueprint){
 const byDomain=new Map();
 for(const n of nodes){
  const d=domainOf(n,blueprint);if(!d)continue;
  if(!byDomain.has(d))byDomain.set(d,[]);
  for(const q of poolFor(n))byDomain.get(d).push(q);
 }
 return byDomain;
}
function drawScoped(byDomain,seen,plan){
 const picked=[],used=new Set();let reused=0;
 const take=(list,count)=>{
  let got=0;
  const fresh=shuffled(list.filter(q=>!used.has(questionKey(q.node_id,q))&&!(seen||{})[questionKey(q.node_id,q)]));
  const stale=shuffled(list.filter(q=>!used.has(questionKey(q.node_id,q))&&(seen||{})[questionKey(q.node_id,q)]))
   .sort((a,b)=>seen[questionKey(a.node_id,a)]-seen[questionKey(b.node_id,b)]);
  for(const q of fresh){if(got>=count)break;used.add(questionKey(q.node_id,q));picked.push(q);got++}
  for(const q of stale){if(got>=count)break;used.add(questionKey(q.node_id,q));picked.push(q);got++;reused++}
  return got;
 };
 let short=0;
 for(const step of plan){const got=take(byDomain.get(step.id)||[],step.count);short+=step.count-got}
 if(short>0)for(const step of plan){if(short<=0)break;short-=take(byDomain.get(step.id)||[],short)}
 return {questions:shuffled(picked),reused,exhausted:reused>0};
}
function partExamSize(poolCount){
 if(poolCount<=0)return 0;
 return Math.min(poolCount,Math.max(15,Math.min(20,poolCount)));
}
function buildPartExam(nodes,blueprint,seen,domainId){
 const byDomain=poolsByDomain(nodes,blueprint);
 const pool=byDomain.get(domainId)||[];
 const total=partExamSize(pool.length);
 const built=drawScoped(byDomain,seen,[{id:domainId,count:total}]);
 return {...built,requested:total,kind:"part",domain:domainId,passPct:80,
  minutes:Math.max(10,Math.round(total*2.4))};
}
function cumulativeExamSize(partCount,blueprint){
 const cap=(blueprint&&blueprint.total_questions)||37;
 return Math.min(cap,20+5*Math.max(0,partCount-1));
}
function buildCumulativeExam(nodes,blueprint,seen,domainIds){
 const ids=(domainIds||[]).filter(Boolean);
 if(!ids.length)return {questions:[],requested:0,reused:0,exhausted:false,kind:"cumulative",passPct:80,minutes:0};
 const byDomain=poolsByDomain(nodes,blueprint);
 const total=cumulativeExamSize(ids.length,blueprint);
 const current=ids[ids.length-1],earlier=ids.slice(0,-1);
 let plan;
 if(!earlier.length){plan=[{id:current,count:total}]}
 else{
  const currentCount=Math.round(total*0.6);
  const rest=total-currentCount;
  const weights=earlier.map(id=>{
   const d=((blueprint&&blueprint.domains)||[]).find(x=>x.id===id);
   return d?d.weight:1;
  });
  const weightSum=weights.reduce((a,b)=>a+b,0)||1;
  let assigned=earlier.map((id,i)=>Math.floor(rest*weights[i]/weightSum));
  let left=rest-assigned.reduce((a,b)=>a+b,0);
  for(let k=0;left>0;k=(k+1)%earlier.length){assigned[k]++;left--}
  plan=[{id:current,count:currentCount},...earlier.map((id,i)=>({id,count:assigned[i]}))];
 }
 const built=drawScoped(byDomain,seen,plan);
 return {...built,requested:total,kind:"cumulative",domains:ids,currentDomain:current,
  passPct:80,minutes:Math.max(15,Math.round(total*2.4)),plan};
}
function scoreMock(questions,answers,blueprint){
 const domains=new Map();
 let correct=0;
 questions.forEach((q,i)=>{
  const d=q.competency_id||"general";
  if(!domains.has(d))domains.set(d,{id:d,total:0,correct:0});
  const row=domains.get(d);row.total++;
  if(answers[i]===q.correct){correct++;row.correct++}
 });
 const titles=new Map(((blueprint&&blueprint.domains)||[]).map(d=>[d.id,d.title]));
 const breakdown=[...domains.values()].map(r=>({...r,title:titles.get(r.id)||r.id,
  pct:r.total?Math.round(100*r.correct/r.total):0})).sort((a,b)=>a.pct-b.pct);
 const pct=questions.length?Math.round(100*correct/questions.length):0;
 return {correct,total:questions.length,pct,breakdown,
  weak:breakdown.filter(r=>r.pct<80)};
}
/* Exam-ready = at least two full mocks at 80%+, the latest also 80%+. */
function readiness(mocks){
 const full=(mocks||[]).filter(m=>m&&m.total>=20&&(!m.kind||m.kind==="full"));
 const passes=full.filter(m=>m.pct>=80).length;
 const latest=full.length?full[full.length-1]:null;
 return {ready:passes>=2&&!!latest&&latest.pct>=80,passes,attempts:full.length,
  latestPct:latest?latest.pct:null,
  rule:"Exam-ready means at least two full mock exams at 80% or higher, with the most recent mock also at 80% or higher. Finishing the tree alone does not count as exam-ready."};
}
function nextReview(state,passed,now){
 const idx=state&&Number.isInteger(state.interval)?state.interval:0;
 const lapses=(state&&state.lapses)||0;
 if(!passed)return {interval:0,lapses:lapses+1,due:now+REVIEW_INTERVALS_DAYS[0]*86400000};
 const next=Math.min(idx+1,REVIEW_INTERVALS_DAYS.length-1);
 return {interval:next,lapses,due:now+REVIEW_INTERVALS_DAYS[next]*86400000};
}
function initialReview(now){return {interval:0,lapses:0,due:now+REVIEW_INTERVALS_DAYS[0]*86400000}}
return {REVIEW_INTERVALS_DAYS,norm,keyTerms,gradeRecall,questionKey,poolFor,pickQuestion,
 learnCheck,dynamicRecall,blueprintAllocation,domainOf,buildMock,buildPartExam,buildCumulativeExam,
 partExamSize,cumulativeExamSize,scoreMock,readiness,nextReview,initialReview};
});
