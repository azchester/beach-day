"use strict";

const { createHash } = require("node:crypto");
const { boundaryState } = require("../lesson-engine");

function binding(attempt) {
  const { layout, ...state } = boundaryState(attempt);
  return { ...state, boardDigest: createHash("sha256").update(layout).digest("hex") };
}

function answer(packet, id) {
  const option = packet.options.find(o => o.id === id);
  return { strategyId: option.id, reason: option.reason, evidenceRefs: option.requiredRefs };
}

function receipt(strategy, slot = null) {
  return { no: 1, kind: "shown", cue: strategy, slot };
}
module.exports = { binding, answer, receipt };
