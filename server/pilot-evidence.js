"use strict";

const { createHash } = require("node:crypto");
const Paint = require("../paint");
const Tidy = require("../tidy-pilot");
const SoundContent = require("../sound-hunt-content");

const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const ACTIVITY = Object.freeze({
  paint: ["Paint by Number", "Put the same printed mark on a bin and an object and look for the match."],
  "picnic-set": ["Beach Picnic · Set a Place", "Set one place for the next meal and look for anything missing."],
  "picnic-serve": ["Beach Picnic · Serve the Guests", "Set one place per person, then add another place when someone joins."],
  "sound-picture": ["Beach Sound Hunt · Pictures", "Listen for the same beginning sound in the names of two familiar objects."],
  "sound-letter": ["Beach Sound Hunt · Letters", "Find an uppercase letter on a sign and say a word that starts with its sound."],
  tidy: ["Tide Pool Tidy", "Sort the same few toys first by kind and then by color."],
  path: ["Crab Path", "Find another way around a chair or pillow that blocks a familiar path."],
  puzzle: ["Beach Puzzle", "Try a physical puzzle and look for two pieces with a matching picture edge."],
  "sand-letters": ["Sand Letters", "Name a practiced capital and invite your child to try it with a crayon."],
  crayon: ["Crayon", "Give your child a chance to tell you about something they drew."]
});
const OUTCOMES = ["completed", "left", "interrupted", "restarted"];
const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const DAY = 86_400_000;
// Apply the same event bound to ordinary batches and individually uploaded long boards.
const MAX_ATTEMPT_EVENTS = 10_000;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const count = (value, max = 10000) => integer(value, 0, max) ? value : 0;
const isUuid = value => typeof value === "string" && UUID.test(value);
const safeId = value => typeof value === "string" && SAFE_ID.test(value);
const safeIds = (values, limit = 32) => Array.isArray(values) ? values.slice(0, limit).filter(
  value => typeof value === "string" && safeId(value.replaceAll(":", "-"))
) : [];
const soundClasses = new Map(SoundContent.words.map(({ id, phoneme }) => [
  id, `sound-${Array.from(phoneme, letter => letter.codePointAt(0).toString(16)).join("-")}`
]));
const soundLetters = new Set(SoundContent.letters.map(letter => letter.id));
const picnicGuests = new Set(["crab", "shell", "castle", "starfish"]);
const picnicItems = new Set(["plate", "napkin", "cup", "fork"]);

function soundTargetClasses(activity, targets) {
  if (activity === "sound-picture") return targets.map(id => soundClasses.get(id)).filter(Boolean);
  if (activity === "sound-letter") return targets.filter(id => soundLetters.has(id));
  return [];
}

function runId(childId, activity, runNumber) {
  const scope = activity.startsWith("picnic-") ? "picnic" : "sound";
  const chars = [...createHash("sha256").update(`snapdly:${scope}:${childId}:${activity}:${runNumber}`).digest("hex").slice(0, 32)];
  chars[12] = "8";
  chars[16] = ((parseInt(chars[16], 16) & 3) | 8).toString(16);
  const id = chars.join("");
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join("-");
}

