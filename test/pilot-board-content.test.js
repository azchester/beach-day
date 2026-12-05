"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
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

test("Crab evidence separates an invalid tap, backtracking and following a shown hint", () => {
  let board = Crab.createSessionAt(0, { random: () => 0 });
  const start = board.crab;
  const invalid = Crab.step(board, start.x, start.y);
  assert.equal(invalid.outcome, "invalid");
  assert.equal(invalid.origin, invalid.target);
  board = invalid.session;
  const cue = Crab.requestHint(board);
  assert.equal(cue.guidanceCount, 1);
  const next = Crab.point(cue.target);
  const moved = Crab.step(cue.session, next.x, next.y);
  assert.equal(moved.followedCue, true);
  const backtrack = Crab.step(moved.session, start.x, start.y);
  assert.equal(backtrack.revisit, true);
  const evidence = Crab.evidence(shortestPath(backtrack.session));
  assert.equal(evidence.invalidTaps, 1);
  assert.equal(evidence.revisits, 2);
  assert.equal(evidence.hints, 1);
  assert.equal(evidence.extraMoves, 2);
  assert.equal(evidence.finalCell, evidence.goalCell);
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
  const { itemId, poolId } = state.practiceHint;
  const assisted = Tidy.drop(state, itemId, poolId);
  assert.equal(assisted.assisted, true);
  assert.equal(Tidy.evidence(assisted.session).firstAssisted, 1);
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
  const artDigests = new Set();
  for (const letter of letters) assert.equal(words.filter(word => word.letter === letter.id).length, letter.id === "X" ? 2 : 5);
  for (const entry of [...words, ...letters]) {
    if (entry.art) {
      const artwork = readFileSync(join(__dirname, "..", entry.art));
      assert.equal(artwork.toString("hex", 0, 8), "89504e470d0a1a0a");
      const digest = createHash("sha256").update(artwork).digest("hex");
      assert.ok(!artDigests.has(digest), entry.id + " duplicates another pictured word");
      artDigests.add(digest);
    }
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

test("Tidy distinguishes a canceled gesture from an independent mismatch and assisted correction", () => {
  let board = Tidy.createSession({ childId: "synthetic", random: () => 0 });
  const piece = Tidy.itemById(board, board.sandIds[0]);
  const wrong = board.pools.find(pool => !Tidy.accepts(piece, pool.id, board));
  board = Tidy.cancelPlacement(board);
  const mismatch = Tidy.drop(board, piece.id, wrong.id);
  assert.equal(mismatch.assisted, false);
  assert.equal(mismatch.response, 1);
  const cue = Tidy.hint(mismatch.session, piece.id);
  const corrected = Tidy.drop(cue.session, piece.id, cue.poolId);
  assert.equal(corrected.assisted, true);
  assert.equal(corrected.corrected, true);
  const evidence = Tidy.evidence(corrected.session);
  assert.equal(evidence.attempted, 1);
  assert.equal(evidence.cancellations, 1);
  assert.equal(evidence.mistakes, 1);
  assert.equal(evidence.hints, 1);
  assert.equal(evidence.assistedCorrections, 1);
  assert.equal(evidence.firstIndependent, 0);
  assert.equal(evidence.practiceCue, null);
});

test("Sound Hunt practice keeps a feasible mistaken contrast and changes the picture in a minimal bank", () => {
  const words = SoundContent.words.filter(word => ["cup", "kite", "dog"].includes(word.id));
  const make = previous => SoundHunt.createBoard(SoundHunt.PICTURE, 1, {
    words, requested: ["k"], contrast: "dog", previous, random: () => 0
  });
  const first = make();
  const second = make(first.signature);
  for (const board of [first, second]) {
    assert.equal(board.choices.find(card => card.target === -1).word.id, "dog");
    assert.deepEqual(SoundHunt.evidence(board).targetClasses, ["sound-6b"]);
  }
  assert.equal(first.targets[0].id, "cup");
  assert.equal(second.targets[0].id, "kite");
  assert.notEqual(first.signature, second.signature);
});

test("Sound practice deals fresh examples of the mistaken contrast while preserving its class", () => {
  const words = SoundContent.words.filter(word => ["cup", "kite", "cake", "dog", "doll", "drum"].includes(word.id));
  const board = SoundHunt.createBoard(SoundHunt.PICTURE, 1, {
    words, requested: ["k"], contrast: "dog", avoid: new Set(["cup", "dog"]), random: () => 0
  });
  const ids = [...board.targets.map(target => target.id), ...board.choices.map(choice => choice.word.id)];
  assert.ok(ids.includes("cake") && ids.includes("kite"));
  assert.ok(["drum", "doll"].includes(board.choices.find(choice => choice.target === -1).word.id));
});

test("Sound Hunt stores ordered choices, X recognition and answered choices separately from opportunities", () => {
  const { randomUUID } = require("node:crypto");
  const { validatedAttempt, runId } = require("../server/pilot-evidence");
  const { boardSummary } = require("../server/pilot-board-brief");
  const activity = SoundHunt.LETTER;
  const board = SoundHunt.createBoard(activity, 3, { requested: ["X"] });
  const events = [SoundHunt.hint(board)];
  for (const card of board.choices.filter(card => card.target === 0)) events.push(SoundHunt.answer(board, card.word.id));
  const now = Date.now(), childId = randomUUID();
  const attempt = {
    id: randomUUID(), childId, activity, runId: runId(childId, activity, 1), contentId: "level-3", contentVersion: 2,
    outcome: "completed", startedAt: now - 100, endedAt: now, events: events.map(event => ({ ...event, id: randomUUID() })),
    evidence: { ...SoundHunt.evidence(board), runNumber: 1, visitId: randomUUID(), boardInVisit: 3, boardType: "ordinary",
      round: 3, cleanBefore: 2, cleanAfter: 3, roundCleared: true }
  };
  const { evidence } = validatedAttempt(attempt, now);
  assert.deepEqual(evidence.choices, attempt.evidence.choices);
  assert.equal(evidence.letterRecognitionX, true);
  assert.equal(evidence.attempted, 2);
  assert.equal(evidence.firstAssisted, 1);
  assert.equal(evidence.firstIndependent, 1);
  assert.equal(evidence.cleanAfter, 3);
  assert.equal(evidence.roundCleared, true);
  assert.match(boardSummary(activity, evidence), /Recognized written X during single-target matching/);
  assert.match(boardSummary(activity, evidence), /Tried 2 pictures. On the first try, matched 1 without a hint/);
  assert.equal(validatedAttempt({ ...attempt, contentVersion: 1 }, now).evidence.choices, undefined);
});

test("Tidy upload keeps the offered pieces, ordered pools, failed-board links and practice transition", () => {
  const { validatedAttempt } = require("../server/pilot-evidence");
  const { randomUUID } = require("node:crypto");
  const childId = randomUUID();
  const runId = randomUUID();
  const now = Date.now();
  let board = Tidy.createSession({ childId });
  const save = (state, previousAttemptId) => validatedAttempt({
    activity: "tidy", contentId: "tidy-1-1", contentVersion: 2, outcome: "completed",
    id: randomUUID(), childId, runId, startedAt: now - 100, endedAt: now, events: [],
    evidence: { ...Tidy.evidence(state), previousAttemptId }
  }, now);
  const first = save(tidyFinish(board, 1));
  assert.equal(first.evidence.transition, "retry");
  board = Tidy.advance(tidyFinish(board, 1));
  const second = save(tidyFinish(board, 1), first.id);
  assert.equal(second.evidence.transition, "practice");
  assert.equal(second.evidence.missesAfter, 2);
  assert.equal(second.evidence.previousAttemptId, first.id);
  board = Tidy.advance(tidyFinish(board, 1));
  const practice = save(tidyFinish(board), second.id);
  assert.equal(practice.evidence.role, "practice");
  assert.deepEqual(practice.evidence.items.map(item => item.id), board.trayOrder);
  assert.deepEqual(practice.evidence.pools.map(pool => pool.criteria), board.pools.map(pool => pool.criteria));
  assert.deepEqual(practice.evidence.pairOrder, Tidy.savedPairOrder(childId));
  assert.equal(practice.evidence.transition, "return-from-practice");
  assert.equal(practice.evidence.missesAfter, 0);
  board = Tidy.advance(tidyFinish(board));
  assert.equal(save(tidyFinish(board), practice.id).evidence.role, "retry-after-practice");
});

test("Out-of-order rounds preserve full runs and replay groups while incomplete runs stay pending", () => {
  const { activityCompletions, gameProgress } = require("../server/pilot-progress");
  const tidy = [];
  for (let group = 1; group <= 2; group++) {
    for (let circuit = 1; circuit <= 3; circuit++) {
      for (let round = 1; round <= 4; round++) tidy.push({ id: String(tidy.length), outcome: "completed",
        runId: group + "-" + circuit, endedAt: tidy.length, evidence: { group, circuit, round } });
    }
  }
  const late = tidy.splice(3, 1)[0];
  tidy.reverse();
  assert.equal(activityCompletions(tidy, "tidy").length, 0);
  assert.deepEqual(gameProgress("child", "tidy", tidy).creditedSlots, [2, 3]);
  const both = activityCompletions([...tidy, late], "tidy");
  assert.deepEqual(both.map(entry => entry.key), ["group-1", "group-2"]);
  assert.deepEqual(both.map(entry => entry.attempt.runId), ["1-3", "2-3"]);
  const crab = Array.from({ length: 9 }, (_, index) => ({ runId: "playthrough", outcome: "completed",
    evidence: { round: 9 - index } }));
  assert.equal(activityCompletions(crab.slice(0, 8), "path").length, 0);
  assert.equal(activityCompletions(crab, "path")[0].attempt.evidence.round, 9);
});

test("Family Sound Hunt uses reviewed pair versions and letter cues, while synthetic play retains the entire offline bank", () => {
  const { checkSoundApprovals } = require("../scripts/check-sound-approvals");
  const approved = checkSoundApprovals(undefined, true);
  const trial = { words: {}, letters: {} };
  for (const entry of SoundContent.words.filter(word => ["sun", "sock", "dog"].includes(word.id))) {
    trial.words[entry.id] = { version: entry.version, record: "synthetic-review",
      artSha256: createHash("sha256").update(readFileSync(join(__dirname, "..", entry.art))).digest("hex"),
      audioSha256: createHash("sha256").update(readFileSync(join(__dirname, "..", entry.audio))).digest("hex") };
  }
  assert.equal(SoundContent.available(true, trial).words.length, 127);
  const prior = structuredClone(trial);
  prior.words.sun.version = 2;
  prior.words.sun.audioSha256 = createHash("sha256")
    .update(readFileSync(join(__dirname, "../assets/sound-hunt/word-sun.wav"))).digest("hex");
  const mixed = checkSoundApprovals(prior).words;
  assert.equal(mixed.find(word => word.id === "sun").audio, "assets/sound-hunt/word-sun.wav");
  assert.equal(mixed.find(word => word.id === "sock").audio, "assets/sound-hunt/voice-2/word-sock.wav");
  assert.equal(SoundContent.available(true, prior).words.find(word => word.id === "sun").version, 3);
  for (const activity of [SoundHunt.PICTURE, SoundHunt.LETTER]) {
    for (let level = 1; level <= 6; level++) {
      assert.ok(SoundHunt.createBoard(activity, level, approved), `Family board for ${activity} level ${level}`);
    }
  }
  const partial = checkSoundApprovals(trial);
  const picture = SoundHunt.createBoard(SoundHunt.PICTURE, 1, partial);
  assert.ok(picture);
  assert.equal(SoundHunt.createBoard(SoundHunt.LETTER, 1, partial), null);
  const cue = SoundContent.letters.find(letter => letter.id === "S");
  trial.letters.S = { version: cue.version, record: "synthetic-audio-review",
    audioSha256: createHash("sha256").update(readFileSync(join(__dirname, "..", cue.audio))).digest("hex") };
  const letters = checkSoundApprovals(trial);
  const board = SoundHunt.createBoard(SoundHunt.LETTER, 1, letters);
  assert.equal(board.targets[0].id, "S");
  assert.equal(board.choices.find(choice => choice.target === -1).word.id, "dog");
  trial.words.sun.audioSha256 = "0".repeat(64);
  assert.throws(() => checkSoundApprovals(trial), /changed since review/);
  trial.words.sun.version = 0;
  assert.equal(SoundContent.available(false, trial).words.some(word => word.id === "sun"), false);
});
