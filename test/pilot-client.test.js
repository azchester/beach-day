"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const PaintProgress = require("../paint-progress");

function client(globals = {}) {
  const window = {};
  runInNewContext(readFileSync(require.resolve("../pilot"), "utf8"), { window, PaintProgress, ...globals });
  window.BeachPilot.profile = { childId: "approved-child" };
  window.BeachPilot.device = "device-a";
  return window.BeachPilot;
}

test("An authorization response received after sign-out cannot restore queue state", async () => {
  const api = client();
  const request = Promise.withResolvers();
  api.key = {};
  api.requestState = () => request.promise;
  api.loadDevice = () => assert.fail("revoked client loaded stale device state");
  api.writeRecord = () => assert.fail("revoked client wrote a new preference");

  const probing = api.probe();
  api.blocked = true;
  request.resolve({ ok: true });
  assert.equal(await probing, false);
  assert.equal(await api.preference("picnic-set", "round", 2), false);
  api.profile = null;
  assert.equal(await api.probe(), false);
});

test("A signed-out profile check removes the saved iOS session", async () => {
  const persisted = [];
  let restores = 0;
  const responses = [{ signedIn: true }, JSON.stringify({ signedIn: false })];
  const window = {
    fetch: () => assert.fail("native API request bypassed the bridge"),
    Capacitor: {
      getPlatform: () => "ios",
      Plugins: {
        SnapdlyQueueCipher: {
          async restoreSession() { restores++; },
          async persistSession({ clear }) { persisted.push(clear); }
        },
        CapacitorHttp: { async request() { return { status: 200, data: responses.shift() }; } }
      }
    }
  };
  runInNewContext(readFileSync(require.resolve("../mobile/native-runtime"), "utf8"), {
    window, URL, Headers, Response, Blob, location: new URL("capacitor://localhost/?tablet=1"),
    document: { querySelector: () => ({ content: "https://backend.example.test" }) }
  });
  await window.fetch("/api/session");
  assert.deepEqual(persisted, []);
  assert.deepEqual(await (await window.fetch("/api/session")).json(), { signedIn: false });
  assert.deepEqual(persisted, [true]);
  assert.equal(restores, 1);
});

test("An accepted Paint finish still in the local queue does not unlock the next stage early", () => {
  const api = client();
  api.pending.set("queued", {
    id: "queued", childId: api.profile.childId, activity: "paint", outcome: "completed", startedAt: Date.now(),
    evidence: { stage: "one" }
  });
  api.applyServerProgress({ paint: { counts: { one: 2 }, acceptedAttemptIds: ["queued"], evidenceRevision: 2 } });
  assert.equal(api.progress("paint").stage, "one");
  api.applyServerProgress({ paint: { counts: { one: 1 }, acceptedAttemptIds: [], evidenceRevision: 1 } });
  assert.equal(api.progress("paint").counts.one, 2);
  api.pending.set("offline", {
    id: "offline", childId: api.profile.childId, activity: "paint", outcome: "completed", startedAt: Date.now(),
    evidence: { stage: "one" }
  });
  assert.equal(api.progress("paint").stage, "two");
  api.applyServerProgress({ paint: {
    counts: { one: 3, two: 1 }, acceptedAttemptIds: ["queued", "offline", "two-type"], evidenceRevision: 4
  } });
  api.pending.set("two-type", {
    id: "two-type", childId: api.profile.childId, activity: "paint", outcome: "completed", startedAt: Date.now(),
    evidence: { stage: "two" }
  });
  assert.equal(api.progress("paint").stage, "two");
});

test("Tidy preserves locally earned circuit slots until reporting catches up", () => {
  const api = client();
  const startedAt = Date.now();
  function queue(id, group, circuit, { childId = api.profile.childId, outcome = "completed", ...overrides } = {}) {
    const evidence = { group, circuit, round: 4, practice: false, mistakes: 0, ...overrides };
    api.pending.set(id, { id, childId, startedAt, activity: "tidy", outcome, evidence });
  }
  function assertProgress(group, creditedSlots) {
    const progress = api.progress("tidy");
    assert.equal(progress.group, group);
    assert.deepEqual([...progress.creditedSlots], creditedSlots);
  }

  api.applyServerProgress({ tidy: { group: 1, creditedSlots: [1], evidenceRevision: 10 } });
  queue("already-counted", 1, 1);
  queue("local-finish", 1, 2);
  queue("partial-circuit", 1, 3, { round: 3 });
  queue("abandoned", 1, 3, { outcome: "left" });
  queue("practice", 1, 3, { practice: true });
  queue("retry", 1, 3, { mistakes: 1 });
  queue("sibling", 1, 3, { childId: "another-child" });
  assertProgress(1, [1, 2]);

  queue("group-finish", 1, 3);
  queue("new-group-finish", 2, 1);
  assertProgress(2, [1]);

  api.applyServerProgress({ tidy: { group: 2, creditedSlots: [1, 2], evidenceRevision: 30 } });
  api.pending.clear();
  api.applyServerProgress({ tidy: { group: 1, creditedSlots: [1], evidenceRevision: 10 } });
  assertProgress(2, [1, 2]);
});

