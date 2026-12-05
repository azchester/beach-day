"use strict";

const { randomUUID } = require("node:crypto");
const { boardRecord, buildPacket } = require("./lesson-packet");
const lessons = require("../lesson-engine");
const { playingPacket } = require("./playing-tutor");
const { DAY, isUuid, validatedAttempt } = require("./pilot-evidence");

const compatible = versions =>
  versions && Object.entries(lessons.VERSIONS).every(([key, value]) => versions[key] === value);
const { available: soundBank, words: soundWords } = require("../sound-hunt-content");
const rows = records => records.map(record => JSON.parse(record.payload));
const statuses = ["offered", "accepted", "declined", "interrupted", "delivered"];
const blank = childId => ({ childId, versions: lessons.VERSIONS, skills: {} });

function openLessonStore(db, now, synthetic = false) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS lesson_facts (
      id TEXT PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      attempt TEXT NOT NULL, at INTEGER NOT NULL, seq INTEGER NOT NULL, payload TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS lesson_order ON lesson_facts(child, at, seq, id);
    CREATE INDEX IF NOT EXISTS lesson_attempt ON lesson_facts(child, attempt);
    CREATE TABLE IF NOT EXISTS lesson_boards (
      attempt TEXT PRIMARY KEY REFERENCES pilot_attempts(id) ON DELETE CASCADE,
      child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, at INTEGER NOT NULL, payload TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lesson_days (
      child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, day TEXT NOT NULL,
      activity TEXT NOT NULL, target TEXT NOT NULL, success INTEGER NOT NULL, error INTEGER NOT NULL,
      assisted INTEGER NOT NULL, uncertain INTEGER NOT NULL, PRIMARY KEY(child,day,activity,target)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lesson_models (
      child TEXT PRIMARY KEY REFERENCES children(id) ON DELETE CASCADE, revision INTEGER NOT NULL,
      cutoff INTEGER NOT NULL, checkpoint TEXT NOT NULL, projection TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lesson_selections (
      attempt TEXT PRIMARY KEY REFERENCES pilot_attempts(id) ON DELETE CASCADE,
      child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, at INTEGER NOT NULL, payload TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS lesson_selection_scope ON lesson_selections(child,at);
    CREATE TABLE IF NOT EXISTS lesson_decisions (
      id TEXT PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, device TEXT NOT NULL,
      attempt TEXT NOT NULL, boundary TEXT NOT NULL, created INTEGER NOT NULL, revision INTEGER NOT NULL,
      context TEXT NOT NULL, result TEXT
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS lesson_opportunity ON lesson_decisions
      (child,device,attempt,json_extract(context,'$.opportunity'));
    CREATE TABLE IF NOT EXISTS lesson_teaching_history (
      id TEXT PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      at INTEGER NOT NULL, payload TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS lesson_teaching_scope ON lesson_teaching_history(child,at);
    CREATE INDEX IF NOT EXISTS lesson_decision_history ON lesson_decisions(child,created);
    CREATE TABLE IF NOT EXISTS lesson_exposures (
      decision TEXT NOT NULL REFERENCES lesson_decisions(id) ON DELETE CASCADE,
      status TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(decision,status)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS lesson_steps (
      decision TEXT NOT NULL REFERENCES lesson_decisions(id) ON DELETE CASCADE,
      step_no INTEGER NOT NULL CHECK(step_no > 0), delivered_at INTEGER NOT NULL,
      cue_id TEXT NOT NULL, delivery_kind TEXT NOT NULL, scoped_slot TEXT,
      PRIMARY KEY(decision,step_no)
    ) STRICT;
  `);
  const sql = query => db.prepare(query);
  const model = child => sql("SELECT * FROM lesson_models WHERE child=?").get(child);
  function history(child, after = 0) {
    return rows(sql("SELECT payload FROM lesson_facts WHERE child=? AND at>=? ORDER BY at,seq,id").all(child, after));
  }
  function snapshot(child, since) {
    if (!child) return null;
    const row = model(child);
    const base = row ? JSON.parse(row.projection) : blank(child);
    const cutoff = Math.max(row?.cutoff || 0, now() - 90 * DAY);
    const result = { ...base, revision: row?.revision || 0, cutoff, entitledUntil: now() + DAY };
    const priorChecks = checks(child, undefined, true);
    // The encrypted offline tutor cache needs recent rule evidence even after synced
    // attempts leave the device queue. Keep this separate from the BKT replay tail.
    result.ruleHistory = rows(sql(`SELECT payload FROM (
      SELECT payload, row_number() OVER (PARTITION BY json_extract(payload,'$.activity') ORDER BY at DESC,seq DESC,id DESC) AS n
      FROM lesson_facts WHERE child=? AND at>?) WHERE n<=48`).all(child,cutoff));
    result.ruleExposures = priorChecks.filter(p=>p.strategyId && p.strategyId!=="continue").slice(-64).map(p=>({
      activity:p.activity,stage:p.stage,target:p.target,strategyId:p.strategyId,occurredAt:p.occurredAt,attemptId:p.attemptId,
      resolvedAt:p.later?.at || p.immediate?.at || p.events.at(-1)?.at,
      outcome:[p.later,p.immediate].some(c=>c?.outcome==="error")?"error":p.events.at(-1)?.status
    }));
    result.followups = priorChecks.filter(row => !row.later && row.events.some(e => e.status === "delivered"))
      .map(row => ({ activity: row.activity, stage: row.stage, format: row.format, target: row.target,
        day: row.playDate, immediate: !!row.immediate, strategy: row.strategyId, decisionId: row.id,
        positions: row.targetPositions, seen: row.packet?.board?.choices?.map?.(c => c.id).filter(Boolean) || [],
        variant: row.variant, pair: row.pair, layout: row.layout }));
    // When a tablet has unacknowledged older play, give it the chronological suffix it must rebase.
    if (row && Number.isSafeInteger(since)) {
      const from = Math.max(since, cutoff + 1);
      result.rebasedFrom = from;
      const tail = history(child, from);
      if (tail.length) {
        const prefix = rows(
          sql("SELECT payload FROM lesson_facts WHERE child=? AND at<? ORDER BY at,seq,id").all(child, from)
        );
        result.checkpoint = lessons.replay(prefix, JSON.parse(row.checkpoint));
        result.tail = tail;
      }
    }
    return result;
  }
  function record(attempt, dateAt, remoteEligible = false) {
    if (!compatible(attempt.versions) || !Number.isSafeInteger(attempt.deviceSequence) || attempt.deviceSequence < 1)
      return [];
    const pick = attempt.lessonSelection;
    if (pick && ["sound-picture", "sound-letter", "sand-letters"].includes(attempt.activity)) {
      const catalog = lessons.CATALOG[attempt.activity];
      const pool =
        attempt.activity === "sound-picture"
          ? new Set(soundWords.map(w => lessons.soundClass(w.phoneme)))
          : new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
      const validSeed =
        Number.isSafeInteger(pick.seed) ||
        (typeof pick.seed === "string" && (isUuid(pick.seed) || /^([a-f0-9-]{36})-\d{1,10}$/.test(pick.seed)));
      if (
        pick.activity === attempt.activity &&
        catalog.stages.includes(pick.stage) &&
        catalog.formats.includes(pick.format) &&
        Array.isArray(pick.candidates) &&
        pick.candidates.length <= 64 &&
        pick.candidates.every(t => pool.has(t)) &&
        (pick.target === null || pick.candidates.includes(pick.target)) &&
        validSeed &&
        Number.isSafeInteger(pick.revision) &&
        [
          "authored",
          "required",
          "child-choice",
          "cold-start",
          "coverage",
          "later-review",
          "focus",
          "discovery"
        ].includes(pick.reason)
      ) {
        let servedTarget = attempt.evidence.letter || attempt.evidence.targets?.[0] || null;
        if (attempt.activity === "sound-picture") {
          const word = soundWords.find(w => w.id === servedTarget);
          servedTarget = word ? lessons.soundClass(word.phoneme) : null;
        }
        const { activity, stage, format, candidates, target, reason, seed, revision } = pick;
        sql("INSERT OR IGNORE INTO lesson_selections VALUES (?,?,?,?)").run(
          attempt.id,
          attempt.childId,
          attempt.startedAt,
          JSON.stringify({
            activity,
            stage,
            format,
            candidates,
            target,
            servedTarget: pool.has(servedTarget) ? servedTarget : null,
            reason,
            seed,
            revision,
            versions: lessons.VERSIONS
          })
        );
      }
    }
    const facts = lessons.deriveOpportunities(attempt);
    if (!lessons.CATALOG[attempt.activity]?.scored) return [];
    const child = attempt.childId,
      prior = model(child);
    const cutoff = Math.max(prior?.cutoff || 0, now() - 90 * DAY);
    if (attempt.endedAt > cutoff && (!attempt.lessonUntil || attempt.endedAt <= attempt.lessonUntil)) {
      const details = boardRecord(attempt);
      details.activity = attempt.activity;
      if (attempt.outcome === "completed") {
        const boundary = attempt.activity === "tidy" && attempt.evidence.transition === "practice" ? "practice-entry" : "play-finish";
        const observation = lessons.playObservation(attempt, boundary);
        if (observation) details.teaching = { boundary, observation };
      }
      if (remoteEligible && Number.isSafeInteger(attempt.tutorForegroundMs) && attempt.tutorForegroundMs >= 0) {
        details.eligibleForegroundMs = Math.min(attempt.tutorForegroundMs, attempt.endedAt - attempt.startedAt);
      }
      const source = attempt.evidence.decisionId;
      if (isUuid(source) && sql(`SELECT 1 FROM lesson_decisions d JOIN pilot_attempts a ON a.id=? AND a.device_id=d.device
          WHERE d.id=? AND d.child=?`).get(attempt.id, source, child)) {
        const role = attempt.evidence.boardType || attempt.evidence.role;
        if (["readiness","later","return"].includes(role)) {
          details.check = { source, at: attempt.endedAt, activity: attempt.activity, day: dateAt(attempt.endedAt),
            status: attempt.outcome === "completed" ? "completed" : attempt.outcome === "interrupted" || attempt.events.length ? "interrupted" : "skipped" };
        }
      }
      sql("INSERT OR IGNORE INTO lesson_boards VALUES (?,?,?,?)").run(attempt.id, child, attempt.endedAt, JSON.stringify(details));
    }
    const ids = [];
    const insert = sql("INSERT OR IGNORE INTO lesson_facts VALUES (?,?,?,?,?,?)");
    for (const fact of facts) {
      if (
        fact.occurredAt <= cutoff ||
        fact.occurredAt > now() + 600000 ||
        (Number.isSafeInteger(attempt.lessonUntil) && fact.occurredAt > attempt.lessonUntil)
      )
        continue;
      if (
        fact.decisionId &&
        !sql(`SELECT 1 FROM lesson_decisions d JOIN pilot_attempts a ON a.id=? AND a.device_id=d.device
        WHERE d.id=? AND d.child=?`).get(attempt.id, fact.decisionId, child)
      )
        delete fact.decisionId;
      fact.playDate = dateAt(fact.occurredAt);
      const prediction = attempt.predictions?.[fact.slot];
      if (typeof prediction === "number" && Number.isFinite(prediction) && prediction >= 0 && prediction <= 1) {
        fact.tabletPrediction = prediction;
      }
      if (insert.run(fact.id, child, attempt.id, fact.occurredAt, fact.deviceSequence, JSON.stringify(fact)).changes) {
        ids.push(fact.id);
        const categories = ["success", "error", "assisted", "uncertain"];
        if (categories.includes(fact.outcome))
          sql(`INSERT INTO lesson_days VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(child,day,activity,target) DO UPDATE SET success=success+excluded.success,
          error=error+excluded.error,assisted=assisted+excluded.assisted,uncertain=uncertain+excluded.uncertain`).run(
            child,
            fact.playDate,
            fact.activity,
            fact.target,
            ...categories.map(kind => Number(kind === fact.outcome))
          );
      }
    }
    if (ids.length) {
      const checkpoint = prior ? JSON.parse(prior.checkpoint) : blank(child);
      const projection = lessons.replay(history(child), checkpoint);
      sql(`INSERT INTO lesson_models VALUES (?,?,?,?,?) ON CONFLICT(child) DO UPDATE SET
        revision=excluded.revision,projection=excluded.projection`).run(
        child,
        (prior?.revision || 0) + ids.length,
        prior?.cutoff || 0,
        JSON.stringify(checkpoint),
        JSON.stringify(projection)
      );
    }
    return ids;
  }
  function dayCounts(child, from, to) {
    return sql(`SELECT day AS playDate,activity,target,success,error,assisted,uncertain FROM lesson_days
      WHERE child=? AND day BETWEEN ? AND ? ORDER BY day,activity,target`).all(child, from, to);
  }
  function decisions(child, exposedOnly = false) {
    const compact = rows(sql("SELECT payload FROM lesson_teaching_history WHERE child=?").all(child)).map(row => ({
      ...row,
      events: row.statuses.map(status => ({ status, ...(status === "delivered" ? { at: row.deliveredAt } : {}) }))
    }));
    const exposed = exposedOnly ? " AND EXISTS (SELECT 1 FROM lesson_exposures WHERE decision=lesson_decisions.id)" : "";
    const current = sql("SELECT * FROM lesson_decisions WHERE child=?" + exposed + " ORDER BY created,id")
      .all(child)
      .map(row => {
        const context = JSON.parse(row.context),
          result = JSON.parse(row.result || "null");
        const events = sql(`SELECT status,at FROM lesson_exposures WHERE decision=? ORDER BY at,
        CASE status WHEN 'offered' THEN 0 WHEN 'accepted' THEN 1 WHEN 'declined' THEN 2 WHEN 'interrupted' THEN 3 ELSE 4 END`).all(
          row.id
        );
        return {
          id: row.id,
          attemptId: row.attempt,
          revision: row.revision,
          ...context,
          ...result,
          occurredAt: row.created,
          steps: sql("SELECT step_no, delivered_at, cue_id, delivery_kind, scoped_slot FROM lesson_steps WHERE decision=? ORDER BY step_no").all(row.id),
          events
        };
      });
    return compact.concat(current).sort((a, b) => a.occurredAt - b.occurredAt || a.id.localeCompare(b.id));
  }
  function checks(child, facts = history(child), exposedOnly = false) {
    const entries = decisions(child, exposedOnly);
    const checkBoards = rows(sql("SELECT payload FROM lesson_boards WHERE child=? AND json_type(payload,'$.check')='object' ORDER BY at").all(child));
    const delivered = entries.filter(row => row.events.some(e => e.status === "delivered"));
    return entries.map(row => {
      const when = row.events.find(e => e.status === "delivered")?.at;
      if (!when) return row;
      const linked = fact =>
        fact.role === "readiness" && fact.decisionId === row.id && row.strategyId === "readiness-check";
      const practice = facts.filter(
        f =>
          f.activity === row.activity &&
          (f.target === row.target || (row.activity === "paint" && f.skillTarget === row.skillTarget) || linked(f)) &&
          f.occurredAt > Math.max(when, row.through || 0)
      );
      const fresh = practice.filter(f => {
        if (!["success", "error"].includes(f.outcome) || (f.choiceCount && f.choiceCount === f.matchCount)) return false;
        if (linked(f)) return true;
        if (["practice", "focused"].includes(f.role)) return false;
        if (row.activity === "sand-letters")
          return ["recall", "later-recall"].includes(f.stage) && f.attemptId !== row.attemptId;
        if (row.activity === "puzzle" && (f.attemptId === row.attemptId || f.slot !== "first-join" ||
            f.example.split("-").slice(-2).join("-") === row.pair)) return false;
        if (row.activity === "tidy") return f.attemptId !== row.attemptId && f.stage === row.stage;
        if (row.activity === "path") return f.role === "detour" && f.layout === row.layout && f.attemptId !== row.attemptId && f.detour !== row.detour;
        if (row.activity.startsWith("sound-") && (f.attemptId === row.attemptId || f.targetPositions === row.targetPositions ||
            f.choiceCount !== row.choiceCount || f.targetExamples?.some(id => row.targetExamples?.includes(id)))) return false;
        if (row.activity.startsWith("picnic-") && (!f.variant || f.variant === row.variant)) return false;
        return (
          f.role !== "readiness" &&
          f.stage === row.stage &&
          f.format === row.format &&
          (f.example !== row.example ||
            (["tidy", "picnic-set", "picnic-serve", "path"].includes(row.activity) && f.attemptId !== row.attemptId))
        );
      });
      function check(fact) {
        if (!fact) return null;
        const prior = practice.filter(f => f.occurredAt < fact.occurredAt);
        return {
          id: fact.id,
          at: fact.occurredAt,
          playDate: fact.playDate,
          outcome: fact.outcome,
          target: fact.target,
          stage: fact.stage,
          format: fact.format,
          elapsedDays: Math.round((Date.parse(fact.playDate) - Date.parse(row.playDate)) / DAY),
          interveningPractice: (row.priorPractice || 0) + prior.length,
          interveningHelp: Boolean(row.priorHelp) || prior.some(f => f.outcome === "assisted"),
          mixed: delivered.some(
            other =>
              other.id !== row.id &&
              other.activity === row.activity &&
              other.target === row.target &&
              other.events.some(e => e.status === "delivered" && e.at > when && e.at <= fact.occurredAt)
          )
        };
      }
      return {
        ...row,
        checkHistory: [...(row.checkHistory || []), ...checkBoards.filter(b => b.check.source === row.id &&
          b.check.activity === row.activity && b.check.status !== "completed" && b.check.at > (row.through || 0))
          .map(({check}) => ({at: check.at, day: check.day, status: check.status}))],
        immediate: row.immediate || check(fresh.find(f => f.playDate === row.playDate)),
        later: row.later || check(fresh.find(f => f.playDate > row.playDate))
      };
    });
  }
  function beginDecision(session, input, dateAt) {
    const { child_id: child, device_id: device } = session;
    if (!input || input.childId !== child || !isUuid(input.attemptId) || !compatible(input.versions)) return null;
    const { activity, stage, format, target, boundary } = input;
    const playing = lessons.isPlayBoundary(boundary);
    const catalog = Object.hasOwn(lessons.CATALOG, activity) && lessons.CATALOG[activity];
    if (
      !catalog?.scored ||
      !catalog.stages.includes(stage) ||
      !catalog.formats.includes(format) ||
      (!playing && !catalog.boundaries.includes(boundary)) ||
      !Array.isArray(input.available) ||
      input.available.length > 12
    )
      return null;
    if (activity.startsWith("sound-")) {
      const bank = soundBank(synthetic);
      if (!bank.words.length || (activity === "sound-letter" && !bank.letters.some(letter => letter.id === target)))
        return null;
    }
    const revision = model(child)?.revision || 0;
    if (input.revision !== revision) return null;
    sql("UPDATE lesson_decisions SET result=? WHERE child=? AND result IS NULL AND created<?").run(
      JSON.stringify({strategyId:"continue",reason:"ordinary_practice",evidenceRefs:[],source:"unavailable",fallback:"expired"}),
      child, now()-2000);
    let board, observation;
    const saved = sql("SELECT child_id,device_id FROM pilot_attempts WHERE id=?").get(input.attemptId);
    const current = [];
    if (saved) {
      if (saved.child_id !== child || saved.device_id !== device) return null;
      const row = sql("SELECT payload FROM lesson_boards WHERE attempt=? AND child=?").get(input.attemptId, child);
      if (!row) return null;
      board = JSON.parse(row.payload);
      if (playing && board.teaching?.boundary === boundary) observation = board.teaching.observation;
    } else {
      const play = validatedAttempt(input.current, now());
      if (!play || play.id !== input.attemptId || play.childId !== child || play.activity !== activity ||
          !compatible(play.versions) || !Number.isSafeInteger(play.deviceSequence) || play.deviceSequence < 1 ||
          (!playing && boundary !== "hint-request" && play.outcome !== "completed")) return null;
      if (playing) observation = lessons.playObservation(play, boundary);
      board = boardRecord(play);
      for (const f of lessons.deriveOpportunities(play)) {
        if (play.lessonUntil && f.occurredAt > play.lessonUntil) continue;
        current.push({ ...f, playDate: dateAt(f.occurredAt) });
      }
    }
    if (playing && (!observation || observation.anchor.activity !== activity ||
        observation.anchor.stage !== stage || observation.anchor.target !== target || observation.anchor.format !== format)) return null;
    if (input.visitId !== board.visitId || input.boardDigest !== board.boardDigest ||
        input.cutoff?.last !== board.cutoff.last || input.cutoff?.count !== board.cutoff.count ||
        input.cutoff?.at !== board.cutoff.at) return null;
    let practice;
    if (boundary === "mandatory-practice" || boundary === "practice-entry") {
      const active = validatedAttempt(input.practice, now());
      if (!active || active.activity !== "tidy" || active.childId !== child || !compatible(active.versions) ||
          active.id === input.attemptId || active.runId !== board.visitId || active.evidence.previousAttemptId !== input.attemptId ||
          active.evidence.role !== "practice" || !active.evidence.practice || String(active.evidence.round) !== stage ||
          active.evidence.attributes?.join("-") !== target || active.events.some(e => e.action === "placement")) return null;
      practice = boardRecord(active);
      if (practice.boardDigest !== input.practiceDigest) return null;
    }
    const base = model(child);
    const cutoff = Math.max(base?.cutoff || 0, now() - 90 * DAY);
    if (board.cutoff.at <= cutoff) return null;
    const evidence = history(child, cutoff + 1).concat(current).filter(f => f.occurredAt <= board.cutoff.at).map(f => {
      if (!f.correctionAt || f.correctionAt <= board.cutoff.at) return f;
      const {corrected, correctionAssisted, correctionAt, correctionCueEventId, correctionEventId, ...firstResponse} = f;
      return firstResponse;
    }).sort(lessons.order);
    const matching = evidence.filter(
      f =>
        f.attemptId === input.attemptId &&
        f.activity === activity &&
        f.stage === stage &&
        f.format === format &&
        f.target === target
    );
    const anchor = observation?.anchor || (activity === "puzzle" && matching.findLast(f => f.outcome === "assisted")) || matching.at(-1);
    if (!anchor) return null;
    const existing = sql(`SELECT * FROM lesson_decisions WHERE child=? AND device=? AND attempt=? AND boundary=?
      AND json_extract(context,'$.target')=? AND json_extract(context,'$.boardDigest')=?
      AND json_extract(context,'$.cutoff.at')=? AND json_extract(context,'$.cutoff.count')=?`
    ).get(child, device, input.attemptId, boundary, target, board.boardDigest, board.cutoff.at, board.cutoff.count);
    if (existing) {
      const context = JSON.parse(existing.context);
      const cached = JSON.parse(existing.result || "null");
      if (
        context.boardDigest !== board.boardDigest || context.cutoff.last !== board.cutoff.last ||
        context.cutoff.count !== board.cutoff.count || context.cutoff.at !== board.cutoff.at || context.activity !== activity ||
        context.practiceId !== input.practice?.id || context.practiceDigest !== input.practiceDigest ||
        context.target !== target ||
        context.stage !== stage ||
        context.format !== format ||
        existing.revision !== revision ||
        existing.created < now() - 2000 ||
        (cached && cached.strategyId !== "continue" && !input.available.includes(cached.strategyId))
      )
        return null;
      return { cached, id: existing.id, slot: context.slot };
    }
    const prior = checks(child, evidence, playing).filter(p => p.occurredAt <= board.cutoff.at).map(p => ({
      ...p, events: p.events.filter(e => e.at <= board.cutoff.at), steps: p.steps?.filter(s => s.delivered_at <= board.cutoff.at),
      immediate: p.immediate?.at <= board.cutoff.at ? p.immediate : null,
      later: p.later?.at <= board.cutoff.at ? p.later : null
    }));
    if (playing) observation.anchor.playDate=dateAt(anchor.occurredAt);
    const options = playing ? observation.cueIds.map(id=>({id,reason:"in_activity_support",facts:[anchor.id]})) : lessons
      .eligibleStrategies({
        activity,
        stage,
        format,
        target,
        boundary,
        attemptId: input.attemptId, history: evidence,
        priorExposures: prior.map(p => {
          const failure = [p.later, p.immediate].find(c => c?.outcome === "error");
          return { ...p, resolvedAt: failure?.at || p.events.at(-1)?.at, outcome: failure?.outcome || p.events.at(-1)?.status };
        })
      });
    const opportunity = playing ? JSON.stringify([activity,boundary,board.cutoff.last,target]) : JSON.stringify([activity, stage, format, target, [...new Set(options.flatMap(option => option.facts))].sort()]);
    // Repeated Help and an upload at board end can describe the very same opportunity.
    // A new qualifying set of scoring slots on this board can request its own decision.
    if (sql(`SELECT 1 FROM lesson_decisions WHERE child=? AND device=? AND attempt=?
      AND json_extract(context,'$.opportunity')=?`).get(child, device, input.attemptId, opportunity)) return null;
    const availableOptions = options.filter(option => input.available.includes(option.id));
    if (!availableOptions.length) return null;
    const id = randomUUID(),
      playDate = dateAt(now());
    const projection = lessons.replay(evidence, base ? JSON.parse(base.checkpoint) : blank(child));
    const { packet, fits, references } = (playing ? playingPacket : buildPacket)({ observation,boundary,anchor, evidence, projection, board: practice?.board || board.board, options: availableOptions, prior,
      now: now(), playDate });
    const context = {
      activity, stage, format, target, boundary, playDate, opportunity, skillTarget: anchor.skillTarget, example: anchor.example, slot: anchor.slot,
      pair: activity === "puzzle" ? anchor.example?.split("-").slice(-2).join("-") : undefined,
      layout: anchor.layout, detour: anchor.detour, position: anchor.position, targetPositions: anchor.targetPositions, choiceCount: anchor.choiceCount, targetExamples:anchor.targetExamples, variant: anchor.variant,
      runId: anchor.runId, visitId: board.visitId, boardDigest: board.boardDigest, cutoff: board.cutoff,
      practiceId: input.practice?.id, practiceDigest: practice?.boardDigest, practiceCutoff: practice?.cutoff,
      references, packet, options: packet.options, versions: lessons.VERSIONS
    };
    sql("INSERT INTO lesson_decisions VALUES (?,?,?,?,?,?,?,?,NULL)").run(
      id, child, device, input.attemptId, boundary, now(), revision, JSON.stringify(context)
    );
    return { id, inputForModel: fits ? packet : null, options: packet.options, revision, slot: anchor.slot };
  }
  function finishDecision(id, result) {
    sql("UPDATE lesson_decisions SET result=? WHERE id=? AND result IS NULL").run(JSON.stringify(result), id);
  }
  function exposure(session, event) {
    if (
      !isUuid(event?.decisionId) ||
      !statuses.includes(event.status) ||
      !Number.isSafeInteger(event.at) ||
      event.at > now() + 600000
    )
      return false;
    const row = sql("SELECT created,result,context FROM lesson_decisions WHERE id=? AND child=? AND device=?").get(
      event.decisionId,
      session.child_id,
      session.device_id
    );
    if (
      !row?.result ||
      event.at < row.created - 600000 ||
      event.at < now() - 90 * DAY ||
      JSON.parse(row.result).strategyId === "continue"
    )
      return false;
    if (event.status === "delivered") {
      const step = event.step, ctx = JSON.parse(row.context), strategy = JSON.parse(row.result).strategyId;
      if (!step || !Number.isSafeInteger(step.no) || step.no < 1 || step.no > 256 ||
          !["shown","played"].includes(step.kind) || ![strategy, strategy + "-audio"].includes(step.cue) ||
          (step.slot !== null && step.slot !== ctx.slot)) return false;
      const existing = sql("SELECT * FROM lesson_steps WHERE decision=? AND step_no=?").get(event.decisionId, step.no);
      if (existing) return existing.delivered_at === event.at && existing.cue_id === step.cue &&
        existing.delivery_kind === step.kind && existing.scoped_slot === step.slot;
      sql("INSERT INTO lesson_steps VALUES (?,?,?,?,?,?)").run(event.decisionId, step.no, event.at, step.cue, step.kind, step.slot);
    }
    sql("INSERT OR IGNORE INTO lesson_exposures VALUES (?,?,?)").run(event.decisionId, event.status, event.at);
    return true;
  }
  function metrics(from, to) {
    const groups = new Map();
    const children = sql("SELECT DISTINCT child FROM lesson_decisions WHERE created BETWEEN ? AND ?").all(from, to);
    for (const { child } of children) {
      for (const row of checks(child).filter(
        entry => !entry.statuses && entry.occurredAt >= from && entry.occurredAt <= to
      )) {
        const key = [row.activity, row.stage, row.format, row.target, row.packet?.bkt.basis].join("/");
        if (!groups.has(key))
          groups.set(key, {
            activity: row.activity, stage: row.stage, format: row.format, target: row.target, startingEvidence: row.packet?.bkt.basis,
            catalogVersion: row.versions.catalog,
            policyVersion: row.versions.policy,
            eligible: 0,
            modelDecisions: 0,
            offered: 0, accepted: 0,
            delivered: 0, deliveredCues: 0, returned: 0, skippedChecks: 0, interruptedChecks: 0,
            mixedChecks: 0, checksAfterPractice: 0,
            declined: 0,
            interrupted: 0,
            fallbacks: {},
            latency: [],
            immediate: { success: 0, attempted: 0, assisted: 0, missing: 0 },
            later: { success: 0, attempted: 0, assisted: 0, missing: 0 }
          });
        const group = groups.get(key);
        group.eligible++;
        if (row.source === "model") group.modelDecisions++;
        if (row.fallback) group.fallbacks[row.fallback] = (group.fallbacks[row.fallback] || 0) + 1;
        if (Number.isFinite(row.latencyMs)) group.latency.push(row.latencyMs);
        for (const status of ["offered", "accepted", "delivered", "declined", "interrupted"]) {
          if (row.events.some(event => event.status === status)) group[status]++;
        }
        if (!row.events.some(event => event.status === "delivered")) continue;
        group.deliveredCues += row.steps.length;
        if (row.later) group.returned++;
        for (const result of row.checkHistory || []) {
          if (result.status === "skipped") group.skippedChecks++;
          else if (result.status === "interrupted") group.interruptedChecks++;
        }
        for (const kind of ["immediate", "later"]) {
          const check = row[kind];
          if (!check) group[kind].missing++;
          else if (check.outcome === "assisted") group[kind].assisted++;
          else if (["success", "error"].includes(check.outcome)) {
            group[kind].attempted++;
            if (check.mixed) group.mixedChecks++;
            if (check.interveningPractice) group.checksAfterPractice++;
            if (check.outcome === "success") group[kind].success++;
          }
        }
      }
    }
    return [...groups.values()].map(({ latency, ...group }) => {
      latency.sort((a, b) => a - b);
      return { ...group, medianLatencyMs: latency[Math.ceil(latency.length * 0.5) - 1] ?? null, p95LatencyMs: latency[Math.ceil(latency.length * 0.95) - 1] ?? null };
    });
  }
  function expire(cutoff) {
    // Preserve the activity, strategy, status and first checks in account history before deleting event details.
    const affected = sql(`SELECT child FROM lesson_decisions WHERE created<=? UNION
      SELECT child FROM lesson_facts WHERE at<=?`).all(cutoff, cutoff);
    for (const { child } of affected) {
      const facts = history(child);
      for (const row of checks(child, facts)) {
        if (row.occurredAt > cutoff || !row.events.length || !row.strategyId || row.strategyId === "continue") continue;
        const deliveredAt = row.events.find(e => e.status === "delivered")?.at;
        const prior = deliveredAt
          ? facts.filter(
              f =>
                f.activity === row.activity &&
                f.target === row.target &&
                f.occurredAt > Math.max(deliveredAt, row.through || 0) &&
                f.occurredAt <= cutoff
            )
          : [];
        const summary = {
          id: row.id,
          attemptId: row.attemptId,
          activity: row.activity,
          stage: row.stage,
          format: row.format,
          target: row.target,
          example: row.example, pair: row.pair, position: row.position, targetPositions: row.targetPositions, choiceCount: row.choiceCount, targetExamples:row.targetExamples,
          layout: row.layout, detour: row.detour, skillTarget: row.skillTarget, variant: row.variant,
          versions: row.versions,
          playDate: row.playDate,
          occurredAt: row.occurredAt,
          strategyId: row.strategyId,
          reason: row.reason,
          statuses: row.events.map(e => e.status),
          deliveredCues: row.steps?.length ?? row.deliveredCues,
          deliveredAt,
          checkHistory: row.checkHistory?.filter(c => c.at <= cutoff),
          immediate: row.immediate?.at <= cutoff ? row.immediate : null,
          later: row.later?.at <= cutoff ? row.later : null,
          through: cutoff,
          priorPractice: (row.priorPractice || 0) + prior.length,
          priorHelp: Boolean(row.priorHelp) || prior.some(f => f.outcome === "assisted")
        };
        sql(`INSERT INTO lesson_teaching_history VALUES (?,?,?,?) ON CONFLICT(id)
          DO UPDATE SET payload=excluded.payload`).run(row.id, child, row.occurredAt, JSON.stringify(summary));
      }
    }
    for (const { child } of sql("SELECT DISTINCT child FROM lesson_facts WHERE at<=?").all(cutoff)) {
      const prior = model(child);
      const expired = rows(
        sql("SELECT payload FROM lesson_facts WHERE child=? AND at<=? ORDER BY at,seq,id").all(child, cutoff)
      );
      const checkpoint = lessons.replay(expired, JSON.parse(prior.checkpoint));
      sql("UPDATE lesson_models SET cutoff=?,checkpoint=? WHERE child=?").run(
        cutoff,
        JSON.stringify(checkpoint),
        child
      );
      sql("DELETE FROM lesson_facts WHERE child=? AND at<=?").run(child, cutoff);
    }
    sql("DELETE FROM lesson_decisions WHERE created<=?").run(cutoff);
    sql("DELETE FROM lesson_selections WHERE at<=?").run(cutoff);
    sql("DELETE FROM lesson_boards WHERE at<=?").run(cutoff);
  }
  return {
    ids(child, attempt) {
      return sql("SELECT id FROM lesson_facts WHERE child=? AND attempt=?")
        .all(child, attempt)
        .map(row => row.id);
    },
    metrics,
    usage(from, to) {
      return Object.keys(lessons.CATALOG).filter(a => lessons.CATALOG[a].scored).map(activity => {
        const { ms } = sql(`SELECT sum(json_extract(payload,'$.eligibleForegroundMs')) AS ms FROM lesson_boards
          WHERE at BETWEEN ? AND ? AND json_extract(payload,'$.activity')=?`).get(from,to,activity);
        const {calls,inputTokens,outputTokens} = sql(`SELECT count(*) AS calls,
          sum(json_extract(result,'$.usage.inputTokens')) AS inputTokens, sum(json_extract(result,'$.usage.outputTokens')) AS outputTokens
          FROM lesson_decisions WHERE created BETWEEN ? AND ? AND json_extract(context,'$.activity')=?
          AND json_extract(result,'$.invoked')=1`).get(from,to,activity);
        const hours = ms ? ms / 3600000 : null;
        return {activity,calls,eligibleChildHours:hours,callsPerEligibleChildHour:hours ? calls / hours : null,
          inputTokens,outputTokens};
      });
    },
    dayCounts,
    revision: child => sql("SELECT revision FROM lesson_models WHERE child=?").get(child)?.revision || 0,
    record,
    snapshot,
    beginDecision,
    finishDecision,
    exposure,
    expire,
    checks,
    history,
    export(child) {
      return {
        snapshot: snapshot(child),
        daily: dayCounts(child, "", "9999-12-31"),
        selections: rows(sql("SELECT payload FROM lesson_selections WHERE child=? ORDER BY at,attempt").all(child)),
        observations: history(child),
        boards: rows(sql("SELECT payload FROM lesson_boards WHERE child=? ORDER BY at,attempt").all(child)),
        decisions: checks(child)
      };
    }
  };
}
module.exports = { openLessonStore };
