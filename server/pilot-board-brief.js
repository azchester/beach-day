"use strict";

const SoundContent = require("../sound-hunt-content");

const words = new Map(SoundContent.words.map(word => [word.id, word]));
const letters = new Set(SoundContent.letters.map(letter => letter.id));
const list = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });
const guidance = {
  example: "a full example", dimmed: "dimmed item guides", outline: "dotted outlines",
  none: "a mat without item guides", prefilled: "a partially set mat"
};

function withBoardCounts(activity, evidence, description) {
  const placement = activity.startsWith("picnic-");
  const noun = placement ? "placement" : "match";
  const offered = evidence.opportunities === 1 ? noun : placement ? "placements" : "matches";
  const parts = [description, `Completed ${evidence.accepted} of ${evidence.opportunities} required ${offered}.`];
  if (evidence.attempted) {
    const item = placement ? "slot" : "picture";
    const answered = item + (evidence.attempted === 1 ? "" : "s");
    parts.push(`Tried ${evidence.attempted} ${answered}. On the first try, matched ${evidence.firstIndependent} without a hint and ${evidence.firstAssisted} with a hint.`);
  }
  if (evidence.mistakes) parts.push(`Made ${evidence.mistakes} ${placement ? "unsuccessful placement" : "incorrect answer"}${evidence.mistakes === 1 ? "" : "s"} and corrected ${evidence.corrections}.`);
  if (evidence.hints) parts.push(`Used a hint for ${evidence.hints} ${placement ? "slot" : "picture"}${evidence.hints === 1 ? "" : "s"}.`);
  return parts.filter(Boolean).join(" ");
}

function boardSummary(activity, evidence) {
  if (activity === "sand-letters") {
    const {letter,stage,first,corrected} = evidence;
    const task = {watch:"Watched the demonstration of", "warm-up":"Practiced a line before",
      trace:"Traced", copy:"Copied beside a model for", recall:"Tried writing from the spoken name for",
      "later-recall":"Tried writing from the spoken name on a later visit for"}[stage];
    const parts = [task + " capital " + letter + "."];
    if (first) {
      const result = {match:"matched", mismatch:"differed from the target", uncertain:"was unclear"}[first.outcome];
      parts.push("The first submission " + result + (first.assisted ? " with extra formation help." : " with the stage’s usual support."));
      if (first.feature === "missing_diagonal") parts.push("The lower diagonal was missing.");
      if (first.feature === "missing_middle_bar") parts.push("The middle bar was missing.");
      if (corrected) parts.push("A later submission on the same board matched.");
    } else if (stage !== "watch" && stage !== "warm-up") parts.push("Left this board without submitting.");
    return parts.join(" ");
  }
  if (activity === "picnic-set" && evidence.guidance === "family") {
    return `During family co-play, the child placed ${evidence.accepted} of ${evidence.opportunities} items from their basket.`;
  }
  if (activity === "path" && evidence.role) {
    if (evidence.checkOutcome === "passed") return "Reached the bucket on the harder route without a hint.";
    if (evidence.checkOutcome === "incomplete") return "Started the harder route and left before reaching the bucket.";
    const route = evidence.role === "check" ? "the harder route" : evidence.role === "detour" ? "the detour" : "the opening route";
    if (evidence.support === "guided") return `Finished ${route} by following highlighted steps.`;
    if (evidence.support === "avatar") return `Finished ${route} after an avatar hint.`;
    if (evidence.support === "independent") return `Finished ${route} without a hint in ${evidence.moves} moves.`;
  }
  if (activity === "tidy" && evidence.role && evidence.attributes?.length) {
    const rule = list.format(evidence.attributes);
    const matched = `Sorted ${evidence.accepted} of ${evidence.opportunities} objects by ${rule}`;
    const misses = evidence.mistakes === 0 ? " without a mismatch." :
      ` with ${evidence.mistakes} ${evidence.mistakes === 1 ? "mismatch" : "mismatches"}.`;
    if (evidence.transition === "practice") return matched + misses + " Two boards with a mismatch led to a smaller practice board.";
    if (evidence.practice) return matched + misses + (evidence.transition ? " Returned to the six-object board." : "");
    if (evidence.transition === "circuit-complete") return matched + misses + " Finished all four sorting rules in this circuit.";
    return matched + misses;
  }
  if (activity === "picnic-set" && evidence.independentItems?.length) {
    const items = evidence.independentItems.map(item => "the " + item);
    const support = guidance[evidence.guidance];
    return withBoardCounts(activity, evidence, `Placed ${list.format(items)} independently${support ? " using " + support : ""}.`);
  }
  if (activity === "picnic-serve" && evidence.seats) {
    const count = evidence.seats.filter(seat => seat.character !== "host" &&
      evidence.seatsCompleted?.includes(seat.id)).length;
    const sentences = [`Finished ${count} guest ${count === 1 ? "setting" : "settings"}.`];
    if (evidence.arrivalStartedBeforeHint === true) sentences.push("Started the new guest’s setting before a hint.");
    if (evidence.arrivalStartedBeforeHint === false) sentences.push("Started the new guest’s setting after a hint.");
    return withBoardCounts(activity, evidence, sentences.join(" "));
  }
  if (!evidence.matchedTargets?.length) return "";
  const mode = evidence.gesture === "drag" ? "two-target sorting" : "single-target matching";
  if (activity === "sound-picture") {
    const sounds = evidence.matchedTargets.map(id => words.get(id)).filter(Boolean)
      .map(word => `/${word.phoneme}/ as in ${word.name}`);
    return sounds.length ? withBoardCounts(activity, evidence, `Matched ${list.format(sounds)} during ${mode}.`) : "";
  }
  if (activity === "sound-letter") {
    const matched = evidence.matchedTargets.filter(id => letters.has(id) && id !== "X");
    const sentences = matched.length ? [`Matched pictured words to uppercase ${list.format(matched)} during ${mode}.`] : [];
    if (evidence.matchedTargets.includes("X")) sentences.push(`Recognized written X during ${mode}.`);
    return withBoardCounts(activity, evidence, sentences.join(" "));
  }
  return "";
}

module.exports = { boardSummary };
