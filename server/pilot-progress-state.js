"use strict";

const { runId, soundTargetClasses } = require("./pilot-evidence");
const { singleType, stageFor } = require("../paint-progress");

const isBoard = activity => activity.startsWith("picnic-") || activity.startsWith("sound-");
const SandLetters = require("../sand-letters");
const isSequence = activity => activity === "sand-letters" || isBoard(activity) || activity === "tidy" || activity === "path";

function initialState(activity) {
  if (activity === "sand-letters") return SandLetters.initial();
  if (activity === "paint") return { counts: { one: 0, two: 0, random: 0 }, first: { one: [], two: [] } };
  if (activity === "puzzle") return { counts: { 9: 0, 16: 0 }, earned: {}, first: { 9: [], 16: [] } };
  if (activity === "tidy") return { group: 1, slots: {} };
  if (isBoard(activity)) return { runNumber: 1, finished: false, cleared: [], unlocked: [1] };
  return {};
}

// Paint and Puzzle grant credits in server acceptance order, including late offline play.
function recordCredit(state, attempt) {
  const { id, activity, childId, outcome, evidence } = attempt;
  if (outcome !== "completed") return;
  if (activity === "paint") {
    const played = evidence.stage;
    const before = state.counts[played];
    const stageBefore = stageFor(state.counts);
    state.counts[played]++;
    const stageAfter = stageFor(state.counts);
    const first = state.first[played];
    if (first && first.length < (played === "one" ? 3 : 2)) first.push(id);
    const credit = {
      attemptId: id, playedStage: played, completionCountBefore: before, completionCountAfter: before + 1,
      stageBefore, stageAfter, nextSingleType: stageAfter === "one" ? singleType(childId, state.counts.one) : null
    };
    if (stageBefore !== stageAfter) credit.thresholdAttemptIds = [
      ...(stageBefore === "one" ? state.first.one : []), ...(stageAfter === "random" ? state.first.two : [])
    ];
    return credit;
  }
  if (activity !== "puzzle" || evidence.pieces === 25) return;
  const { pieces, hints, activeMs } = evidence;
  const before = state.counts[pieces];
  const credited = hints === 0;
  const targetMs = pieces === 9 ? 300_000 : 600_000;
  const timed = credited && activeMs <= targetMs, tally = credited && before === 2;
  const unlocked = !state.earned[pieces] && (timed || tally);
  if (credited) {
    state.counts[pieces]++;
    if (state.first[pieces].length < 3) state.first[pieces].push({ id, at: attempt.endedAt });
  }
  if (unlocked) state.earned[pieces] = true;
  const credit = { targetMs, credited, before, after: state.counts[pieces] };
  if (unlocked) {
    const prior = tally ? state.first[pieces].slice(0, 2).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)) : [];
    Object.assign(credit, { nextPieces: pieces === 9 ? 16 : 25, timed, tally, attemptIds: [...prior.map(row => row.id), id] });
  }
  return credit;
}

function nextRound(activity, state) {
  const lastRound = activity === "picnic-serve" ? 4 : 6;
  for (let n = 1; n <= lastRound; n++) if (!state.cleared.includes(n)) return n;
  return null;
}

function include(list, value) {
  if (!list.includes(value)) list.push(value);
}

function qualifiedReadiness(activity, evidence, prior, required) {
  const { clean, hints, adaptiveFrom, firstIndependent, opportunities, readinessRuleVersion } = evidence;
  if (!clean || hints || prior.length !== 2 || prior.some(board => !board.clean || board.hints)) return false;
  const sound = activity.startsWith("sound-");
  if (readinessRuleVersion !== 2) {
    return !sound || (adaptiveFrom === required && new Set(prior.flatMap(board => board.targets)).size >= 2);
  }
  if (firstIndependent !== opportunities) return false;
  if (sound) return new Set(prior.flatMap(board => board.targetClasses || soundTargetClasses(activity, board.targets))).size >= 2;
  if (prior.some(board => board.firstIndependent !== 4)) return false;
  if (activity === "picnic-set") {
    return prior.every(board => board.basketOrder) && prior[0].basketOrder.join("|") !== prior[1].basketOrder.join("|");
  }
  return Boolean((prior[0].guestExemplar && prior[1].guestExemplar && prior[0].guestExemplar !== prior[1].guestExemplar) ||
    (prior[0].guestSeatId && prior[1].guestSeatId && prior[0].guestSeatId !== prior[1].guestSeatId));
}

