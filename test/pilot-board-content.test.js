"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const Crab = require("../crab-pilot");
const CrabCollection = require("../crab-boards");
const Tidy = require("../tidy-pilot");
const SoundHunt = require("../sound-hunt");
const SoundContent = require("../sound-hunt-content");

function shortestPath(session) {
  let played = session;
  for (const cell of Crab.route(played.current, played.opening.goal, played.mask).slice(1)) {
    const { x, y } = Crab.point(cell);
    const result = Crab.step(played, x, y);
    assert.equal(result.ok, true);
    played = result.session;
  }
  return played;
}

test("Every bundled Crab Path opening and second-round state covers all possible routes", () => {
  function verify(board, mask, options) {
    assert.ok(options.length);
    const union = Crab.blocked(options.flatMap(option => option.pair));
    assert.equal(Crab.route(board.start, board.goal, mask | union), null);
    for (const option of options) {
      assert.equal(new Set(option.pair).size, 2);
      assert.ok(option.pair.every(cell => cell !== board.start && cell !== board.goal &&
        cell !== board.entrance && !(mask & (1 << cell))));
      const changed = Crab.route(board.start, board.goal, mask | Crab.blocked(option.pair));
      assert.ok(changed.length <= 11);
      if (option.hard) assert.ok(changed.length === 10 || changed.length === 11);
    }
  }
  for (const [layout, openings] of CrabCollection.openings.entries()) {
    for (const opening of openings) {
      const mask = Crab.blocked(opening.obstacles);
      assert.ok(Crab.route(opening.start, opening.goal, mask).length <= 11);
      if (layout === 2) {
        assert.ok(Crab.edge.includes(opening.goal));
        assert.ok(Crab.center.includes(opening.start));
        assert.deepEqual(Crab.adjacent[opening.goal].filter(cell => !opening.obstacles.includes(cell)), [opening.entrance]);
      }
      verify(opening, mask, opening.next);
      for (const option of opening.next) verify(opening, mask | Crab.blocked(option.pair), option.next);
      if (opening.check) verify(opening, mask, opening.next.filter(entry => entry.hard));
    }
  }
});

test("Crab Path advances 0→2→4 obstacles and preserves endpoints until a layout changes", () => {
  let board = Crab.createSessionAt(0, { random: () => 0 });
  const counts = [];
  for (let index = 0; index < 9; index++) {
    const current = board.opening;
    const old = Object.keys(board.obstacles).map(Number);
    assert.equal(board.levelIndex, index);
    counts.push(old.length);
    board = shortestPath(board);
    assert.equal(board.complete, true);
    if (index < 8) {
      const completedRoute = Crab.eraseLoops(board.moves).slice(1, -1);
      board = Crab.advance(board, () => 0);
      if (index % 3 < 2) {
        assert.equal(board.opening, current);
        assert.ok(board.selectedPair.some(cell => completedRoute.includes(cell)));
        assert.ok(old.every(cell => Object.hasOwn(board.obstacles, cell)));
      }
    }
  }
  assert.deepEqual(counts.slice(0, 6), [0, 2, 4, 2, 4, 6]);
  assert.equal(counts[7] - counts[6], 2);
  assert.equal(counts[8] - counts[7], 2);
});

test("Crab guidance counts separate shown cues, restricts moves, and resets on advance", () => {
  let board = Crab.createSessionAt(0, { random: () => 0 });
  const cue = Crab.requestHint(board);
  assert.equal(cue.shown, true);
  assert.equal(Crab.requestHint(cue.session).shown, false);
  board = Crab.clearHint(cue.session);
  board = Crab.clearHint(Crab.requestHint(board).session);
  board = Crab.requestHint(board).session;
  assert.equal(board.guided, true);
  assert.equal(board.hintCount, 3);
  assert.equal(Crab.legalMoves(board).length, 1);
  const invalid = Crab.step(board, board.crab.x, board.crab.y);
  assert.equal(invalid.outcome, "guided-ignored");
  board = Crab.advance(shortestPath(board), () => 0);
  assert.equal(board.guided, false);
  assert.equal(board.hintCount, 0);
  assert.deepEqual(Crab.eraseLoops([11, 10, 4, 10, 9, 8, 7, 6]), [11, 10, 9, 8, 7, 6]);
});

