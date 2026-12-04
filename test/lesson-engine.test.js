"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const engine = require("../lesson-engine");
const fixtures = require("./fixtures/lesson-opportunities.json");
const { ACTIVITY, validatedAttempt } = require("../server/pilot-evidence");
const { curriculumMap } = require("../server/curriculum-map");
const { VERSIONS, CATALOG, deriveOpportunities, bkt, replay, selectPractice, eligibleStrategies } = engine;
const { paintAttempt } = fixtures;
const observation = (settings = {}) => ({ id: "a:target-S", attemptId: "a", childId: "child",
  activity: "sound-letter", stage: "2", format: "tap-3", target: "S", role: "ordinary",
  deviceSequence: 1, occurredAt: Date.parse("2026-11-16T10:02:00Z"), playDate: "2026-11-16", versions: VERSIONS,
  example: "sock", choices: ["sock", "moon", "boat"], outcome: "success", ...settings });

test("all shipped curriculum identities have a versioned lesson contract, and drawing is open-ended", () => {
  assert.deepEqual(Object.keys(ACTIVITY).sort(), Object.keys(CATALOG).sort());
  assert.equal(Object.keys(CATALOG).length, 10);
  for (const area of curriculumMap(paintAttempt.childId, [], []).areas) {
    for (const node of area.activities.filter(n => n.status !== "planned")) assert.ok(CATALOG[node.id], node.id);
  }
  for (const entry of Object.values(CATALOG).filter(row => row.scored)) {
    for (const field of ["unit", "cueScope", "freshCheck", "completion"]) assert.ok(entry[field]);
    for (const field of ["strategies", "formats", "boundaries", "stages"]) assert.ok(entry[field].length);
  }
  assert.deepEqual(deriveOpportunities({...paintAttempt,activity:"crayon"}), []);
  assert.deepEqual(eligibleStrategies({activity:"crayon",boundary:"board-end"}), []);
  assert.equal(engine.predict(null, { activity: "crayon", stage: "drawing", format: "tap-2" }), null);
});

test("versioned starting parameters pass discrimination and denominator checks, and reproduce the PRD numbers", () => {
  const params = engine.PARAMETER_PACK["tap-3"];
  const correct = bkt(0.40, params, "success"), wrong = bkt(0.40, params, "error");
  assert.equal(correct.prediction.toFixed(3), "0.560");
  assert.equal(correct.next.toFixed(3), "0.671");
  assert.equal(wrong.next.toFixed(3), "0.164");
  for (const excluded of ["canceled","assisted","uncertain"]) assert.equal(bkt(0.4, params, excluded).next, 0.4);
  for (const overrides of [{guess:0},{slip:0},{guess:0.95},{learn:1.1},{prior:NaN}])
    assert.throws(() => engine.validatePack({...engine.PARAMETER_PACK, "tap-3": {...params, ...overrides}}));
});

test("tablet and server use the same golden attempts, preserve first error and scope a cue to its region", () => {
  const context = vm.createContext({ Paint:require("../paint"), SoundHuntContent:require("../sound-hunt-content"), PaintProgress:require("../paint-progress") });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../lesson-engine.js"), "utf8"),context);
  const accepted = validatedAttempt(paintAttempt, paintAttempt.endedAt);
  assert.ok(accepted);
  const local = deriveOpportunities(paintAttempt);
  assert.deepEqual(local.map(f => [f.outcome,!!f.corrected]), [["error",true],["assisted",false],["success",false]]);
  assert.deepEqual(local,deriveOpportunities(accepted));
  assert.deepEqual(JSON.parse(JSON.stringify(context.SnapdlyLessons.replay(context.SnapdlyLessons.deriveOpportunities(paintAttempt)))),replay(local));
  const neutral = deriveOpportunities(fixtures.uncertain);
  assert.deepEqual(neutral.map(f => f.outcome), ["uncertain"]);
  assert.equal(Object.keys(replay(neutral).skills).length,0);
  assert.deepEqual(deriveOpportunities(fixtures.canceled),[]);
});

test("offline replay is deterministic by occurrence, sequence and ID, and a compact checkpoint is immutable", () => {
  const one=observation({outcome:"error"}), two=observation({id:"b:target-S",attemptId:"b",deviceSequence:2});
  const three=observation({id:"c:target-S",attemptId:"c",occurredAt:one.occurredAt+86400000,playDate:"2026-11-17"});
  const result=replay([three,one,two,one,three]);
  assert.deepEqual(replay([one,three,two]),result);
  const first=replay([one,two]), copy=structuredClone(first);
  assert.deepEqual(replay([three],first),result);
  assert.deepEqual(first,copy);
  const skill=Object.values(result.skills)[0];
  assert.deepEqual([skill.count,skill.successes,skill.errors,skill.dates.length,skill.reviewDue],[3,2,1,2,"2026-11-20"]);
  assert.deepEqual(replay([observation({childId:"other"})],first),first);
  assert.deepEqual(replay([observation({versions:{...VERSIONS,parameters:0}})],first),first);
  assert.equal(engine.predict(first,three),skill.lastPrediction);
});

