"use strict";

const lessons = require("../../lesson-engine");
const { buildPacket, boardRecord } = require("../../server/lesson-packet");
const { paintAttempt } = require("./lesson-opportunities.json");
const paint = require("../../paint");
const sound = require("../../sound-hunt-content");
const tidy = require("../../tidy-pilot");

const regionIds = paint.layout(0).filter(r => r.color === 5).map(r => r.id);
const examples = {
  "sound-picture": ["2","tap-3","sound-73","board-end","compare-sounds","sound-6d"],
  "sound-letter": ["2","tap-3","S","board-end","compare-sounds","M"],
  "picnic-set": ["2","place-item","fork","board-end","contrast-items","napkin"],
  "picnic-serve": ["2","select-seat","incomplete-seat","board-end","scan-seats","complete-seat"],
  tidy: ["2","sort-rule","color","mandatory-practice","contrast-objects","wrong-pool"],
  paint: ["one","match-mark","5","hint-request","compare-marks","2"],
  puzzle: ["9","join-pair","join","board-end","matching-edge"],
  path: ["2","changed-route","detour","board-end","first-legal-turn"],
  "sand-letters": ["trace","submit-letter","R","letter-boundary","focus-stroke","missing_diagonal"]
};

function sample(activity, n) {
  const [stage, format, target, boundary, strategy, contrast] = examples[activity];
  const scope = { activity, stage, format, target, boundary };
  const f = { ...scope, attemptId:"board-" + n, id:"fact-" + n, slot:"response", outcome:"error", contrast,
    childId:"synthetic", role:"ordinary", versions:lessons.VERSIONS, runId:"run", visitId:"visit",
    boardOutcome:"completed", deviceSequence:n, occurredAt:1000*n, playDate:"2026-12-01" };
  let board;
  if (activity.startsWith("sound-")) {
    const choices = n % 2 ? ["moon","sock","pie"] : ["milk","bed","sun"];
    const prompt = activity === "sound-letter" ? "S" : "seal";
    Object.assign(f,{choices,example:choices[0],slot:"target-"+target,prompt,position:0,choiceCount:3,matchCount:1,
      targetPositions:n%2?"1":"2",board:{ordinal:n,clean:false}});
    board = { prompts:[prompt], choices:choices.map((id,i)=>({id,position:i,match:i===Number(f.targetPositions)?0:-1,
      sound:sound.words.find(w=>w.id===id)?.phoneme})), audio:[] };
  } else if (activity.startsWith("picnic-")) {
    const set = activity === "picnic-set";
    Object.assign(f,{slot:set?"seat-0-fork":"seat-choice", example:set?"fork":"host",board:{ordinal:n,clean:false},builtInSupport:set?"dimmed":"none"});
    board={seats:[["seat-0","host",!set],["seat-1","crab",false]],open:[set?"seat-0:fork":"seat-1:cup"],
      basket:["plate","cup","fork","napkin"],guidance:f.builtInSupport};
  } else if (activity === "paint") {
    const region = regionIds[(n-1)%regionIds.length];
    Object.assign(f,{attemptId:"picture-"+Math.ceil(n/2),slot:"region-"+region,skillTarget:"numbers",example:"sun-"+region,choices:paintAttempt.evidence.labels.map(l=>l.id)});
    board=boardRecord(paintAttempt).board;
  } else if (activity === "tidy") {
    const item = tidy.collections[0][0];
    Object.assign(f,{role:n%2?"regular":"retry",previousAttemptId:"board-"+(n-1),transition:n%2?"retry":"practice",slot:item.id,example:item.id});
    board={rule:["color"],objects:[{id:item.id,kind:item.kind,size:item.size,color:item.color}],pools:["blue","orange"]};
  } else if (activity === "puzzle") {
    Object.assign(f,{role:"regular",outcome:"assisted",slot:"guided-pair",example:"03-crab-0-1"});
    board={picture:"03-crab",pieces:9,preview:false};
  } else if (activity === "path") {
    Object.assign(f,{role:"detour",layout:1,example:"path-0-23-layout-1",outcome:"assisted",slot:"route"});
    board={layout:1,start:0,goal:23,detour:[3],obstacles:[[3,"rock"]]};
  } else {
    Object.assign(f,{role:"regular",scorerVersion:1,slot:"submission",example:"R"});
    board={letter:"R",stage,role:"regular",scorer:1};
  }
  return { f, scope, strategy, board };
}

