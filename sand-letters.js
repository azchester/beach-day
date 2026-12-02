(function (root, create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./sand-letters-content"));
  else root.SandLetters = create(root.SandLettersContent);
})(typeof self !== "undefined" ? self : globalThis, function (model) {
  "use strict";
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const stages = ["watch", "trace", "copy", "recall", "later-recall", "warm-up"];
  const roles = ["regular", "readiness", "focused", "return", "later", "replay"];
  const prompts = ["name", "caregiver-name", "example", "stroke"];
  const cleanFirst = e => e.first?.outcome === "match" && !e.first.assisted && e.role !== "focused";
  const firstDate = (before, date) => !before || date < before ? date : before;
  const stageRank = key => ["trace", "copy", "recall"].indexOf(key);

  // Rebuild the assessment from the ordered structured journal on both the tablet and the server.
  // Only these fields leave the tablet; pointer coordinates and ink revisions stay in memory.
  function verify(raw, attempt) {
    const {letter, stage, role, visitId} = raw;
    if (attempt.contentVersion !== 1 || attempt.contentId !== letter || !Object.hasOwn(model.letters, letter)
      || !stages.includes(stage) || !roles.includes(role) || !uuid.test(visitId)
      || (stage === "later-recall") !== (role === "later") || (role === "readiness" && stage !== "recall")
      || Object.entries(model.versions).some(([key, version]) => raw[key] !== version)) return null;
    const scored = !["watch","warm-up"].includes(stage);
    const events = [], submissions = [];
    let assisted = role === "focused", previousRevision = 0, hints = 0, undos = 0, cancellations = 0, promptMode = "spoken";
    for (const event of attempt.events) {
      const {id, action} = event;
      if (action === "prompt") {
        if (!prompts.includes(event.kind) || !["played","shown","muted","failed","dismissed"].includes(event.delivery)) return null;
        const delivered = ["played","shown"].includes(event.delivery);
        if (delivered && ["example","stroke"].includes(event.kind)) { assisted = true; hints++; }
        if (delivered && event.kind === "caregiver-name") promptMode = "caregiver";
        events.push({id, action, kind:event.kind, delivery:event.delivery});
      } else if (action === "submit") {
        if (!scored || !Number.isSafeInteger(event.revision) || event.revision <= previousRevision
          || !["match","mismatch","uncertain"].includes(event.outcome)
          || event.confidence !== (event.outcome === "uncertain" ? "low" : "high")
          || !["finger","stylus","unknown"].includes(event.inputMode)
          || event.feature != null && (event.outcome !== "mismatch" || !model.supportsFeature(letter,event.feature))) return null;
        const response = {id, action, revision:event.revision, outcome:event.outcome, feature:event.feature || null,
          confidence:event.confidence, inputMode:event.inputMode, assisted};
        if (stage === "trace" && ["low","medium","high"].includes(event.coverageBand) &&
          ["low","medium","high"].includes(event.strayBand) && ["unknown","starts-at-dot","opposite-end","another-start"].includes(event.direction) &&
          Array.isArray(event.completedSegments) && event.completedSegments.every(n=>Number.isInteger(n) && n >= 0 && n < model.letters[letter].paths.length)) {
          Object.assign(response,{coverageBand:event.coverageBand,strayBand:event.strayBand,direction:event.direction,
            completedSegments:[...new Set(event.completedSegments)].sort((a,b)=>a-b)});
        }
        submissions.push(response);
        events.push(response);
        previousRevision = event.revision;
      } else if (action === "undo" || action === "cancel") {
        if (action === "undo") undos++; else cancellations++;
        events.push({id, action});
      } else return null;
    }
    const first = submissions[0] || null;
    const evidence = {letter, stage, role, visitId, ...model.versions, first, hints, undos, cancellations, promptMode,
      offered: Number(scored), attempted: Number(Boolean(first)), corrected: Boolean(first && first.outcome !== "match" && submissions.some(s => s.outcome === "match")),
      submittedMismatches:submissions.filter(s => s.outcome === "mismatch").length,
      uncertain:submissions.filter(s => s.outcome === "uncertain").length,
      terminal:submissions.at(-1)?.outcome || null};
    if (uuid.test(raw.sourceAttemptId)) evidence.sourceAttemptId = raw.sourceAttemptId;
    if (uuid.test(raw.decisionId)) evidence.decisionId = raw.decisionId;
    if (typeof raw.sourceStage === "string" && stageRank(raw.sourceStage) >= 0) evidence.sourceStage = raw.sourceStage;
    return {complete: !scored || Boolean(first), evidence, events};
  }

  function initial() { return {letters:{}, memoryCount:0}; }
  function progress(state, attempt, scratch) {
    const e = attempt.evidence, {letter, stage, role, visitId, first} = e;
    const day = attempt.playDate;
    if (!day || !Object.hasOwn(model.letters,letter)) return;
    const entry = state.letters[letter] ||= {stage:"trace"};
    const visit = [attempt.deviceId || "", visitId].join(":");
    const visitKey = "exposed:" + visit;
    const exposed = scratch.get(visitKey) || [];
    const unseen = !exposed.includes(letter);
    if (stage !== "later-recall" || first || e.hints) {
      if (unseen) { exposed.push(letter); scratch.set(visitKey,exposed); }
    }
    if (!first || attempt.outcome !== "completed") return;
    if (first.assisted && first.outcome === "match" || e.corrected) entry.assisted = firstDate(entry.assisted,day);
    const independent = cleanFirst(e);
    if (stage === "later-recall" && role === "later" && unseen && entry.recall && day > entry.recall) {
      if (!entry.lastCheck || entry.lastCheck < day) entry.lastCheck = day;
      if (independent) entry.later = firstDate(entry.later,day);
      return;
    }
    if (!independent) return;
    if (stage === "recall") {
      const isNew = !entry.recall;
      entry.recall = firstDate(entry.recall, day);
      entry.stage = "recall";
      if (isNew) {
        entry.runId = attempt.runId;
        state.memoryCount++;
        if (state.memoryCount === 26) return {key:"capital-pack-1", runs:Object.values(state.letters).map(item => item.runId)};
      }
    } else if (stage === "trace" || stage === "copy") {
      entry[stage] = firstDate(entry[stage], day);
      if (role !== "regular" && role !== "return" || stageRank(stage) < stageRank(entry.stage)) return;
      const key = [visit,letter,stage].join(":");
      const credited = scratch.get(key) || [];
      if (!credited.includes(attempt.id) && credited.length < 3) { credited.push(attempt.id); scratch.set(key,credited); }
      if (credited.length === 3) entry.stage = stage === "trace" ? "copy" : "recall";
    }
  }
  function mergeProgress(base, incoming) {
    if (!incoming?.letters) return;
    for (const [letter, other] of Object.entries(incoming.letters)) {
      const local = base.letters[letter] ||= {stage:"trace"};
      for (const key of ["trace","copy","recall","later","assisted"]) {
        if (other[key]) local[key] = firstDate(local[key],other[key]);
      }
      if (other.lastCheck && (!local.lastCheck || other.lastCheck > local.lastCheck)) local.lastCheck = other.lastCheck;
      if (stageRank(other.stage) > stageRank(local.stage)) local.stage = other.stage;
      if (!local.runId && other.runId) local.runId = other.runId;
    }
    base.memoryCount = Object.values(base.letters).filter(entry=>entry.recall).length;
  }
  function laterTarget(state, day) {
    return [...model.order].filter(letter => {
      const e = state.letters[letter];
      return e?.recall && e.recall < day && e.lastCheck !== day;
    }).sort((a,b) => (state.letters[a].lastCheck || "").localeCompare(state.letters[b].lastCheck || ""))[0] || null;
  }
  function describe(entry) {
    if (entry.later) return ["Wrote from the spoken name on a later day",entry.later,"Try another letter from its name."];
    if (entry.recall) return ["Wrote from the spoken name",entry.recall,"Try again on a later day."];
    if (entry.copy) return ["Copied beside an example",entry.copy,"Try a fresh board with the example covered."];
    if (entry.trace) return ["Traced the guide",entry.trace,"Try copying beside an example."];
    if (entry.assisted) return ["Practiced with help",entry.assisted,"Practice the same letter again."];
    return null;
  }
  function localDay(time, timeZone) {
    return new Intl.DateTimeFormat("en-CA",{timeZone:timeZone || "UTC",year:"numeric",month:"2-digit",day:"2-digit"}).format(time);
  }
  return {verify, initial, progress, mergeProgress, laterTarget, describe, localDay, cleanFirst, stageRank};
});
