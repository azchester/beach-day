"use strict";

const { runId, soundTargetClasses } = require("./pilot-evidence");
const SandLetters = require("../sand-letters");
const { singleType, stageFor } = require("../paint-progress");

function boardRuns(attempts, activity, changes) {
  const lastRound = activity === "picnic-serve" ? 4 : 6;
  const sound = activity.startsWith("sound-");
  const unit = sound ? "level" : "round";
  const state = new Map();
  const visits = new Map();
  const unlockedRounds = new Set([1]);
  const completions = [];
  for (const attempt of attempts) {
    const evidence = attempt.evidence;
    const { runNumber, visitId, boardInVisit, round, boardType, clean, hints, adaptiveFrom, adaptiveTo,
      firstIndependent, opportunities } = evidence;
    const predecessor = state.get(runNumber - 1);
    if (runNumber > 1 && !predecessor?.terminal) continue;
    if (!state.has(runNumber)) state.set(runNumber, { rounds: new Set(), terminal: null });
    const run = state.get(runNumber);
    const nextRequired = Array.from({ length: lastRound }, (_, i) => i + 1).find(value => !run.rounds.has(value));
    const key = [attempt.deviceId, runNumber, visitId, boardType === "ordinary" ? round : (adaptiveFrom || round)].join(":");
    if (!visits.has(key)) visits.set(key, { seen: new Set(), boards: new Map(), cleanCount: 0, adaptiveAt: 0 });
    const visit = visits.get(key);
    if (visit.seen.has(boardInVisit)) continue;
    visit.seen.add(boardInVisit);
    if (boardType === "practice" || attempt.outcome !== "completed") {
      if (boardType !== "ordinary") visit.adaptiveAt = Math.max(visit.adaptiveAt, boardInVisit);
      if (changes && boardType === "practice" && adaptiveFrom && attempt.outcome === "completed") {
        changes.set(attempt.id, `Practiced a simpler board before returning to ${unit} ${adaptiveFrom}.`);
      }
      continue;
    }
    if (boardType === "readiness") {
      const sourceAllowed = activity === "picnic-set" ? [1, 2] : activity === "picnic-serve" ? [1] : [2, 3, 4];
      const strict = evidence.readinessRuleVersion === 2;
      if (!sourceAllowed.includes(adaptiveFrom) || !unlockedRounds.has(adaptiveFrom) ||
        (strict ? adaptiveFrom !== nextRequired : run.rounds.has(adaptiveFrom))) continue;
      const prior = [...visit.boards.entries()].filter(([index]) => index < boardInVisit && index > visit.adaptiveAt)
        .slice(-2).map(([, board]) => board);
      visit.adaptiveAt = boardInVisit;
      if (!clean || hints) {
        if (changes) changes.set(attempt.id, `The check included a mismatch or hint. Play continues at ${unit} ${adaptiveFrom}.`);
        continue;
      }
      if (prior.length !== 2 || prior.some(board => !board.clean || board.hints)) continue;
      if (strict) {
        if (firstIndependent !== opportunities) continue;
        if (sound && new Set(prior.flatMap(board => board.targetClasses || soundTargetClasses(activity, board.targets))).size < 2) continue;
        if (!sound && prior.some(board => board.firstIndependent !== 4)) continue;
        if (activity === "picnic-set" && (prior.some(board => !board.basketOrder) ||
          prior[0].basketOrder.join("|") === prior[1].basketOrder.join("|"))) continue;
        if (activity === "picnic-serve") {
          const [previous, last] = prior;
          const variedGuest = previous.guestExemplar && last.guestExemplar && previous.guestExemplar !== last.guestExemplar;
          const variedSeat = previous.guestSeatId && last.guestSeatId && previous.guestSeatId !== last.guestSeatId;
          if (!variedGuest && !variedSeat) continue;
        }
      } else if (sound && (adaptiveFrom !== nextRequired || new Set(prior.flatMap(board => board.targets)).size < 2)) {
        continue;
      }
      if (changes) changes.set(attempt.id, `Completed the independent check and advanced from ${unit} ${adaptiveFrom} to ${adaptiveTo}.`);
      for (let covered = adaptiveFrom; covered < adaptiveTo; covered++) run.rounds.add(covered);
      unlockedRounds.add(adaptiveFrom + 1);
      unlockedRounds.add(adaptiveTo);
      continue;
    }
    if (!unlockedRounds.has(round)) continue;
    visit.boards.set(boardInVisit, evidence);
    if (clean) visit.cleanCount++;
    if (!clean || visit.cleanCount !== 3 || (sound && round !== nextRequired)) continue;
    if (round < lastRound) {
      if (changes && !run.rounds.has(round)) changes.set(attempt.id,
        `Three mistake-free boards in one visit cleared ${unit} ${round}. The next ${unit} is ${round + 1}.`);
      run.rounds.add(round);
      unlockedRounds.add(round + 1);
      continue;
    }
    const priorRoundsCovered = Array.from({ length: lastRound - 1 }, (_, i) => i + 1).every(value => run.rounds.has(value));
    if (!run.terminal && priorRoundsCovered) {
      run.rounds.add(round);
      run.terminal = attempt;
      if (changes) changes.set(attempt.id, `Three mistake-free boards on the final ${unit} finished this activity run.`);
      completions.push({ key: attempt.runId, attempt });
    }
  }
  return { state, unlockedRounds: [...unlockedRounds].sort((a, b) => a - b), completions };
}