// Fixed, synthetic decision-time histories. The expected column checks the
// curriculum gate; a curriculum reviewer independently labels acceptable choices.
function reservedCases(activity) {
  const { scope, strategy, board } = sample(activity, 2);
  const fact = n => sample(activity, n).f;
  const pair = [fact(1),fact(2)];
  const exclusions = ["declined","interrupted","error"];
  const prior = (outcome, overrides={}) => ({...scope,strategyId:strategy,occurredAt:2050,resolvedAt:2050,
    attemptId:pair[1].attemptId,outcome,events:[{status:outcome==="error"?"delivered":outcome,at:2050}],
    ...(outcome==="error" && {immediate:{outcome:"error"}}),...overrides});
  const altered = (row, patch) => pair.map((f,i) => i===row ? {...f,...patch} : f);
  const cases = [
    ["one observation",[fact(1)],false],["threshold",pair,true],
    ["duplicate upload",[fact(1),fact(1)],false],
    ["current response uncertain",altered(1,{outcome:"uncertain"}),false],
    ["earlier response uncertain",altered(0,{outcome:"uncertain"}),false],
    ["one independent correct answer",altered(0,{outcome:"success"}),false],
    ["different objective",altered(0,{target:"other"}),false],
    ["different stage",altered(0,activity==="path"?{layout:2}:{stage:"other"}),false],
    ["another profile",altered(0,{childId:"other"}),false],
    ["mid gesture",pair,false,[],"mid-gesture"],
    ["practice boundary",altered(1,{role:"practice"}),false],
    ["harder check boundary",altered(1,{role:"check"}),false],
    ["shuffled upload order",[...pair].reverse(),true],
    ["idempotent threshold",[...pair,pair[1]],true],
    ...exclusions.map(kind=>["after "+kind,pair,false,[prior(kind)]]),
    ...exclusions.map(kind=>["one new attempt after "+kind,[...pair,fact(3)],false,[prior(kind)]]),
    ["different strategy declined",pair,activity!=="sand-letters",[prior("declined",{strategyId:"other"})]],
    ["older assistance",[{...fact(1),id:"old",attemptId:"old",occurredAt:10,outcome:"assisted"},...pair],true]
  ];
  // Hold the two qualifying observations constant while varying earlier play
  // and what the child actually received. This includes equal estimates with
  // different histories of cue delivery and subsequent independent checks.
  const alternate = lessons.CATALOG[activity].strategies.find(id => id !== strategy && id !== "readiness-check");
  for (const response of ["success","error","assisted","uncertain"]) {
    const old = {...fact(1),id:"earlier",attemptId:"earlier",occurredAt:100,outcome:response,
      board:{ordinal:0,clean:false},playDate:"2026-11-30"};
    for (const status of ["offered","declined","interrupted","delivered","checked"]) {
      const delivered = ["delivered","checked"].includes(status);
      const priorDecision = {...scope, strategyId:alternate, occurredAt:200, resolvedAt:250, attemptId:"earlier",
        outcome:delivered?"delivered":status,events:[{status:"offered",at:200}],steps:[]};
      if (status !== "offered") priorDecision.events.push({status:delivered?"delivered":status,at:250});
      if (delivered) priorDecision.steps.push({cue_id:alternate,delivered_at:250});
      if (status === "checked") priorDecision.immediate={outcome:"success",interveningPractice:1};
      const variations=activity.startsWith("sound-") ? {...board,audio:[[board.prompts[0],
        {offered:"unknown",declined:"requested",interrupted:"failed",delivered:"played",checked:"played"}[status]]]} : board;
      cases.push([response+" before "+status+" earlier strategy",[old,...pair],true,[priorDecision],scope.boundary,variations]);
    }
  }
  return cases.map(([name,history,expected,previous=[],pause=scope.boundary,task=board],i) => {
    const anchor = [...history].sort(lessons.order).at(-1);
    const options=lessons.eligibleStrategies({...scope,boundary:pause,attemptId:anchor.attemptId,history,priorExposures:previous});
    const projection=lessons.replay(history);
    const {packet} = buildPacket({anchor,evidence:history,projection,board:task,options,prior:previous,
      now:anchor.occurredAt+100,playDate:anchor.playDate});
    return {id:activity+"-"+(i+1),activity,name,strategy,expected,packet};
  });
}
module.exports={activities:Object.keys(examples),reservedCases};