test("selection honors the child, required target, cold start, coverage, later review, and repeatable ties", () => {
  const data=observation({outcome:"error"});
  const snapshot=replay([data]);
  const opts={...data,entitled:true,consent:true,seed:42,snapshot,candidates:["S","M"],draw:5};
  assert.deepEqual(selectPractice({...opts,chosenTarget:"M"}),{target:"M",reason:"child-choice"});
  assert.deepEqual(selectPractice({...opts,requiredTarget:"S"}),{target:"S",reason:"required"});
  assert.deepEqual(selectPractice({...opts,entitled:false}),{target:null,reason:"authored"});
  assert.equal(selectPractice({...opts,draw:2}).reason,"cold-start");
  assert.equal(selectPractice({...opts,draw:4}).target,"M");
  assert.equal(selectPractice({...opts,playDate:"2026-11-17"}).reason,"later-review");
  assert.equal(selectPractice(opts).reason,"focus");
  const discovery={...opts,candidates:["L","M","T"]};
  assert.deepEqual(selectPractice(discovery),selectPractice({...discovery,candidates:["M","T","L"]}));
});

test("the same letter errors supply different eligible strategies from related history", () => {
  const first=observation({outcome:"error",contrast:"M"});
  const second=observation({...first,id:"b:target-S",attemptId:"b",example:"mat",choices:["mat","soap","bed"],occurredAt:first.occurredAt+3000});
  const picture = observation({target:"sound-73",activity:"sound-picture"});
  const before = {...picture,id:"y:target-s",attemptId:"y",occurredAt:picture.occurredAt-86400000,playDate:"2026-11-15"};
  const opts={activity:"sound-letter",target:"S",stage:"2",format:"tap-3",boundary:"board-end"};
  const bridge=eligibleStrategies({...opts,history:[picture,before,first,{...second,contrast:"B"}]});
  assert.deepEqual(bridge.map(o=>o.id),["picture-letter-bridge","model-example"]);
  const contrast=eligibleStrategies({...opts,history:[first,second]});
  assert.deepEqual(contrast.map(o=>o.id),["compare-sounds","model-example"]);
  assert.deepEqual(eligibleStrategies({...opts,boundary:"mid-drag",history:[first,second]}),[]);
  assert.deepEqual(eligibleStrategies({...opts,history:[first,{...second,childId:"sibling"}]}),[]);
  assert.deepEqual(eligibleStrategies({...opts,history:[first,second],priorExposures:[{activity:"sound-letter",target:"S",
    strategyId:"compare-sounds",outcome:"error",occurredAt:second.occurredAt}]}).map(o=>o.id),["model-example"]);
});

function attempt(activity,evidence,events,overrides={}) {
  return {...paintAttempt, activity, contentVersion:activity === "sand-letters" || activity === "paint" ? 1 : 2, contentId:activity, evidence, events:events.map((event,n)=>({...event,id:"event-"+n})), ...overrides};
}
test("Sound Hunt scores committed placements against the intended target and excludes a hint only for the revealed picture", () => {
  const events=[{action:"hint",itemId:"sun",outcome:"shown"},{action:"answer",itemId:"sun",targetId:"S",outcome:"correct"},
    {action:"answer",itemId:"sock",outcome:"canceled"},{action:"answer",itemId:"sock",targetId:"M",outcome:"wrong-target"},
    {action:"answer",itemId:"sock",targetId:"S",outcome:"correct"},{action:"answer",itemId:"moon",targetId:"M",outcome:"correct"}];
  const facts=deriveOpportunities(attempt("sound-letter",{round:5,boardType:"ordinary",targets:["S","M"],choices:[
    {id:"sun",target:0},{id:"sock",target:0},{id:"moon",target:1}]},events));
  assert.deepEqual(facts.map(f=>[f.target,f.outcome]),[["S","assisted"],["S","error"],["M","success"]]);
  assert.equal(facts[1].corrected,true);
  const x=deriveOpportunities(attempt("sound-letter",{round:1,boardType:"ordinary",targets:["X"],choices:[
    {id:"x-ray",target:0},{id:"sock",target:-1}]},[{action:"answer",itemId:"x-ray",targetId:"X",outcome:"correct"}]));
  assert.equal(Object.values(replay(x).skills)[0].target,"X-letter-name");
});