test("Two independently completed Crab detours queue and consume the next certified harder check", () => {
  let board = Crab.createSessionAt(0, { random: () => 0 });
  board = Crab.advance(shortestPath(board), () => 0);
  board = Crab.recordDetour(shortestPath(board), "detour-one");
  assert.deepEqual(board.readiness.streak, ["detour-one"]);
  board = Crab.advance(board, () => 0);
  board = Crab.recordDetour(shortestPath(board), "detour-two");
  assert.deepEqual(board.readiness.pending, ["detour-one", "detour-two"]);
  board = Crab.advance(board, () => 0);
  assert.equal(board.levelIndex, 3);
  assert.equal(board.hardCheck, false);
  board = Crab.advance(shortestPath(board), () => 0);
  assert.equal(board.hardCheck, true);
  assert.deepEqual(board.attemptLinks, ["detour-one", "detour-two"]);
  assert.equal(board.readiness.pending, false);
});

function tidyFinish(board, misses = 0) {
  let state = board;
  if (misses) {
    const piece = state.items[0];
    const wrong = state.pools.find(pool => !Tidy.accepts(piece, pool.id, state));
    for (let count = 0; count < misses; count++) state = Tidy.drop(state, piece.id, wrong.id).session;
  }
  for (const piece of state.items) {
    const pool = state.pools.find(pool => Tidy.accepts(piece, pool.id, state));
    state = Tidy.drop(state, piece.id, pool.id).session;
  }
  assert.equal(state.complete, true);
  return state;
}

test("Tidy ships distinct six-piece collections with every two-attribute pool covered", () => {
  assert.equal(Tidy.collections.length, 2);
  for (const collection of Tidy.collections) {
    assert.equal(collection.length, 6);
    for (const kind of ["rock", "sandcastle", "shell"]) {
      const pieces = collection.filter(piece => piece.kind === kind);
      for (const field of ["variant", "color", "size"]) assert.equal(new Set(pieces.map(piece => piece[field])).size, 2);
    }
    for (const pair of Tidy.PAIRS) {
      const pools = Tidy.makePools(pair);
      assert.ok(pools.every(pool => collection.some(piece => Tidy.accepts(piece, pool.id, { pools }))));
      assert.ok(collection.every(piece => pools.filter(pool => Tidy.accepts(piece, pool.id, { pools })).length === 1));
    }
    for (const piece of collection) assert.equal(readFileSync(join(__dirname, "..", piece.art)).toString("hex", 0, 8), "89504e470d0a1a0a");
  }
});

test("Two completed mismatch boards produce practice that includes the mismatched item and a 2×2 contrast", () => {
  const childId = "sample";
  let state = Tidy.createSession({ childId, random: () => 0 });
  for (let index = 0; index < 3; index++) state = Tidy.advance(tidyFinish(state), () => 0);
  const original = state.items;
  const pools = state.pools;
  state = Tidy.advance(tidyFinish(state, 2), () => 0);
  assert.equal(state.misses, 1);
  assert.equal(state.practice, false);
  state = Tidy.advance(tidyFinish(state, 1), () => 0);
  assert.equal(state.practice, true);
  assert.equal(state.items.length, 4);
  assert.equal(state.pools.length, 4);
  assert.ok(state.items.some(piece => piece.id === original[0].id));
  assert.ok(state.practiceHint);
  state = Tidy.advance(tidyFinish(state, 1), () => 0);
  assert.equal(state.misses, 0);
  assert.deepEqual(state.items, original);
  assert.deepEqual(state.pools, pools);
  assert.equal(state.practice, false);
});

test("Tidy advances only after four clean rounds per circuit and three distinct slots", () => {
  const childId = "same-profile";
  const order = Tidy.savedPairOrder(childId);
  assert.deepEqual(order, Tidy.savedPairOrder(childId));
  let state = Tidy.createSession({ childId, random: () => 0 });
  for (let slot = 1; slot <= 3; slot++) {
    assert.equal(state.circuit, slot);
    assert.deepEqual(state.pair, order[slot - 1]);
    for (let round = 1; round <= 4; round++) {
      state = tidyFinish(state);
      assert.equal(state.circuitComplete, round === 4);
      assert.equal(state.groupComplete, round === 4 && slot === 3);
      state = Tidy.advance(state, () => 0);
    }
  }
  assert.equal(state.group, 2);
  assert.equal(state.circuit, 1);
});