test("Crayon checkpoints join adjacent foreground ranges and exclude background time", () => {
  const midnight = Date.parse("2026-11-30T00:00:00Z");
  let time = midnight - 20_000;
  const document = { hidden: false };
  const api = client({ Date: { now: () => time }, performance: { now: () => time - midnight }, document });
  const record = { startedAt: time, activity: "crayon", outcome: "open", contentId: "visit", evidence: { activeMs: 0 } };
  api.resume(record);
  time += 10_000;
  api.touch(record);
  time += 15_000;
  document.hidden = true;
  api.pause(record, false);
  time += 40_000;
  api.resume(record);
  time += 20_000;
  document.hidden = false;
  api.resume(record);
  time += 8_000;
  api.pause(record, false);
  assert.deepEqual(JSON.parse(JSON.stringify(record.evidence)), {
    activeMs: 33_000,
    foregroundRanges: [[midnight - 20_000, midnight + 5_000], [midnight + 65_000, midnight + 73_000]]
  });
});

test("A queued round choice wins only when its preference tuple is newer", () => {
  const api = client();
  const activity = "picnic-set";
  const now = Date.now();
  api.writingPreferences.set("recent", {
    childId: api.profile.childId, activity, field: "round", value: 2,
    changedAt: now, deviceId: "device-a", sequence: 1
  });
  api.applyServerProgress({ [activity]: {
    selectedRound: 1, roundPreference: { changedAt: now - 1, deviceId: "device-z", sequence: 9 }
  } });
  assert.equal(api.progress(activity).selectedRound, 2);
  api.applyServerProgress({ [activity]: {
    selectedRound: 3, roundPreference: { changedAt: now, deviceId: "device-b", sequence: 1 }
  } });
  assert.equal(api.progress(activity).selectedRound, 3);
});

test("Crab Path keeps queued check evidence and adopts only newer synced readiness", () => {
  const api = client();
  const changedAt = Date.now();
  const readiness = { streak: ["first-detour", "second-detour"], pending: ["first-detour", "second-detour"] };
  api.pending.set("queued", {
    childId: api.profile.childId, activity: "path", field: "readiness", value: readiness,
    changedAt, deviceId: "device-a", sequence: 1
  });
  const oldProgress = { path: {
    readiness: { streak: ["first-detour"], pending: false },
    readinessPreference: { changedAt: changedAt - 1, deviceId: "device-b", sequence: 4 }
  } };
  api.applyServerProgress(oldProgress);
  assert.equal(api.progress("path").readiness, readiness);

  const newer = { streak: [], pending: false };
  api.applyServerProgress({ path: {
    readiness: newer, readinessPreference: { changedAt, deviceId: "device-b", sequence: 5 }
  } });
  api.applyServerProgress(oldProgress);
  assert.equal(api.progress("path").readiness, newer);
});

test("A reconnect checks older pending receipts in pages without double counting offline Puzzle credit", async () => {
  const api = client({ document: { dispatchEvent() {} }, CustomEvent: class {} });
  api.key = {};
  api.loadDevice = async () => {};
  const childId = api.profile.childId;
  const records = Array.from({ length: 124 }, (_, index) => ({
    id: "puzzle-" + index, childId, activity: "puzzle", outcome: "completed",
    startedAt: Date.now() - index, evidence: { pieces: 9, hints: 0, activeMs: 40 }
  }));
  for (const record of records) api.pending.set(record.id, record);
  const accepted = new Set(records.filter((_, index) => index % 2 === 0).map(row => row.id));
  const requests = [];
  api.requestState = async (ids = []) => {
    requests.push(ids.length);
    return { ok: true, json: async () => ({
      deviceId: api.device, childId, children: [{ id: childId, eligible: true }],
      progress: { puzzle: { counts: { 9: accepted.size, 16: 0 }, pieces: 16, evidenceRevision: 124,
        acceptedAttemptIds: ids.filter(id => accepted.has(id)) } }
    }) };
  };
  assert.equal(await api.probe(), true);
  assert.deepEqual(requests, [0, 100, 24]);
  assert.equal(api.progress("puzzle").counts[9], 124);
});
