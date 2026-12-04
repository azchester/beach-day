"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const Picnic = require("../picnic");
const { SET, SERVE } = Picnic;

function missing(board) {
  return Picnic.zones(board).filter(zone => !zone.occupied);
}

function finish(board) {
  for (const zone of missing(board)) assert.equal(Picnic.place(board, zone.item, zone, "tap").result, "accepted");
  assert.equal(board.complete, true);
  return board;
}

function run() {
  return { cleared: new Set(), unlocked: new Set([1]), finished: false };
}

test("Set a Place guides, the missing-item bag, and random missing-count limits", () => {
  const rounds = Array.from({ length: 6 }, (_, index) => Picnic.createBoard(SET, index + 1, { random: () => 0 }));
  assert.deepEqual(rounds.map(board => board.guidance), ["example", "dimmed", "outline", "none", "prefilled", "prefilled"]);
  assert.equal(rounds[0].seats[0].reference, true);
  assert.deepEqual(rounds.map(board => missing(board).length), [4, 4, 4, 4, 1, 1]);
  assert.equal(missing(Picnic.createBoard(SET, 6, { random: () => 0.999 })).length, 4);
  let bag = [];
  const items = new Set();
  for (let index = 0; index < 4; index++) {
    const board = Picnic.createBoard(SET, 5, { bag, random: () => 0 });
    bag = board.nextBag;
    items.add(missing(board)[0].item);
  }
  assert.equal(items.size, 4);
});

test("Serve creates distinct guests, a new arrival, and allows an empty host", () => {
  const arrival = Picnic.createBoard(SERVE, 3, { random: () => 0 });
  assert.deepEqual(arrival.seats.map(seat => seat.arrival), [false, false, true]);
  assert.equal(missing(arrival).length, 4);
  const allEmpty = Picnic.createBoard(SERVE, 4, { random: () => 0 });
  const allButOne = Picnic.createBoard(SERVE, 4, { random: () => 0.999 });
  assert.equal(allEmpty.seats.length, 3);
  assert.equal(allButOne.seats.length, 4);
  assert.equal(new Set(allButOne.seats.map(seat => seat.character)).size, 4);
  assert.equal(missing(allEmpty).length, 12);
  assert.equal(missing(allButOne).length, 4);
  assert.equal(missing(allButOne)[0].seatId, "seat-0");
  const forks = missing(allEmpty).filter(zone => zone.item === "fork");
  assert.equal(Picnic.place(allEmpty, "fork", forks[1], "tap").result, "accepted");
  const partialSeat = Picnic.place(allEmpty, "fork", forks[1], "tap");
  assert.equal(partialSeat.result, "occupied");
  assert.equal(partialSeat.completeSeat, false);
  for (const zone of missing(allEmpty).filter(zone => zone.seatId === forks[1].seatId)) {
    assert.equal(Picnic.place(allEmpty, zone.item, zone, "tap").result, "accepted");
  }
  assert.equal(Picnic.place(allEmpty, "fork", forks[1], "tap").completeSeat, true);
  assert.equal(Picnic.place(allEmpty, "cup", forks[0], "tap").result, "wrong-item");
  finish(allEmpty);
  assert.equal(Picnic.boardEvidence(allEmpty).clean, false);
  assert.equal(Picnic.boardEvidence(allEmpty).seatsCompleted.length, 3);
});

test("Silhouette coverage enforces 75%, ignores transparent area and resolves canceled input", () => {
  const board = Picnic.createBoard(SET, 4);
  const targets = missing(board);
  const plate = targets.find(zone => zone.item === "plate");
  const napkin = targets.find(zone => zone.item === "napkin");
  const edge = napkin.y + napkin.height / 2;
  assert.equal(Picnic.coverage("napkin", { x: napkin.x, y: edge - 10 }, napkin), 0.75);
  assert.ok(Math.abs(Picnic.coverage("napkin", { x: napkin.x, y: edge - 9.6 }, napkin) - 0.74) < 1e-10);
  assert.equal(Picnic.place(board, "napkin", null, "cancel").result, "canceled");
  assert.equal(board.mistakes, 0);
  assert.equal(Picnic.coverage("napkin", plate, plate), 1);
  assert.equal(Picnic.place(board, "napkin", plate, "drag").result, "wrong-item");
  assert.equal(Picnic.place(board, "napkin", { x: napkin.x, y: edge - 9.6 }, "drag").result, "insufficient-overlap");
  assert.equal(Picnic.place(board, "napkin", { x: napkin.x, y: edge - 10 }, "drag").result, "accepted");
  for (const zone of missing(board)) assert.equal(Picnic.coverage(zone.item, zone, zone), 1);
});

test("A hint affects only its exact seat and item and earns ordinary credit after a clean finish", () => {
  const board = Picnic.createBoard(SERVE, 4, { random: () => 0 });
  const cue = Picnic.hint(board, "fork");
  const secondFork = missing(board).find(zone => zone.item === "fork" && zone.seatId !== cue.seatId);
  assert.equal(Picnic.place(board, "fork", secondFork, "tap").assisted, false);
  const cued = missing(board).find(zone => zone.id === cue.zoneId);
  assert.equal(Picnic.place(board, "fork", cued, "tap").assisted, true);
  const visit = { clean: 2 };
  finish(board);
  assert.equal(Picnic.applyBoard(run(), visit, board).cleared, true);
  assert.equal(Picnic.boardEvidence(board).hints, 1);
});

