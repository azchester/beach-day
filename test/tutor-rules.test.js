"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { VERSIONS, eligibleStrategies } = require("../lesson-engine");

const entries = [
  ["sound-picture", "2", "tap-3", "sound-73", "board-end", "compare-sounds", { contrast: "sound-6d" }],
  ["sound-letter", "2", "tap-3", "S", "board-end", "compare-sounds", { contrast: "M" }],
  ["picnic-set", "2", "place-item", "fork", "board-end", "contrast-items", { contrast: "napkin" }],
  ["picnic-serve", "2", "select-seat", "incomplete-seat", "board-end", "scan-seats", { contrast: "complete-seat" }],
  ["tidy", "2", "sort-rule", "color", "mandatory-practice", "contrast-objects", {}],
  ["paint", "one", "match-mark", "3", "hint-request", "compare-marks", { contrast: "4" }],
  ["puzzle", "9", "join-pair", "join", "board-end", "matching-edge", { outcome: "assisted" }],
  ["path", "2", "changed-route", "detour", "board-end", "first-legal-turn", { outcome: "assisted", layout: 2, role: "detour" }],
  ["sand-letters", "trace", "submit-letter", "R", "letter-boundary", "focus-stroke", { contrast: "missing_diagonal", role: "regular" }]
];

for (const [activity, stage, format, target, boundary, strategy, overrides] of entries) {
  test(activity + " observes the approved unit, pause and repeat interval", () => {
    const scope = { activity, stage, target, format, boundary };
    const fact = n => ({ ...scope, id: "fact" + n, attemptId: "board" + n, slot: "slot" + n, childId: "child",
      runId: "run", visitId: "visit", role: "ordinary", boardOutcome: "completed", board: { ordinal: n },
      choices: ["example" + n, "distractor"], example: "example" + n, outcome: "error", versions: VERSIONS,
      playDate: "2026-11-30", occurredAt: n * 10, deviceSequence: n, ...overrides });
    const one = fact(1), two = fact(2);
    if (activity === "tidy") Object.assign(two, { transition: "practice", previousAttemptId: one.attemptId });
    if (activity === "paint") two.attemptId = one.attemptId;
    const options = (history, priorExposures = [], pause = boundary) => eligibleStrategies({ ...scope, boundary: pause,
      attemptId: history.at(-1).attemptId, history, priorExposures }).map(o => o.id);
    assert.deepEqual(options([one]), []);
    assert.deepEqual(options([one, one]), []);
    assert.ok(options([one, two]).includes(strategy));
    assert.deepEqual(options([one, two], [], "mid-gesture"), []);
    const missed = { ...two, outcome: activity === "puzzle" || activity === "path" ? "success" : "assisted" };
    assert.ok(!options([one, missed]).includes(strategy));
    assert.ok(!options([one, { ...two, outcome: "uncertain" }]).includes(strategy));
    for (const outcome of ["declined", "interrupted", "error"]) {
      const prior = [{ activity, target, strategyId: strategy, attemptId: two.attemptId, outcome, occurredAt: 21 }];
      assert.ok(!options([one, two], prior).includes(strategy));
      assert.ok(!options([one, two, fact(3)], prior).includes(strategy));
      const a = fact(3), b = fact(4);
      if (activity === "tidy") Object.assign(b, {transition:"practice",previousAttemptId:a.attemptId});
      // Puzzle and route need two new independent attempts before their two assisted units qualify again.
      const resumed = activity === "puzzle" || activity === "path" ?
        [{...a,outcome:"success"},{...b,outcome:"success"},fact(5),fact(6)] : [a,b];
      assert.ok(options([one,two,...resumed], prior).includes(strategy));
    }
    if (activity === "puzzle" || activity === "path")
      assert.deepEqual(options([one, { ...two, attemptId: one.attemptId }]), []);
    if (activity.startsWith("sound-"))
      assert.ok(!options([one, two, { ...fact(3), outcome: "success" }]).includes(strategy));
  });
}

const { activities, reservedCases } = require("./fixtures/tutor-histories");
for (const activity of activities) {
  for (const row of reservedCases(activity)) {
    test(row.id + " " + row.name, () => {
      assert.equal(row.packet.options.some(o => o.id === row.strategy), row.expected);
      assert.ok(row.packet.options.some(o => o.id === "continue"));
      for (const option of row.packet.options) {
        assert.ok(option.requiredRefs.every(ref => row.packet.evidence.some(e => e.ref === ref)));
      }
    });
  }
}
