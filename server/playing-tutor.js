"use strict";

const { buildPacket } = require("./lesson-packet");
const { soundClass } = require("../lesson-engine");
const { words } = require("../sound-hunt-content");

const actions = new Set(["submit", "placement", "move", "join", "drop", "response", "answer", "hint", "prompt", "help-request"]);
const outcomes = new Set(["wrong-tap", "wrong-target", "correct", "accepted", "wrong-item", "occupied", "matched",
  "mismatch", "match", "uncertain", "joined", "unjoined", "assisted", "moved", "obstacle", "invalid",
  "guided-ignored", "ignored", "shown", "requested", "repeat", "unavailable"]);

// Only curriculum values and bounded board positions cross the inference boundary.
function describe(event) {
  return {
    action: actions.has(event.action) ? event.action : "board-end",
    outcome: outcomes.has(event.outcome) ? event.outcome : undefined,
    match: event.match, corrected: event.corrected, assisted: event.assisted, followedCue: event.followedCue,
    revisit: event.revisit, destinationType: event.targetKind, originCell: event.origin, targetCell: event.target
  };
}

function playingPacket({ observation, boundary, ...args }) {
  const { anchor, event, recentMoves } = observation;
  const history = args.evidence.filter(f => f.activity === anchor.activity && f.stage === anchor.stage).slice(-5);
  let related = [];
  if (anchor.activity === "sound-letter") {
    const sounds = new Set(words.filter(w => w.letter === anchor.target).map(w => soundClass(w.phoneme)));
    const pictureDays = new Map(args.evidence.filter(f => f.activity === "sound-picture" && sounds.has(f.target) &&
      f.outcome === "success").map(f => [f.playDate, f]));
    related = [...pictureDays.values()].slice(-2);
  }
  const evidence = [...new Map([...related, ...history, anchor].map(f => [f.id, f])).values()];
  const options = args.options.map(o => ({ ...o, facts: evidence.map(f => f.id) }));
  const result = buildPacket({ ...args, anchor, evidence, options });
  const packet = result.packet;
  packet.assessment = {
    moment: boundary, requestedHelp: boundary === "play-help", activeSeconds: observation.activeSeconds, ...describe(event),
    ...(boundary === "play-help" && { builtInHelpShown: event.shown === true || event.delivery === "shown" ||
      event.outcome === "shown" || (anchor.activity === "puzzle" && event.action === "hint") }),
    ...(recentMoves?.length && { recentMoves: recentMoves.map(describe) }),
    instruction: "Decide whether a teaching cue would help now. Consider first responses, corrections, prior help and subsequent independent attempts. A child can need help on a first attempt or benefit from continuing after a mistake. When the child requests help, continue gives the standard hint. Choose another cue if it better addresses their need."
  };
  const anchorRef = Object.keys(result.references).find(ref => result.references[ref] === anchor.id);
  for (const option of packet.options) {
    if (option.id === "continue") {
      if (event.action === "help-request") {
        const index = packet.options.indexOf(option);
        packet.options[index] = { ...option, action: "Give the requested standard activity hint and continue playing" };
      }
      continue;
    }
    delete option.when;
    option.requiredRefs = [anchorRef];
  }
  const size = () => Buffer.byteLength(JSON.stringify(packet));
  while (packet.prior.length && size() > 8192) packet.prior.shift();
  result.fits = size() <= 8192;
  return result;
}

module.exports = { playingPacket };