function tidyRuns(attempts) {
  const circuits = new Map();
  for (const attempt of attempts) {
    const { group, circuit, practice, round, mistakes } = attempt.evidence;
    if (attempt.outcome !== "completed" || practice || mistakes) continue;
    const key = [group, circuit, attempt.runId].join(":");
    if (!circuits.has(key)) circuits.set(key, new Map());
    const rounds = circuits.get(key);
    if (!rounds.has(round)) rounds.set(round, attempt);
  }
  // Assemble each device's own four-round circuit before resolving shared slots.
  const staged = new Map();
  for (const rounds of circuits.values()) {
    if (rounds.size !== 4) continue;
    const finish = rounds.get(4);
    const { group, circuit } = finish.evidence;
    if (!staged.has(group)) staged.set(group, new Map());
    const slots = staged.get(group);
    const prior = slots.get(circuit);
    if (!prior || finish.endedAt < prior.endedAt || (finish.endedAt === prior.endedAt && finish.id < prior.id)) {
      slots.set(circuit, finish);
    }
  }
  const groups = new Map();
  const completions = [];
  for (let group = 1; staged.has(group); group++) {
    const slots = staged.get(group);
    groups.set(group, slots);
    if (slots.size !== 3) break;
    const creditedRuns = new Set([...slots.values()].map(slot => slot.runId));
    completions.push({ key: `group-${group}`, attempt: slots.get(3), creditedRuns });
  }
  return { groups, completions };
}

function activityCompletions(attempts, activity) {
  if (activity === "sand-letters") {
    const state = SandLetters.initial(), visits = new Map();
    for (const attempt of attempts) {
      const completion = SandLetters.progress(state, attempt, visits);
      if (completion) return [{ ...completion, attempt }];
    }
    return [];
  }
  if (activity.startsWith("picnic-") || activity.startsWith("sound-")) return boardRuns(attempts, activity).completions;
  if (activity === "tidy") return tidyRuns(attempts).completions;
  const pathRounds = new Map();
  const completions = [];
  for (const attempt of attempts) {
    if (attempt.outcome !== "completed") continue;
    if (activity === "path") {
      if (!pathRounds.has(attempt.runId)) pathRounds.set(attempt.runId, new Map());
      const rounds = pathRounds.get(attempt.runId);
      const round = attempt.evidence.round;
      if (rounds.has(round)) continue;
      rounds.set(round, attempt);
      if (rounds.size === 9) {
        completions.push({ key: attempt.runId, attempt: rounds.get(9) });
      }
    } else if (activity === "paint" || activity === "crayon" || attempt.evidence.pieces === 25) {
      completions.push({ key: attempt.id, attempt });
    }
  }
  return completions;
}

function paintProgress(childId, attempts) {
  const counts = { one: 0, two: 0, random: 0 };
  for (const attempt of attempts) if (attempt.outcome === "completed") counts[attempt.evidence.stage]++;
  const stage = stageFor(counts);
  return { stage, counts, singleType: stage === "one" ? singleType(childId, counts.one) : null };
}

