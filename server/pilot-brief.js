"use strict";

const skill = {
  "sand-letters": "Forming capital letters on the tablet",
  paint: "Visually matching identical marks",
  puzzle: "Joining neighboring pieces to assemble a picture",
  path: "Finding a route around obstacles",
  tidy: "Sorting objects by their shared attributes",
  "picnic-set": "Matching items to the places they belong",
  "picnic-serve": "Completing a place setting for each person",
  "sound-picture": "Matching pictured words by beginning sound",
  "sound-letter": "Connecting uppercase letters to pictured words"
};

function comparison(row) {
  if (row.outcome !== "completed") return null;
  const { activity, contentId, contentVersion, evidence: e } = row;
  let challenge;
  let measure = "first-try unassisted matches";
  let result;
  if (activity === "paint") {
    if (!e.labelTypes?.length || !e.attempted) return null;
    challenge = [contentId, e.stage, [...e.labelTypes].sort(), e.offered];
    result = `${e.firstIndependent} of ${e.attempted}`;
  } else if (activity === "puzzle") {
    if (!e.activeMs) return null;
    challenge = [contentId, e.pieces, e.previews, e.tidyUses];
    measure = `foreground time for the ${e.pieces}-piece picture`;
    result = `${Math.ceil(e.activeMs / 1000)} seconds`;
  } else if (activity === "path") {
    if (!e.role || !e.shortest || !Number.isInteger(e.extraMoves) || !e.obstacles) return null;
    challenge = [contentId, e.round, e.role, e.shortest, e.guided, e.guidedSteps,
      e.obstacles.map(item => item.cell).sort((a, b) => a - b)];
    measure = "moves beyond the shortest route";
    result = String(e.extraMoves);
  } else if (activity === "tidy") {
    if (!e.attributes?.length || !e.opportunities || !Number.isInteger(e.firstIndependent)) return null;
    challenge = [e.round, e.attributes, e.practice, e.opportunities];
    measure = "first-try unassisted placements";
    result = `${e.firstIndependent} of ${e.opportunities}`;
  } else if (activity.startsWith("picnic-") || activity.startsWith("sound-")) {
    if (activity.startsWith("picnic-") && contentId !== `round-${e.round}`) return null;
    if (contentVersion < 2 || !e.opportunities || !Number.isInteger(e.firstIndependent)) return null;
    challenge = [e.boardType, e.round, e.opportunities, e.guidance, e.targets?.length,
      Boolean(e.targets?.includes("X")), e.seats?.length, e.choices?.length];
    result = `${e.firstIndependent} of ${e.opportunities}`;
  } else return null;
  return { key: JSON.stringify([activity, contentVersion, e.hints, ...challenge]), measure, result };
}

// The rows arrive in original play order and have already been filtered to the requested dates.
function comparableTrend(rows) {
  const firstByTask = new Map();
  let trend = null;
  for (const row of rows) {
    const current = comparison(row);
    if (!current) continue;
    const earlier = firstByTask.get(current.key);
    if (!earlier) {
      firstByTask.set(current.key, { ...current, date: row.playDate });
      continue;
    }
    trend = `On two comparable finishes with the same hint use, ${current.measure} went from ${earlier.result} (${earlier.date}) to ${current.result} (${row.playDate}).`;
  }
  return trend;
}

function nextPractice(activity, evidence, fallback) {
  if (activity === "crayon") return null;
  if (activity === "sound-letter" && evidence.matchedTargets?.includes("X")) {
    return "Look together for the written X in x-ray or xylophone.";
  }
  if (activity === "tidy" && evidence.attributes?.length === 2) {
    return "Look together for toys that fit two rules, such as small blue toys.";
  }
  return fallback;
}

module.exports = { comparableTrend, nextPractice, skill };
