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
