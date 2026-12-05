"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, webcrypto } = require("node:crypto");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const engine = require("../lesson-engine");
const { paintAttempt } = require("./fixtures/lesson-opportunities.json");
const { layout } = require("../paint");
const code = readFileSync(require.resolve("../lesson-client"), "utf8");

function game({ online = true, remoteTeaching = true, mistakes = 2 } = {}) {
  const childId = randomUUID(), id = randomUUID(), at = Date.now() - 1000;
  const record = { ...paintAttempt, id, runId: id, childId, startedAt: at, endedAt: undefined,
    outcome: "open", versions: engine.VERSIONS, deviceSequence: 1, events: layout(0).filter(r => r.color === 5)
      .slice(0, mistakes).map((r, i) => ({ id: randomUUID(), occurredAt: at + i + 1, action: "response", regionId: r.id, potId: 2 })) };
  const panels = [], deliveries = [], receipts = [], requests = [], timers = new Map();
  const pilot = { profile: { childId }, access: { tutor: true, remoteTeaching }, timeZone: "UTC",
    active: new Map([[id, record]]), pending: new Map(), writeChains: new Map(), lessonExposure: (...args) => receipts.push(args) };
  const document = { hidden: false, addEventListener() {}, body: { append(el) { panels.push(el); } },
    createElement() { return { children: [], append(...children) { this.children.push(...children); },
      setAttribute() {}, addEventListener(name, callback) { this[name] = callback; }, remove() { this.removed = true; } }; } };
  const posted = Promise.withResolvers();
  const ctx = vm.createContext({ BeachPilot: pilot, SnapdlyLessons: engine, Intl, Date, crypto: webcrypto, performance,
    AbortController, TextEncoder, document, navigator: { onLine: online },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    fetch(url, options) {
      const body = JSON.parse(options.body);
      requests.push(body);
      const reply = Promise.withResolvers();
      posted.resolve(result => reply.resolve({ ok: true, json: async () => ({ decision: { ...body,
        id: randomUUID(), source: "model", ...result } }) }));
      return reply.promise;
    }
  });
  vm.runInContext(code, ctx);
  const client = ctx.SnapdlyLessonClient;
  client.receive({ childId, revision: 0, cutoff: 0, entitledUntil: Date.now() + 60_000, versions: engine.VERSIONS });
  const assess = (extra = {}) => client.boundary({ record, stage: "one", format: "match-mark", target: "5", boundary: "play-response",
    available: ["match-mark", "compare-marks"], isCurrent: () => true,
    deliver(choice, decisionId, received) { deliveries.push({ choice, decisionId }); received("shown"); }, ...extra });
  const deadline = () => { for (const [timer, ms] of timers) if (ms === 2000) timer(); };
  return { client, record, panels, deliveries, receipts, requests, posted: posted.promise, assess, deadline };
}

for (const options of [{ online: false }, { remoteTeaching: false }]) {
  test("device rules decide from current play without a remote call " + JSON.stringify(options), () => {
    const g = game(options);
    g.assess();
    g.assess();
    assert.equal(g.panels.length, 1);
    g.panels[0].children[0].click();
    assert.deepEqual(g.deliveries, [{ choice: "match-mark", decisionId: null }]);
    assert.equal(g.requests.length, 0);
    assert.equal(g.receipts.length, 0);
    const first = game({ ...options, mistakes: 1 });
    first.assess();
    assert.equal(first.panels.length, 0);
  });
}

test("a timely model continue wins even when the local rule would intervene", async () => {
  const g = game();
  g.assess();
  const reply = await g.posted;
  reply({ strategyId: "continue" });
  await new Promise(setImmediate);
  g.deadline();
  assert.equal(g.panels.length, 0);
  assert.equal(g.requests.length, 1);
});

test("a deadline selects local help once and a late model answer cannot replace it", async () => {
  const g = game();
  g.assess();
  const reply = await g.posted;
  g.deadline();
  assert.equal(g.panels.length, 1);
  g.panels[0].children[0].click();
  reply({ strategyId: "compare-marks" });
  await new Promise(setImmediate);
  g.assess();
  assert.equal(g.panels.length, 1);
  assert.deepEqual(g.deliveries, [{ choice: "match-mark", decisionId: null }]);
});

test("an earlier server timeout hands the decision to the device", async () => {
  const g = game();
  g.assess();
  const reply = await g.posted;
  reply({ strategyId: "continue", source: "unavailable", fallback: "timeout" });
  await new Promise(setImmediate);
  assert.equal(g.panels.length, 1);
  g.deadline();
  assert.equal(g.panels.length, 1);
});

test("a child who has already acted receives no offer from a superseded decision", async () => {
  const g = game();
  g.assess();
  const reply = await g.posted;
  g.client.noteResponse(g.record);
  g.deadline();
  reply({ strategyId: "compare-marks" });
  await new Promise(setImmediate);
  assert.equal(g.panels.length, 0);
});

test("the model can answer Help directly or choose the standard hint before any cue appears", async () => {
  for (const strategyId of ["compare-marks", "continue"]) {
    const g = game({ mistakes: 1 });
    let hints = 0;
    g.assess({ boundary: "play-help", basicHint: () => hints++ });
    const reply = await g.posted;
    assert.equal(hints, 0);
    reply({ strategyId });
    await new Promise(setImmediate);
    assert.equal(hints, Number(strategyId === "continue"));
    assert.deepEqual(g.deliveries.map(d => d.choice), strategyId === "continue" ? [] : [strategyId]);
    assert.ok(g.panels.every(p => p.removed));
  }
});
