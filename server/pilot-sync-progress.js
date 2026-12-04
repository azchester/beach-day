"use strict";

const { initialState, recordCredit, isSequence, advanceSequence, advanceTidyGroup, playerProgress } = require("./pilot-progress-state");
const { ACTIVITY, DAY } = require("./pilot-evidence");

const REPLAY_BUDGET = 128;
const RECEIPT_LIMIT = 100;
const REPORT_OBSERVATIONS = 256;
const columns = `id, rowid AS acceptanceOrder, child_id AS childId, device_id AS deviceId,
  activity, run_id AS runId, outcome, content_id AS contentId, content_version AS contentVersion, started_at AS startedAt, ended_at AS endedAt,
  accepted_at AS acceptedAt, play_date AS playDate, evidence`;
const unpack = row => ({ ...row, evidence: JSON.parse(row.evidence) });

function openSyncProgress(db, now) {
  const queries = new Map();
  function sql(query) {
    if (!queries.has(query)) queries.set(query, db.prepare(query));
    return queries.get(query);
  }

  const initialized = sql("SELECT 1 FROM sqlite_schema WHERE name = 'pilot_game_progress'").get();
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_game_progress (
      child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, activity TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0, published TEXT, generation INTEGER NOT NULL DEFAULT 1,
      cursor_time INTEGER NOT NULL DEFAULT -1, cursor_id TEXT NOT NULL DEFAULT '', working TEXT,
      PRIMARY KEY (child, activity)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_progress_work (
      position INTEGER PRIMARY KEY AUTOINCREMENT, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      activity TEXT NOT NULL, UNIQUE(child, activity)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_progress_scratch (
      child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE, activity TEXT NOT NULL,
      key TEXT NOT NULL, generation INTEGER NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY (child, activity, key)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_report_work (
      position INTEGER PRIMARY KEY, child TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      activity TEXT NOT NULL, logical_key TEXT NOT NULL, runs TEXT NOT NULL, through_time INTEGER NOT NULL,
      through_rowid INTEGER NOT NULL, from_day TEXT NOT NULL, to_day TEXT NOT NULL, snapshot TEXT NOT NULL,
      qualified_at INTEGER NOT NULL, cursor_time INTEGER NOT NULL DEFAULT -1, cursor_id TEXT NOT NULL DEFAULT '',
      completed INTEGER NOT NULL DEFAULT 0, last_accepted INTEGER NOT NULL DEFAULT 0,
      UNIQUE(child, activity, logical_key)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS pilot_attempts_replay ON pilot_attempts(child_id, activity, ended_at, id);
    CREATE INDEX IF NOT EXISTS pilot_attempts_run ON pilot_attempts(child_id, activity, run_id, outcome, ended_at, id);
    CREATE INDEX IF NOT EXISTS pilot_attempts_receipts ON pilot_attempts(child_id, device_id, activity, outcome, accepted_at);
    CREATE INDEX IF NOT EXISTS pilot_puzzle_level_entry ON pilot_attempts(child_id, json_extract(evidence, '$.pieces'), started_at, id)
      WHERE activity = 'puzzle';
    CREATE INDEX IF NOT EXISTS pilot_puzzle_advancement ON pilot_attempts(child_id, json_extract(evidence, '$.credit.nextPieces'))
      WHERE activity = 'puzzle' AND json_extract(evidence, '$.credit.nextPieces') IS NOT NULL;
  `);

  function published(childId, activity) {
    const saved = sql("SELECT published, revision FROM pilot_game_progress WHERE child = ? AND activity = ?").get(childId, activity);
    return { value: saved?.published ? JSON.parse(saved.published) : initialState(activity), revision: saved?.revision || 0 };
  }

  // Called once per new receipt, inside the same transaction as the attempt insert.
  function credit(attempt) {
    if (attempt.outcome !== "completed" || !["paint", "puzzle"].includes(attempt.activity)) return;
    const state = published(attempt.childId, attempt.activity).value;
    const earned = recordCredit(state, attempt);
    sql(`INSERT INTO pilot_game_progress(child, activity, published) VALUES (?, ?, ?) ON CONFLICT(child, activity)
      DO UPDATE SET published = excluded.published`).run(attempt.childId, attempt.activity, JSON.stringify(state));
    return earned;
  }

  function accepted(attempt, revision) {
    const { childId, activity, endedAt, id } = attempt;
    sql(`INSERT INTO pilot_game_progress(child, activity, revision) VALUES (?, ?, ?) ON CONFLICT(child, activity)
      DO UPDATE SET revision = excluded.revision`).run(childId, activity, revision);
    if (!isSequence(activity)) return;
    // An earlier upload can unlock a later board. Replay deterministically, retaining
    // the last published result until the new generation has fully caught up.
    sql(`UPDATE pilot_game_progress SET generation = generation + 1, cursor_time = -1, cursor_id = '', working = NULL
      WHERE child = ? AND activity = ? AND (cursor_time, cursor_id) >= (?, ?)`).run(childId, activity, endedAt, id);
    sql("INSERT OR IGNORE INTO pilot_progress_work(child, activity) VALUES (?, ?)").run(childId, activity);
  }

  function scratchStore(child, activity, generation) {
    return {
      get(key) {
        const row = sql(`SELECT data FROM pilot_progress_scratch WHERE child = ? AND activity = ? AND key = ? AND generation = ?`)
          .get(child, activity, key, generation);
        return row && JSON.parse(row.data);
      },
      set(key, value) {
        sql(`INSERT INTO pilot_progress_scratch(child, activity, key, generation, data) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(child, activity, key) DO UPDATE SET generation = excluded.generation, data = excluded.data`)
          .run(child, activity, key, generation, JSON.stringify(value));
      }
    };
  }

  // One shared work budget, even if a batch touches many profiles. Larger out-of-order
  // repairs rotate behind other profiles in the durable queue between worker ticks.
  function drain(onFinish, onReportReady) {
    let budget = REPLAY_BUDGET;
    if (onReportReady) budget -= advanceReports(onReportReady, budget / 2);
    while (budget > 0) {
      const job = sql("SELECT position, child, activity FROM pilot_progress_work ORDER BY position LIMIT 1").get();
      if (!job) return;
      const { child, activity } = job;
      const saved = sql("SELECT * FROM pilot_game_progress WHERE child = ? AND activity = ?").get(child, activity);
      const state = saved.working ? JSON.parse(saved.working) : initialState(activity);
      const scratch = scratchStore(child, activity, saved.generation);
      const batch = sql(`SELECT ${columns} FROM pilot_attempts INDEXED BY pilot_attempts_replay WHERE child_id = ? AND activity = ?
        AND (ended_at, id) > (?, ?) ORDER BY ended_at, id LIMIT ?`).all(child, activity, saved.cursor_time, saved.cursor_id, budget + 1);
      let more = batch.length > budget;
      if (more) batch.pop();
      function complete(attempt, completion) {
        if (!completion || !onFinish) return;
        if (completion.terminalId) attempt = unpack(sql(`SELECT ${columns} FROM pilot_attempts WHERE id = ?`).get(completion.terminalId));
        onFinish(attempt, completion);
      }
      for (const row of batch) {
        const attempt = unpack(row);
        complete(attempt, advanceSequence(state, attempt, scratch));
      }
      budget -= batch.length;
      if (activity === "tidy" && !more) {
        more = true;
        while (budget > 0 && more) {
          budget--;
          const completion = advanceTidyGroup(state, scratch);
          complete(null, completion);
          more = Boolean(completion);
        }
      } else if (!batch.length) budget--;
      const last = batch.at(-1);
      const encoded = JSON.stringify(state);
      sql(`UPDATE pilot_game_progress SET working = ?, published = CASE WHEN ? THEN published ELSE ? END,
        cursor_time = ?, cursor_id = ? WHERE child = ? AND activity = ?`)
        .run(encoded, Number(more), encoded, last?.endedAt ?? saved.cursor_time, last?.id ?? saved.cursor_id, child, activity);
      sql("DELETE FROM pilot_progress_work WHERE position = ?").run(job.position);
      if (more) sql("INSERT INTO pilot_progress_work(child, activity) VALUES (?, ?)").run(child, activity);
    }
  }

  function reportRows(attempt, runs) {
    // At most three credited circuits comprise a Tidy group; other reports have one run.
    const selected = new Map();
    for (const run of new Set(runs)) {
      const rows = sql(`SELECT ${columns} FROM pilot_attempts INDEXED BY pilot_attempts_run WHERE child_id = ? AND activity = ? AND run_id = ?
        AND outcome = 'completed' AND ended_at <= ? ORDER BY ended_at, id LIMIT ?`)
        .all(attempt.childId, attempt.activity, run, attempt.endedAt, REPORT_OBSERVATIONS + 1);
      for (const row of rows) selected.set(row.id, unpack(row));
    }
    selected.set(attempt.id, attempt);
    const all = [...selected.values()].sort((a, b) => a.endedAt - b.endedAt || (a.id < b.id ? -1 : 1));
    const truncated = all.length > REPORT_OBSERVATIONS;
    const rows = truncated ? [...all.filter(row => row.id !== attempt.id).slice(0, REPORT_OBSERVATIONS - 1), attempt] : all;
    if (attempt.activity.startsWith("picnic-") || attempt.activity.startsWith("sound-")) {
      const { generation } = sql("SELECT generation FROM pilot_game_progress WHERE child = ? AND activity = ?")
        .get(attempt.childId, attempt.activity);
      const scratch = scratchStore(attempt.childId, attempt.activity, generation);
      for (const row of rows) row.progression = scratch.get("change:" + row.id);
    }
    return { rows, truncated };
  }

  function reportPending(child, activity, logicalKey) {
    return sql("SELECT 1 FROM pilot_report_work WHERE child = ? AND activity = ? AND logical_key = ?")
      .get(child, activity, logicalKey);
  }

  function linkPuzzleEntry(attempt) {
    const { pieces } = attempt.evidence;
    const first = sql(`SELECT id FROM pilot_attempts WHERE child_id = ? AND activity = 'puzzle'
      AND json_extract(evidence, '$.pieces') = ? ORDER BY started_at, id LIMIT 1`).get(attempt.childId, pieces);
    if (first?.id !== attempt.id) return;
    const advancement = sql(`SELECT id FROM pilot_attempts WHERE child_id = ? AND activity = 'puzzle'
      AND json_extract(evidence, '$.credit.nextPieces') = ? LIMIT 1`).get(attempt.childId, pieces);
    if (advancement) attempt.evidence.advancementAttemptId = advancement.id;
  }

  // Freeze the observation sample, date window and insertion cutoff together. A late
  // upload arriving while the report is being counted belongs to a future live brief.
  function queueReport(attempt, completion, snapshot) {
    sql(`INSERT INTO pilot_report_work(child, activity, logical_key, runs, through_time, through_rowid,
      from_day, to_day, snapshot, qualified_at) VALUES (?, ?, ?, ?, ?,
      (SELECT revision FROM pilot_game_progress WHERE child = ? AND activity = ?), ?, ?, ?, ?)`)
      .run(attempt.childId, attempt.activity, completion.key, JSON.stringify([...new Set(completion.runs)]),
        attempt.endedAt, attempt.childId, attempt.activity, snapshot.from, snapshot.to, JSON.stringify(snapshot), now());
  }

  function advanceReports(onReady, budget) {
    let used = 0;
    while (used < budget) {
      const job = sql(`SELECT position, child, activity, logical_key, runs, through_time, through_rowid,
        from_day, to_day, qualified_at, cursor_time, cursor_id, completed, last_accepted
        FROM pilot_report_work ORDER BY position LIMIT 1`).get();
      if (!job) break;
      const runs = JSON.parse(job.runs);
      const limit = budget - used;
      // Filter newly inserted rows *after* the index range/limit, so a late upload
      // cannot make this page scan arbitrarily many records to fill the budget.
      const page = sql(`SELECT id, rowid AS sequence, ended_at, accepted_at, play_date FROM pilot_attempts INDEXED BY pilot_attempts_run
        WHERE child_id = ? AND activity = ? AND run_id = ? AND outcome = 'completed' AND ended_at <= ?
        AND (ended_at, id) > (?, ?) ORDER BY ended_at, id LIMIT ?`)
        .all(job.child, job.activity, runs[0], job.through_time, job.cursor_time, job.cursor_id, limit);
      for (const row of page) {
        if (row.sequence <= job.through_rowid && row.play_date >= job.from_day && row.play_date <= job.to_day) {
          job.completed++;
          job.last_accepted = Math.max(job.last_accepted, row.accepted_at);
        }
      }
      used += Math.max(1, page.length);
      const more = page.length === limit;
      if (!more) runs.shift();
      if (!runs.length) {
        const snapshot = JSON.parse(sql("SELECT snapshot FROM pilot_report_work WHERE position = ?").get(job.position).snapshot);
        snapshot.updatedAt = job.completed ? job.last_accepted : null;
        if (snapshot.activities[0]) {
          snapshot.activities[0].visits = job.completed;
          snapshot.activities[0].completed = job.completed;
        }
        onReady(job, snapshot);
        sql("DELETE FROM pilot_report_work WHERE position = ?").run(job.position);
      } else {
        sql(`UPDATE pilot_report_work SET position = (SELECT max(position) + 1 FROM pilot_report_work),
          runs = ?, cursor_time = ?, cursor_id = ?, completed = ?, last_accepted = ? WHERE position = ?`)
          .run(JSON.stringify(runs), more ? page.at(-1).ended_at : -1, more ? page.at(-1).id : "",
            job.completed, job.last_accepted, job.position);
      }
    }
    return used;
  }

  function progress(childId, deviceId, preferences, receiptIds) {
    const selected = Object.fromEntries(preferences.map(pref => [pref.activity, pref]));
    const result = {};
    for (const activity of Object.keys(ACTIVITY)) {
      if (activity === "crayon") {
        result[activity] = {};
        continue;
      }
      const { value, revision } = published(childId, activity);
      const preference = selected[activity];
      const state = playerProgress(childId, activity, value, preference && JSON.parse(preference.value));
      if (preference) {
        const { changedAt, deviceId, sequence } = preference;
        state[preference.field + "Preference"] = { changedAt, deviceId, sequence };
        if (preference.field === "round") state.preferredRound = JSON.parse(preference.value);
      }
      if (deviceId && activity !== "path") state.evidenceRevision = revision;
      if (deviceId && ["paint", "puzzle"].includes(activity)) {
        state.acceptedAttemptIds = sql(`SELECT id FROM pilot_attempts INDEXED BY pilot_attempts_receipts WHERE child_id = ? AND device_id = ? AND activity = ?
          AND outcome = 'completed' AND accepted_at >= ? ORDER BY accepted_at DESC, rowid DESC LIMIT ?`)
          .all(childId, deviceId, activity, now() - 90 * DAY, RECEIPT_LIMIT).map(row => row.id);
      }
      result[activity] = state;
    }
    // Old lost acknowledgements need not be among the most recent returns.
    if (deviceId && receiptIds) {
      for (const id of receiptIds.slice(0, RECEIPT_LIMIT)) {
        const row = sql(`SELECT activity FROM pilot_attempts WHERE id = ? AND child_id = ? AND device_id = ?
          AND activity IN ('paint','puzzle') AND outcome = 'completed'`).get(id, childId, deviceId);
        if (row && !result[row.activity].acceptedAttemptIds.includes(id)) result[row.activity].acceptedAttemptIds.push(id);
      }
    }
    return result;
  }

  // One-time backfill in acceptance order, before the server admits traffic. This does
  // not alter saved reports or send historical mail. Later startups reuse the summaries.
  if (!initialized) {
    const records = sql(`SELECT ${columns} FROM pilot_attempts WHERE activity != 'crayon' ORDER BY rowid`);
    for (const row of records.iterate()) {
      const attempt = unpack(row);
      const earned = credit(attempt);
      if (earned && !attempt.evidence.credit) {
        attempt.evidence.credit = earned;
        sql("UPDATE pilot_attempts SET evidence = ? WHERE id = ?").run(JSON.stringify(attempt.evidence), attempt.id);
      }
      accepted(attempt, row.acceptanceOrder);
    }
    while (sql("SELECT 1 FROM pilot_progress_work LIMIT 1").get()) drain(null);
  }
  return { credit, accepted, drain, reportRows, reportPending, queueReport, linkPuzzleEntry, progress };
}

module.exports = { openSyncProgress };
