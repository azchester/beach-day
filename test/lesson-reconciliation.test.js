"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { binding, receipt } = require("./lesson-fixture.cjs");
const engine = require("../lesson-engine");
const content = require("../sand-letters-content");
const { validatedAttempt, DAY } = require("../server/pilot-evidence");
const { openLessonStore } = require("../server/lesson-store");

function fixture(t, initial) {
  const device = randomUUID(),
    child = randomUUID(),
    visit = randomUUID();
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE children(id TEXT PRIMARY KEY);
    CREATE TABLE pilot_attempts(id TEXT PRIMARY KEY,child_id TEXT REFERENCES children(id) ON DELETE CASCADE,device_id TEXT);`);
  db.prepare("INSERT INTO children VALUES (?)").run(child);
  let clock = initial,
    sequence = 0;
  const store = openLessonStore(db, () => clock);
  const dayAt = at => new Date(at).toISOString().slice(0, 10);
  function board(stage, role, outcome = "match", timestamps = {}) {
    const id = randomUUID();
    const at = timestamps.at ?? clock;
    const raw = {
      id,
      childId: child,
      runId: id,
      activity: "sand-letters",
      contentId: "R",
      contentVersion: 1,
      versions: engine.VERSIONS,
      deviceSequence: ++sequence,
      startedAt: at - 100,
      endedAt: at,
      outcome: "completed",
      evidence: { letter: "R", stage, role, visitId: visit, ...content.versions },
      events: [
        {
          id: randomUUID(),
          action: "submit",
          revision: 1,
          occurredAt: at,
          outcome,
          confidence: "high",
          feature: null,
          inputMode: "finger"
        }
      ]
    };
    const record = validatedAttempt(raw, clock);
    assert(record);
    db.prepare("INSERT INTO pilot_attempts VALUES (?,?,?)").run(id, child, device);
    store.record(record, dayAt);
    return raw;
  }
  return {
    store,
    child,
    device,
    db,
    board,
    dayAt,
    setTime: at => {
      clock = at;
    }
  };
}

test("an expired lost acknowledgement and a recent duplicate cannot double count the tablet's skill", t => {
  const now = Date.now(),
    archived = now - 91 * DAY,
    recent = now - DAY;
  const f = fixture(t, archived);
  const old = f.board("recall", "regular");
  f.setTime(recent);
  const newer = f.board("recall", "regular", "mismatch");
  f.setTime(now);
  f.store.expire(now - 90 * DAY);
  const snapshot = f.store.snapshot(f.child, old.startedAt);
  assert(snapshot.cutoff >= old.endedAt);
  assert.equal(snapshot.tail.length, 1);
  assert.equal(snapshot.tail[0].attemptId, newer.id);
  const p = {
    profile: { childId: f.child },
    access: { tutor: true },
    timeZone: "UTC",
    pending: new Map([
      [old.id, old],
      [newer.id, newer]
    ]),
    active: new Map()
  };
  const ctx = vm.createContext({ BeachPilot: p, SnapdlyLessons: engine, Intl, Date });
  vm.runInContext(readFileSync(require.resolve("../lesson-client"), "utf8"), ctx);
  ctx.SnapdlyLessonClient.receive(snapshot);
  assert.deepEqual(ctx.SnapdlyLessonClient.projection().skills, snapshot.skills);
  assert.equal(Object.values(snapshot.skills)[0].count, 2);
});

test("Sand readiness delivery deduplicates, links its first model-free check, and keeps later outcomes after detail expiry", t => {
  const start = Date.parse("2026-01-01T15:00:00Z");
  const f = fixture(t, start),
    session = { child_id: f.child, device_id: f.device };
  f.board("trace", "regular");
  f.setTime(start + 1000);
  const last = f.board("trace", "regular");
  const args = {
    activity: "sand-letters",
    stage: "trace",
    format: "submit-letter",
    target: "R",
    boundary: "letter-boundary",
    available: ["fade-copy"],
    childId: f.child,
    attemptId: last.id, ...binding(last),
    versions: engine.VERSIONS,
    revision: f.store.snapshot(f.child).revision
  };
  const decision = f.store.beginDecision(session, args, f.dayAt);
  assert.deepEqual(decision.options.map(o => o.id), ["fade-copy","continue"]);
  assert.equal(decision.inputForModel.bkt.n, 2);
  f.store.finishDecision(decision.id, { strategyId: "fade-copy", reason: "independent_trace", source: "model" });
  for (const status of ["offered", "accepted", "delivered"])
    assert(f.store.exposure(session, { decisionId: decision.id, at: start + 1100, status, step: receipt("fade-copy") }));
  const duplicate = f.store.beginDecision(session, args, f.dayAt);
  assert.equal(duplicate.id, decision.id);
  assert.equal(duplicate.cached.strategyId, "fade-copy");
  assert.equal(f.store.beginDecision(session, { ...args, available: ["highlight-model"] }, f.dayAt), null);
  f.setTime(start + 1500);
  f.board("copy", "focused");
  f.setTime(start + 2000);
  f.board("recall", "readiness");
  let summary = f.store.checks(f.child)[0];
  assert.equal(summary.immediate.outcome, "success");
  assert.equal(summary.immediate.interveningHelp, true);
  assert.equal(summary.immediate.interveningPractice, 1);
  assert.equal(summary.immediate.elapsedDays, 0);
  f.setTime(start + 91 * DAY);
  f.store.expire(start + DAY);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM lesson_facts").get().n, 0);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM lesson_decisions").get().n, 0);
  const retained = f.store.checks(f.child)[0];
  assert.deepEqual(retained.immediate, summary.immediate);
  assert.equal(retained.options, undefined);
  f.board("later-recall", "later");
  summary = f.store.checks(f.child)[0];
  assert.equal(summary.later.elapsedDays, 91);
  assert.equal(summary.later.outcome, "success");
  assert.equal(summary.later.interveningHelp, true);
  f.store.expire(start + 91 * DAY);
  assert.deepEqual(f.store.export(f.child).decisions[0].later, summary.later);
  f.db.prepare("DELETE FROM children WHERE id=?").run(f.child);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM lesson_teaching_history").get().n, 0);
});

test("a bound Sound Hunt destination check retains its actual target and level", t => {
  const start = Date.parse("2026-04-03T14:00:00Z"),
    f = fixture(t, start);
  const id = randomUUID(),
    source = randomUUID(),
    activity = "sound-letter";
  f.db
    .prepare("INSERT INTO lesson_decisions VALUES (?,?,?,?,?,?,?,?,?)")
    .run(
      id,
      f.child,
      f.device,
      source,
      "board-end",
      start,
      2,
      JSON.stringify({
        activity,
        stage: "2",
        format: "tap-3",
        target: "S",
        example: "sun",
        versions: engine.VERSIONS,
        playDate: f.dayAt(start)
      }),
      JSON.stringify({ strategyId: "readiness-check", reason: "independent_readiness", source: "model" })
    );
  f.store.exposure({ child_id: f.child, device_id: f.device }, { decisionId: id, status: "delivered", at: start, step:receipt("readiness-check") });
  const dest = {
    activity,
    childId: f.child,
    stage: "4",
    format: "sort-2",
    target: "M",
    occurredAt: start + 1000,
    deviceSequence: 3,
    role: "readiness",
    example: "moon",
    playDate: f.dayAt(start),
    decisionId: id,
    attemptId: randomUUID(),
    id: randomUUID(),
    outcome: "success"
  };
  const unrelated = {
    ...dest,
    id: randomUUID(),
    attemptId: randomUUID(),
    decisionId: randomUUID(),
    occurredAt: start + 500
  };
  const check = f.store.checks(f.child, [unrelated, dest])[0].immediate;
  assert.equal(check.id, dest.id);
  assert.equal(check.target, "M");
  assert.equal(check.stage, "4");
});

test("Paint permits a new decision on the same board only after new qualifying evidence", t => {
  const start = Date.parse("2026-12-01T12:00:00Z");
  const f = fixture(t, start);
  const session = {child_id: f.child, device_id: f.device};
  const {paintAttempt} = require("./fixtures/lesson-opportunities.json");
  const regions = require("../paint").layout(0).filter(r => r.color === 5);
  const board = {...paintAttempt, id: randomUUID(), childId: f.child, startedAt: start, endedAt: start,
    versions: engine.VERSIONS, deviceSequence: 1, events: []};
  board.runId = board.id;
  function event(action, region) {
    board.endedAt += 20;
    f.setTime(board.endedAt);
    board.events.push({id: randomUUID(), occurredAt: board.endedAt, action, regionId: region.id,
      potId: action === "hint" ? region.color : 2, ...(action === "hint" && {shown: true})});
  }
  function request() {
    return f.store.beginDecision(session, {childId: f.child, attemptId: board.id, activity: "paint",
      target: "5", stage: "one", format: "match-mark", boundary: "hint-request",
      versions: engine.VERSIONS, available: ["compare-marks","match-mark"], current: board, revision: 0, ...binding(board)}, f.dayAt);
  }
  event("response", regions[0]);
  assert.equal(request(), null);
  event("response", regions[1]);
  const first = request();
  assert.ok(first);
  f.store.finishDecision(first.id, {strategyId:"continue", reason:"ordinary_practice", evidenceRefs:[], source:"model"});
  assert.equal(request().id, first.id);
  event("hint", regions[0]);
  assert.equal(request(), null);
  event("response", regions[2]);
  const next = request();
  assert.ok(next);
  assert.notEqual(next.id, first.id);
  assert.equal(f.store.checks(f.child).length, 2);
});

test("bound skipped and interrupted checks are distinct from an independent error", t => {
  const start = Date.parse("2026-12-01T12:00:00Z"), f = fixture(t, start);
  const session = {child_id:f.child, device_id:f.device};
  f.board("trace","regular");
  f.setTime(start+1000);
  const source = f.board("trace","regular");
  const d = f.store.beginDecision(session,{childId:f.child,attemptId:source.id, ...binding(source),activity:"sand-letters",
    target:"R",stage:"trace",format:"submit-letter",boundary:"letter-boundary",available:["fade-copy"],versions:engine.VERSIONS,
    revision:f.store.snapshot(f.child).revision}, f.dayAt);
  f.store.finishDecision(d.id,{strategyId:"fade-copy",reason:"independent_trace",source:"model"});
  f.store.exposure(session,{decisionId:d.id,status:"delivered",at:start+1000,step:receipt("fade-copy")});
  for (const [i,outcome] of ["left","interrupted"].entries()) {
    const id=randomUUID(), at=start+2000+i*1000;
    f.setTime(at);
    const raw={...source,id,startedAt:at-100,endedAt:at,outcome,events:[],evidence:{...source.evidence,
      role:"readiness",stage:"recall",decisionId:d.id,sourceAttemptId:source.id,sourceStage:"trace"}};
    const board=validatedAttempt(raw,at);
    assert.ok(board);
    f.db.prepare("INSERT INTO pilot_attempts VALUES (?,?,?)").run(id,f.child,f.device);
    f.store.record(board,f.dayAt);
  }
  const row=f.store.checks(f.child)[0];
  assert.deepEqual(row.checkHistory.map(c=>c.status),["skipped","interrupted"]);
  assert.equal(row.immediate,null);
  const [metrics]=f.store.metrics(start,start+4000);
  assert.equal(metrics.immediate.attempted,0);
  assert.equal(metrics.skippedChecks,1);
  assert.equal(metrics.interruptedChecks,1);
});

test("in-play Help before an answer, first response and model continue use ordinary evidence without changing readiness", t => {
  const now = Date.now(), f = fixture(t, now), session = { child_id: f.child, device_id: f.device };
  const { paintAttempt } = require("./fixtures/lesson-opportunities.json");
  const regions = require("../paint").layout(0).filter(r => r.color === 5);
  const id = randomUUID();
  const board = { ...paintAttempt, id, runId: id, childId: f.child, startedAt: now - 200,
    endedAt: now, outcome: "left", deviceSequence: 1, versions: engine.VERSIONS, events: [] };
  const request = boundary => f.store.beginDecision(session, { childId: f.child, attemptId: id, activity: "paint",
    target: "5", stage: "one", format: "match-mark", boundary, versions: engine.VERSIONS,
    available: ["compare-marks", "match-mark", "readiness-check"], current: board, revision: 0, ...binding(board) }, f.dayAt);
  board.events.push({ id: randomUUID(), occurredAt: now - 100, action: "help-request", regionId: regions[0].id });
  const help = request("play-help");
  assert.deepEqual(help.options.map(o => o.id), ["match-mark", "compare-marks", "continue"]);
  assert.equal(help.inputForModel.assessment.builtInHelpShown, false);
  assert.equal(help.inputForModel.bkt.n, 0);
  assert.equal(help.inputForModel.evidence[0].outcome, "unscored");
  assert.equal(request("play-help").id, help.id);
  board.events.push({ id: randomUUID(), occurredAt: now, action: "response", regionId: regions[1].id, potId: 2 });
  const response = request("play-response");
  assert.notEqual(response.id, help.id);
  assert.equal(response.inputForModel.bkt.n, 1);
  assert.equal(response.inputForModel.evidence.at(-1).outcome, "error");
  assert.ok(!JSON.stringify(response.inputForModel).includes(id));
  const choice = require("./lesson-fixture.cjs").answer(response.inputForModel, "continue");
  assert.ok(require("../server/lesson-packet").permittedChoice(choice, response.options));
  f.store.finishDecision(response.id, { ...choice, source: "model" });
  assert.equal(request("play-response").cached.strategyId, "continue");
  assert.equal(f.store.snapshot(f.child).ruleHistory.length, 0);
});