function paintEvidence(raw, events, scene) {
  const index = Paint.PICTURES.indexOf(scene);
  if (index < 0 || !["one", "two", "random"].includes(raw.stage) || !Array.isArray(raw.labels) || raw.labels.length !== 8) return null;
  const validLabels = require("../paint-progress").LABELS;
  const labels = raw.labels.map(label => Object.hasOwn(validLabels, label?.type)
    ? validLabels[label.type].find(item => item.id === String(label.id)) : null);
  if (labels.some(label => !label) || new Set(labels.map(label => label.type + label.id)).size !== 8) return null;
  const labelTypes = [...new Set(labels.map(label => label.type))];
  const expectedTypes = { one: 1, two: 2, random: 4 }[raw.stage];
  if (labelTypes.length !== expectedTypes || (raw.stage === "two" && labels.filter(label => label.type === labels[0].type).length !== 4)) return null;
  const regions = Paint.layout(index);
  const filled = new Set();
  const attempted = new Map();
  const helped = new Map();
  const matched = new Set();
  const measurements = { firstIndependent: 0, firstAssisted: 0, mistakes: 0, corrections: 0, hints: 0,
    independentCorrections: 0, assistedCorrections: 0 };
  const byLabelType = Object.fromEntries(labelTypes.map(type => [
    type, { offered: 0, attempted: 0, filled: 0, ...measurements }
  ]));
  for (const region of regions) byLabelType[labels[region.color - 1].type].offered++;
  const stored = [];
  for (const event of events) {
    const { id, action, regionId, potId } = event;
    if (action === "hint" && event.shown === false) {
      stored.push({ id, action, shown: false });
      continue;
    }
    if (!integer(regionId, 0, regions.length - 1) || !integer(potId, 1, 8) || filled.has(regionId)) return null;
    const match = regions[regionId].color === potId;
    const type = byLabelType[labels[regions[regionId].color - 1].type];
    if (action === "hint" && match && event.shown === true) {
      measurements.hints++;
      type.hints++;
      helped.set(regionId, id);
      stored.push({ id, action, regionId, potId, shown: true });
      continue;
    }
    if (action !== "response") return null;
    const responseOrder = (attempted.get(regionId) || 0) + 1;
    const first = responseOrder === 1;
    const wasHelped = helped.has(regionId);
    if (first) type.attempted++;
    attempted.set(regionId, responseOrder);
    let metric = "mistakes";
    if (match) {
      filled.add(regionId);
      matched.add(potId);
      type.filled++;
      if (first) metric = wasHelped ? "firstAssisted" : "firstIndependent";
      else {
        measurements.corrections++;
        type.corrections++;
        metric = wasHelped ? "assistedCorrections" : "independentCorrections";
      }
    }
    measurements[metric]++;
    type[metric]++;
    stored.push({ id, action, regionId, potId, first, match, assisted: wasHelped, regionSize: regions[regionId].size,
      responseOrder, corrected: match && !first, ...(match && wasHelped ? { hintEventId: helped.get(regionId) } : {}) });
  }
  return {
    complete: filled.size === regions.length,
    events: stored,
    evidence: {
      stage: raw.stage, labels: labels.map(({ type, id }) => ({ type, id })), labelTypes,
      offered: regions.length, attempted: attempted.size, filled: filled.size, ...measurements,
      matchedLabels: [...matched].map(pot => ({ type: labels[pot - 1].type, id: labels[pot - 1].id })),
      regions: regions.map(({ id, color, size }) => ({ id, potId: color, size })), byLabelType,
      ...(integer(raw.stageCount, 0, 1_000_000) ? { stageCount: raw.stageCount } : {}),
      ...(isUuid(raw.previousAttemptId) ? { previousAttemptId: raw.previousAttemptId } : {})
    }
  };
}

const soundWords = new Map(SoundContent.words.map(word => [word.id, word]));

function soundBoardDetails(activity, targets, choices, events) {
  if (!Array.isArray(choices) || choices.length < 2 || choices.length > 4 ||
    choices.some(choice => !soundWords.has(choice?.id) || !integer(choice.target, -1, targets.length - 1)) ||
    new Set(choices.map(choice => choice.id)).size !== choices.length) return {};
  const key = word => activity === "sound-letter" ? word.letter : word.phoneme;
  const groups = targets.map(id => activity === "sound-letter" && soundLetters.has(id) ? id : soundWords.get(id)?.phoneme);
  if (!groups.length || groups.some(group => !group) || new Set(groups).size !== groups.length ||
      choices.some(choice => groups.indexOf(key(soundWords.get(choice.id))) !== choice.target) ||
      groups.some((_, i) => !choices.some(choice => choice.target === i))) return {};
  const answers = events.filter(event => event.action === "answer" && event.outcome !== "canceled" &&
    choices.some(choice => choice.id === event.itemId));
  const successes = answers.filter(event => event.outcome === "correct" && targets.includes(event.targetId));
  return {
    choices: choices.map(({ id, target }) => ({ id, target })),
    matchedTargets: [...new Set(successes.map(event => event.targetId))],
    letterRecognitionX: activity === "sound-letter" && targets.includes("X"),
    attempted: new Set(answers.map(event => event.itemId)).size,
    answerAttempts: answers.length,
    firstAssisted: successes.filter(event => event.response === 1 && event.assisted).length,
    corrections: successes.filter(event => event.corrected).length,
    cancellations: events.filter(event => event.action === "answer" && event.outcome === "canceled").length
  };
}

