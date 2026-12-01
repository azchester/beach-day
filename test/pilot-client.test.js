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
