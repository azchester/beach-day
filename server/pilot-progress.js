"use strict";

const { runId } = require("./pilot-evidence");

function boardRuns(attempts, activity) {
  const lastRound = activity === "picnic-serve" ? 4 : 6;
  const sound = activity.startsWith("sound-");
  const state = new Map();
  const visits = new Map();
  const unlockedRounds = new Set([1]);
  const completions = [];
  for (const attempt of attempts) {
    const evidence = attempt.evidence;
    const { runNumber, visitId, boardInVisit, round, boardType, clean, hints, adaptiveFrom, adaptiveTo } = evidence;
    if (attempt.outcome !== "completed") continue;
    const predecessor = state.get(runNumber - 1);
    if (runNumber > 1 && !predecessor?.terminal) continue;
    if (!state.has(runNumber)) state.set(runNumber, { rounds: new Set(), terminal: null });
    const run = state.get(runNumber);
    const nextRequired = Array.from({ length: lastRound }, (_, i) => i + 1).find(value => !run.rounds.has(value));
    const key = [attempt.deviceId, runNumber, visitId, boardType === "readiness" ? adaptiveFrom : round].join(":");
    if (!visits.has(key)) visits.set(key, { boards: new Map(), adaptiveAt: 0 });
    const visit = visits.get(key);
    if (visit.boards.has(boardInVisit)) continue;
    if (boardType === "practice") continue;
    if (boardType === "readiness") {
      const sourceAllowed = activity === "picnic-set" ? [1, 2] : activity === "picnic-serve" ? [1] : [2, 3, 4];
      if (!sourceAllowed.includes(adaptiveFrom) || run.rounds.has(adaptiveFrom) || !clean || hints || !unlockedRounds.has(adaptiveFrom)) continue;
      const prior = [...visit.boards.entries()].filter(([index]) => index < boardInVisit && index > visit.adaptiveAt).slice(-2);
      visit.adaptiveAt = boardInVisit;
      if (prior.length !== 2 || prior.some(([, board]) => !board.clean || board.hints)) continue;
      if (sound && (adaptiveFrom !== nextRequired || new Set(prior.flatMap(([, board]) => board.targets)).size < 2)) continue;
      for (let covered = adaptiveFrom; covered < adaptiveTo; covered++) run.rounds.add(covered);
      unlockedRounds.add(adaptiveFrom + 1);
      unlockedRounds.add(adaptiveTo);
      continue;
    }
    if (!unlockedRounds.has(round)) continue;
    visit.boards.set(boardInVisit, evidence);
    const cleanCount = [...visit.boards.values()].filter(board => board.clean).length;
    if (!clean || cleanCount !== 3 || (sound && round !== nextRequired)) continue;
    if (round < lastRound) {
      run.rounds.add(round);
      unlockedRounds.add(round + 1);
      continue;
    }
    const priorRoundsCovered = Array.from({ length: lastRound - 1 }, (_, i) => i + 1).every(value => run.rounds.has(value));
    if (!run.terminal && priorRoundsCovered) {
      run.rounds.add(round);
      run.terminal = attempt;
      completions.push({ key: attempt.runId, attempt });
    }
  }
  return { state, unlockedRounds: [...unlockedRounds].sort((a, b) => a - b), completions };
}

function tidyRuns(attempts) {
  const roundsByCircuit = new Map();
  const groups = new Map();
  const completions = [];
  for (const attempt of attempts) {
    const { group, circuit, practice, round, mistakes } = attempt.evidence;
    if (attempt.outcome !== "completed" || practice || mistakes) continue;
    if (group > 1 && groups.get(group - 1)?.size !== 3) continue;
    if (!groups.has(group)) groups.set(group, new Map());
    const slots = groups.get(group);
    const circuitKey = [group, circuit, attempt.runId].join(":");
    if (!roundsByCircuit.has(circuitKey)) roundsByCircuit.set(circuitKey, new Set());
    const rounds = roundsByCircuit.get(circuitKey);
    if (round === 1 || rounds.has(round - 1)) rounds.add(round);
    if (rounds.size !== 4 || slots.has(circuit)) continue;
    slots.set(circuit, attempt);
    if (slots.size === 3) completions.push({ key: `group-${group}`, attempt: slots.get(3) });
  }
  return { groups, completions };
}

function activityCompletions(attempts, activity) {
  if (activity.startsWith("picnic-") || activity.startsWith("sound-")) return boardRuns(attempts, activity).completions;
  if (activity === "tidy") return tidyRuns(attempts).completions;
  const pathRounds = new Map();
  const completions = [];
  for (const attempt of attempts) {
    if (attempt.outcome !== "completed") continue;
    if (activity === "path") {
      if (!pathRounds.has(attempt.runId)) pathRounds.set(attempt.runId, new Set());
      const rounds = pathRounds.get(attempt.runId);
      const round = attempt.evidence.round;
      if (round === 1 || rounds.has(round - 1)) rounds.add(round);
      if (round === 9 && rounds.size === 9) completions.push({ key: attempt.runId, attempt });
    } else if (activity === "paint" || activity === "crayon" || attempt.evidence.pieces === 25) {
      completions.push({ key: attempt.id, attempt });
    }
  }
  return completions;
}

function gameProgress(childId, activity, attempts, preference) {
  if (activity === "paint") {
    const counts = { one: 0, two: 0, random: 0 };
    for (const attempt of attempts) if (attempt.outcome === "completed") counts[attempt.evidence.stage]++;
    const stage = counts.one < 3 ? "one" : counts.two < 2 ? "two" : "random";
    const singleType = stage === "one" ? require("../paint-progress").singleType(childId, counts.one) : null;
    return { stage, counts, singleType };
  }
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

module.exports = { activityCompletions, gameProgress };
