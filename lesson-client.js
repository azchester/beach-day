(function (root) {
  "use strict";

  let accepted = null,
    active = null,
    selection = null;
  const boards = new WeakMap();
  const assessed = new WeakMap();
  let localExposures = [];
  let expiryTimer;
  function expire() {
    if (!accepted) return;
    const remaining = accepted.entitledUntil - Date.now();
    if (remaining <= 0) {
      reset();
      return;
    }
    root.clearTimeout?.(expiryTimer);
    expiryTimer = root.setTimeout?.(expire, Math.min(remaining, 2147483647));
  }
  const lessons = () => root.SnapdlyLessons;
  const pilot = () => root.BeachPilot;
  function enabled() {
    const p = pilot();
    return Boolean(
      lessons() &&
        p?.profile?.childId &&
        !p.blocked &&
        p.access?.tutor &&
        accepted &&
        accepted.childId === p.profile.childId &&
        accepted.entitledUntil > Date.now()
    );
  }
  function remoteAvailable() {
    return enabled() && pilot().access?.remoteTeaching === true && navigator.onLine !== false;
  }
  function dateAt(at) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: pilot()?.timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(at);
    const date = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return [date.year, date.month, date.day].join("-");
  }
  function facts(record) {
    if (!record?.versions || record.childId !== accepted?.childId) return [];
    return lessons()
      .deriveOpportunities(record)
      .filter(f => f.occurredAt > (accepted.cutoff || 0) && (!record.lessonUntil || f.occurredAt <= record.lessonUntil))
      .map(f => ({ ...f, playDate: dateAt(f.occurredAt) }));
  }
  function pendingSince() {
    const p = pilot();
    let oldest;
    for (const record of [...p.pending.values(), ...p.active.values()]) {
      if (record.childId === p.profile?.childId && record.versions && (!oldest || record.startedAt < oldest))
        oldest = record.startedAt;
    }
    return oldest;
  }
  function projection() {
    const p = pilot();
    const observed = new Map((accepted.tail || []).map(f => [f.id, f]));
    for (const record of [...p.pending.values(), ...p.active.values()]) {
      for (const fact of facts(record)) if (!observed.has(fact.id)) observed.set(fact.id, fact);
    }
    return lessons().replay([...observed.values()], accepted.checkpoint || accepted);
  }
  function receive(base) {
    if (
      !base ||
      !base.versions ||
      !Object.entries(lessons().VERSIONS).every(([k, v]) => base.versions[k] === v) ||
      base.childId !== pilot()?.profile?.childId
    ) {
      reset();
      return;
    }
    if (!accepted || base.childId !== accepted.childId || base.revision > accepted.revision ||
      (base.revision === accepted.revision && base.entitledUntil >= accepted.entitledUntil)) {
      if (accepted?.childId !== base.childId) localExposures = [];
      accepted = base;
      expire();
    }
  }
  function select(context) {
    if (!enabled()) return null;
    const input = {
      ...context,
      stage: String(context.stage),
      snapshot: projection(),
      playDate: dateAt(Date.now()),
      entitled: true,
      consent: true
    };
    const choice = lessons().selectPractice(input);
    selection = {
      activity: context.activity,
      stage: input.stage,
      format: input.format,
      target: choice.target,
      reason: choice.reason,
      candidates: [...context.candidates],
      seed: input.seed ?? 0,
      revision: accepted.revision
    };
    return choice.target;
  }
  function begin(record) {
    if (!enabled() || !lessons().CATALOG[record.activity]?.scored) return;
    record.versions = { ...lessons().VERSIONS };
    record.lessonUntil = accepted.entitledUntil;
    // Freeze the estimate shown to the lesson before its first answer. A remote sync may arrive mid-board.
    boards.set(record, projection());
    if (selection?.activity === record.activity) {
      record.lessonSelection = selection;
      selection = null;
    }
  }
  function noteResponse(record) {
    if (active?.record === record || active?.practice === record) cancel();
    let board = boards.get(record);
    if (!board || !enabled()) return;
    const predictions = (record.predictions ||= {});
    const observations = lessons().deriveOpportunities(record);
    for (const f of observations) {
      if (Object.hasOwn(predictions, f.slot)) continue;
      predictions[f.slot] = lessons().predict(board, f);
      board = lessons().replay([{ ...f, playDate: dateAt(f.occurredAt) }], board);
    }
    boards.set(record, board);
  }
  function examples(activity, target) {
    if (!enabled()) return [];
    return [
      ...new Set(
        Object.values(projection().skills)
          .filter(s => s.activity === activity && s.target === target)
          .flatMap(s => s.successExamples || [])
      )
    ];
  }
  function exposure(decisionId, status, step) {
    if (enabled() && decisionId) return pilot().lessonExposure(decisionId, status, step);
  }
  function cancel() {
    if (!active) return;
    const previous = active;
    active = null;
    root.clearTimeout?.(previous.timer);
    previous.controller.abort();
    previous.node?.remove();
    if (previous.shown && !previous.settled) {
      previous.interrupted?.();
      void exposure(previous.id, "interrupted");
    }
  }
  function reset() {
    root.clearTimeout?.(expiryTimer);
    cancel();
    root.ActivityTeaching?.close();
    accepted = null;
    localExposures = [];
    selection = null;
  }
  function boundary({ record, stage, format, target, boundary, available, deliver, isCurrent, onOffer, actionLabel, practice, basicHint, onLocal }) {
    const playing = lessons().isPlayBoundary(boundary);
    if (!enabled() || !record?.versions || record.childId !== accepted.childId ||
        !available?.length || !isCurrent() || document.hidden) return;
    if (!playing && !lessons().CATALOG[record.activity]?.boundaries.includes(boundary)) return;
    const remote = remoteAvailable;
    if (!playing && !remote()) return;
    const state = lessons().boundaryState(record);
    if (playing) {
      const key = JSON.stringify([boundary,target,state.cutoff.last,state.cutoff.count]);
      if (assessed.get(record) === key) return true;
      assessed.set(record,key);
    }
    cancel();
    const controller = new AbortController(), childId = record.childId;
    const signature = JSON.stringify(state);
    const practiceState = practice && lessons().boundaryState(practice);
    const practiceSignature = practiceState && JSON.stringify(practiceState);
    const request = { controller, record, practice, started: performance.now() };
    active = request;
    const current = () =>
      active === request && enabled() && accepted.childId === childId && isCurrent() && !document.hidden &&
      (request.revision === undefined || request.revision === accepted.revision) &&
      JSON.stringify(lessons().boundaryState(record)) === signature &&
      (!practice || JSON.stringify(lessons().boundaryState(practice)) === practiceSignature);
    function show(d, revision) {
      if (request.decided || !current()) return;
      request.decided = true;
      if (d.strategyId === "continue") {
        if (basicHint) { cancel(); basicHint(); }
        return;
      }
      if (!available.includes(d.strategyId)) return;
      function deliverCue() {
        let steps = 0;
        const received = (kind = "shown") => {
          if (!enabled() || accepted.childId !== childId || (d.id && !pilot().access.remoteTeaching) || document.hidden) return;
          const cue = kind === "played" ? d.strategyId + "-audio" : d.strategyId;
          void exposure(d.id, "delivered", { no: ++steps, kind, cue, slot: d.slot ?? null });
        };
        try { deliver(d.strategyId, d.id, received); }
        finally { if (!steps) void exposure(d.id, "interrupted"); }
      }
      if (basicHint) {
        cancel();
        deliverCue();
        return;
      }
      const panel = document.createElement("aside");
      panel.className = "lesson-offer";
      panel.setAttribute("aria-label", "Optional teaching example");
      const accept = document.createElement("button"),
        decline = document.createElement("button");
      accept.type = decline.type = "button";
      accept.textContent = actionLabel || "Show me";
      decline.textContent = "Keep playing";
      panel.append(accept, decline);
      document.body.append(panel);
      request.id = d.id;
      request.shown = true;
      request.node = panel;
      onOffer?.();
      void exposure(d.id, "offered");
      function rememberOutcome(outcome) {
        const at = Date.now();
        localExposures.push({ activity: record.activity, target, stage: String(stage), strategyId: d.strategyId,
          attemptId: record.id, occurredAt: at, resolvedAt: at, outcome });
        localExposures = localExposures.slice(-64);
      }
      request.interrupted = () => { if (playing) rememberOutcome("interrupted"); };
      const finish = acceptedOffer => {
        if (!current() || (d.id && (!remote() || accepted.revision !== revision))) {
          cancel();
          return;
        }
        if (request.settled) return;
        request.settled = true;
        if (playing) rememberOutcome(acceptedOffer?"accepted":"declined");
        cancel();
        void exposure(d.id, acceptedOffer ? "accepted" : "declined");
        if (!acceptedOffer) return;
        deliverCue();
      };
      accept.addEventListener("click", () => finish(true), { once: true });
      decline.addEventListener("click", () => finish(false), { once: true });
    }
    const fallback = () => {
      if (!playing || request.decided || !current()) return;
      controller.abort();
      if (onLocal?.()) { request.decided = true; return; }
      const byId = new Map((accepted.ruleHistory || []).map(f => [f.id, f]));
      for (const fact of accepted.tail || []) byId.set(fact.id, fact);
      for (const attempt of [...pilot().pending.values(), ...pilot().active.values(), record]) {
        for (const fact of facts(attempt)) byId.set(fact.id, fact);
      }
      const history = [...byId.values()].filter(f => f.childId === childId &&
        f.occurredAt <= state.cutoff.at && f.occurredAt > (accepted.cutoff || 0));
      let ruleBoundary = "board-end";
      if (boundary === "practice-entry") ruleBoundary = "mandatory-practice";
      else if (record.activity === "paint" && boundary !== "play-finish") ruleBoundary = "hint-request";
      else if (record.activity === "sand-letters") ruleBoundary = "letter-boundary";
      const choices = lessons().eligibleStrategies({ activity: record.activity, target, stage: String(stage), format,
        boundary: ruleBoundary, attemptId: record.id, history,
        priorExposures: [...(accepted.ruleExposures || []), ...localExposures].sort((a, b) => a.occurredAt - b.occurredAt) });
      const option = choices.find(o => available.includes(o.id) && o.id !== "readiness-check" &&
        !(o.id === "fade-copy" && stage === "trace"));
      show({ strategyId: option?.id || "continue", id: null }, null);
    };
    if (playing) request.offline = fallback;
    if (!remote()) { fallback(); return true; }
    void (async () => {
      request.timer = setTimeout(() => { controller.abort(); fallback(); }, 2000);
      try {
        if (record.outcome !== "open") {
          await pilot()
            .writeChains.get(record.id)
            ?.catch(() => {});
          if (pilot().pending.has(record.id) || pilot().operation) await pilot().flush();
          if (!current() || controller.signal.aborted) return;
        }
        const revision = accepted.revision;
        request.revision = revision;
        // Only the first-party API receives the validated in-progress attempt. The Bedrock adapter receives a derived enum/count payload.
        const { localRun, deviceId, ...partial } = record;
        async function digestLayout(layout) {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(layout));
          return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
        }
        const boardDigest = await digestLayout(state.layout);
        const practiceDigest = practice && await digestLayout(practiceState.layout);
        if (!current() || controller.signal.aborted) return;
        const body = {
          ...(practice && {practiceDigest, practice: {id:practice.id,childId,activity:practice.activity,
            versions:practice.versions,runId:practice.runId,startedAt:practice.startedAt,endedAt:Date.now(),outcome:"left",
            contentId:practice.contentId,contentVersion:practice.contentVersion,deviceSequence:practice.deviceSequence,
            evidence:practice.evidence,events:practice.events}}),
          visitId: state.visitId, cutoff: state.cutoff, boardDigest,
          childId,
          attemptId: record.id,
          activity: record.activity,
          stage: String(stage),
          format,
          target,
          boundary,
          revision,
          versions: record.versions,
          available,
          current: {
            ...partial,
            outcome: record.outcome === "open" ? "left" : record.outcome,
            endedAt: record.endedAt ?? Date.now()
          }
        };
        const response = await fetch("/api/player/lesson-decision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        if (!current()) return;
        if (!response.ok) {
          if (response.status === 429 || response.status >= 500) fallback();
          else if (basicHint && current()) { cancel(); basicHint(); }
          return;
        }
        const { decision: d } = await response.json();
        if (!d && basicHint) { fallback(); return; }
        if (
          !d ||
          !current() ||
          controller.signal.aborted ||
          !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(d.id) ||
          (practice && (d.practiceId !== practice.id || d.practiceDigest !== practiceDigest)) ||
          d.boardDigest !== boardDigest || d.visitId !== state.visitId || d.cutoff?.last !== state.cutoff.last ||
          d.cutoff?.count !== state.cutoff.count || d.cutoff?.at !== state.cutoff.at ||
          d.revision !== accepted.revision ||
          d.revision !== revision ||
          d.childId !== childId ||
          d.attemptId !== record.id ||
          d.activity !== record.activity ||
          d.stage !== String(stage) ||
          d.format !== format ||
          d.target !== target ||
          d.boundary !== boundary ||
          d.versions?.catalog !== lessons().VERSIONS.catalog ||
          (d.strategyId!=="continue" && !available.includes(d.strategyId))
        )
          return;
        if (performance.now()-request.started>=2000) { fallback(); return; }
        if (d.source === "unavailable" && d.fallback !== "stale") fallback();
        else if (d.fallback === "stale") return;
        else show(d,revision);
      } catch {
        fallback();
      } finally {
        clearTimeout(request.timer);
      }
    })();
    return true;
  }
  root.SnapdlyLessonClient = {
    enabled,
    remoteAvailable,
    select,
    examples,
    followup(activity, stage) {
      if (!enabled()) return null;
      const today = dateAt(Date.now());
      return accepted.followups?.findLast(row => row.activity === activity && row.stage === String(stage) &&
        row.strategy !== "readiness-check" && (!row.immediate || row.day < today));
    },
    begin,
    noteResponse,
    receive,
    pendingSince,
    boundary,
    cancel,
    exposure,
    reset,
    projection: () => (enabled() ? projection() : null)
  };
  root.addEventListener?.("offline", () => {
    if (active?.offline && !active.decided) active.offline();
    else if (active?.id || !active?.decided) cancel();
  });
  root.addEventListener?.("pagehide", cancel);
  root.document?.addEventListener("visibilitychange", () => {
    if (document.hidden) cancel();
    else expire();
  });
  root.addEventListener?.("pageshow", expire);
})(globalThis);
