"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");
const engine = require("../lesson-engine");
const { validatedAttempt, runId } = require("../server/pilot-evidence");
const hunt = require("../sound-hunt");
const picnic = require("../picnic");
const tidy = require("../tidy-pilot");
const crab = require("../crab-pilot");
const paint = require("../paint");
const paintProgress = require("../paint-progress");
const sound = require("../sound-hunt-content");
const letters = require("../sand-letters-content");
const context = vm.createContext({ Paint:paint, SoundHuntContent:sound, PaintProgress:paintProgress });
vm.runInContext(readFileSync(require.resolve("../lesson-engine"),"utf8"),context);
const child = randomUUID(), visit = randomUUID(), start = Date.now()-2000;
const fixed = () => 0.25;
function compare(activity, contentId, evidence, events, outcome="left") {
  const id = randomUUID();
  const attempt = { id, childId:child, runId:activity.startsWith("sound-") || activity.startsWith("picnic-") ?
    runId(child,activity,1) : id, activity, contentId, contentVersion:["paint","sand-letters"].includes(activity)?1:2,
    startedAt:start,endedAt:start+1000,versions:engine.VERSIONS,deviceSequence:1,outcome,evidence,
    events:events.map((e,i)=>({...e,id:randomUUID(),occurredAt:start+10+i})) };
  const saved=validatedAttempt(attempt,Date.now());
  assert.ok(saved, activity+" "+contentId);
  const local=context.SnapdlyLessons.deriveOpportunities(attempt);
  const accepted=engine.deriveOpportunities(saved);
  assert.deepEqual(JSON.parse(JSON.stringify(local)),JSON.parse(JSON.stringify(accepted)));
  assert.deepEqual(JSON.parse(JSON.stringify(context.SnapdlyLessons.replay(local))),engine.replay(accepted));
  assert.equal(engine.boundaryState(attempt).layout,engine.boundaryState(saved).layout);
  return accepted;
}
const run = {runNumber:1,visitId:visit,boardInVisit:1,boardType:"ordinary"};
for (const activity of [hunt.PICTURE,hunt.LETTER]) {
  test(activity+" BKT agrees through all six levels and shuffled formats",()=>{
    for(let level=1;level<=6;level++) {
      const board=hunt.createBoard(activity,level,{...sound.available(true),random:fixed});
      const pick=board.choices.find(c=>c.target>=0);
      const event=hunt.answer(board,pick.word.id,pick.target);
      assert.ok(compare(activity,"level-"+level,{...run,round:level,...hunt.evidence(board)},[event]).length);
    }
  });
}
for (const activity of [picnic.SET,picnic.SERVE]) {
  test(activity+" BKT agrees in every round",()=>{
    for(let round=1;round<=picnic.LAST[activity];round++) {
      const board=picnic.createBoard(activity,round,{random:fixed});
      const slot=picnic.zones(board).find(s=>s.required);
      const evidence={...run,round,...picnic.boardEvidence(board)};
      const event={action:"placement",seatId:slot.seatId,itemId:slot.item,slotId:slot.id.replace(":","-"),outcome:"accepted",response:1};
      assert.ok(compare(activity,"round-"+round,evidence,[event]).length);
    }
  });
}
test("Tidy BKT agrees for single and combined rules",()=>{
  const base=tidy.createSession({childId:child,random:fixed});
  for (const [n,attributes] of [["kind"],["color"],["size"],base.pair].entries()) {
    const board={...base,roundIndex:n,attributes,pools:tidy.makePools(attributes)};
    const item=board.items[0], pool=board.pools.find(p=>tidy.accepts(item,p.id,board));
    const event={action:"placement",itemId:item.id,targetId:pool.id,outcome:"matched"};
    assert.ok(compare("tidy","tidy-"+(n+1),tidy.evidence(board),[event]).length);
  }
});
test("Paint BKT agrees at every label stage",()=>{
  for (const counts of [{},{one:3},{one:3,two:2}]) {
    const data=paintProgress.deal(child,counts,fixed), r=paint.layout(0)[0];
    assert.equal(compare("paint","sun",data,[{action:"response",regionId:r.id,potId:r.color}])[0].outcome,"success");
  }
});
test("Puzzle BKT agrees for each size with an uncued join followed by help on a different pair",()=>{
  for(const pieces of [9,16,25]) {
    const events=[{action:"join",dropId:randomUUID(),itemId:"0",targetId:"1",outcome:"joined"},
      {action:"hint",itemId:"1",targetId:"2"}, {action:"join",dropId:randomUUID(),itemId:"1",targetId:"2",outcome:"joined"}];
    assert.deepEqual(compare("puzzle","03-crab",{pieces},events).map(f=>f.outcome),["success","assisted"]);
  }
});
test("Crab Path BKT agrees across all nine completed routes",()=>{
  for(let round=0;round<9;round++) {
    let board=crab.createSessionAt(round,{random:fixed});
    for(const cell of crab.route(board.opening.start,board.opening.goal,board.mask).slice(1)) {
      const {x,y}=crab.point(cell);
      board=crab.step(board,x,y).session;
    }
    assert.equal(compare("path","path-"+board.opening.start+"-"+board.opening.goal,crab.evidence(board),[],"completed")[0].outcome,"success");
  }
});
test("Sand BKT agrees for all capitals, observation stages and model-free recall",()=>{
  for(const letter of letters.order) for(const stage of engine.CATALOG["sand-letters"].stages) {
    const scored=!["watch","warm-up"].includes(stage);
    const evidence={letter,stage,role:stage==="later-recall"?"later":"regular",visitId:visit,...letters.versions};
    const events=scored?[{action:"submit",revision:1,outcome:"match",confidence:"high",feature:null,inputMode:"finger"}]:[];
    assert.equal(compare("sand-letters",letter,evidence,events,"completed").length,Number(scored));
  }
});