// Inputs arrive in (endedAt, id) order. Scratch records live in SQLite and are scoped
// to one replay generation. A visit has at most 1000 board positions by validation.
function advanceSequence(state, attempt, scratch) {
  if (attempt.activity === "sand-letters") return SandLetters.progress(state, attempt, scratch);
  const { activity, outcome, evidence } = attempt;
  if (!isBoard(activity)) {
    if (outcome !== "completed") return;
    const tidy = activity === "tidy";
    const { group, circuit, practice, round, mistakes } = evidence;
    if (tidy && (practice || mistakes)) return;
    const key = tidy ? [group, circuit, attempt.runId].join(":") : attempt.runId;
    const run = scratch.get(key) || { mask: 0 };
    const bit = 1 << (round - 1);
    if (run.mask & bit) return;
    run.mask |= bit;
    if (round === (tidy ? 4 : 9)) run.terminal = { id: attempt.id, endedAt: attempt.endedAt, runId: attempt.runId };
    scratch.set(key, run);
    if (run.mask !== (tidy ? 15 : 511)) return;
    if (!tidy) return { key: attempt.runId, runs: [attempt.runId], terminalId: run.terminal.id };
    const groupKey = "group:" + group;
    const slots = scratch.get(groupKey) || {};
    const prior = slots[circuit];
    if (!prior || run.terminal.endedAt < prior.endedAt || (run.terminal.endedAt === prior.endedAt && run.terminal.id < prior.id)) {
      slots[circuit] = run.terminal;
      scratch.set(groupKey, slots);
    }
    return;
  }
  const { runNumber, visitId, boardInVisit, round, boardType, clean, adaptiveFrom, adaptiveTo } = evidence;
  if (runNumber === state.runNumber + 1 && state.finished) {
    state.runNumber = runNumber;
    state.cleared = [];
    state.finished = false;
  }
  if (runNumber !== state.runNumber) return;
  const source = boardType === "ordinary" ? round : (adaptiveFrom || round);
  const key = [runNumber, attempt.deviceId, visitId, source].join(":");
  const required = nextRound(activity, state);
  const sound = activity.startsWith("sound-");
  const unit = sound ? "level" : "round";
  const note = text => scratch.set("change:" + attempt.id, text);
  const visit = scratch.get(key) || { seen: [], boards: [], clean: 0, adaptiveAt: 0 };
  if (visit.seen.includes(boardInVisit)) return;
  visit.seen.push(boardInVisit);
  if (boardType === "practice" || outcome !== "completed") {
    if (boardType !== "ordinary") visit.adaptiveAt = Math.max(visit.adaptiveAt, boardInVisit);
    if (boardType === "practice" && adaptiveFrom && outcome === "completed") note(`Practiced a simpler board before returning to ${unit} ${adaptiveFrom}.`);
    scratch.set(key, visit);
    return;
  }
  scratch.set(key, visit);
  if (boardType === "readiness") {
    const allowed = sound ? [2, 3, 4] : activity === "picnic-set" ? [1, 2] : [1];
    if (!allowed.includes(source) || !state.unlocked.includes(source) ||
      (evidence.readinessRuleVersion === 2 ? source !== required : state.cleared.includes(source))) return;
    const prior = visit.boards.filter(board => board.position < boardInVisit && board.position > visit.adaptiveAt).slice(-2);
    visit.adaptiveAt = boardInVisit;
    scratch.set(key, visit);
    if (!clean || evidence.hints) {
      note(`The check included a mismatch or hint. Play continues at ${unit} ${adaptiveFrom}.`);
      return;
    }
    if (!qualifiedReadiness(activity, evidence, prior, required)) return;
    note(`Completed the independent check and advanced from ${unit} ${adaptiveFrom} to ${adaptiveTo}.`);
    for (let n = adaptiveFrom; n < adaptiveTo; n++) include(state.cleared, n);
    include(state.unlocked, adaptiveFrom + 1);
    include(state.unlocked, adaptiveTo);
    return;
  }
  if (!state.unlocked.includes(round)) return;
  const { hints, firstIndependent, targetClasses, targets, basketOrder, guestExemplar, guestSeatId } = evidence;
  visit.boards.push({ position: boardInVisit, clean, hints, firstIndependent, targetClasses, targets, basketOrder, guestExemplar, guestSeatId });
  if (clean) visit.clean++;
  scratch.set(key, visit);
  if (!clean || visit.clean !== 3 || (sound && round !== required)) return;
  if (round < (activity === "picnic-serve" ? 4 : 6)) {
    if (!state.cleared.includes(round)) {
      note(`Three mistake-free boards in one visit cleared ${unit} ${round}. The next ${unit} is ${round + 1}.`);
    }
    include(state.cleared, round);
    include(state.unlocked, round + 1);
  } else if (required === round) {
    include(state.cleared, round);
    state.finished = true;
    note(`Three mistake-free boards on the final ${unit} finished this activity run.`);
    return { key: attempt.runId, runs: [attempt.runId] };
  }
}

// Staged circuits can precede the lower-numbered group on other devices. Resolve one
// group per worker step and retain the reviewed fourth board from its third circuit.
function advanceTidyGroup(state, scratch) {
  const group = state.group;
  const slots = scratch.get("group:" + group) || {};
  state.slots = Object.fromEntries(Object.entries(slots).map(([slot, row]) => [slot, row.runId]));
  if (Object.keys(slots).length !== 3) return;
  state.group++;
  state.slots = {};
  return { key: `group-${group}`, runs: Object.values(slots).map(slot => slot.runId), terminalId: slots[3].id };
}

function playerProgress(childId, activity, state, preference) {
  if (activity === "sand-letters") return state;
  if (activity === "paint") {
    const stage = stageFor(state.counts);
    return { counts: state.counts, stage, singleType: stage === "one" ? singleType(childId, state.counts.one) : null };
  }
  if (activity === "puzzle") return { counts: state.counts, pieces: state.earned[16] ? 25 : state.earned[9] ? 16 : 9 };
  if (activity === "tidy") return { group: state.group, creditedSlots: Object.keys(state.slots).map(Number).sort((a, b) => a - b) };
  if (activity === "path") return { readiness: preference || { streak: [], pending: false } };
  if (!isBoard(activity)) return {};
  const { runNumber, finished } = state;
  return { runId: runId(childId, activity, runNumber), runNumber,
    previousRunId: runNumber > 1 ? runId(childId, activity, runNumber - 1) : null,
    finished, unlockedRounds: [...state.unlocked].sort((a, b) => a - b), clearedRounds: [...state.cleared].sort((a, b) => a - b),
    nextRequired: nextRound(activity, state), selectedRound: state.unlocked.includes(preference) ? preference : 1 };
}

module.exports = { initialState, recordCredit, isSequence, advanceSequence, advanceTidyGroup, playerProgress };
