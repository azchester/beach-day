(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(() => require("./paint"), () => require("./sound-hunt-content"), () => require("./paint-progress"));
  } else {
    root.SnapdlyLessons = factory(() => root.Paint, () => root.SoundHuntContent, () => root.PaintProgress);
  }
})(globalThis, function (paintContent, soundContent, paintProgress) {
  "use strict";

  const VERSIONS = Object.freeze({ rubric: 1, parameters: 1, policy: 1, catalog: 1 });
  const DAY = 86400000;
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const capitals = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const picnicItems = ["plate", "cup", "fork", "napkin"];
  const soundFormats = ["tap-2", "tap-3", "multi-tap", "sort-2"];
  const soundStages = ["1", "2", "3", "4", "5", "6"];
  function lesson(stages, formats, unit, cueScope, boundaries, strategies, freshCheck, completion) {
    return { scored: true, stages, formats, unit, cueScope, boundaries, strategies, freshCheck, completion };
  }
  const CATALOG = {
    paint: lesson(["one", "two", "random"], ["match-mark"], "first response per region", "revealed region",
      ["hint-request", "board-end"], ["match-mark", "compare-marks"], "different uncued region from the same label group", "last region of the picture"),
    "sound-picture": lesson(soundStages, soundFormats, "earliest qualifying choice per target and board", "revealed picture",
      ["board-end"], ["model-example", "compare-sounds", "readiness-check"], "new word and position for the same sound", "level six of the picture run"),
    "sound-letter": lesson(soundStages, soundFormats, "earliest qualifying choice per target and board", "revealed picture",
      ["board-end"], ["model-example", "compare-sounds", "picture-letter-bridge", "x-association", "readiness-check"],
      "new word and position for the printed letter", "level six of the letter run"),
    "picnic-set": lesson(soundStages, ["place-item"], "first item decision per setting slot", "revealed item slot", ["board-end"],
      ["reference-setting", "contrast-items", "readiness-check"], "same item with a rearranged basket", "round six of the setting run"),
    "picnic-serve": lesson(["1", "2", "3", "4"], ["select-seat"], "first seat decision per board", "revealed seat", ["board-end"],
      ["scan-seats", "model-missing-item", "readiness-check"], "first seat decision with a new guest arrangement", "round four of the serving run"),
    tidy: lesson(["1", "2", "3", "4"], ["sort-rule", "switch-rule"], "first placement per object and active rule", "revealed object",
      ["mandatory-practice"], ["contrast-objects", "show-rule-change"], "uncued piece on return to the same rule", "three credited four-round circuits"),
    puzzle: lesson(["9", "16", "25"], ["join-pair"], "one independent join per regular puzzle", "revealed neighboring pair",
      ["board-end"], ["picture-detail", "matching-edge"], "different neighboring pair on a fresh puzzle", "finished 25-piece picture"),
    path: lesson(["1", "2", "3", "4", "5", "6", "7", "8", "9"], ["regular-route", "changed-route"], "whole route", "route",
      ["board-end"], ["first-legal-turn", "contrast-routes"], "new comparable detour with regular controls", "round nine of the playthrough"),
    "sand-letters": lesson(["watch", "warm-up", "trace", "copy", "recall", "later-recall"], ["submit-letter"], "first submitted revision per board", "formation cue",
      ["letter-boundary"], ["focus-stroke", "highlight-model", "fade-copy"], "uncued recall on fresh sand", "26 distinct model-free first-submission recalls for one pack"),
    crayon: { scored: false, stages: ["gallery", "drawing"], formats: [], unit: null, cueScope: null, boundaries: [], strategies: [],
      freshCheck: null, completion: "committed Done page receipt" }
  };

  // Versioned starting assumptions. These values need calibration against observed independent responses.
  const guesses = { "tap-2": 0.5, "tap-3": 1 / 3, "multi-tap": 0.5, "sort-2": 0.5, "match-mark": 1 / 8,
    "place-item": 0.25, "select-seat": 0.5, "sort-rule": 1 / 3, "switch-rule": 1 / 3, "join-pair": 0.12,
    "regular-route": 0.15, "changed-route": 0.15, "submit-letter": 0.05 };
  const PARAMETER_PACK = Object.fromEntries(Object.entries(guesses).map(([format, guess]) =>
    [format, { prior: 0.40, slip: 0.10, learn: 0.08, guess }]));
  function validatePack(pack) {
    for (const format of new Set(Object.values(CATALOG).flatMap(entry => entry.formats))) {
      const row = pack?.[format];
      if (!row || !["prior", "guess", "slip", "learn"].every(key => Number.isFinite(row[key]) && row[key] >= 0 && row[key] <= 1) ||
          row.guess <= 0 || row.slip <= 0 || 1 - row.slip <= row.guess) throw new RangeError("Invalid BKT parameters for " + format);
    }
    return pack;
  }
  function freeze(value) {
    for (const item of Object.values(value)) if (item && typeof item === "object" && !Object.isFrozen(item)) freeze(item);
    return Object.freeze(value);
  }
  freeze(CATALOG);
  freeze(validatePack(PARAMETER_PACK));

  const independent = outcome => outcome === "success" || outcome === "error";
  const validDay = day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(Date.parse(day)).toISOString().slice(0, 10) === day;
  const compatible = versions => versions && Object.entries(VERSIONS).every(([k, v]) => versions[k] === v);
  const soundClass = phoneme => "sound-" + Array.from(phoneme, c => c.codePointAt(0).toString(16)).join("-");
  const soundFormat = level => soundFormats[Math.min(Number(level), 4) - 1];
  const lexical = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const order = (a, b) => a.occurredAt - b.occurredAt || a.deviceSequence - b.deviceSequence || lexical(a.id, b.id);

  const targetBanks = new Map();
  function allowedTargets(activity) {
    if (targetBanks.has(activity)) return targetBanks.get(activity);
    let targets;
    switch (activity) {
      case "paint": targets = Object.values(paintProgress().LABELS).flat().map(label => label.id); break;
      case "sound-picture": targets = [...new Set(soundContent().words.map(word => soundClass(word.phoneme)))]; break;
      case "sound-letter": case "sand-letters": targets = [...capitals]; break;
      case "picnic-set": targets = [...picnicItems]; break;
      case "picnic-serve": targets = ["incomplete-seat"]; break;
      case "tidy": targets = ["kind", "color", "size", "kind-color", "kind-size", "color-size"]; break;
      case "puzzle": targets = ["join"]; break;
      case "path": targets = ["route", "detour"]; break;
      default: targets = [];
    }
    targetBanks.set(activity, Object.freeze(targets));
    return targets;
  }
  function parametersFor(fields) {
    const defaults = PARAMETER_PACK[fields.format];
    // Where a board exposes the answer count and the legal choices, use that board's actual guessing probability.
    if (!defaults || !Number.isInteger(fields.choiceCount) || !Number.isInteger(fields.matchCount) ||
        fields.matchCount < 1 || fields.choiceCount < fields.matchCount) return defaults;
    const guess = fields.matchCount / fields.choiceCount;
    return { ...defaults, guess };
  }
  function bkt(p, params, outcome) {
    const prediction = p * (1 - params.slip) + (1 - p) * params.guess;
    if (!independent(outcome)) return { prediction, posterior: p, next: p };
    const posterior = outcome === "success" ? p * (1 - params.slip) / prediction : p * params.slip / (1 - prediction);
    return { prediction, posterior, next: posterior + (1 - posterior) * params.learn };
  }
  function skillKey({ activity, stage, target, skillTarget, format, builtInSupport, scorerVersion }) {
    return [activity, stage, format, skillTarget || target, builtInSupport || "none", scorerVersion || 0].join("/");
  }
  function skillTargetFor(fact) {
    if (fact.activity === "sound-letter" && fact.target === "X") return "X-letter-name";
    return fact.skillTarget || fact.target;
  }

  function correction(fact, event, cueId) {
    if (fact.corrected) return;
    fact.corrected = true;
    fact.correctionEventId = event.id;
    fact.correctionAt = event.occurredAt;
    fact.correctionAssisted = Boolean(cueId);
    if (cueId) fact.correctionCueEventId = cueId;
  }

  // The adapters use the same content tables as the games. Both an unsent tablet
  // attempt and the validated server representation produce the same scored slots.
  function paintFacts(a, emit) {
    const e = a.evidence, paint = paintContent();
    const scene = paint.PICTURES.indexOf(a.contentId);
    if (scene < 0 || e.labels?.length !== 8) return;
    const regions = paint.layout(scene), hinted = new Map(), seen = new Map();
    for (const event of a.events) {
      const region = regions[event.regionId], label = region && e.labels[region.color - 1];
      if (!label || !e.labels[event.potId - 1]) continue;
      if (event.action === "hint" && event.shown) { hinted.set(region.id,event.id); continue; }
      if (event.action !== "response") continue;
      const correct = region.color === event.potId;
      if (seen.has(region.id)) {
        if (correct && seen.get(region.id).firstCorrect === false) correction(seen.get(region.id),event,hinted.get(region.id));
        continue;
      }
      const fact = emit(event, { slot: "region-" + region.id, stage: e.stage, target: label.id, skillTarget: label.type, choiceCount: e.labels.length, matchCount: 1,
        format: "match-mark", selection: e.labels[event.potId-1].id, position:event.potId-1, example: a.contentId + "-" + region.id, choices: e.labels.map(l => l.id), firstCorrect: correct,
        contrast: correct ? undefined : e.labels[event.potId - 1].id,
        cueEventId: hinted.get(region.id), outcome: hinted.has(region.id) ? "assisted" : correct ? "success" : "error" });
      seen.set(region.id, fact);
    }
  }

  function soundFacts(a, emit) {
    const e = a.evidence, level = Number(e.round);
    if (!Array.isArray(e.choices) || !Array.isArray(e.targets) || e.choices.length < 2) return;
    const words = new Map(soundContent().words.map(w => [w.id, w]));
    const choices = new Map(e.choices.map(c => [c.id, c]));
    const letter = a.activity === "sound-letter", seen = new Map(), hinted = new Map(), handled = new Set();
    const playback = new Map();
    const targetClass = id => letter ? (capitals.includes(id) ? id : null) : words.has(id) ? soundClass(words.get(id).phoneme) : null;
    for (const event of a.events) {
      if (event.action === "listen") {
        playback.set(event.itemId || event.targetId, ["requested","played","failed"].includes(event.outcome) ? event.outcome : "unknown");
        continue;
      }
      if (event.action === "hint" && event.outcome === "shown") { hinted.set(event.itemId,event.id); continue; }
      const choice = choices.get(event.itemId), word = words.get(event.itemId);
      if (event.action !== "answer" || !choice || !word || event.outcome === "canceled" || !e.targets.includes(event.targetId)) continue;
      const placedAt = e.targets.indexOf(event.targetId);
      const correct = choice.target === placedAt;
      // Sorting scores the pictured word against its intended target, not the destination of a wrong drag.
      const prompt = e.targets[level >= 4 ? choice.target : 0], target = targetClass(prompt);
      if (!target) continue;
      const previous = seen.get(target);
      if (previous && correct && !previous.firstCorrect && (level <= 3 || previous.example === word.id)) correction(previous,event,hinted.get(word.id));
      if (level <= 2 && previous) continue;
      if (handled.has(word.id)) continue;
      handled.add(word.id);
      const guided = event.assisted === true || hinted.has(word.id) || e.boardType === "practice";
      if (previous && (independent(previous.outcome) || guided)) continue;
      const contrast = level >= 4 ? targetClass(event.targetId) : soundClass(word.phoneme);
      // A cued choice is descriptive only. A different, uncued choice can be the board's first independent vote.
      const fact = emit(event, { slot: guided ? "guided-" + word.id : "target-" + target,
        stage: String(level), format: soundFormat(level), target, skillTarget: letter && target === "X" ? "X-letter-name" : target,
        choiceCount: level >= 4 ? e.targets.length : e.choices.length, matchCount: level >= 4 ? 1 : e.choices.filter(c => c.target === 0).length,
        targetExamples:e.choices.filter(c => c.target === e.targets.indexOf(prompt)).map(c => c.id),
        targetPositions: e.choices.flatMap((c,i) => c.target === e.targets.indexOf(prompt) ? [i] : []).join(","),
        selection: word.id, audio: playback.get(word.id) || playback.get(prompt) || "unknown",
        position: e.choices.findIndex(c => c.id === word.id), prompt, example: word.id, choices: [...choices.keys()], contrast: correct ? undefined : contrast, firstCorrect: correct,
        cueEventId: hinted.get(word.id), outcome: guided ? "assisted" : correct ? "success" : "error" });
      seen.set(target, fact);
    }
  }

  function picnicFacts(a, emit) {
    const e = a.evidence;
    if (!Array.isArray(e.requiredZones) || !Array.isArray(e.seats)) return;
    const openSlots = new Set(e.requiredZones.map(id => id.replace(":", "-")));
    const offeredSlots = new Set(openSlots), hints = new Map(), seen = new Map();
    let decidedSeat = false;
    const ambiguousSlots = new Set();
    for (const event of a.events) {
      const { slotId, seatId, itemId, outcome } = event;
      if (event.action === "hint" && outcome === "shown") { hints.set(slotId,event.id); continue; }
      if (event.action !== "placement" || !picnicItems.includes(itemId) || !e.seats.some(s => s.id === seatId) || !slotId) continue;
      if (["off-zone", "canceled", "insufficient-overlap"].includes(outcome)) continue;
      const item = slotId.slice(seatId.length + 1);
      if (!picnicItems.includes(item) || slotId !== seatId + "-" + item) continue;
      const seatOpen = [...openSlots].some(id => id.startsWith(seatId + "-"));
      const correct = openSlots.has(slotId) && itemId === item && outcome === "accepted";
      const variant = a.activity === "picnic-set" ? e.basketOrder?.join("-") : e.seats.map(s => s.character).join("-");
      const common = { variant, stage: String(e.round), builtInSupport: e.guidance || "none" };
      if (event.ambiguous) {
        const serve = a.activity === "picnic-serve";
        const slot = serve ? "unclear-seat" : "unclear-" + itemId;
        if (!ambiguousSlots.has(slot) && !(serve && decidedSeat)) {
          emit(event, {...common, slot, format:serve ? "select-seat" : "place-item", target:serve ? "incomplete-seat" : itemId,
            example:itemId, outcome:"uncertain"});
          ambiguousSlots.add(slot);
        }
        if (correct) openSlots.delete(slotId);
        continue;
      }
      if (a.activity === "picnic-serve") {
        if (!decidedSeat && openSlots.size) {
          const guided = event.assisted === true || hints.size > 0 || e.boardType === "practice";
          emit(event, { ...common, slot: "seat-choice", format: "select-seat", target: "incomplete-seat",
            choiceCount: e.seats.length, matchCount: e.seats.filter(s => [...openSlots].some(id => id.startsWith(s.id + "-"))).length,
            selection: seatId, position:e.seats.findIndex(s => s.id === seatId),
            example: e.seats.find(s => s.id === seatId).character, firstCorrect: seatOpen,
            contrast: seatOpen ? undefined : "complete-seat", outcome: guided ? "assisted" : seatOpen ? "success" : "error" });
          decidedSeat = true;
        }
      } else {
        // A fork aimed at the occupied napkin still belongs to the child's open fork slot.
        // Following that error with a correct fork placement is one corrected opportunity.
        const wrongOccupied = outcome === "occupied" && itemId !== item && openSlots.has(seatId + "-" + itemId);
        const slot = wrongOccupied ? seatId + "-" + itemId : slotId;
        const expected = wrongOccupied ? itemId : item;
        if (offeredSlots.has(slot) && (wrongOccupied || ["accepted", "wrong-item"].includes(outcome))) {
          if (!seen.has(slot)) {
            const guided = event.assisted === true || hints.has(slot) || e.boardType === "practice";
            const fact = emit(event, { ...common, slot, format: "place-item", choiceCount: picnicItems.length, matchCount:1, target: expected, example: expected,
              selection:itemId, position:e.basketOrder?.indexOf(itemId), placedItem: itemId, destination: item, firstCorrect: correct, contrast: wrongOccupied ? item : correct ? undefined : itemId, occupied: wrongOccupied, cueEventId: hints.get(slot),
              outcome: guided ? "assisted" : correct ? "success" : "error" });
            seen.set(slot, fact);
          } else if (correct && !seen.get(slot).firstCorrect) correction(seen.get(slot),event,hints.get(slot));
        }
      }
      if (correct) openSlots.delete(slotId);
    }
  }

  function tidyFacts(a, emit) {
    const e = a.evidence;
    if (!Array.isArray(e.attributes) || !Array.isArray(e.trayOrder) && !Array.isArray(e.items)) return;
    const target = e.attributes.join("-");
    if (!allowedTargets("tidy").includes(target)) return;
    const items = e.trayOrder || e.items.map(item => item.id);
    const seen = new Map(), hints = new Map();
    for (const event of a.events) {
      if (!items.includes(event.itemId)) continue;
      if (event.action === "hint" && event.shown) { hints.set(event.itemId,event.id); continue; }
      if (event.action !== "placement" || !["matched", "mismatch"].includes(event.outcome)) continue;
      const correct = event.outcome === "matched";
      if (seen.has(event.itemId)) {
        if (correct && !seen.get(event.itemId).firstCorrect) correction(seen.get(event.itemId),event,hints.get(event.itemId));
        continue;
      }
      const fact = emit(event, { slot: event.itemId, stage: String(e.round), format: Number(e.round) > 1 && e.role === "regular" && seen.size === 0 ? "switch-rule" : "sort-rule",
        target, ...(Array.isArray(e.pools) && {choiceCount:e.pools.length,matchCount:1}),
        ...(e.previousAttemptId && {previousAttemptId:e.previousAttemptId}),
        ...(["practice","retry","advance","return-from-practice","circuit-complete"].includes(e.transition) && {transition:e.transition}),
        selection:(e.pools || []).some(p => (typeof p === "string" ? p : p.id) === event.targetId) ? event.targetId : undefined,
        position:items.indexOf(event.itemId), example: event.itemId, firstCorrect: correct, contrast: correct ? undefined : event.matching?.length === 1 ? "partial-match" : "wrong-pool",
        firstPlacement: seen.size === 0, cueEventId: hints.get(event.itemId), outcome: hints.has(event.itemId) || e.practice ? "assisted" : correct ? "success" : "error" });
      seen.set(event.itemId, fact);
    }
  }

  function puzzleFacts(a, emit) {
    const e = a.evidence, hinted = new Set(), drops = new Set();
    let supported = false, independentJoin = false, preview = false;
    for (const event of a.events) {
      if (event.action === "preview") { preview = true; continue; }
      const pair = [event.itemId, event.targetId].map(Number).sort((x, y) => x - y);
      if (!pair.every(i => Number.isInteger(i) && i >= 0 && i < e.pieces) || pair[0] === pair[1]) continue;
      const width = Math.sqrt(e.pieces);
      if (pair[1] - pair[0] !== width && !(pair[1] - pair[0] === 1 && Math.floor(pair[0] / width) === Math.floor(pair[1] / width))) continue;
      const key = pair.join("-");
      if (event.action === "hint") { hinted.add(key); continue; }
      if (event.action !== "join" || !event.dropId || drops.has(event.dropId) || !["joined", "assisted"].includes(event.outcome)) continue;
      drops.add(event.dropId);
      const guided = event.outcome === "assisted" || hinted.has(key);
      if (guided ? supported : independentJoin) continue;
      emit(event, { slot: guided ? "guided-pair" : "first-join", stage: String(e.pieces), target: "join", format: "join-pair",
        example: a.contentId + "-" + key, preview, pairHelpBeforeJoin: hinted.has(key), firstCorrect: true, outcome: guided ? "assisted" : "success" });
      if (guided) supported = true;
      else independentJoin = true;
    }
  }
  function pathFacts(a, emit) {
    const e = a.evidence;
    if (a.outcome !== "completed" || !Number.isInteger(e.goalCell) || e.finalCell !== e.goalCell ||
        !["guided", "avatar", "independent"].includes(e.support)) return;
    const changed = Array.isArray(e.routeBlocks) && e.routeBlocks.length > 0;
    emit({}, { slot: "route", stage: String(e.round), format: changed ? "changed-route" : "regular-route", target: changed ? "detour" : "route",
      example: a.contentId + "-layout-" + e.layout, layout: e.layout, detour: [...(e.routeBlocks || [])].sort((a,b) => a-b).join(","), firstCorrect: true, outcome: e.support === "independent" ? "success" : "assisted" });
  }
  function sandFacts(a, emit) {
    const e = a.evidence, index = a.events.findIndex(row => row.action === "submit"), event = a.events[index];
    if (!event || !capitals.includes(e.letter) || ["warm-up", "watch"].includes(e.stage) || e.scorerVersion !== 1 ||
        !["match", "mismatch", "uncertain"].includes(event.outcome)) return;
    const uncertain = event.outcome === "uncertain" || event.confidence === "low";
    const assisted = event.assisted || e.role === "focused" || a.events.slice(0, index).some(row => row.action === "prompt" &&
      ["stroke", "example"].includes(row.kind) && ["played", "shown"].includes(row.delivery));
    emit(event, { slot: "submission", stage: e.stage, format: "submit-letter", target: e.letter, example: e.letter,
      confidence: event.confidence, scorerVersion: e.scorerVersion, firstCorrect: uncertain ? undefined : event.outcome === "match",
      contrast: !uncertain && event.outcome === "mismatch" &&
        ["missing_diagonal", "missing_middle_bar", "missing_bottom_bar", "missing_crossbar", "missing_tail", "reversed"].includes(event.feature) ? event.feature : undefined,
      corrected: event.outcome === "mismatch" && a.events.slice(index + 1).some(row => row.action === "submit" && row.outcome === "match"),
      outcome: uncertain ? "uncertain" : assisted ? "assisted" : event.outcome === "match" ? "success" : "error" });
  }

  const adapters = { paint: paintFacts, "sound-picture": soundFacts, "sound-letter": soundFacts,
    "picnic-set": picnicFacts, "picnic-serve": picnicFacts, tidy: tidyFacts, puzzle: puzzleFacts, path: pathFacts, "sand-letters": sandFacts };

  // Keep the source board for a possible level check. Criteria for advancing at
  // the destination still belong to the activity's own progression rules.
  function readinessBoard(a, facts) {
    const e = a.evidence, sound = a.activity.startsWith("sound-"), picnic = a.activity.startsWith("picnic-");
    if (!sound && !picnic || e.boardType !== "ordinary" || a.outcome !== "completed" || !e.visitId ||
        !Number.isInteger(e.boardInVisit) || !facts.length) return;
    const board = { ordinal: e.boardInVisit, clean: false, advanced: e.roundCleared === true || e.cleanAfter >= 3 };
    facts[0].board = board;
    if (!e.clean || e.mistakes !== 0 || e.hints !== 0 || a.events.some(row => row.action === "hint" && row.outcome === "shown")) return;
    if (sound) {
      board.targets = [...new Set(facts.map(f => f.target))];
      const answers = a.events.filter(row => row.action === "answer" && row.outcome !== "canceled");
      board.clean = e.choices.filter(c => c.target >= 0).every(c => answers.some(row => row.itemId === c.id &&
        row.targetId === e.targets[c.target] && row.outcome === "correct")) && answers.every(row => row.outcome === "correct" && !row.assisted);
    } else {
      const placements = a.events.filter(row => row.action === "placement" && row.outcome !== "canceled");
      board.clean = placements.every(row => row.outcome === "accepted" && row.response === 1 && !row.assisted && !row.ambiguous) &&
        picnicItems.every(item => placements.some(row => row.itemId === item));
      if (a.activity === "picnic-set") board.variant = Array.isArray(e.basketOrder) && new Set(e.basketOrder).size === 4 &&
        e.basketOrder.every(item => picnicItems.includes(item)) ? e.basketOrder.join("-") : null;
      else board.variant = e.guestExemplar && e.guestSeatId ? e.guestExemplar + "-" + e.guestSeatId : null;
    }
  }

  function deriveOpportunities(attempt, { deviceSequence, playDate } = {}) {
    if (!attempt || !Object.hasOwn(adapters, attempt.activity) || !attempt.id || !attempt.childId ||
        !attempt.evidence || !Array.isArray(attempt.events) || !Number.isSafeInteger(attempt.startedAt)) return [];
    if (attempt.versions && !compatible(attempt.versions) || !Number.isFinite(new Date(attempt.startedAt).getTime())) return [];
    const supportedContent = ["paint", "sand-letters"].includes(attempt.activity) ? 1 : 2;
    if (attempt.contentVersion !== supportedContent) return [];
    const facts = [], catalog = CATALOG[attempt.activity];
    const day = playDate || attempt.playDate;
    const originalDay = validDay(day) ? day : new Date(attempt.startedAt).toISOString().slice(0, 10);
    const sequence = deviceSequence ?? attempt.deviceSequence ?? attempt.sequence ?? 0;
    const rawRole = attempt.evidence.boardType || attempt.evidence.role;
    const role = ["regular", "ordinary", "practice", "readiness", "focused", "opening", "detour", "check", "return", "later", "replay", "retry", "retry-after-practice"].includes(rawRole) ? rawRole : "regular";
    const emit = (event, fields) => {
      const fact = { id: attempt.id + ":" + fields.slot, attemptId: attempt.id, childId: attempt.childId, activity: attempt.activity,
        occurredAt: Number.isSafeInteger(event.occurredAt) && event.occurredAt >= attempt.startedAt &&
          event.occurredAt <= (attempt.endedAt ?? attempt.lastAt ?? event.occurredAt) ? event.occurredAt : attempt.startedAt,
        deviceSequence: Number.isSafeInteger(sequence) ? sequence : 0, playDate: originalDay,
        role, versions: VERSIONS, boardOutcome: attempt.outcome, ...(event.id && {responseEventId:event.id}),
        ...(uuid.test(attempt.evidence.decisionId) && {decisionId:attempt.evidence.decisionId}),
        ...(attempt.evidence.visitId && { visitId: attempt.evidence.visitId }), ...(attempt.runId && { runId: attempt.runId }),
        ...Object.fromEntries(Object.entries(fields).filter(([,v]) => v !== undefined)) };
      if (catalog.stages.includes(fact.stage) && catalog.formats.includes(fact.format)) facts.push(fact);
      return fact;
    };
    adapters[attempt.activity](attempt, emit);
    readinessBoard(attempt, facts);
    return facts;
  }

  // A stable layout description shared by the device and the API. Only the
  // server's curriculum-filtered projection of this record is sent to Bedrock.
  function taskBoard(a) {
    const e = a.evidence;
    switch (a.activity) {
      case "sound-picture":
      case "sound-letter":
        return { prompts: e.targets, choices: e.choices?.map(c => [c.id, c.target]), audio:
          a.events.filter(ev => ev.action === "listen").slice(-4).map(ev =>
            [ev.itemId || ev.targetId, ["requested", "played", "failed"].includes(ev.outcome) ? ev.outcome : "unknown"]) };
      case "paint": return { picture: a.contentId, pots: e.labels?.map(l => l.id),
        regions: paintContent().layout(paintContent().PICTURES.indexOf(a.contentId)).map(r => r.color) };
      case "picnic-set":
      case "picnic-serve": return { seats: e.seats?.map(s => [s.id, s.character, !!s.startsComplete]),
        open: e.requiredZones, basket: e.basketOrder, guidance: e.guidance };
      case "tidy": return { rule: e.attributes, previousRule: e.round > 1 ? [["kind"],["color"],["size"]][e.round-2] : undefined,
        visibleCue: e.practiceCue?.itemId ? [e.practiceCue.itemId,e.practiceCue.poolId] : undefined, objects: e.trayOrder || e.items?.map(i => i.id),
        pools: e.pools?.map(p => typeof p === "string" ? p : p.id) };
      case "puzzle": return { picture: a.contentId, pieces: e.pieces, arrangement:e.dealOrder, preview: a.events.some(ev => ev.action === "preview") };
      case "path": return { layout: e.layout, start: e.startCell, goal: e.goalCell, detour: e.routeBlocks,
        obstacles: e.obstacles?.map(o => [o.cell, o.type]) };
      case "sand-letters": return { letter: e.letter, stage: e.stage, role: e.role, scorer: e.scorerVersion };
    }
  }
  function boundaryState(a) {
    const last = a.events.at(-1);
    return {
      visitId: a.evidence.visitId || a.runId,
      cutoff: { count: a.events.length, last: last?.id || null, at: a.outcome === "completed" ? a.endedAt : last?.occurredAt ?? a.startedAt },
      layout: JSON.stringify(taskBoard(a))
    };
  }
  function predict(snapshot, fields) {
    const params = parametersFor(fields);
    if (!params) return null;
    const key = skillKey({ ...fields, skillTarget: skillTargetFor(fields) });
    return bkt(snapshot?.skills?.[key]?.p ?? params.prior, params).prediction;
  }
  function replay(facts, base) {
    const validBase = compatible(base?.versions);
    const skills = validBase ? { ...base.skills } : {};
    const unique = new Set(), cloned = new Set();
    const byTime = [...facts].filter(fact => fact && typeof fact.id === "string" && compatible(fact.versions) &&
      validDay(fact.playDate) && Number.isSafeInteger(fact.occurredAt)).sort(order);
    const childId = (validBase && base.childId) || byTime[0]?.childId || null;
    for (const fact of byTime) {
      if (fact.childId !== childId || unique.has(fact.id) || !independent(fact.outcome) || fact.choiceCount === 1 || (fact.choiceCount && fact.choiceCount === fact.matchCount)) continue;
      const mapping = Object.hasOwn(CATALOG, fact.activity) && CATALOG[fact.activity];
      if (!mapping?.stages?.includes(fact.stage) || !mapping.formats.includes(fact.format)) continue;
      unique.add(fact.id);
      const target = skillTargetFor(fact), key = skillKey({ ...fact, skillTarget: target });
      const params = parametersFor(fact);
      const previous = skills[key];
      if (!previous) skills[key] = { activity: fact.activity, target, stage: fact.stage, format: fact.format,
        p: params.prior, count: 0, successes: 0, errors: 0, dates: [], examples: [], successExamples: [], reviewStep: 0 };
      else if (!cloned.has(key)) skills[key] = { ...previous, dates: [...previous.dates], examples: [...previous.examples], successExamples: [...previous.successExamples] };
      cloned.add(key);
      const skill = skills[key];
      const step = bkt(skill.p, params, fact.outcome);
      const success = fact.outcome === "success";
      // A later-day independent success lengthens the next review interval. Same-day repetitions never do.
      if (!success) skill.reviewStep = 0;
      else if (skill.reviewDue && fact.playDate >= skill.reviewDue) skill.reviewStep = Math.min(2, skill.reviewStep + 1);
      skill.count++; skill.successes += Number(success); skill.errors += Number(!success);
      if (!skill.dates.includes(fact.playDate)) skill.dates.push(fact.playDate);
      if (fact.example && !skill.examples.includes(fact.example)) skill.examples.push(fact.example);
      if (success && fact.example && !skill.successExamples.includes(fact.example)) skill.successExamples.push(fact.example);
      skill.lastAt = fact.occurredAt;
      skill.reviewDue = new Date(Date.parse(fact.playDate) + [1, 3, 7][skill.reviewStep] * DAY).toISOString().slice(0, 10);
      skill.lastPrediction = step.prediction;
      skill.p = step.next;
    }
    return { versions: VERSIONS, childId, skills };
  }

  // The lesson passes only feasible candidates for the child's selected level.
  // A null target delegates to the activity's original, constrained board generator.
  function seeded(seed, target) {
    let value = 2166136261;
    for (const ch of String(seed) + "|" + target) value = Math.imul(value ^ ch.charCodeAt(0), 16777619) >>> 0;
    return value;
  }
  function selectPractice({ activity, stage, format, candidates, snapshot, playDate, seed = 0, entitled, consent,
    draw, chosenTarget, requiredTarget, builtInSupport, scorerVersion } = {}) {
    const entry = Object.hasOwn(CATALOG, activity) && CATALOG[activity];
    const approved = allowedTargets(activity);
    const pool = Array.isArray(candidates) ? [...new Set(candidates.filter(id => approved.includes(id)))] : [];
    if (requiredTarget) return pool.includes(requiredTarget) ? {target:requiredTarget, reason:"required"} : {target:null, reason:"authored"};
    if (chosenTarget) return pool.includes(chosenTarget) ? {target:chosenTarget, reason:"child-choice"} : {target:null, reason:"authored"};
    if (!consent || !entitled || !entry?.scored || !entry.stages.includes(String(stage)) || !entry.formats.includes(format) ||
        !pool.length || !compatible(snapshot?.versions)) return { target: null, reason: "authored" };
    const rows = pool.map(target => {
      const fields = { activity, stage: String(stage), target, format, builtInSupport, scorerVersion };
      const state = snapshot.skills[skillKey({ ...fields, skillTarget: skillTargetFor(fields) })];
      return { target, state, prediction: predict(snapshot, fields), tie: seeded(seed, target) };
    });
    const sound = activity.startsWith("sound-");
    const count = rows.reduce((n, row) => n + (row.state?.count || 0), 0);
    const turn = Number.isInteger(draw) && draw > 0 ? draw : count + 1;
    if (sound && turn <= 3) return { target: null, reason: "cold-start" };
    const tie = (a, b) => a.tie - b.tie || lexical(a.target, b.target);
    const coverage = (a, b) => (a.state?.count || 0) - (b.state?.count || 0) || tie(a, b);
    let candidate, reason;
    if (sound && turn % 4 === 0) { candidate = rows.sort(coverage)[0]; reason = "coverage"; }
    else {
      const due = validDay(playDate) && rows.filter(row => row.state?.reviewDue <= playDate).sort((a, b) =>
        lexical(a.state.reviewDue, b.state.reviewDue) || tie(a, b))[0];
      const known = rows.filter(row => row.state?.count).sort((a, b) =>
        a.prediction - b.prediction || a.state.lastAt - b.state.lastAt || tie(a, b));
      candidate = due || known[0] || rows.sort(coverage)[0];
      reason = due ? "later-review" : known.length ? "focus" : "discovery";
    }
    return { target: candidate.target, reason, prediction: candidate.prediction };
  }

  // Describe the current play event without giving a hint, move or retry independent skill credit.
  // Both ends derive this context from the game record. Only the server supplies it to inference.
  const playBoundaries = ["play-response", "play-help", "play-finish", "practice-entry"];
  const isPlayBoundary = boundary => playBoundaries.includes(boundary);

  function playObservation(a, boundary) {
    if (!a?.evidence || !Array.isArray(a.events) || !compatible(a.versions) || !CATALOG[a.activity]?.scored) return null;
    const { activity, evidence: e, events } = a;
    const role = e.boardType || e.role || "regular";
    const finish = boundary === "play-finish";
    const help = boundary === "play-help";
    const practiceEntry = boundary === "practice-entry";
    if (!isPlayBoundary(boundary) || ["readiness", "check", "focused", "practice"].includes(role) ||
        e.hardCheck || (practiceEntry && activity !== "tidy") || ((finish || practiceEntry) && a.outcome !== "completed")) return null;

    // Automatic guidance can append its display receipt immediately after the child's Crab Path move.
    const last = events.at(-1);
    const event = activity === "path" && last?.action === "guided-step"
      ? events.findLast(row => row.action === "move" || row.action === "hint") : last;
    if (!event) return null;
    const requested = help && event.action === "help-request";
    const hintAction = requested ? "help-request" : "hint";
    const facts = deriveOpportunities(a);
    let fact = facts.findLast(f => f.responseEventId === event.id || f.correctionEventId === event.id);
    let stage, format, target, example, contrast, cueIds, skillTarget;
    switch (activity) {
      case "paint": {
        const picture = paintContent().PICTURES.indexOf(a.contentId);
        const region = picture >= 0 && paintContent().layout(picture)[event.regionId];
        if (!region || (!finish && event.action !== (help ? hintAction : "response"))) return null;
        const label = e.labels[region.color - 1];
        stage = e.stage;
        format = "match-mark";
        target = label.id;
        skillTarget = label.type;
        example = a.contentId + "-" + region.id;
        contrast = facts.findLast(f => f.target === target && f.contrast)?.contrast;
        cueIds = ["match-mark", "compare-marks"];
        break;
      }
      case "sound-picture":
      case "sound-letter": {
        if ((!finish && event.action !== (help ? hintAction : "answer")) || event.outcome === "canceled") return null;
        if (finish) fact ||= facts.at(-1);
        if (requested && (!e.targets?.includes(event.targetId) || !e.choices?.some(c => c.id === event.itemId))) return null;
        const word = soundContent().words.find(w => w.id === event.targetId);
        const letter = activity === "sound-letter";
        target = fact?.target || (letter ? event.targetId : word && soundClass(word.phoneme));
        stage = String(e.round);
        format = soundFormat(e.round);
        contrast = fact?.contrast || facts.findLast(f => f.target === target && f.contrast)?.contrast;
        cueIds = target === "X" && letter ? ["x-association"] :
          ["model-example", "compare-sounds", ...(letter ? ["picture-letter-bridge"] : [])];
        break;
      }
      case "picnic-set":
      case "picnic-serve":
        if ((!finish && event.action !== (help ? hintAction : "placement")) ||
            ["off-zone", "canceled", "insufficient-overlap"].includes(event.outcome)) return null;
        stage = String(e.round);
        if (activity === "picnic-serve") {
          format = "select-seat";
          target = "incomplete-seat";
          cueIds = ["scan-seats", "model-missing-item"];
        } else {
          format = "place-item";
          target = fact?.target || event.slotId?.split("-").at(-1) || event.itemId;
          cueIds = ["reference-setting", ...(["fork", "napkin"].includes(target) ? ["contrast-items"] : [])];
        }
        break;
      case "tidy":
        if (practiceEntry ? e.transition !== "practice" : event.action !== (help ? hintAction : "placement")) return null;
        stage = String(e.round);
        format = fact?.format || facts.at(-1)?.format || "sort-rule";
        target = e.attributes?.join("-");
        cueIds = Number(stage) > 1 ? ["contrast-objects", "show-rule-change"] : ["contrast-objects"];
        break;
      case "puzzle": {
        if (!finish && event.action !== (help ? hintAction : "join") && !(event.action === "drop" && !help)) return null;
        const pair = [Number(event.itemId), Number(event.targetId)].sort((x, y) => x - y);
        const width = Math.sqrt(e.pieces);
        if (!pair.every(i => Number.isInteger(i) && i >= 0 && i < e.pieces) ||
            !(pair[1] - pair[0] === width || (pair[1] - pair[0] === 1 && Math.floor(pair[0] / width) === Math.floor(pair[1] / width)))) return null;
        stage = String(e.pieces);
        format = "join-pair";
        target = "join";
        example = a.contentId + "-" + pair.join("-");
        cueIds = ["picture-detail", "matching-edge"];
        break;
      }
      case "path":
        if (!finish && event.action !== (help ? hintAction : "move")) return null;
        if (finish) fact ||= facts.at(-1);
        stage = String(e.round);
        target = e.routeBlocks?.length ? "detour" : "route";
        format = target === "detour" ? "changed-route" : "regular-route";
        cueIds = target === "detour" ? ["first-legal-turn", "contrast-routes"] : ["first-legal-turn"];
        break;
      case "sand-letters":
        if (!["trace", "copy", "recall", "later-recall"].includes(e.stage)) return null;
        if (!finish && !requested && (help ? event.action !== "prompt" || !["stroke", "example"].includes(event.kind) : event.action !== "submit")) return null;
        stage = e.stage;
        format = "submit-letter";
        target = e.letter;
        // Trace-to-recall remains a readiness decision.
        cueIds = stage === "trace" ? ["focus-stroke"] : ["highlight-model", "fade-copy"];
        break;
      default:
        return null;
    }
    if (!CATALOG[activity].stages.includes(stage) || !allowedTargets(activity).includes(target)) return null;
    // Help before a first answer and exploratory moves are context, never new scoring slots.
    const anchor = { activity, stage, format, target, skillTarget, role, attemptId: a.id, childId: a.childId,
      deviceSequence: a.deviceSequence, runId: a.runId, visitId: e.visitId, versions: a.versions, boardOutcome: a.outcome,
      id: a.id + ":play-" + event.id, slot: "play", outcome: "unscored", occurredAt: event.occurredAt ?? a.startedAt,
      ...fact, ...(example && { example }), ...(contrast && { contrast }) };
    const recentMoves = activity === "path" || activity === "puzzle" ? events
      .filter(row => ["move", "drop", "join", "hint"].includes(row.action)).slice(-4) : [];
    const activeSeconds = Number.isFinite(e.activeMs) ? Math.max(0, Math.round(e.activeMs / 1000)) : undefined;
    return { anchor, cueIds, event, recentMoves, activeSeconds };
  }

  function readinessEvidence(scoped, anchor, prior) {
    const { activity, stage, runId, visitId } = anchor;
    if (!runId || !visitId) return false;
    const allowed = activity.startsWith("sound-") ? ["2", "3", "4"] : activity === "picnic-set" ? ["1", "2"] : activity === "picnic-serve" ? ["1"] : [];
    if (!allowed.includes(stage)) return false;
    const boards = scoped.filter(f => f.board && f.activity === activity && f.runId === runId && f.visitId === visitId && f.stage === stage)
      .sort((a,b) => a.board.ordinal - b.board.ordinal).slice(-2);
    if (boards.length !== 2 || boards[1].attemptId !== anchor.attemptId || boards[1].board.advanced ||
        boards[1].board.ordinal !== boards[0].board.ordinal + 1 || !boards.every(f => f.board.clean)) return false;
    const resolved = prior.some(p => p.activity === activity && p.strategyId === "readiness-check" &&
      p.stage === stage && p.runId === runId && p.visitId === visitId && (p.resolvedAt ?? p.occurredAt) >= boards[0].occurredAt);
    if (resolved) return false;
    const diverse = activity.startsWith("sound-") ? new Set(boards.flatMap(f => f.board.targets)).size >= 2 :
      boards.every(f => f.board.variant) && boards[0].board.variant !== boards[1].board.variant;
    return diverse && boards;
  }

  function picnicErrors(scoped, anchor) {
    if (Number(anchor.stage) < 2 || !anchor.runId || !anchor.visitId) return [];
    const run = scoped.filter(f => f.activity === anchor.activity && f.stage === anchor.stage &&
      f.role === "ordinary" && f.boardOutcome === "completed" && f.runId === anchor.runId && f.visitId === anchor.visitId);
    const boards = run.filter(f => f.board).sort((a,b) => a.board.ordinal - b.board.ordinal).slice(-2);
    if (boards.length !== 2 || boards[1].attemptId !== anchor.attemptId || boards[1].board.ordinal !== boards[0].board.ordinal + 1) return [];
    const errors = boards.map(board => run.filter(f => f.attemptId === board.attemptId && f.outcome === "error" &&
      f.target === anchor.target && f.contrast));
    for (const current of errors[1]) {
      const previous = errors[0].find(f => f.contrast === current.contrast && f.placedItem === current.placedItem && f.destination === current.destination);
      if (previous) return [previous, current];
    }
    return [];
  }

  function eligibleStrategies({ activity, target, stage, format, boundary, attemptId, history = [], priorExposures = [] } = {}) {
    const entry = Object.hasOwn(CATALOG, activity) && CATALOG[activity];
    if (!entry?.scored || !entry.boundaries.includes(boundary) || !entry.stages.includes(String(stage)) ||
        !entry.formats.includes(format)) return [];
    const scoped = [...new Map(history.filter(f => f && compatible(f.versions)).map(f => [f.id, f])).values()].sort(order);
    if (new Set(scoped.map(f => f.childId)).size !== 1) return [];
    const comparable = scoped.filter(f => f.activity === activity && f.target === target && f.format === format);
    const anchor = comparable.findLast(f => f.stage === String(stage) && (!attemptId || f.attemptId === attemptId));
    if (!anchor || ["practice", "readiness", "focused", "check"].includes(anchor.role) ||
        (boundary !== "hint-request" && anchor.boardOutcome !== "completed")) return [];
    const same = comparable.filter(f => !(f.choiceCount && f.choiceCount === f.matchCount) && (activity === "path" ? f.layout === anchor.layout : f.stage === anchor.stage) &&
      !["practice", "readiness", "focused", "check"].includes(f.role));
    const options = [];
    const add = (id, reason, evidence) => options.push({ id, reason, facts: evidence.map(f => f.id) });
    const ready = readinessEvidence(scoped, anchor, priorExposures);
    if (ready) add("readiness-check", "independent_readiness", ready);
    switch (activity) {
      case "sound-picture":
      case "sound-letter": {
        if (anchor.role !== "ordinary" || anchor.outcome !== "error") break;
        const boards = new Map();
        for (const f of same.filter(f => f.role === "ordinary" && f.boardOutcome === "completed")) {
          if (!boards.has(f.attemptId) || !independent(boards.get(f.attemptId).outcome)) boards.set(f.attemptId, f);
        }
        const layout = f => [...f.choices].sort().join("|");
        const earlier = [...boards.values()].slice(-3).filter(f => f.outcome === "error" && f.attemptId !== anchor.attemptId &&
          f.choices?.length && anchor.choices?.length && layout(f) !== layout(anchor));
        if (!earlier.length) break;
        const prior = earlier.findLast(f => f.contrast && f.contrast === anchor.contrast) || earlier.at(-1);
        const pair = [prior, anchor];
        if (activity === "sound-letter" && target === "X") { add("x-association", "repeated_error", pair); break; }
        if (activity === "sound-letter") {
          const sounds = new Set(soundContent().words.filter(w => w.letter === target).map(w => soundClass(w.phoneme)));
          const dates = new Map(scoped.filter(f => f.activity === "sound-picture" && sounds.has(f.target) &&
            f.outcome === "success" && validDay(f.playDate)).map(f => [f.playDate, f]));
          if (dates.size >= 2) add("picture-letter-bridge", "related_sound_independent", [...pair, ...[...dates.values()].slice(-2)]);
        }
        if (prior.contrast && prior.contrast === anchor.contrast) add("compare-sounds", "repeated_contrast", pair);
        else add("model-example", "repeated_error", pair);
        break;
      }
      case "paint": {
        const errors = same.slice(-3).filter(f => f.outcome === "error" && f.contrast);
        const match = errors.findLast(f => errors.some(g => g.example !== f.example && g.contrast === f.contrast));
        if (match) {
          const pair = [errors.findLast(f => f.example !== match.example && f.contrast === match.contrast), match];
          add("match-mark", "repeated_error", pair);
          add("compare-marks", "repeated_contrast", pair);
        }
        break;
      }
      case "picnic-set":
      case "picnic-serve": {
        const pair = picnicErrors(scoped, anchor);
        if (!pair.length) break;
        if (activity === "picnic-set") {
          add("reference-setting", "repeated_error", pair);
          if ([anchor.target, pair[0].contrast].sort().join("/") === "fork/napkin") add("contrast-items", "repeated_contrast", pair);
        } else if (pair[0].contrast === "complete-seat") {
          add("scan-seats", "repeated_complete_seat", pair);
          add("model-missing-item", "repeated_complete_seat", pair);
        }
        break;
      }
      case "tidy": {
        if (anchor.transition !== "practice" || !anchor.previousAttemptId || anchor.previousAttemptId === anchor.attemptId) break;
        const errors = scoped.filter(f => f.activity === activity && f.target === target && f.stage === stage &&
          f.runId === anchor.runId && f.boardOutcome === "completed" && f.role !== "practice" && f.outcome === "error");
        const pair = [anchor.previousAttemptId, anchor.attemptId].map(id => errors.find(f => f.attemptId === id));
        if (pair.every(Boolean)) {
          add("contrast-objects", "repeated_error", pair);
          if (Number(stage) > 1) add("show-rule-change", "changed_rule", pair);
        }
        break;
      }
      case "puzzle":
      case "path": {
        const boards = new Map();
        for (const f of same.filter(f => f.boardOutcome === "completed")) {
          if (!boards.has(f.attemptId) || f.outcome === "assisted") boards.set(f.attemptId, f);
        }
        const pair = [...boards.values()].slice(activity === "puzzle" ? -2 : -3).filter(f => f.outcome === "assisted").slice(-2);
        if (pair.length === 2 && activity === "puzzle") {
          add("picture-detail", "prior_pair_help", pair);
          add("matching-edge", "prior_pair_help", pair);
        } else if (pair.length === 2 && target === "detour" && Number.isInteger(anchor.layout)) {
          add("first-legal-turn", "prior_detour_help", pair);
          add("contrast-routes", "prior_detour_help", pair);
        }
        break;
      }
      case "sand-letters": {
        const pair = same.filter(f => f.role === "regular" && f.boardOutcome === "completed" && f.visitId === anchor.visitId).slice(-2);
        if (!anchor.visitId || pair.length !== 2 || pair[1].id !== anchor.id || pair[0].attemptId === anchor.attemptId ||
            priorExposures.some(p => p.activity === activity && p.target === target && p.occurredAt >= pair[0].occurredAt &&
              p.strategyId && p.strategyId !== "continue")) break;
        if (stage === "trace" && pair.every(f => f.outcome === "success")) add("fade-copy", "independent_trace", pair);
        if (pair.every(f => f.outcome === "error") && pair[0].contrast && pair[0].contrast === pair[1].contrast) {
          if (stage === "trace") add("focus-stroke", "repeated_feature", pair);
          else { add("highlight-model", "repeated_feature", pair); add("fade-copy", "repeated_feature", pair); }
        }
        break;
      }
    }
    return options.filter(option => {
      const previous = priorExposures.filter(p => p.activity === activity && p.target === target && (!p.stage || p.stage === stage) &&
        p.strategyId === option.id && ["error", "declined", "interrupted"].includes(p.outcome)).at(-1);
      return !previous || new Set(same.filter(f => independent(f.outcome) && f.occurredAt > (previous.resolvedAt ?? previous.occurredAt) &&
        f.attemptId !== previous.attemptId).map(f => f.attemptId)).size >= 2;
    });
  }

  return { taskBoard, boundaryState, isPlayBoundary, playObservation, order, parametersFor, VERSIONS, CATALOG, PARAMETER_PACK, validatePack, allowedTargets, bkt, deriveOpportunities, replay, predict, skillKey, selectPractice, eligibleStrategies, soundClass, soundFormat };
});