test("Picnic keeps layout apart from recognizing a completed seat, and an overlap near miss is neutral", () => {
  const board={round:2,boardType:"ordinary",guidance:"none",requiredZones:["seat-1:fork"],seats:[
    {id:"seat-0",character:"host",startsComplete:true},{id:"seat-1",character:"crab",startsComplete:false}]};
  const place=(itemId,seatId,outcome)=>({action:"placement",slotId:seatId+"-fork",seatId,itemId,outcome});
  const set=deriveOpportunities(attempt("picnic-set",board,[place("fork","seat-1","insufficient-overlap"),
    place("napkin","seat-1","wrong-item"),place("fork","seat-1","accepted")]));
  assert.deepEqual(set.map(f=>[f.target,f.contrast,f.outcome,f.corrected]),[["fork","napkin","error",true]]);
  const serve=deriveOpportunities(attempt("picnic-serve",board,[place("fork","seat-0","reference"),place("fork","seat-1","accepted")]));
  assert.deepEqual(serve.map(f=>[f.target,f.contrast,f.outcome]),[["incomplete-seat","complete-seat","error"]]);
});

test("Tidy, Puzzle, and Crab Path exclude ambiguous moves and retain qualifying independent results", () => {
  const tidy=deriveOpportunities(attempt("tidy",{round:2,role:"regular",attributes:["color"],trayOrder:["a","b"]},[
    {action:"hint",itemId:"a",shown:true},{action:"placement",itemId:"a",outcome:"matched"},
    {action:"canceled",itemId:"b"},{action:"placement",itemId:"b",outcome:"mismatch"},{action:"placement",itemId:"b",outcome:"matched"}]));
  assert.deepEqual(tidy.map(f=>[f.outcome,f.format]),[["assisted","switch-rule"],["error","sort-rule"]]);
  const puzzle=deriveOpportunities(attempt("puzzle",{pieces:9},[{action:"tidy"},{action:"preview"},
    {action:"join",dropId:"drop",itemId:"0",targetId:"1",outcome:"joined"},
    {action:"join",dropId:"drop",itemId:"1",targetId:"4",outcome:"joined"}]));
  assert.deepEqual(puzzle.map(f=>[f.outcome,f.preview]),[["success",true]]);
  assert.deepEqual(deriveOpportunities(attempt("puzzle",{pieces:25},[{action:"tidy"}])),[]);
  const path={round:4,layout:2,role:"detour",support:"independent",revisits:3,hints:0,goalCell:22,finalCell:22,routeBlocks:[7]};
  assert.deepEqual(deriveOpportunities(attempt("path",path,[],{outcome:"completed"})).map(f=>[f.target,f.outcome]),[["detour","success"]]);
  assert.deepEqual(deriveOpportunities(attempt("path",path,[],{outcome:"left"})),[]);
});

test("a first wrong Sound Hunt tap stays an error after the matching picture is found", () => {
  const events=[{action:"answer",itemId:"moon",targetId:"S",outcome:"wrong-tap"},{action:"answer",itemId:"sock",targetId:"S",outcome:"correct"}];
  const facts=deriveOpportunities(attempt("sound-letter",{round:1,targets:["S"],choices:[{id:"moon",target:-1},{id:"sock",target:0}]},events));
  assert.deepEqual(facts.map(f=>[f.outcome,f.corrected]),[["error",true]]);
});

test("placing a required fork on the occupied napkin and then correcting it contributes one vote", () => {
  const evidence={round:5,guidance:"prefilled",requiredZones:["seat-0:fork"],seats:[{id:"seat-0",character:"host"}]};
  const wrong={action:"placement",slotId:"seat-0-napkin",seatId:"seat-0",itemId:"fork",outcome:"occupied"};
  const right={...wrong,slotId:"seat-0-fork",outcome:"accepted"};
  const facts=deriveOpportunities(attempt("picnic-set",evidence,[wrong,wrong,right]));
  assert.deepEqual(facts.map(f=>[f.target,f.contrast,f.corrected,f.outcome]),[["fork","napkin",true,"error"]]);
});