function paintCredit(childId, prior, attempt) {
  const { stage: played } = attempt.evidence;
  const before = paintProgress(childId, prior);
  const after = paintProgress(childId, [...prior, attempt]);
  const credit = {
    attemptId: attempt.id, playedStage: played,
    completionCountBefore: before.counts[played], completionCountAfter: after.counts[played],
    stageBefore: before.stage, stageAfter: after.stage,
    nextSingleType: after.singleType
  };
  if (before.stage !== after.stage) {
    const completed = [...prior, attempt].filter(row => row.outcome === "completed");
    const one = completed.filter(row => row.evidence.stage === "one").slice(0, 3);
    const two = after.stage === "random" ? completed.filter(row => row.evidence.stage === "two").slice(0, 2) : [];
    credit.thresholdAttemptIds = (before.stage === "one" ? [...one, ...two] : two).map(row => row.id);
  }
  return credit;
}

function puzzleCredit(prior, attempt) {
  const { pieces, hints, activeMs } = attempt.evidence;
  const targetMs = { 9: 300_000, 16: 600_000 }[pieces];
  if (!targetMs || attempt.outcome !== "completed") return null;
  const finishes = prior.filter(row => row.outcome === "completed" &&
    row.evidence.pieces === pieces && row.evidence.hints === 0);
  const credited = hints === 0;
  const timed = credited && activeMs <= targetMs;
  const tally = credited && finishes.length === 2;
  const alreadyEarned = finishes.length >= 3 || finishes.some(row => row.evidence.activeMs <= targetMs);
  const nextPieces = !alreadyEarned && (timed || tally) ? (pieces === 9 ? 16 : 25) : null;
  return {
    targetMs, credited, before: finishes.length, after: finishes.length + Number(credited),
    ...(nextPieces ? { nextPieces, timed, tally, attemptIds: tally ? [...finishes.map(row => row.id), attempt.id] : [attempt.id] } : {})
  };
}

function gameProgress(childId, activity, attempts, preference) {
  if (activity === "sand-letters") {
    const state = SandLetters.initial(), visits = new Map();
    for (const row of attempts) SandLetters.progress(state, row, visits);
    return state;
  }
  if (activity === "paint") return paintProgress(childId, attempts);
  if (activity.startsWith("picnic-") || activity.startsWith("sound-")) {
    const { state, unlockedRounds } = boardRuns(attempts, activity);
    const runNumber = Math.max(1, ...state.keys());
    const currentRun = state.get(runNumber);
    return {
      runId: runId(childId, activity, runNumber), runNumber,
      previousRunId: runNumber > 1 ? runId(childId, activity, runNumber - 1) : null,
      finished: Boolean(currentRun?.terminal), unlockedRounds,
      clearedRounds: [...(currentRun?.rounds || [])].sort((a, b) => a - b),
      nextRequired: Array.from({ length: activity === "picnic-serve" ? 4 : 6 }, (_, i) => i + 1)
        .find(round => !currentRun?.rounds.has(round)) || null,
      selectedRound: unlockedRounds.includes(preference) ? preference : 1
    };
  }
  if (activity === "puzzle") {
    const counts = { 9: 0, 16: 0 };
    let pieces = 9;
    for (const attempt of attempts) {
      const { pieces: played, hints, activeMs } = attempt.evidence;
      if (attempt.outcome !== "completed" || hints || played === 25) continue;
      counts[played]++;
      if (counts[played] >= 3 || activeMs <= (played === 9 ? 300_000 : 600_000)) {
        pieces = Math.max(pieces, played === 9 ? 16 : 25);
      }
    }
    return { pieces, counts };
  }
  if (activity === "tidy") {
    const { groups } = tidyRuns(attempts);
    let group = 1;
    while (groups.get(group)?.size === 3) group++;
    return { group, creditedSlots: [...(groups.get(group)?.keys() || [])].sort((a, b) => a - b) };
  }
  if (activity === "path") return { readiness: preference || { streak: [], pending: false } };
  return {};
}

module.exports = { boardRuns, activityCompletions, gameProgress, paintCredit, puzzleCredit };
