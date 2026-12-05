"use strict";

const { createHash } = require("node:crypto");
const lessons = require("../lesson-engine");
const sound = require("../sound-hunt-content");
const tidy = require("../tidy-pilot");
const puzzle = require("../puzzle");

const pictures = new Set(puzzle.pictures.map(p => p.src.split("/").pop().split(".")[0]));
const words = new Map(sound.words.map(w => [w.id, w]));
const goals = {
  "sound-picture": "Match the initial sounds of the pictured words.",
  "sound-letter": "Match the printed letter to the pictured word.",
  "picnic-set": "Place the item in the corresponding empty space.",
  "picnic-serve": "Choose the seat that still needs an item.",
  tidy: "Sort by the current visible properties.",
  paint: "Match the region's mark to the paint pot.",
  puzzle: "Join two neighboring pieces.",
  path: "Reach the goal around the changed obstacle.",
  "sand-letters": "Form the specified capital at the current level of support."
};
const cards = {
  "model-example": ["Show one worked example", "two different boards missed without a repeating wrong sound", "model"],
  "compare-sounds": ["Play contrasting initial sounds", "same wrong sound across different boards", "contrast"],
  "picture-letter-bridge": ["Show and fade a familiar picture beside the letter", "successful picture matches on two dates", "model"],
  "x-association": ["Show a word beginning with written X", "repeated letter-name errors on X", "model"],
  "readiness-check": ["Offer an unaided destination board", "two clean diverse boards before earned progression", "check"],
  "reference-setting": ["Show a completed setting", "same item-to-slot error on consecutive boards", "model"],
  "contrast-items": ["Compare the fork and napkin", "repeated fork and napkin confusion", "contrast"],
  "scan-seats": ["Examine the seats in order", "two first choices of complete seats", "cue"],
  "model-missing-item": ["Show the missing item", "two first choices of complete seats", "model"],
  "contrast-objects": ["Compare the relevant object properties", "two failed boards before required practice", "contrast"],
  "show-rule-change": ["Show how the sorting rule changed", "required practice with a changed rule", "model"],
  "match-mark": ["Show a matching region and pot", "same wrong pot on two regions", "model"],
  "compare-marks": ["Compare the two marks", "same wrong pot on two regions", "contrast"],
  "picture-detail": ["Show the shared picture detail", "pair help on two completed same-size puzzles", "cue"],
  "matching-edge": ["Compare the two neighboring edges", "pair help on two completed same-size puzzles", "contrast"],
  "first-legal-turn": ["Show the first turn", "help on two comparable detours", "cue"],
  "contrast-routes": ["Compare routes around the obstacle", "help on two comparable detours", "contrast"],
  "focus-stroke": ["Show the repeated stroke feature", "same unaided stroke error on consecutive submissions", "cue"],
  "highlight-model": ["Highlight the relevant part of the example", "same unaided stroke error on consecutive submissions", "cue"],
  "fade-copy": ["Reduce the visible example", "two unaided traces or repeated feature on copy or recall", "fading"]
};
const continueOption = { id: "continue", reason: "ordinary_practice", requiredRefs: [] };
const bytes = value => Buffer.byteLength(JSON.stringify(value));

function boardRecord(attempt) {
  const { layout, cutoff, visitId } = lessons.boundaryState(attempt);
  const board = JSON.parse(layout);
  // The validated attempt can carry opaque local identifiers. Inference receives
  // only curriculum values, including positions within a board.
  if (attempt.activity === "puzzle" && !pictures.has(board.picture)) board.picture = "unknown";
  if (attempt.activity.startsWith("sound-")) {
    const legal = id => words.has(id) || /^[A-Z]$/.test(id);
    board.prompts = (board.prompts || []).map(id => legal(id) ? id : "unknown");
    board.audio = board.audio.map(([id, status]) => [legal(id) ? id : "unknown", status]);
    board.choices = board.choices?.map(([id, match], position) => ({ id, position, match, sound: words.get(id)?.phoneme }));
  }
  if (attempt.activity.startsWith("picnic-")) {
    board.open = (board.open || []).filter(id => /^seat-[0-3]:(cup|plate|napkin|fork)$/.test(id));
    if (!["none","dimmed","outline","example","prefilled"].includes(board.guidance)) board.guidance = "unknown";
  }
  if (attempt.activity === "tidy") {
    const items = tidy.collections.flat();
    if (board.visibleCue && !(board.objects?.includes(board.visibleCue[0]) && board.pools?.includes(board.visibleCue[1]))) delete board.visibleCue;
    board.objects = board.objects?.map(id => {
      const item = items.find(i => i.id === id);
      return item && { id, kind: item.kind, size: item.size, color: item.color };
    });
  }
  return { board, visitId, cutoff, boardDigest: createHash("sha256").update(layout).digest("hex") };
}

