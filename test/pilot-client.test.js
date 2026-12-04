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

test("Offline sync fits UTF-8 batches and retries a partial acknowledgement without blocking later play", async () => {
  const requests = [];
  const api = client({
    TextEncoder, AbortSignal,
    async fetch(_url, { body }) {
      assert.ok(Buffer.byteLength(body) <= 512 * 1024);
      const { attempts } = JSON.parse(body);
      assert.ok(attempts.every(attempt => !("deviceId" in attempt) && !("localRun" in attempt)));
      const ids = attempts.map(attempt => attempt.id);
      requests.push(ids);
      return { ok: true, json: async () => ({ accepted: requests.length === 1 ? ids.slice(1) : ids }) };
    }
  });
  api.db = {};
  api.probe = async () => true;
  api.status = () => {};
  const ids = Array.from({ length: 10 }, (_, i) => "visit-" + i);
  for (const [i, id] of ids.entries()) {
    api.pending.set(id, { id, deviceId: api.device, localRun: {}, activity: "crayon", outcome: "open",
      startedAt: i, lastAt: i + 1, evidence: { fixture: "é".repeat(40_000) } });
  }
  await api.drain();
  assert.ok(requests.length > 1);
  assert.deepEqual(requests.flat(), ids);
  assert.deepEqual([...api.pending.keys()], [ids[0]]);
  await api.drain();
  assert.deepEqual(requests.at(-1), [ids[0]]);
  assert.equal(api.pending.size, 0);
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

test("Native pairing and synthetic sign-in identify each tablet in the caregiver device list", async () => {
  const { deviceMetadata } = require("../server/pilot-http");
  const tablets = [
    { name: "iPad", platform: "ios", agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/605.1.15" },
    { name: "Android", platform: "android", agent: "Mozilla/5.0 (Linux; Android 17; Pixel Tablet)" }
  ];
  for (const { name, platform, agent } of tablets) {
    const window = {
      fetch: () => assert.fail("enrollment bypassed the native transport"),
      Capacitor: {
        getPlatform: () => platform,
        Plugins: { CapacitorHttp: { async request({ headers, data }) {
          const metadata = deviceMetadata({ headers: Object.fromEntries(new Headers(headers)) }, JSON.parse(data));
          assert.equal(metadata.platform, name);
          return { status: 200, data: { ok: true } };
        } } }
      }
    };
    runInNewContext(readFileSync(require.resolve("../mobile/native-runtime"), "utf8"), {
      window, URL, Headers, Response, Blob, navigator: { userAgent: agent },
      location: new URL("https://localhost/"),
      document: { querySelector: () => ({ content: "https://backend.example.test" }) }
    });
    for (const path of ["/api/auth/pair", "/api/auth/synthetic"]) {
      await window.fetch(path, { method: "POST", body: JSON.stringify({ kind: "tablet" }) });
    }
  }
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

test("A local drawing cannot reappear after its profile is removed during the save", async () => {
  const api = client();
  const attempt = { id: "page", childId: api.profile.childId, deviceId: api.device, endedAt: 20 };
  api.eligibleChildren = new Set([attempt.childId]);
  const writing = Promise.withResolvers();
  const removed = [];
  api.persist = () => writing.promise;
  api.purgeDrawings = async eligible => removed.push(eligible.has(attempt.childId));
  const saving = api.saveDrawing(attempt, "test PNG");
  api.eligibleChildren.delete(attempt.childId);
  writing.resolve(true);
  assert.equal(await saving, false);
  assert.deepEqual(removed, [false]);
  api.persist = () => assert.fail("A delayed PNG from a removed profile was saved");
  assert.equal(await api.saveDrawing(attempt, "test PNG"), false);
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

test("A late round preference and a queued replay retain the latest earned coverage independently", () => {
  const api = client();
  const activity = "sound-letter";
  const childId = api.profile.childId;
  const changedAt = Date.now();
  api.applyServerProgress({ [activity]: {
    runNumber: 1, runId: "run-one", unlockedRounds: [1, 2, 3], clearedRounds: [1, 2],
    evidenceRevision: 11, roundPreference: { changedAt, deviceId: "b", sequence: 1 }, selectedRound: 1
  } });
  api.applyServerProgress({ [activity]: {
    runNumber: 1, runId: "run-one", unlockedRounds: [1, 2], clearedRounds: [1],
    evidenceRevision: 8, roundPreference: { changedAt: changedAt + 1, deviceId: "a", sequence: 2 },
    preferredRound: 3, selectedRound: 1
  } });
  const previous = api.progress(activity);
  assert.deepEqual([...previous.unlockedRounds], [1, 2, 3]);
  assert.equal(previous.selectedRound, 3);
  const record = { activity, childId, outcome: "completed", startedAt: changedAt };
  api.checkpointRun(record, {
    number: 2, id: "run-two", predecessor: "run-one", unlocked: new Set([1, 2, 3, 4, 5, 6]),
    cleared: new Set([1]), done: false
  });
  api.pending.set("offline", record);
  const next = api.progress(activity);
  assert.equal(next.runNumber, 2);
  assert.equal(next.runId, "run-two");
  assert.equal(next.previousRunId, "run-one");
  assert.equal(next.nextRequired, 2);
  assert.deepEqual([...next.clearedRounds], [1]);
  assert.deepEqual([...next.unlockedRounds], [1, 2, 3, 4, 5, 6]);
});
