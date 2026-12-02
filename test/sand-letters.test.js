"use strict";
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {test} = require("node:test");
const model = require("../sand-letters-model");
const rules = require("../sand-letters");
const {validatedAttempt} = require("../server/pilot-evidence");
const {deriveOpportunities} = require("../lesson-engine");
const {glyph} = require("./fixtures/sand-capitals");

const submit = (outcome, extras={})=>({id:randomUUID(),action:"submit",revision:1,outcome,
  confidence:outcome==="uncertain" ? "low" : "high",inputMode:"finger",feature:null,...extras});
const childId = randomUUID(), visitId = randomUUID();
function attempt(letter,stage,events,extra={},playDate="2026-12-01") {
  const id = randomUUID(), endedAt=Date.parse(playDate+"T17:00:00Z");
  return {id,childId,runId:id,contentId:letter,contentVersion:1,activity:"sand-letters",outcome:"completed",
    startedAt:endedAt-1000,endedAt,playDate,events,evidence:{letter,stage,role:"regular",visitId,...model.versions,...extra}};
}
const reviewed = record=>validatedAttempt(record,record.endedAt);

test("every capital has offline name and cue audio, a guided demo and a local recognizer",()=>{
  assert.equal(new Set(model.order).size,26);
  assert.equal(Object.keys(model.letters).join(""),"ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  for (const feature of Object.keys(model.featureCues)) {
    const cue=readFileSync(join(__dirname,"..","assets","sand-letters","cue-"+feature.replaceAll("_","-")+".wav"));
    assert.equal(cue.toString("ascii",0,4),"RIFF"); assert(cue.length>12000);
  }
  for (const [letter,definition] of Object.entries(model.letters)) {
    assert(model.order.includes(letter));
    for (const mode of ["name","form"]) {
      const bytes=readFileSync(join(__dirname,"..","assets","sand-letters",mode+"-"+letter.toLowerCase()+".wav"));
      assert.equal(bytes.toString("ascii",0,4),"RIFF");
      assert(bytes.length>12000);
    }
    for (const stage of ["trace","copy","recall","later-recall"]) {
      const shape = model.assess({letter,stage,strokes:definition.paths});
      assert.equal(shape.outcome,"match",letter+" "+stage);
    }
  }
});
test("scorer abstains on ambiguous ink and identifies named confusions without coordinates in the journal",()=>{
  const assess = (letter,strokes,stage="recall")=>model.assess({letter,stage,strokes});
  for (const ink of [[],[[[50,52]]],[[[50,11],[50,89]]]]) assert.equal(assess("I",ink).outcome,"uncertain");
  assert.equal(assess("R",model.letters.P.paths).feature,"missing_diagonal");
  assert.equal(assess("F",model.letters.F.paths.slice(0,2)).feature,"missing_middle_bar");
  const shifted = model.letters.L.paths.map(line=>line.map(([x,y])=>[x*.6+25,y*.6+10]));
  assert.equal(assess("L",shifted).outcome,"match");
  assert.equal(assess("L",shifted,"trace").outcome,"uncertain");
  const r = attempt("R","recall",[submit("mismatch",{feature:"missing_diagonal",strokes:[[1,2]]}),
    {id:randomUUID(),action:"prompt",kind:"example",delivery:"shown"},submit("match",{revision:2})]);
  const v=reviewed(r);
  assert(v.evidence.corrected); assert.equal(v.evidence.first.assisted,false);
  assert.equal(v.events.at(-1).assisted,true);
  assert(!JSON.stringify([v.evidence,v.events]).includes("strokes"));
  assert.equal(reviewed({...r,events:[...r.events,submit("match",{revision:2})]}),null);
  assert.deepEqual(deriveOpportunities(v).map(f=>[f.outcome,f.corrected]),[["error",true]]);
});
test("credits stay scoped to the same letter and visit; only fresh, model-free first success earns recall",()=>{
  const state=rules.initial(), scratch=new Map();
  const apply=r=>rules.progress(state,reviewed(r),scratch);
  apply(attempt("L","trace",[submit("match")]));
  apply(attempt("L","trace",[submit("match")]));
  apply(attempt("L","trace",[submit("mismatch"),submit("match",{revision:2})]));
  apply(attempt("L","trace",[submit("match")],{visitId:randomUUID()}));
  apply(attempt("H","trace",[submit("match")]));
  assert.equal(state.letters.L.stage,"trace");
  apply(attempt("L","trace",[submit("match")]));
  assert.equal(state.letters.L.stage,"copy"); assert.equal(state.letters.H.stage,"trace");
  apply(attempt("L","recall",[{id:randomUUID(),action:"prompt",kind:"example",delivery:"shown"},submit("match")]));
  apply(attempt("L","recall",[submit("uncertain"),submit("match",{revision:2})]));
  assert.equal(state.memoryCount,0);
  apply(attempt("L","recall",[submit("match")],{role:"readiness",sourceStage:"copy"}));
  assert.equal(state.memoryCount,1); assert.equal(state.letters.L.copy,undefined);
  assert.equal(rules.laterTarget(state,"2026-12-01"),null);
  assert.equal(rules.laterTarget(state,"2026-12-02"),"L");
  apply(attempt("L","later-recall",[submit("match")],{role:"later"},"2026-12-02"));
  assert.equal(state.letters.L.later,undefined);
  apply(attempt("L","later-recall",[submit("match")],{role:"later",visitId:randomUUID()},"2026-12-02"));
  assert.equal(state.letters.L.later,"2026-12-02");
  assert.equal(rules.laterTarget(state,"2026-12-02"),null);
});
test("held-out synthetic capitals reject unlike targets and preserve both input modes",()=>{
  for (const mode of ["stylus","finger"]) {
    let correct=0;
    for (const letter of Object.keys(model.letters)) {
      const strokes=glyph(letter,mode);
      const actual=model.assess({letter,stage:"recall",strokes});
      correct+=Number(actual.outcome==="match");
      for (const other of Object.keys(model.letters).filter(l=>l!==letter)) {
        const wrong=model.assess({letter:other,stage:"recall",strokes});
        assert.notEqual(wrong.outcome,"match",mode+" "+letter+" was accepted as "+other);
      }
    }
    assert(correct>=20,mode+" matched "+correct+" out of 26");
  }
});

test("a worker missing its classifier keeps all 26 curriculum entries usable and returns neutral feedback",()=>{
  const vm=require("node:vm");
  const context={result:null}; context.self=context;
  vm.createContext(context);
  const load=file=>vm.runInContext(readFileSync(join(__dirname,"..",file),"utf8"),context);
  load("sand-letters-content.js");
  load("sand-letters.js");
  for (const letter of context.SandLettersContent.order) assert(context.SandLettersContent.letters[letter].paths.length);
  context.importScripts=(...files)=>{
    for (const file of files) {
      if (file === "sand-letters-model.js") throw new Error("model file is absent");
      load(file);
    }
  };
  context.postMessage=result=>{context.result=result;};
  load("sand-letters-worker.js");
  context.onmessage({data:{letter:"L",stage:"recall",strokes:model.letters.L.paths}});
  assert.equal(context.result.outcome,"uncertain");
  assert.equal(context.result.confidence,"low");
});