function observation(f, board, day, ref) {
  let example = f.example;
  if (f.activity === "puzzle") example = f.example?.match(/-(\d+-\d+)$/)?.[1] || "unknown";
  if (f.activity === "path") example = f.layout;
  return { ref, board, day, stage: f.stage, target: f.target, format: f.format, example,
    slot: f.slot, selection:f.selection, confidence:f.confidence, placedItem: f.placedItem, destination: f.destination, position: f.position, choices: f.choices, outcome: f.outcome, wrong: f.contrast,
    corrected: !!f.corrected, correctionAssisted: f.correctionAssisted, cue: f.cueEventId ? "delivered" :
      f.outcome === "assisted" ? "supported" : "none", audio: f.audio, role: f.role, readiness: f.board,
    completed: f.boardOutcome === "completed" };
}

function buildPacket({ anchor, evidence, projection, board, options, prior, now, playDate }) {
  const { activity, stage, format, target } = anchor;
  const entry = lessons.CATALOG[activity];
  const comparable = evidence.filter(f => f.activity === activity && f.stage === stage && f.format === format &&
    f.target === target && f.builtInSupport === anchor.builtInSupport);
  const skill = projection.skills[lessons.skillKey(anchor)];
  const skillEstimate = (skill, fact) => ({
    pKnown: skill?.p ?? lessons.parametersFor(fact).prior, pCorrect: lessons.predict(projection, fact),
    n: skill?.count || 0, successes: skill?.successes || 0, errors: skill?.errors || 0,
    examples: skill?.examples.length || 0, days: skill?.dates.length || 0, basis: skill?.count ? "observed" : "prior"
  });
  const byId = new Map(evidence.map(f => [f.id, f]));
  const recent = comparable.slice(-4);
  const ids = [...new Set([...options.flatMap(o => o.facts), ...recent.map(f => f.id)])];
  const refs = new Map(ids.map((id, i) => [id, "e" + (i + 1)]));
  const boards = new Map();
  const observations = ids.map(id => {
    const f = byId.get(id);
    if (!boards.has(f.attemptId)) boards.set(f.attemptId, boards.size + 1);
    return observation(f, boards.get(f.attemptId), Math.round((Date.parse(f.playDate) - Date.parse(playDate)) / 86400000), refs.get(id));
  });
  const related = ids.map(id => byId.get(id)).filter(f => f.activity === "sound-picture" && activity === "sound-letter");
  const packet = {
    activity, stage, format, target, goal: target === "X" && activity === "sound-letter" ? "Recognize the written letter X." : goals[activity],
    board, bkt: skillEstimate(skill, anchor), evidence: observations,
    related: [...new Map(related.map(f => [lessons.skillKey(f), { target: f.target, stage: f.stage, format: f.format,
      ...skillEstimate(projection.skills[lessons.skillKey(f)], f) }])).values()],
    recent: recent.map(f => refs.get(f.id)),
    prior: prior.filter(p => p.activity === activity && p.target === target && p.strategyId && p.strategyId !== "continue").slice(-4).map(p => ({
      strategyId: p.strategyId, support: cards[p.strategyId]?.[2], status: p.events.at(-1)?.status || "unknown",
      delivered: p.events.some(e => e.status === "delivered"), cues: p.steps?.map(step => step.cue_id) || [],
      daysSinceDelivery: p.events.some(e => e.status === "delivered") ?
        Math.floor((now - p.events.find(e => e.status === "delivered").at) / 86400000) : null,
      immediate: p.immediate?.outcome || "missing", later: p.later?.outcome || "missing",
      interveningPractice: p.immediate?.interveningPractice, interveningHelp: p.immediate?.interveningHelp,
      laterInterveningPractice:p.later?.interveningPractice, laterInterveningHelp:p.later?.interveningHelp,
      mixed: p.immediate?.mixed || p.later?.mixed || false
    })),
    options: options.map(({ id, reason, facts }) => {
      const [action, when, support] = cards[id];
      return { id, reason, action, when, support, nextCheck: entry.freshCheck, requiredRefs: facts.map(id => refs.get(id)) };
    }).concat(continueOption)
  };
  while (packet.prior.length && bytes(packet) > 8192) packet.prior.shift();
  return { packet, fits: bytes(packet) <= 8192, references: Object.fromEntries(ids.map(id => [refs.get(id), id])) };
}

function permittedChoice(choice, options) {
  if (!choice || typeof choice !== "object" || Array.isArray(choice) ||
      Object.keys(choice).sort().join(",") !== "evidenceRefs,reason,strategyId" || !Array.isArray(choice.evidenceRefs)) return false;
  const option = options.find(o => o.id === choice.strategyId && o.reason === choice.reason);
  return !!option && option.requiredRefs.length === choice.evidenceRefs.length &&
    option.requiredRefs.every(ref => choice.evidenceRefs.includes(ref));
}
module.exports = { boardRecord, buildPacket, permittedChoice };
