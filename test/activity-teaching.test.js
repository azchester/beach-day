"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const Hunt = require("../sound-hunt");
const Content = require("../sound-hunt-content");
const Picnic = require("../picnic");
const Lessons = require("../lesson-engine");

const bank = Content.available(true);
const first = () => 0;

test("Sound teaching reserves fresh checks in each original mode and level", () => {
  for (const activity of [Hunt.PICTURE, Hunt.LETTER]) {
    for (let level = 1; level <= 6; level++) {
      const letter = activity === Hunt.LETTER;
      const old = Hunt.createBoard(activity, level, { ...bank, requested: [letter ? "S" : "s"], random: first });
      const fact = { target: letter ? "S" : "sound-73", contrast: letter ? "M" : "sound-6d" };
      const options = Hunt.teachingMaterial(old, fact, bank, ["sock"], first);
      assert.deepEqual(Object.keys(options).sort(), (letter
        ? ["compare-sounds", "model-example", "picture-letter-bridge"] : ["compare-sounds", "model-example"]).sort());
      assert.equal(Hunt.formatForLevel(level), Lessons.soundFormat(level));
      for (const { entries, practice, check } of Object.values(options)) {
        assert.equal(check.activity, activity);
        assert.equal(check.level, level);
        assert.equal(practice.level, 1);
        assert.equal(practice.targets.length, 1);
        assert.equal(practice.choices.length, 2);
        const shown = [...entries, ...practice.targets, ...practice.choices.map(card => card.word)]
          .filter(entry => !entry.rule).map(entry => entry.id);
        const fresh = [...check.targets, ...check.choices.map(card => card.word)].filter(entry => !entry.rule);
        assert.ok(fresh.every(word => !shown.includes(word.id)));
        assert.equal(check.targets.length, level > 3 ? 2 : 1);
        assert.deepEqual(check.events, []);
        assert.equal(check.hints.size, 0);
      }
    }
  }
});

test("teaching material requires fresh feasible examples and X uses its written-letter association", () => {
  const board = Hunt.createBoard(Hunt.LETTER, 2, { ...bank, requested: ["X"], random: first });
  assert.deepEqual(Object.keys(Hunt.teachingMaterial(board, { target: "X" }, bank, [], first)), ["x-association"]);
  assert.equal(Hunt.teachingMaterial(board, { target: "X" }, { words: [], letters: [] }), null);
  const s = Hunt.createBoard(Hunt.LETTER, 2, { ...bank, requested: ["S"], random: first });
  assert.deepEqual(Object.keys(Hunt.teachingMaterial(s, { target: "S" }, bank, [], first)), ["model-example"]);
  const oneExample = { ...bank, words: bank.words.filter(word => word.letter !== "S" || word.id === "sun") };
  assert.ok(!Object.keys(Hunt.teachingMaterial(s, { target: "S" }, oneExample, [], first) || {}).length);
});

test("a Serve follow-up changes the guest arrangement with valid characters at every round", () => {
  for (let round = 1; round <= 4; round++) {
    const prior = Picnic.createBoard(Picnic.SERVE, round, { random: first });
    const previousGuests = prior.seats.map(seat => seat.character);
    const next = Picnic.createBoard(Picnic.SERVE, round, { random: first, previousGuests });
    const guests = next.seats.map(seat => seat.character);
    assert.notDeepEqual(guests, previousGuests);
    assert.equal(guests[0], "host");
    assert.equal(new Set(guests).size, guests.length);
    assert.ok(guests.every(Boolean));
    assert.equal(next.seats.length, prior.seats.length);
  }
});

test("Crab Path can wait for an online tutor after repeated obstacle taps and retains the device rule offline", () => {
  const Crab = require("../crab-pilot");
  const opening = Crab.createSessionAt(0, { random: first });
  const obstacle = Crab.adjacent[opening.current][0];
  const { x, y } = Crab.point(obstacle);
  const board = { ...opening, obstacles: { ...opening.obstacles, [obstacle]: "rock" },
    mask: opening.mask | (1 << obstacle), helpEvents: 2 };
  const online = Crab.step(board, x, y, false).session;
  assert.equal(online.helpEvents, 3);
  assert.equal(online.guided, false);
  assert.equal(Crab.step(board, x, y).session.guided, true);
});