test("a handwriting decision requires the recent consecutive ordinary window in the same visit", () => {
  const f=observation({activity:"sand-letters",target:"R",format:"submit-letter",stage:"trace",role:"regular",
    boardOutcome:"completed",visitId:"visit-1",outcome:"error",contrast:"missing_diagonal"});
  const g={...f,id:"other",attemptId:"other",occurredAt:f.occurredAt+1};
  const opts={...f,boundary:"letter-boundary"};
  assert.deepEqual(eligibleStrategies({...opts,history:[f,g]}).map(o=>o.id),["focus-stroke"]);
  assert.deepEqual(eligibleStrategies({...opts,history:[f,{...g,visitId:"visit-2"}]}),[]);
  assert.deepEqual(eligibleStrategies({...opts,history:[{...f,outcome:"success"},{...g,outcome:"success"}]}).map(o=>o.id),["fade-copy"]);
});

test("board-specific guessing uses correct choices over legal options and excludes unsupported content packs", () => {
  const board=attempt("sound-letter",{round:3,targets:["S"],choices:
    [{id:"sun",target:0},{id:"soap",target:0},{id:"sock",target:0},{id:"moon",target:-1}]},
    [{action:"answer",itemId:"sun",targetId:"S",outcome:"correct"}]);
  const [f]=deriveOpportunities(board);
  assert.equal(engine.predict(null,f).toFixed(3),"0.810");
  assert.deepEqual(deriveOpportunities({...board,contentVersion:99}),[]);
  assert.deepEqual(deriveOpportunities({...board,contentVersion:1}),[]);
  const options={activity:"sound-letter",stage:"3",format:"multi-tap",entitled:true,consent:true,candidates:["not-a-capital"],snapshot:replay([])};
  assert.deepEqual(selectPractice(options),{target:null,reason:"authored"});
});

test("Sound readiness requires diverse clean boards within one visit and defers to an earned advance", () => {
  function board(n,target,word,override={}) {
    return attempt("sound-letter",{round:2,targets:[target],choices:[{id:word,target:0},{id:"ant",target:-1},{id:"egg",target:-1}],
      visitId:"visit",boardType:"ordinary",boardInVisit:n,clean:true,mistakes:0,hints:0,...override},
      [{action:"answer",itemId:word,targetId:target,outcome:"correct",response:1}],{id:"board-"+n,runId:"run",outcome:"completed",startedAt:paintAttempt.startedAt+n});
  }
  const options={activity:"sound-letter",target:"S",stage:"2",format:"tap-3",boundary:"board-end"};
  const prior=deriveOpportunities(board(1,"M","moon"));
  const check=(next)=>eligibleStrategies({...options,history:prior.concat(deriveOpportunities(next))}).map(o=>o.id);
  assert.deepEqual(check(board(2,"S","sun")),["readiness-check"]);
  for(const changed of [{visitId:"new"},{roundCleared:true},{hints:1},{clean:false},{boardInVisit:3}]) assert.deepEqual(check(board(2,"S","sun",changed)),[]);
});

test("Tidy preserves its mandatory practice decision after the rest of both failed boards are corrected", () => {
  const base=observation({activity:"tidy",stage:"2",format:"sort-rule",target:"color",boardOutcome:"completed",runId:"circuit",role:"regular"});
  const history=[];
  for (const [n,id] of ["first","second"].entries()) for (let i=0;i<6;i++) history.push({...base,id:id+i,attemptId:id,
    occurredAt:base.occurredAt+n*100+i,role:n?"retry":"regular",outcome:i===0?"error":"success",
    previousAttemptId:n?"first":null,transition:n?"practice":"retry"});
  const opts={...base,boundary:"mandatory-practice"};
  assert.deepEqual(eligibleStrategies({...opts,history}).map(o=>o.id),["contrast-objects","show-rule-change"]);
  assert.deepEqual(eligibleStrategies({...opts,history:history.filter(f=>f.attemptId==="second")}),[]);
});

test("Puzzle compares the first-pair support on two completed puzzles even when each has a subsequent independent join", () => {
  const f=observation({activity:"puzzle",target:"join",stage:"9",format:"join-pair",role:"regular",boardOutcome:"completed"});
  const history=["first","second"].flatMap((attemptId,i)=>["assisted","success"].map((outcome,j)=>({
    ...f,attemptId,id:attemptId+j,occurredAt:f.occurredAt+i*100+j,outcome,pairHelpBeforeJoin:true})));
  const options={...f,boundary:"gallery"};
  assert.deepEqual(eligibleStrategies({...options,history}).map(o=>o.id),["picture-detail","matching-edge"]);
  assert.deepEqual(eligibleStrategies({...options,history:[...history,{...f,id:"third:a",attemptId:"third",occurredAt:f.occurredAt+300}]}),[]);
});