test("Each standard run completes only after three clean boards at every round of that run", () => {
  for (const activity of [SET, SERVE]) {
    const state = run();
    for (let round = 1; round <= Picnic.LAST[activity]; round++) {
      const visit = { clean: 0 };
      for (let turn = 1; turn <= 3; turn++) {
        const board = finish(Picnic.createBoard(activity, round));
        assert.equal(Picnic.applyBoard(state, visit, board).finished, round === Picnic.LAST[activity] && turn === 3);
      }
    }
    assert.equal(state.cleared.size, Picnic.LAST[activity]);
    assert.equal(state.finished, true);
  }
});

test("Separate visits and prior run coverage do not contribute terminal credit", () => {
  const state = run();
  const round = 6;
  for (const count of [2, 1, 3]) {
    const visit = { clean: 0 };
    for (let turn = 0; turn < count; turn++) {
      const result = Picnic.applyBoard(state, visit, finish(Picnic.createBoard(SET, round)));
      assert.notEqual(result.finished, true);
    }
    assert.equal(state.cleared.has(round), count === 3);
  }
});

test("Two tablets derive one logical run identity, which differs by mode, child and replay", async () => {
  const child = "12345678-9abc-4def-8123-123456789abc";
  const first = await Picnic.runId(child, SET, 1);
  const digest = createHash("sha256").update(`snapdly:picnic:${child}:${SET}:1`).digest("hex");
  assert.equal(first, `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-${((parseInt(digest[16], 16) & 3) | 8).toString(16)}${digest.slice(17, 20)}-${digest.slice(20, 32)}`);
  assert.equal(first, await Picnic.runId(child, SET, 1));
  assert.notEqual(first, await Picnic.runId(child, SET, 2));
  assert.notEqual(first, await Picnic.runId(child, SERVE, 1));
  assert.notEqual(first, await Picnic.runId("different-child", SET, 1));
});

test("A new guest's first placement, support and initially completed places reach the caregiver brief", () => {
  const { randomUUID } = require("node:crypto");
  const { validatedAttempt, runId } = require("../server/pilot-evidence");
  const { boardSummary } = require("../server/pilot-board-brief");
  const childId = randomUUID();
  const now = Date.now();
  const board = Picnic.createBoard(SERVE, 3);
  const cue = Picnic.hint(board, "cup");
  finish(board);
  const events = board.events.map(event => ({
    id: randomUUID(), action: event.action, itemId: event.item, seatId: event.seatId,
    slotId: event.zoneId?.replace(":", "-"), gesture: event.input, outcome: event.result || "shown",
    response: event.response, assisted: event.assisted, corrected: event.corrected
  }));
  const attempt = {
    id: randomUUID(), childId, runId: runId(childId, SERVE, 1), activity: SERVE, contentId: "round-3",
    contentVersion: 2, outcome: "completed", startedAt: now - 100, endedAt: now, events,
    evidence: { ...Picnic.boardEvidence(board), round: 3, runNumber: 1, boardType: "ordinary", visitId: randomUUID(), boardInVisit: 1 }
  };
  const { evidence } = validatedAttempt(attempt, now);
  assert.deepEqual(evidence.seats.map(seat => seat.startsComplete), [true, true, false]);
  assert.equal(cue.seatId, evidence.seats.find(seat => seat.arrival).id);
  assert.equal(evidence.arrivalStartedBeforeHint, false);
  assert.equal(evidence.firstAssisted, 1);
  assert.deepEqual(evidence.independentItems.sort(), ["fork", "napkin", "plate"]);
  assert.match(boardSummary(SERVE, evidence), /Finished 1 guest setting. Started the new guest’s setting after a hint/);
  assert.match(boardSummary(SERVE, evidence), /matched 3 without a hint and 1 with a hint/);
  assert.equal(validatedAttempt({ ...attempt, contentVersion: 1 }, now).evidence.seats, undefined);
});

test("Only solo round identifiers qualify for Picnic uploads and trend comparisons", () => {
  const { randomUUID } = require("node:crypto");
  const { validatedAttempt, runId } = require("../server/pilot-evidence");
  const { comparableTrend } = require("../server/pilot-brief");
  const childId = randomUUID();
  const now = Date.now();
  const attempt = {
    id: randomUUID(), childId, runId: runId(childId, SET, 1), activity: SET, contentId: "round-1",
    contentVersion: 2, outcome: "completed", startedAt: now - 100, endedAt: now, events: [],
    evidence: { round: 1, runNumber: 1, visitId: randomUUID(), boardInVisit: 1, boardType: "practice",
      opportunities: 2, accepted: 2, independent: 0 }
  };
  const solo = validatedAttempt(attempt, now);
  assert.ok(solo);
  const retiredContentId = "retired-board";
  assert.equal(validatedAttempt({ ...attempt, contentId: retiredContentId }, now), null);
  const history = ["2026-12-01", "2026-12-02"].map(playDate => ({ ...solo, playDate }));
  assert.ok(comparableTrend(history));
  assert.equal(comparableTrend(history.map(row => ({ ...row, contentId: retiredContentId }))), null);
});