function picnicBoardDetails(raw, events) {
  if (!Array.isArray(raw.seats) || !raw.seats.length || raw.seats.length > 4 ||
    raw.seats.some((seat, index) => seat?.id !== `seat-${index}` ||
      !(picnicGuests.has(seat.character) || ["host", "practice"].includes(seat.character)))) return {};
  const seats = raw.seats.map(({ id, character, arrival, startsComplete }) => ({
    id, character, arrival: arrival === true, startsComplete: startsComplete === true
  }));
  const placements = events.filter(event => event.action === "placement" && picnicItems.has(event.itemId));
  const responseLimit = Math.max(500, events.length);
  const scored = placements.filter(event => integer(event.response, 1, responseLimit));
  const placed = scored.filter(event => event.outcome === "accepted");
  const arrival = seats.find(seat => seat.arrival);
  const arrivalStart = arrival && events.find(event => event.action === "placement" && event.seatId === arrival.id &&
    integer(event.response, 1, responseLimit));
  return {
    seats, attempted: new Set(scored.map(event => event.slotId)).size,
    answerAttempts: placements.filter(event => event.outcome !== "canceled").length,
    firstAssisted: placed.filter(event => event.response === 1 && event.assisted).length,
    corrections: placed.filter(event => event.corrected).length,
    cancellations: placements.filter(event => event.outcome === "canceled").length,
    independentItems: [...new Set(placed.filter(event => event.response === 1 && !event.assisted).map(event => event.itemId))],
    ...(arrivalStart ? { arrivalStartedBeforeHint: !events.slice(0, events.indexOf(arrivalStart)).some(event =>
      event.action === "hint" && event.outcome === "shown" && event.seatId === arrival.id) } : {})
  };
}

function runBoardEvidence(raw, attempt) {
  const { activity, childId } = attempt;
  const lastRound = activity === "picnic-serve" ? 4 : 6;
  const round = raw.round ?? raw.level;
  const predecessorRunId = raw.predecessorRunId ?? raw.previousRunId;
  if (!integer(raw.runNumber, 1, 1000) || !integer(round, 1, lastRound) || !isUuid(raw.visitId)
    || !integer(raw.boardInVisit, 1, 1000) || !["ordinary", "practice", "readiness"].includes(raw.boardType)) return null;
  if (activity.startsWith("picnic-") && attempt.contentVersion >= 2 && attempt.contentId !== `round-${round}`) return null;
  if (runId(childId, activity, raw.runNumber) !== attempt.runId) return null;
  if (raw.runNumber > 1 && runId(childId, activity, raw.runNumber - 1) !== predecessorRunId) return null;
  if (!integer(raw.opportunities, 1, 32) || !integer(raw.accepted, 0, raw.opportunities)) return null;
  const targets = safeIds(raw.targets, 2);
  const basketOrder = safeIds(raw.basketOrder, 4);
  const evidence = {
    runNumber: raw.runNumber, visitId: raw.visitId, boardInVisit: raw.boardInVisit, round,
    boardType: raw.boardType, opportunities: raw.opportunities, accepted: raw.accepted,
    ...(raw.boardType === "readiness" && isUuid(raw.decisionId) ? {decisionId:raw.decisionId} : {}),
    mistakes: count(raw.mistakes), hints: count(raw.hints),
    clean: raw.clean === true && raw.mistakes === 0 && raw.accepted === raw.opportunities,
    firstIndependent: count(raw.independent, raw.accepted), targets,
    ...(activity.startsWith("sound-") && Array.isArray(raw.targetClasses) ? { targetClasses: soundTargetClasses(activity, targets) } : {}),
    ...(activity === "picnic-serve" && picnicGuests.has(raw.guestExemplar) ? { guestExemplar: raw.guestExemplar } : {}),
    ...(activity === "picnic-serve" && safeId(raw.guestSeatId) ? { guestSeatId: raw.guestSeatId } : {}),
    ...(activity.startsWith("picnic-") && new Set(basketOrder).size === 4 && basketOrder.every(item => picnicItems.has(item)) ? { basketOrder } : {}),
    seatsCompleted: safeIds(raw.seatsCompleted, 5), requiredZones: safeIds(raw.requiredZones),
    guidance: safeId(raw.guidance) ? raw.guidance : null,
    gesture: ["tap", "drag"].includes(raw.gesture) ? raw.gesture : null,
    ...(attempt.contentVersion >= 2 ? {
      ...(activity.startsWith("sound-") ? soundBoardDetails(activity, targets, raw.choices, attempt.events) :
        picnicBoardDetails(raw, attempt.events)),
      ...measuredCounts(raw, ["cleanBefore", "cleanAfter"], 1000),
      ...(typeof raw.roundCleared === "boolean" ? { roundCleared: raw.roundCleared } : {})
    } : {})
  };
  if (raw.boardType === "readiness") {
    if (!integer(raw.adaptiveFrom, 1, lastRound - 2) || raw.adaptiveTo !== raw.adaptiveFrom + 2 || round !== raw.adaptiveTo) return null;
    evidence.adaptiveFrom = raw.adaptiveFrom;
    evidence.adaptiveTo = raw.adaptiveTo;
    if (attempt.contentVersion >= 2 && typeof raw.adaptivePassed === "boolean") evidence.adaptivePassed = raw.adaptivePassed;
  } else if (attempt.contentVersion >= 2 && raw.boardType === "practice" && integer(raw.adaptiveFrom, 1, lastRound) && raw.adaptiveTo === 1) {
    evidence.adaptiveFrom = raw.adaptiveFrom;
    evidence.adaptiveTo = 1;
  }
  return { complete: raw.accepted === raw.opportunities, evidence };
}