test("Sound Hunt ships 127 distinct art and word IDs and 26 nonempty local cue files", () => {
  const { words, letters } = SoundContent;
  assert.equal(words.length, 127);
  assert.equal(letters.length, 26);
  assert.equal(new Set(words.map(word => word.id)).size, 127);
  assert.equal(new Set(words.map(word => word.art)).size, 127);
  for (const letter of letters) assert.equal(words.filter(word => word.letter === letter.id).length, letter.id === "X" ? 2 : 5);
  for (const entry of [...words, ...letters]) {
    if (entry.art) assert.equal(readFileSync(join(__dirname, "..", entry.art)).toString("hex", 0, 8), "89504e470d0a1a0a");
    const cue = readFileSync(join(__dirname, "..", entry.audio));
    assert.equal(cue.toString("ascii", 0, 4), "RIFF");
    assert.ok(cue.length > 4000);
    assert.ok(cue.subarray(44).some(byte => byte !== 0));
  }
});

test("Sound Hunt feasible content never accepts overlapping letter pairs or oversized X quotas", () => {
  const { LETTER, PICTURE, feasiblePlans, createBoard } = SoundHunt;
  for (const pair of [["C", "K"], ["K", "Q"], ["C", "Q"], ["E", "X"], ["X", "Z"]]) {
    assert.equal(feasiblePlans(LETTER, 6, undefined, pair).length, 0);
  }
  for (const activity of [LETTER, PICTURE]) {
    for (let level = 1; level <= 6; level++) {
      const plans = feasiblePlans(activity, level);
      assert.ok(plans.length);
      for (const plan of plans) {
        const offset = Number(activity === PICTURE);
        for (const quota of plan.quotas) {
          for (const [index, group] of plan.groups.entries()) {
            assert.ok(group.words.length >= quota[index] + offset);
            if (activity === LETTER && group.id === "X") assert.ok(quota[index] <= 2);
          }
          if (plan.groups.length === 2) {
            const [a, b] = plan.groups;
            assert.ok([...a.sounds].every(sound => !b.sounds.has(sound)));
          } else assert.ok(plan.distractors.every(word => !plan.groups[0].sounds.has(word.phoneme)));
        }
      }
      const board = createBoard(activity, level, { random: () => 0 });
      const next = createBoard(activity, level, { random: () => 0, previous: board.signature });
      assert.notEqual(next.signature, board.signature);
      const wordIds = [...board.targets.filter(entry => !entry.rule).map(entry => entry.id), ...board.choices.map(entry => entry.word.id)];
      assert.equal(new Set(wordIds).size, wordIds.length);
    }
  }
  const matching = SoundContent.words.filter(word => ["cup", "kite", "dog"].includes(word.id));
  const board = createBoard(PICTURE, 1, { words: matching, requested: ["k"], random: () => 0 });
  assert.equal(board.targets[0].id, "cup");
  assert.equal(board.choices.find(choice => choice.target === 0).word.id, "kite");
  const xBoard = createBoard(LETTER, 3, { requested: ["X"], random: () => 0 });
  assert.deepEqual(xBoard.choices.filter(choice => choice.target === 0).map(choice => choice.word.id), ["x-ray", "xylophone"]);
});

test("Sound Hunt ignores canceled drags, preserves hint attribution and records independent corrections", () => {
  const { LETTER, answer, hint, createBoard, evidence } = SoundHunt;
  const board = createBoard(LETTER, 4, { requested: ["A", "F"], random: () => 0 });
  const cue = hint(board);
  const other = board.choices.find(choice => choice.word.id !== cue.itemId);
  assert.equal(answer(board, other.word.id, -1).outcome, "canceled");
  assert.equal(answer(board, other.word.id, 1 - other.target).outcome, "wrong-target");
  const correction = answer(board, other.word.id, other.target);
  assert.equal(correction.corrected, true);
  assert.equal(correction.assisted, false);
  const hinted = board.choices.find(choice => choice.word.id === cue.itemId);
  assert.equal(answer(board, hinted.word.id, hinted.target).assisted, true);
  assert.equal(evidence(board).accepted, 2);
  assert.equal(evidence(board).mistakes, 1);
  assert.equal(board.complete, true);
});
