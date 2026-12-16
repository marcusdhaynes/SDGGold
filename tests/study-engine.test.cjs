const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../study-engine.js");
const q=(question,correct=0)=>({question,choices:["right","wrong","other"],correct,explanation:"because"});
const node=(id,extra={})=>({id,title:id,subject:"Teams",competency_id:"teams",track_ids:["teams"],
 prerequisites:[],learn:"x".repeat(50),example:"e",reinforce:{question:"Explain "+id,answer:id+" means coordinated shared effort toward goals"},
 practice:q(id+" practice?"),test:q(id+" test?"),review:q(id+" review?"),
 question_pool:[q(id+" pool one?"),q(id+" pool two?"),q(id+" pool three?")],...extra});

test("pool combines phases and question_pool without duplicates",()=>{
 assert.equal(E.poolFor(node("a")).length,6);
});
test("pickQuestion prefers unseen and never repeats the excluded question",()=>{
 const n=node("a"),seen={};
 const first=E.pickQuestion(n,seen,[],"practice");
 assert.equal(first.unseen,true);
 seen[E.questionKey("a",first.question)]=1;
 const retry=E.pickQuestion(n,seen,[E.questionKey("a",first.question)],"practice");
 assert.notEqual(retry.question.question,first.question.question);
 assert.equal(retry.unseen,true);
});
test("pickQuestion reports exhaustion honestly",()=>{
 const n=node("a"),seen={};
 for(const item of E.poolFor(n))seen[E.questionKey("a",item)]=1;
 const pick=E.pickQuestion(n,seen,[],"practice");
 assert.equal(pick.exhausted,true);assert.equal(pick.unseen,false);
});
test("typed recall grading requires real key terms",()=>{
 const expected="Storming is the conflict stage where members compete over roles";
 assert.equal(E.gradeRecall("members compete in conflict over roles",expected).pass,true);
 assert.equal(E.gradeRecall("it is a stage",expected).pass,false);
 assert.equal(E.gradeRecall("",expected).pass,false);
});
test("learn check uses the concept's own summary as the correct choice",()=>{
 const nodes=[node("a"),node("b"),node("c"),node("d")];
 const check=E.learnCheck(nodes[0],nodes);
 assert.equal(check.choices[check.correct],nodes[0].reinforce.answer);
 assert.equal(check.choices.length,3);
});
test("blueprint allocation sums to the exam total and respects weights",()=>{
 const bp={total_questions:37,minutes:90,domains:[
  {id:"behavior",title:"Behavioral Influences",weight:17},
  {id:"group",title:"Group Development",weight:19},
  {id:"teams",title:"Teams and Team Building",weight:26},
  {id:"culture",title:"Organizational Culture",weight:14},
  {id:"leadership",title:"Leadership",weight:14},
  {id:"performance",title:"Performance Evaluation",weight:10}]};
 const alloc=E.blueprintAllocation(bp,37);
 assert.equal(alloc.reduce((a,d)=>a+d.count,0),37);
 assert.equal(alloc.find(d=>d.id==="teams").count,10);
 assert.equal(alloc.find(d=>d.id==="performance").count,4);
});
test("mock draws unseen questions and scores per competency",()=>{
 const nodes=Array.from({length:8},(_,i)=>node("n"+i));
 const bp={total_questions:6,minutes:15,domains:[{id:"teams",title:"Teams",weight:100}]};
 const mock=E.buildMock(nodes,bp,{});
 assert.equal(mock.questions.length,6);assert.equal(mock.reused,0);
 const answers=mock.questions.map((item,i)=>i<3?item.correct:1);
 const score=E.scoreMock(mock.questions,answers,bp);
 assert.equal(score.correct,3);assert.equal(score.pct,50);
 assert.equal(score.breakdown[0].title,"Teams");
});
test("readiness requires two 80% mocks with the latest passing",()=>{
 assert.equal(E.readiness([{total:37,pct:90}]).ready,false);
 assert.equal(E.readiness([{total:37,pct:90},{total:37,pct:70}]).ready,false);
 assert.equal(E.readiness([{total:37,pct:90},{total:37,pct:85}]).ready,true);
});
test("review intervals expand on pass and reset with a lapse on fail",()=>{
 const now=1000000,first=E.initialReview(now);
 assert.equal(first.due,now+86400000);
 const passed=E.nextReview(first,true,now);
 assert.equal(passed.interval,1);assert.equal(passed.due,now+3*86400000);
 const failed=E.nextReview(passed,false,now);
 assert.equal(failed.interval,0);assert.equal(failed.lapses,1);
});