function crayonEvidence(raw, attempt) {
  const { contentId, startedAt, endedAt, runId: logicalRun, id } = attempt;
  if (contentId === "page" && raw.receipt === true && isUuid(raw.visitId) && logicalRun === id) {
    return { complete: true, evidence: { receipt: true, visitId: raw.visitId }, activeMs: 0 };
  }
  if (contentId !== "visit" || logicalRun !== id || raw.receipt === true) return null;
  const evidence = { receipt: false, visitId: id };
  const ranges = raw.foregroundRanges;
  if (ranges === undefined) return { complete: false, evidence };
  if (!Array.isArray(ranges) || ranges.length > 1500) return null;
  let previousEnd = startedAt;
  let activeMs = 0;
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length !== 2 ||
      !integer(range[0], previousEnd, endedAt) || !integer(range[1], range[0] + 1, endedAt)) return null;
    activeMs += range[1] - range[0];
    previousEnd = range[1];
  }
  return { complete: false, activeMs, evidence: { ...evidence, foregroundRanges: ranges } };
}

function measuredCounts(raw, fields, max = 10_000) {
  return Object.fromEntries(fields.flatMap(field => integer(raw[field], 0, max) ? [[field, raw[field]]] : []));
}

function pathEvidence(raw, version) {
  const cells = measuredCounts(raw, ["startCell", "goalCell", "entranceCell", "finalCell"], 23);
  const obstacles = Array.isArray(raw.obstacles) ? raw.obstacles.slice(0, 9).flatMap(obstacle => {
    if (!integer(obstacle?.cell, 0, 23) || !["rock", "water"].includes(obstacle.type) ||
      !["opening", "carried", "added"].includes(obstacle.origin)) return [];
    return [{ cell: obstacle.cell, type: obstacle.type, origin: obstacle.origin }];
  }) : null;
  const checkOutcome = raw.hardCheck && ["incomplete", "supported", "passed"].includes(raw.checkOutcome)
    ? raw.checkOutcome : null;
  return {
    complete: cells.finalCell === undefined || cells.goalCell === undefined || cells.finalCell === cells.goalCell,
    evidence: {
      round: raw.round, hints: count(raw.hints), moves: count(raw.moves), shortest: count(raw.shortest),
      guided: raw.guided === true, hardCheck: raw.hardCheck === true, obstacleTaps: count(raw.obstacleTaps),
      ...(version >= 2 ? {
        width: 6, height: 4,
        ...(["menu", "replay", "automatic"].includes(raw.entry) ? { entry: raw.entry } : {}),
        ...measuredCounts(raw, ["startDistance", "streakBefore", "streakAfter"], 23),
        ...(isUuid(raw.previousAttemptId) ? { previousAttemptId: raw.previousAttemptId } : {}),
        ...(Array.isArray(raw.routeBlocks) ? { routeBlocks: raw.routeBlocks.slice(0, 2).filter(cell => integer(cell, 0, 23)) } : {}),
        ...(Array.isArray(raw.entranceBlockers) ? { entranceBlockers: raw.entranceBlockers.slice(0, 2).filter(cell => integer(cell, 0, 23)) } : {}),
        ...(Array.isArray(raw.deferredCheck) ? { deferredCheck: raw.deferredCheck.slice(0, 2).filter(isUuid) } : {}),
        ...(["guided", "avatar", "independent"].includes(raw.support) ? { support: raw.support } : {}),
        ...(typeof raw.checkPending === "boolean" ? { checkPending: raw.checkPending } : {}),
        ...(raw.detourConditions ? { detourConditions: Object.fromEntries(["uniqueRoute", "independent", "noObstacleTaps", "withinTwoMoves"]
          .map(key => [key, raw.detourConditions[key] === true])) } : {})
      } : {}),
      ...cells, ...measuredCounts(raw, ["layout", "guidedSteps", "invalidTaps", "ignoredTaps", "revisits", "extraMoves"]),
      ...(["opening", "detour", "check"].includes(raw.role) ? { role: raw.role } : {}),
      ...(obstacles ? { obstacles } : {}), ...(checkOutcome ? { checkOutcome } : {}),
      ...(Array.isArray(raw.checkAttempts) ? { checkAttempts: raw.checkAttempts.slice(0, 2).filter(isUuid) } : {})
    }
  };
}

