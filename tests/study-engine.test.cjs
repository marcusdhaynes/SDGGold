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

test('part exam draws 15-20 unseen questions from one part only', () => {
  const bp = { total_questions: 37, minutes: 90, domains: [
    { id: 'a', title: 'A', weight: 50 }, { id: 'b', title: 'B', weight: 50 }] };
  const nodes = [];
  for (const d of ['a', 'b']) for (let i = 0; i < 8; i++) nodes.push({
    id: d + i, title: d + i, competency_id: d,
    practice: { question: d + i + ' practice?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    test: { question: d + i + ' test?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    review: { question: d + i + ' review?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    question_pool: [0, 1, 2].map(k => ({ question: d + i + ' pool ' + k + '?', choices: ['x', 'y'], correct: 0, explanation: 'e' })),
  });
  const part = E.buildPartExam(nodes, bp, {}, 'a');
  assert.ok(part.questions.length >= 15 && part.questions.length <= 20);
  assert.ok(part.questions.every(q => q.competency_id === 'a'));
  assert.equal(part.passPct, 80);
  assert.equal(part.reused, 0);
});

test('cumulative exam grows with scope and weights newest part about 60%', () => {
  const bp = { total_questions: 37, minutes: 90, domains: [
    { id: 'a', title: 'A', weight: 40 }, { id: 'b', title: 'B', weight: 30 }, { id: 'c', title: 'C', weight: 30 }] };
  const nodes = [];
  for (const d of ['a', 'b', 'c']) for (let i = 0; i < 10; i++) nodes.push({
    id: d + i, title: d + i, competency_id: d,
    practice: { question: d + i + ' practice?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    test: { question: d + i + ' test?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    review: { question: d + i + ' review?', choices: ['x', 'y'], correct: 0, explanation: 'e' },
    question_pool: [0, 1, 2].map(k => ({ question: d + i + ' pool ' + k + '?', choices: ['x', 'y'], correct: 0, explanation: 'e' })),
  });
  const two = E.buildCumulativeExam(nodes, bp, {}, ['a', 'b']);
  const three = E.buildCumulativeExam(nodes, bp, {}, ['a', 'b', 'c']);
  assert.equal(two.questions.length, 25);
  assert.equal(three.questions.length, 30);
  const currentShare = three.questions.filter(q => q.competency_id === 'c').length / three.questions.length;
  assert.ok(currentShare > 0.5 && currentShare < 0.7, 'newest part about 60%');
  assert.ok(three.questions.some(q => q.competency_id === 'a'));
  assert.ok(three.questions.some(q => q.competency_id === 'b'));
});

test('part and cumulative exams never count toward exam readiness', () => {
  const mocks = [
    { kind: 'part', total: 20, pct: 100 },
    { kind: 'cumulative', total: 30, pct: 100 },
  ];
  assert.equal(E.readiness(mocks).ready, false);
  assert.equal(E.readiness(mocks).attempts, 0);
});

test("foundation nodes outside the blueprint never enter exams", () => {
  const bp = { total_questions: 10, minutes: 30, domains: [{ id: "a", title: "A", weight: 100 }] };
  const mk = (id, comp) => ({ id, title: id, competency_id: comp, track_ids: [comp || "foundations"],
    practice: { question: id + "?", choices: ["x", "y", "z"], correct: 0, explanation: "x", competency_id: comp },
    test: { question: id + "2?", choices: ["x", "y", "z"], correct: 0, explanation: "x", competency_id: comp },
    review: { question: id + "3?", choices: ["x", "y", "z"], correct: 0, explanation: "x", competency_id: comp },
    question_pool: [] });
  const nodes = [mk("f1", null), ...Array.from({ length: 6 }, (_, i) => mk("a" + i, "a"))];
  const mock = E.buildMock(nodes, bp, {});
  assert.ok(mock.questions.every(q => q.competency_id === "a"));
});

test("learn check distractors never come from far-advanced nodes", () => {
  const mk=(id,tier,track)=>({id,title:id,tier,track_ids:[track],reinforce:{answer:id+" summary"}});
  const node=mk("f-person",0,"foundations");
  const all=[node,mk("f-behavior",1,"foundations"),mk("f-why",2,"foundations"),mk("bars",9,"performance"),mk("mbo",8,"performance")];
  const chk=E.learnCheck(node,all);
  assert.ok(chk.choices.every(c=>!c.startsWith("bars")&&!c.startsWith("mbo")));
});

test("dynamic recall rotates types, needs no typed text, reshuffles", () => {
  const mk=(id,tier)=>({id,title:id,tier,track_ids:["t"],example:id+" everyday example here",
    reinforce:{answer:id+" summary describes the concept clearly"}});
  const node=mk("a",1),all=[node,mk("b",0),mk("c",2),mk("d",3),mk("e",1)];
  const seen=new Set(),sigs=new Set();
  for(let seed=0;seed<90;seed++){const q=E.dynamicRecall(node,all,seed);
    assert.ok(q,"seed "+seed);seen.add(q.type);sigs.add(q.signature);
    if(q.choices)assert.ok(q.correct>=0&&q.correct<q.choices.length)}
  for(const t of ["multiple-choice","matching","true-false","reverse","not","odd-one-out","fill-blank","example"])
    assert.ok(seen.has(t),"missing type "+t);
  assert.ok(sigs.size>40,"signatures vary: "+sigs.size);
  const mc=E.dynamicRecall(node,all,0);
  assert.equal(mc.choices[mc.correct],node.reinforce.answer);
});