function tidyEvidence(raw, version, childId) {
  const task = measuredCounts(raw, ["opportunities", "accepted", "attempted"], 6);
  const attributes = Array.isArray(raw.attributes) ? raw.attributes.slice(0, 2).filter(
    attribute => ["kind", "color", "size"].includes(attribute)
  ) : null;
  const cue = raw.practiceCue;
  let board = {};
  if (version >= 2) {
    const collection = Tidy.collections.find((pieces, index) => raw.collectionId === `collection-${index + 1}`);
    const pair = Array.isArray(raw.pair) && Tidy.PAIRS.find(axes => axes.join("/") === raw.pair.join("/"));
    if (!collection || !pair || !attributes?.length || !Array.isArray(raw.trayOrder) || raw.trayOrder.length > 6 ||
      !Array.isArray(raw.pools) || raw.pools.length > 6) return null;
    const regularPools = Tidy.makePools(attributes);
    const items = raw.trayOrder.map(id => collection.find(item => item.id === id));
    const pools = raw.pools.map(id => regularPools.find(pool => pool.id === id));
    if (items.length !== task.opportunities || !items.every(Boolean) || new Set(items).size !== items.length ||
      !pools.length || !pools.every(Boolean) || new Set(pools).size !== pools.length) return null;
    board = { pair, ...(["menu", "continue", "replay", "automatic"].includes(raw.entry) ? { entry: raw.entry } : {}),
      pairOrder: raw.group === 1 ? Tidy.savedPairOrder(childId) : [],
      items: items.map(({ id, kind, variant, size, color }) => ({ id, kind, variant, size, color })),
      pools: pools.map(({ id, criteria }) => ({ id, criteria })),
      ...measuredCounts(raw, ["missesBefore", "missesAfter"], 2),
      ...measuredCounts(raw, ["firstIndependentErrors", "firstAssistedErrors"], 6),
      ...(["regular", "practice", "retry", "retry-after-practice"].includes(raw.role) ? { role: raw.role } : {}),
      ...(["advance", "circuit-complete", "practice", "retry", "return-from-practice"].includes(raw.transition) ? { transition: raw.transition } : {}),
      ...(isUuid(raw.previousAttemptId) ? { previousAttemptId: raw.previousAttemptId } : {}),
      ...(raw.role === "regular" && raw.round > 1 ? { previousRule: [["kind"], ["color"], ["size"]][raw.round - 2] } : {})
    };
  }
  return {
    complete: task.opportunities === undefined || task.accepted === task.opportunities,
    evidence: {
      round: raw.round, circuit: raw.circuit, group: count(raw.group, 1000) || 1,
      mistakes: count(raw.mistakes), practice: raw.practice === true, ...task, ...board,
      ...measuredCounts(raw, ["hints", "cancellations", "firstIndependent", "firstAssisted", "independentCorrections", "assistedCorrections"]),
      ...(safeId(raw.collectionId) ? { collectionId: raw.collectionId } : {}),
      ...(attributes ? { attributes } : {}),
      ...(raw.practice && safeId(cue?.itemId) && safeId(cue?.poolId) ? { practiceCue: { itemId: cue.itemId, poolId: cue.poolId } } : {})
    }
  };
}

function validatedAttempt(attempt, now) {
  const visit = attempt?.activity === "crayon" && attempt.contentId === "visit";
  if (!attempt || !isUuid(attempt.id) || !isUuid(attempt.childId) || !isUuid(attempt.runId)
    || typeof attempt.activity !== "string" || !Object.hasOwn(ACTIVITY, attempt.activity)
    || !(OUTCOMES.includes(attempt.outcome) || (visit && attempt.outcome === "open"))
    || !integer(attempt.startedAt, now - 90 * DAY, now + 10 * 60_000)
    || !integer(attempt.endedAt, attempt.startedAt, Math.min(attempt.startedAt + (visit ? 90 : 1) * DAY, now + 10 * 60_000))
    || !integer(attempt.contentVersion, 1, 100)
    || !Array.isArray(attempt.events) || attempt.events.length > MAX_ATTEMPT_EVENTS) return null;
  const { activity, outcome, events, contentId, id, runId: logicalRun } = attempt;
  if (events.some(event => !event || !isUuid(event.id)) || new Set(events.map(event => event.id)).size !== events.length) return null;
  if (!safeId(contentId)) return null;
  const raw = attempt.evidence;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  // A request expresses intent. Verify the board using actual gameplay and delivered cues,
  // then restore the unscored request at its original position for decision binding.
  if (events.some(event => event.action === "help-request")) {
    const scored = validatedAttempt({ ...attempt, events: events.filter(event => event.action !== "help-request") }, now);
    if (!scored) return null;
    const byId = new Map(scored.events.map(event => [event.id, event]));
    scored.events = events.flatMap(event => {
      if (event.action !== "help-request") return byId.get(event.id) || [];
      const { id, occurredAt, regionId, itemId, targetId, slotId } = event;
      if (!integer(occurredAt, attempt.startedAt, attempt.endedAt)) return [];
      return [{ id, action: "help-request", occurredAt,
        ...(integer(regionId, 0, 150) && { regionId }), ...(safeId(itemId) && { itemId }),
        ...(safeId(targetId) && { targetId }), ...(safeId(slotId) && { slotId }) }];
    });
    return scored;
  }
  let verified;
  if (activity === "paint") {
    if (logicalRun !== id || attempt.contentVersion !== 1) return null;
    verified = paintEvidence(raw, events, contentId);
  } else if (activity.startsWith("picnic-") || activity.startsWith("sound-")) {
    verified = runBoardEvidence(raw, attempt);
  } else if (activity === "sand-letters") {
    verified = require("../sand-letters").verify(raw, attempt);
  } else if (activity === "crayon") {
    verified = crayonEvidence(raw, attempt);
  } else if (activity === "puzzle" && [9, 16, 25].includes(raw.pieces)) {
    verified = { complete: true, evidence: {
      ...(Array.isArray(raw.dealOrder) && raw.dealOrder.length === raw.pieces && new Set(raw.dealOrder).size === raw.pieces &&
        raw.dealOrder.every(id => integer(id, 0, raw.pieces-1)) && {dealOrder:raw.dealOrder}),
      pieces: raw.pieces, hints: count(raw.hints), largestGroup: count(raw.largestGroup, raw.pieces),
      joins: count(raw.joins, raw.pieces - 1), previews: count(raw.previews), tidyUses: count(raw.tidyUses),
      ...(["gallery", "continue", "retry"].includes(raw.entry) ? { entry: raw.entry } : {}),
      ...(isUuid(raw.previousAttemptId) ? { previousAttemptId: raw.previousAttemptId } : {}),
      ...(integer(raw.assistedJoins, 0, raw.pieces - 1) ? { assistedJoins: raw.assistedJoins } : {})
    } };
  } else if (activity === "path" && integer(raw.round, 1, 9)) {
    verified = pathEvidence(raw, attempt.contentVersion);
  } else if (activity === "tidy" && integer(raw.round, 1, 4) && integer(raw.circuit, 1, 3)) {
    verified = tidyEvidence(raw, attempt.contentVersion, attempt.childId);
  }
  if (!verified || (outcome === "completed" && !verified.complete) || (activity === "paint" && verified.complete && outcome !== "completed")) return null;
  const evidence = { ...verified.evidence, activeMs: verified.activeMs ?? count(raw.activeMs, attempt.endedAt - attempt.startedAt) };
  const puzzleHintIds = activity === "puzzle" ? new Set(events.filter(event => event.action === "hint").map(event => event.id)) : null;
  const storedEvents = verified.events || (activity === "crayon" ? [] : events.filter(event => safeId(event.action)).map(event => {
    const allowed = Object.fromEntries(["itemId", "targetId", "slotId", "seatId", "outcome", "gesture", "soundId", "letterId"].flatMap(
      key => typeof event[key] === "string" && SAFE_ID.test(event[key]) ? [[key, event[key]]] : []
    ));
    return {
      id: event.id, action: event.action, ...allowed,
      ...(activity.startsWith("picnic-") && event.ambiguous === true && {ambiguous:true}),
      ...(integer(event.response, 1, Math.max(500, events.length)) ? { response: event.response } : {}),
      ...(typeof event.corrected === "boolean" ? { corrected: event.corrected } : {}),
      ...(typeof event.assisted === "boolean" ? { assisted: event.assisted } : {}),
      ...(activity === "puzzle" && isUuid(event.dropId) ? { dropId: event.dropId } : {}),
      ...(activity === "puzzle" && integer(event.groupSize, 1, 25) ? { groupSize: event.groupSize } : {}),
      ...(activity === "puzzle" && event.action === "join" && event.movingGroup !== event.stationaryGroup &&
        integer(event.movingGroup, 0, raw.pieces - 1) && integer(event.stationaryGroup, 0, raw.pieces - 1)
        ? { movingGroup: event.movingGroup, stationaryGroup: event.stationaryGroup } : {}),
      ...(activity === "puzzle" && event.action === "join" && event.outcome === "assisted" &&
        puzzleHintIds.has(event.hintEventId) ? { hintEventId: event.hintEventId } : {}),
      ...(activity === "tidy" && attempt.contentVersion >= 2 ? {
        ...(Array.isArray(event.matching) ? { matching: event.matching.filter(key => ["kind", "size", "color"].includes(key)).slice(0, 2) } : {}),
        ...(typeof event.shown === "boolean" ? { shown: event.shown } : {})
      } : {}),
      ...(activity === "path" && attempt.contentVersion >= 2 ? {
        ...measuredCounts(event, ["remaining"], 23),
        ...(isUuid(event.cueEventId) ? { cueEventId: event.cueEventId } : {}),
        ...(Array.isArray(event.triggerEvents) ? { triggerEvents: event.triggerEvents.slice(0, 3).filter(isUuid) } : {}),
        ...(typeof event.shown === "boolean" ? { shown: event.shown } : {})
      } : {}),
      ...(activity === "path" ? {
        ...measuredCounts(event, ["origin", "target"], 23),
        ...measuredCounts(event, ["guidanceCount"]),
        ...(["sand", "rock", "water", "bucket"].includes(event.targetKind) ? { targetKind: event.targetKind } : {}),
        ...(["guided", "regular"].includes(event.mode) ? { mode: event.mode } : {}),
        ...Object.fromEntries(["adjacent", "followedCue", "revisit"].flatMap(field =>
          typeof event[field] === "boolean" ? [[field, event[field]]] : []))
      } : {})
    };
  }));
  const times = new Map(events.filter(event => integer(event.occurredAt,attempt.startedAt,attempt.endedAt))
    .map(event => [event.id,event.occurredAt]));
  return { ...attempt, contentId, evidence, events: storedEvents.map(event => times.has(event.id)
    ? { ...event, occurredAt:times.get(event.id) } : event) };
}

module.exports = { ACTIVITY, DAY, UUID, isUuid, integer, runId, soundTargetClasses, validatedAttempt };
