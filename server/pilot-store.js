"use strict";

const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { openRemovalLedger, remoteRemovalLedger, validateSnapshot } = require("./removal-ledger");
const { migratePilot } = require("./pilot-migration");
const { seal, unseal } = require("./account-mail");
const { curriculumMap } = require("./curriculum-map");
const { ACTIVITY, DAY, isUuid, integer, validatedAttempt } = require("./pilot-evidence");
const { boardRuns, activityCompletions, gameProgress, paintCredit, puzzleCredit } = require("./pilot-progress");

const { comparableTrend, nextPractice, skill } = require("./pilot-brief");
const { boardSummary } = require("./pilot-board-brief");

const digest = input => createHash("sha256").update(input).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NOTICE_VERSION = "snapdly-pilot-1";
const USES = {
  core: "Use the profile, game actions and progress to personalize play and provide caregiver reports.",
  photo: "Use an optional photo on snapdly-controlled systems to generate a character for caregiver approval."
};

function caregiverNotice(origin) {
  return "snapdly collects a nickname, icon and play evidence for progress and caregiver reports. Optional photo processing requires separate permission. Only the household and authorized staff have access. Individual events expire within 90 days, unused photo drafts within 24 hours and backups within 30 days. Inactive profiles expire after 12 months with notice. Saved reports are kept for the life of the account. " +
    `Read the notice at ${origin}/privacy. Sign in at ${origin}/?view=children to give consent. In Account, review data, withdraw permission or request deletion.`;
}

function attemptSignature(attempt, legacyPaint = false) {
  let { childId, activity, id, runId, outcome, contentId, contentVersion, startedAt, endedAt, evidence, events } = attempt;
  if (legacyPaint) {
    const { independentCorrections, assistedCorrections, regions, byLabelType, stageCount, previousAttemptId, ...priorEvidence } = evidence;
    evidence = priorEvidence;
    events = events.map(({ responseOrder, corrected, hintEventId, ...priorEvent }) => priorEvent);
  }
  return digest(JSON.stringify({ childId, activity, id, runId, outcome, contentId, contentVersion, startedAt, endedAt, evidence, events }));
}

function localDate(at, zone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(at);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function datePlus(day, elapsedDays) {
  const at = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(at)) return null;
  return new Date(at + elapsedDays * DAY).toISOString().slice(0, 10);
}

function validDate(day) {
  return typeof day === "string" && DATE.test(day) && datePlus(day, 0) === day;
}

function weekStart(day) {
  const at = Date.parse(`${day}T00:00:00Z`);
  return datePlus(day, -((new Date(at).getUTCDay() + 6) % 7));
}

function validZone(zone) {
  if (typeof zone !== "string" || zone.length > 80 || !/^[A-Za-z_]+(?:\/[A-Za-z_+0-9-]+)*$/.test(zone)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return true; } catch { return false; }
}

const syntheticMailKey = randomBytes(32);

function openPilot({ db, transaction, now, ledgerPath, remoteLedger, synthetic, mailKey, requireExistingLedger, emailPlusDelayMs }) {
  if (!mailKey && !synthetic) throw new Error("Pilot account mail requires a separately managed encryption key.");
  if (!remoteLedger && !synthetic) throw new Error("Pilot requires an off-host removal ledger authority.");
  const encryptionKey = mailKey || syntheticMailKey;
  const sql = (statement) => db.prepare(statement);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_invites (
      token_hash TEXT PRIMARY KEY REFERENCES invites(token_hash) ON DELETE CASCADE,
      email_hash TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_accounts (
      household_id TEXT PRIMARY KEY REFERENCES households(id) ON DELETE CASCADE,
      verified_at INTEGER,
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_zones (
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      changed_at INTEGER NOT NULL,
      zone TEXT NOT NULL,
      PRIMARY KEY (household_id, changed_at)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_devices (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('web', 'tablet')),
      platform TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_device_children (
      device_id TEXT NOT NULL REFERENCES pilot_devices(id) ON DELETE CASCADE,
      child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      selected_at INTEGER NOT NULL,
      PRIMARY KEY (device_id, child_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_consents (
      child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      scope TEXT NOT NULL CHECK(scope IN ('core', 'photo')),
      state TEXT NOT NULL CHECK(state IN ('pending', 'confirmed', 'needs-correction', 'withdrawn')),
      notice TEXT NOT NULL,
      submitted_at INTEGER NOT NULL,
      confirmed_at INTEGER,
      form BLOB,
      reference TEXT,
      PRIMARY KEY (child_id, scope)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_attempts (
      id TEXT PRIMARY KEY,
      child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      activity TEXT NOT NULL,
      run_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      content_id TEXT NOT NULL,
      content_version INTEGER NOT NULL,
      started_at INTEGER NOT NULL,
      ended_at INTEGER NOT NULL,
      play_date TEXT NOT NULL,
      accepted_at INTEGER NOT NULL,
      evidence TEXT NOT NULL,
      signature TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS pilot_attempts_scope ON pilot_attempts(child_id, activity, ended_at);
    CREATE TABLE IF NOT EXISTS pilot_events (
      id TEXT PRIMARY KEY,
      attempt_id TEXT NOT NULL REFERENCES pilot_attempts(id) ON DELETE CASCADE,
      recorded_at INTEGER NOT NULL,
      sequence INTEGER NOT NULL,
      event TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_preferences (
      child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      activity TEXT NOT NULL,
      field TEXT NOT NULL,
      value TEXT NOT NULL,
      changed_at INTEGER NOT NULL,
      device_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      PRIMARY KEY (child_id, activity, field)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_reports (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      child_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('weekly', 'activity')),
      activity TEXT NOT NULL,
      logical_key TEXT NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      generated_at INTEGER NOT NULL,
      snapshot TEXT NOT NULL,
      UNIQUE (child_id, kind, activity, logical_key)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS pilot_reports_household ON pilot_reports(household_id, generated_at);
    CREATE TABLE IF NOT EXISTS pilot_deliveries (
      id TEXT PRIMARY KEY,
      household_id TEXT REFERENCES households(id) ON DELETE CASCADE,
      report_id TEXT REFERENCES pilot_reports(id) ON DELETE CASCADE,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('queued', 'sending', 'sent', 'failed')),
      next_try INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS pilot_deliveries_due ON pilot_deliveries(state, next_try);
    CREATE TABLE IF NOT EXISTS pilot_account_tokens (
      hash TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('verify', 'reset')),
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_privacy (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      child_id TEXT,
      action TEXT NOT NULL CHECK(action IN ('review', 'remove', 'withdraw-core', 'withdraw-photo')),
      state TEXT NOT NULL CHECK(state IN ('received', 'closed')),
      requested_at INTEGER NOT NULL,
      expected_by INTEGER NOT NULL,
      closed_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_inactivity (
      child_id TEXT PRIMARY KEY REFERENCES children(id) ON DELETE CASCADE,
      last_access INTEGER NOT NULL,
      notice_at INTEGER
    ) STRICT;
  `);
  migratePilot(db, now());
  const ledger = remoteLedger ? remoteRemovalLedger(remoteLedger)
    : openRemovalLedger(ledgerPath, { initialize: !requireExistingLedger });
  let refreshing;
  let observedSequence = 0;
  let removalObserver;

  function executeRemoval({ id, household_id: household, child_id: child, action, verified_at: when }) {
    if (action === "restrict-core" || action === "restrict-photo") {
      // The delivery UUID identifies this particular consent, including after restoring an older backup.
      sql(`UPDATE pilot_consents SET state = 'needs-correction', bounced_at = ?
        WHERE delivery_id = ? AND child_id = ? AND scope = ? AND method = 'email-plus'`)
        .run(when, id, child, action === "restrict-core" ? "core" : "photo");
      return;
    }
    if (action === "withdraw-photo") {
      const belongs = sql("SELECT 1 FROM children WHERE id = ? AND household_id = ?").get(child, household);
      const grant = sql("SELECT confirmed_at FROM pilot_consents WHERE child_id = ? AND scope = 'photo'").get(child);
      if (belongs && !(grant?.confirmed_at > when)) {
        sql("DELETE FROM avatars WHERE child_id = ?").run(child);
        sql(`DELETE FROM pilot_consents WHERE child_id = ? AND scope = 'photo'
          AND submitted_at <= ?`).run(child, when);
      }
    } else if (!child) {
      sql("DELETE FROM households WHERE id = ?").run(household);
    } else {
      sql("DELETE FROM pilot_reports WHERE household_id = ? AND child_id = ?").run(household, child);
      sql("DELETE FROM children WHERE household_id = ? AND id = ?").run(household, child);
    }
    sql("UPDATE pilot_privacy SET state = 'closed', closed_at = ? WHERE id = ?").run(when, id);
  }

  const checkpoint = () => sql("SELECT * FROM pilot_recovery WHERE singleton = 1").get();

  function replay(snapshot, expected) {
    if (expected && [snapshot.id, snapshot.sequence, snapshot.head].join(":") !== expected) {
      throw new Error("Removal ledger does not match the independent restore checkpoint.");
    }
    transaction(() => {
      const current = checkpoint();
      validateSnapshot(snapshot, current);
      const changes = snapshot.records.slice((current?.removal_sequence || 0) - snapshot.baseSequence);
      changes.forEach(executeRemoval);
      if (!current || changes.length) {
        sql(`INSERT INTO pilot_recovery VALUES (1, ?, ?, ?, NULL)
          ON CONFLICT(singleton) DO UPDATE SET removal_sequence = excluded.removal_sequence, removal_head = excluded.removal_head`)
          .run(snapshot.id, snapshot.sequence, snapshot.head);
      }
    });
    const observed = snapshot.records.slice(Math.max(observedSequence - snapshot.baseSequence, 0));
    observedSequence = snapshot.sequence;
    if (observed.length) removalObserver?.(observed);
    return observed;
  }

  // Each caller checks the authority before serving household data. Concurrent readers share a refresh.
  async function reconcile(expected) {
    if (expected) return replay(await ledger.snapshot(), expected);
    refreshing ??= (async () => {
      try {
        return replay(await ledger.snapshot());
      } finally {
        refreshing = undefined;
      }
    })();
    return refreshing;
  }

  function prepareRestore() {
    transaction(() => {
      sql("DELETE FROM sessions").run();
      sql("DELETE FROM pilot_devices").run();
      sql("DELETE FROM invites").run();
      sql("DELETE FROM pilot_account_tokens").run();
      sql("DELETE FROM pilot_deliveries WHERE account_token_hash IS NOT NULL OR lookup_until IS NOT NULL").run();
      sql("INSERT OR IGNORE INTO pilot_recovery_accounts SELECT id FROM households").run();
      sql("UPDATE pilot_recovery SET restored_at = ?").run(now());
    });
  }

  function recoveryRequired(householdId) {
    return Boolean(householdId && sql("SELECT 1 FROM pilot_recovery_accounts WHERE household_id = ?").get(householdId));
  }

  function account(householdId) {
    const record = sql("SELECT * FROM pilot_accounts WHERE household_id = ?").get(householdId);
    const zone = currentZone(householdId);
    return { emailVerified: Boolean(record?.verified_at), timeZone: zone };
  }

  function currentZone(householdId, originalTime = Number.MAX_SAFE_INTEGER) {
    return sql("SELECT zone FROM pilot_zones WHERE household_id = ? AND changed_at <= ? ORDER BY changed_at DESC LIMIT 1")
      .get(householdId, originalTime)?.zone
      || sql("SELECT zone FROM pilot_zones WHERE household_id = ? ORDER BY changed_at LIMIT 1").get(householdId)?.zone
      || "UTC";
  }

  function setZone(householdId, zone) {
    sql("INSERT OR REPLACE INTO pilot_zones VALUES (?, ?, ?)").run(householdId, now(), zone);
  }

  function foregroundByDate(householdId, ranges) {
    const totals = {};
    if (!ranges.length) return totals;
    const changes = sql(`SELECT changed_at AS at, zone FROM pilot_zones WHERE household_id = ?
      AND changed_at > ? AND changed_at < ? ORDER BY changed_at`).all(householdId, ranges[0][0], ranges.at(-1)[1]);
    let zone = currentZone(householdId, ranges[0][0]);
    let change = 0;
    for (const [start, end] of ranges) {
      let at = start;
      while (at < end) {
        while (changes[change]?.at <= at) zone = changes[change++].zone;
        const day = localDate(at, zone);
        let limit = Math.min(end, changes[change]?.at ?? end);
        if (localDate(limit - 1, zone) !== day) {
          // Find the next civil midnight without assuming a 24-hour day.
          let lower = at + 1, upper = limit - 1;
          while (lower < upper) {
            const middle = Math.floor((lower + upper) / 2);
            if (localDate(middle, zone) === day) lower = middle + 1;
            else upper = middle;
          }
          limit = lower;
        }
        totals[day] = (totals[day] || 0) + limit - at;
        at = limit;
      }
    }
    return totals;
  }

  function registerHousehold(householdId, zone) {
    transaction(() => {
      sql("INSERT OR IGNORE INTO pilot_accounts VALUES (?, NULL, ?)").run(householdId, now());
      if (!sql("SELECT 1 FROM pilot_zones WHERE household_id = ?").get(householdId)) setZone(householdId, zone);
    });
  }

  function bindInvite(inviteHash, email) {
    if (typeof email !== "string" || !email.length) throw new Error("Pilot invitations require an email.");
    if (synthetic && !/\.(?:test|invalid)$/.test(email)) throw new Error("Use a synthetic email ending in .test or .invalid.");
    sql("INSERT INTO pilot_invites VALUES (?, ?)").run(inviteHash, digest(email));
  }

  function inviteMatches(inviteHash, email) {
    return typeof email === "string" && Boolean(sql("SELECT 1 FROM pilot_invites WHERE token_hash = ? AND email_hash = ?")
      .get(inviteHash, digest(email)));
  }

  function issueAccountLink(householdId, email, kind, origin) {
    if (kind === "verify" && account(householdId).emailVerified) return;
    const key = token();
    const path = kind === "verify" ? "verify" : "reset";
    const subject = kind === "verify" ? "Verify your snapdly email address" : "Reset your snapdly password";
    const lifetime = kind === "verify" ? DAY : 30 * 60_000;
    transaction(() => {
      const hash = digest(key);
      const id = randomUUID();
      const encrypted = seal(`${subject} at ${origin}/#${path}=${key}`, encryptionKey, id, hash);
      sql("INSERT INTO pilot_account_tokens VALUES (?, ?, ?, ?)").run(hash, householdId, kind, now() + lifetime);
      sql(`INSERT INTO pilot_deliveries (id, household_id, recipient, subject, message, state, next_try, sealed_message, account_token_hash)
        VALUES (?, ?, ?, ?, '', 'queued', ?, ?, ?)`).run(id, householdId, email, subject, now(), encrypted, hash);
    });
  }

  function consumeAccountLink(key, kind, passwordHash, origin = "") {
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key)) return false;
    return transaction(() => {
      const record = sql("SELECT * FROM pilot_account_tokens WHERE hash = ? AND kind = ? AND expires_at > ?")
        .get(digest(key), kind, now());
      if (!record || (kind === "reset" && !account(record.household_id).emailVerified)) return false;
      sql("DELETE FROM pilot_account_tokens WHERE household_id = ? AND kind = ?").run(record.household_id, kind);
      if (kind === "verify") {
        sql("UPDATE pilot_accounts SET verified_at = ? WHERE household_id = ?").run(now(), record.household_id);
        const email = sql("SELECT email FROM households WHERE id = ?").get(record.household_id).email;
        addDelivery(record.household_id, email, null, "snapdly caregiver notice",
          caregiverNotice(origin));
      } else {
        sql("UPDATE households SET password_hash = ? WHERE id = ?").run(passwordHash, record.household_id);
        sql("DELETE FROM pilot_recovery_accounts WHERE household_id = ?").run(record.household_id);
        sql("DELETE FROM pilot_devices WHERE household_id = ?").run(record.household_id);
        sql("DELETE FROM sessions WHERE household_id = ?").run(record.household_id);
      }
      disposeAccountMail();
      return true;
    });
  }

  function device(householdId, kind, platform) {
    const id = randomUUID();
    sql("INSERT INTO pilot_devices VALUES (?, ?, ?, ?, ?, ?)").run(id, householdId, kind, platform, now(), now());
    return id;
  }

  function touch(deviceId) {
    if (deviceId) sql("UPDATE pilot_devices SET last_seen = ? WHERE id = ? AND last_seen < ?").run(now(), deviceId, now() - 15_000);
  }

  function selectChild(deviceId, childId) {
    const selected = now();
    sql("INSERT OR IGNORE INTO pilot_device_children VALUES (?, ?, ?)").run(deviceId, childId, selected);
  }

  function devices(session) {
    const records = sql(`
      SELECT DISTINCT d.* FROM pilot_devices d JOIN sessions s ON s.device_id = d.id
      WHERE d.household_id = ? AND s.expires_at > ? ORDER BY d.last_seen DESC
    `).all(session.household_id, now());
    return records.map(row => ({
      id: row.id, kind: row.kind, platform: row.platform, createdAt: row.created_at, lastSeen: row.last_seen,
      current: row.id === session.device_id
    }));
  }

  function revokeDevice(householdId, deviceId, all) {
    if (all) sql("DELETE FROM pilot_devices WHERE household_id = ?").run(householdId);
    else sql("DELETE FROM pilot_devices WHERE household_id = ? AND id = ?").run(householdId, deviceId);
  }

  function consent(childId, scope) {
    if (!childId) return "not-submitted";
    return sql("SELECT state FROM pilot_consents WHERE child_id = ? AND scope = ?").get(childId, scope)?.state || "not-submitted";
  }

  function submitConsent(childId, scope, form) {
    if (consent(childId, scope) === "confirmed") return false;
    sql(`INSERT INTO pilot_consents (child_id, scope, state, notice, submitted_at, form, authorized_uses) VALUES (?, ?, 'pending', ?, ?, ?, ?)
      ON CONFLICT(child_id, scope) DO UPDATE SET state = 'pending', notice = excluded.notice,
        submitted_at = excluded.submitted_at, confirmed_at = NULL, form = excluded.form, reference = NULL,
        method = 'signed-form', delivery_id = NULL, dispatched_at = NULL, bounced_at = NULL, authorized_uses = excluded.authorized_uses`)
      .run(childId, scope, NOTICE_VERSION, now(), form, USES[scope]);
    return true;
  }

  function consentMethod(childId, scope) {
    const row = sql("SELECT method, state FROM pilot_consents WHERE child_id = ? AND scope = ?").get(childId, scope);
    if (!emailPlusDelayMs || row?.state === "needs-correction") return "signed-form";
    return row?.method || "email-plus";
  }

  function submitEmailConsent(childId, scope, origin) {
    return transaction(() => {
      if (!USES[scope] || consentMethod(childId, scope) !== "email-plus" || consent(childId, scope) === "confirmed") return false;
      if (consent(childId, scope) === "pending") return true;
      const household = sql(`SELECT h.id, h.email FROM children c JOIN households h ON h.id = c.household_id
        JOIN pilot_accounts a ON a.household_id = h.id WHERE c.id = ? AND a.verified_at IS NOT NULL`).get(childId);
      if (!household) return false;
      const id = randomUUID();
      const submittedAt = now();
      addDelivery(household.id, household.email, null, "snapdly consent confirmation",
        `You gave permission for the following use: ${USES[scope]}\n\n${caregiverNotice(origin)}`, id, submittedAt + emailPlusDelayMs);
      sql(`INSERT INTO pilot_consents (child_id, scope, state, notice, submitted_at, method, delivery_id, authorized_uses)
        VALUES (?, ?, 'pending', ?, ?, 'email-plus', ?, ?)`).run(childId, scope, NOTICE_VERSION, submittedAt, id, USES[scope]);
      return true;
    });
  }

  async function restrictBouncedConsent(id) {
    await reconcile();
    const row = sql(`SELECT p.child_id, p.scope, c.household_id FROM pilot_consents p JOIN children c ON c.id = p.child_id
      WHERE p.delivery_id = ? AND p.method = 'email-plus'`).get(id);
    if (!row) return null;
    const record = { id, child_id: row.child_id, household_id: row.household_id, action: "restrict-" + row.scope, verified_at: now() };
    const snapshot = await ledger.append(record);
    if (!snapshot.records.some(item => item.id === id)) throw new Error("Consent restriction was not recorded.");
    replay(snapshot);
    return row.scope;
  }

  function approveConsent(childId, scope, decision = "confirmed") {
    return transaction(() => {
      const child = sql(`SELECT c.id FROM children c JOIN pilot_accounts a ON a.household_id = c.household_id
        WHERE c.id = ? AND a.verified_at IS NOT NULL`).get(childId);
      const form = sql("SELECT form, notice, method FROM pilot_consents WHERE child_id = ? AND scope = ? AND state = 'pending'").get(childId, scope);
      if (form && form.method !== "signed-form") return false;
      if (!child || (!synthetic && !form?.form)) return false;
      if (!form && synthetic && !submitConsent(childId, scope, Buffer.from("%PDF-synthetic fixture"))) return false;
      const confirmedAt = decision === "confirmed" ? now() : null;
      sql("UPDATE pilot_consents SET state = ?, reference = NULL, form = NULL, confirmed_at = ? WHERE child_id = ? AND scope = ?")
        .run(decision, confirmedAt, childId, scope);
      if (scope === "core" && decision === "confirmed") noteAccess(childId, now());
      return { notice: form?.notice || NOTICE_VERSION };
    });
  }

  function describeChild(child) {
    const coreConsent = consent(child.id, "core");
    const photoConsent = consent(child.id, "photo");
    return { ...child, eligible: coreConsent === "confirmed", coreConsent, photoConsent,
      coreConsentMethod: consentMethod(child.id, "core"), photoConsentMethod: consentMethod(child.id, "photo") };
  }

  function childAllowed(session, childId) {
    return sql(`
      SELECT 1 FROM children c
      JOIN pilot_consents consent ON consent.child_id = c.id AND consent.scope = 'core' AND consent.state = 'confirmed'
      JOIN pilot_device_children dc ON dc.device_id = ? AND dc.child_id = c.id
      WHERE c.id = ? AND c.household_id = ?
    `).get(session.device_id, childId, session.household_id);
  }

  function reads(childId, activity) {
    const fields = `SELECT id, rowid AS acceptanceOrder, device_id AS deviceId, activity, run_id AS runId, outcome,
      content_id AS contentId, content_version AS contentVersion, started_at AS startedAt, ended_at AS endedAt, accepted_at AS acceptedAt, play_date AS playDate, evidence
      FROM pilot_attempts WHERE child_id = ?`;
    const tail = " ORDER BY ended_at, id";
    const rows = activity ? sql(fields + " AND activity = ?" + tail).all(childId, activity) : sql(fields + tail).all(childId);
    const history = rows.map(row => ({ ...row, evidence: JSON.parse(row.evidence) }));
    if (!activity || activity === "puzzle") {
      const puzzles = history.filter(row => row.activity === "puzzle").sort((a, b) =>
        a.startedAt - b.startedAt || a.id.localeCompare(b.id));
      for (const advancement of puzzles.filter(row => row.evidence.credit?.nextPieces)) {
        const first = puzzles.find(row => row.evidence.pieces === advancement.evidence.credit.nextPieces);
        if (first) {
          first.evidence.advancementAttemptId = advancement.id;
          advancement.evidence.credit.firstAttemptAtLevel = first.id;
        }
      }
    }
    return history;
  }

  function progress(childId, deviceId) {
    if (!childId || consent(childId, "core") !== "confirmed") return {};
    const all = reads(childId);
    const preferences = sql(`SELECT activity, field, value, changed_at AS changedAt, device_id AS deviceId, sequence
      FROM pilot_preferences WHERE child_id = ?`).all(childId);
    const selected = Object.fromEntries(preferences.map(pref => [pref.activity, pref]));
    const unexpired = now() - 90 * DAY;
    return Object.fromEntries(Object.keys(ACTIVITY).map(activity => {
      const attempts = all.filter(row => row.activity === activity);
      const preference = selected[activity];
      const state = gameProgress(childId, activity, attempts, preference && JSON.parse(preference.value));
      if (preference?.field === "round" || (activity === "path" && preference?.field === "readiness")) {
        const { changedAt, deviceId: preferredDevice, sequence } = preference;
        state[preference.field + "Preference"] = { changedAt, deviceId: preferredDevice, sequence };
        if (preference.field === "round") state.preferredRound = JSON.parse(preference.value);
      }
      if (deviceId && ["paint", "puzzle"].includes(activity)) {
        // Recover completion credit when an accepted sync response was lost.
        state.acceptedAttemptIds = attempts.filter(row => row.deviceId === deviceId &&
          row.outcome === "completed" && row.acceptedAt >= unexpired).map(row => row.id);
      }
      if (deviceId && activity !== "crayon" && activity !== "path") {
        state.evidenceRevision = attempts.reduce((revision, row) => Math.max(revision, row.acceptanceOrder), 0);
      }
      return [activity, state];
    }));
  }

  function curriculum(householdId, childId) {
    if (!sql("SELECT 1 FROM children WHERE id = ? AND household_id = ?").get(childId, householdId)
      || consent(childId, "core") !== "confirmed") return null;
    const reports = sql("SELECT activity FROM pilot_reports WHERE household_id = ? AND child_id = ? AND kind = 'activity'")
      .all(householdId, childId);
    noteAccess(childId, now());
    return curriculumMap(childId, reads(childId), reports);
  }

  function preferenceValue(activity, field, value) {
    if (field === "round" && (/^(?:sound|picnic)-/.test(activity))) return integer(value, 1, activity === "picnic-serve" ? 4 : 6) ? value : null;
    if (activity !== "path" || field !== "readiness" || !value || typeof value !== "object") return null;
    const { streak, pending } = value;
    const eligible = (ids, minimum) => Array.isArray(ids) && integer(ids.length, minimum, 2)
      && ids.every(isUuid) && new Set(ids).size === ids.length;
    if (!eligible(streak, 0) || (pending !== false && !eligible(pending, 2))) return null;
    return { streak, pending };
  }

  function noteAccess(childId, at) {
    sql(`INSERT INTO pilot_inactivity (child_id, last_access) VALUES (?, ?) ON CONFLICT(child_id)
      DO UPDATE SET last_access = excluded.last_access, notice_at = NULL, notice_delivery_id = NULL
      WHERE excluded.last_access > last_access`).run(childId, at);
  }

  function pendingConsents() {
    return sql(`SELECT p.child_id AS childId, c.household_id AS householdId, p.scope, p.notice, p.submitted_at AS submittedAt
      FROM pilot_consents p JOIN children c ON c.id = p.child_id WHERE p.state = 'pending' AND p.method = 'signed-form' ORDER BY p.submitted_at`).all();
  }

  function pendingConsentForm(childId, scope) {
    const record = sql("SELECT form FROM pilot_consents WHERE child_id = ? AND scope = ? AND state = 'pending'").get(childId, scope);
    return record?.form ? Buffer.from(record.form) : null;
  }

  function sync(session, attempts, preferences, origin) {
    const accepted = [], rejected = [], acceptedPreferences = [], rejectedPreferences = [];
    const affected = new Map();
    transaction(() => {
      const knownEvent = sql("SELECT 1 FROM pilot_events WHERE id = ?");
      const saveEvent = sql("INSERT INTO pilot_events VALUES (?, ?, ?, ?, ?)");
      for (const raw of attempts) {
        if (!raw || !isUuid(raw.id)) continue;
        if (!isUuid(raw.childId) || !childAllowed(session, raw.childId)) { rejected.push(raw.id); continue; }
        const existing = sql("SELECT device_id, signature, accepted_at FROM pilot_attempts WHERE id = ?").get(raw.id);
        const current = validatedAttempt(raw, now());
        // A lost acknowledgement can outlive the detailed-event retention window.
        const attempt = current || (existing && validatedAttempt(raw, existing.accepted_at));
        if (!attempt) { rejected.push(raw.id); continue; }
        const { childId, activity, id, runId, outcome, contentId, contentVersion, startedAt, endedAt, evidence, events } = attempt;
        const signature = attemptSignature(attempt);
        const visit = activity === "crayon" && contentId === "visit";
        if (existing) {
          const samePlay = existing.signature === signature || (
            activity === "paint" && existing.signature === attemptSignature(attempt, true)
          );
          if (existing.device_id !== session.device_id) rejected.push(id);
          else if (samePlay) accepted.push(id);
          else if (visit && current && mergeVisit(session, attempt, signature)) accepted.push(id);
          else rejected.push(id);
          continue;
        }
        if (events.some(event => knownEvent.get(event.id))) { rejected.push(id); continue; }
        if (activity === "paint") {
          if (evidence.previousAttemptId && !sql(`SELECT 1 FROM pilot_attempts WHERE id = ? AND child_id = ?
            AND activity = 'paint' AND content_id = ? AND outcome = 'completed'`).get(evidence.previousAttemptId, childId, contentId)) {
            delete evidence.previousAttemptId;
          }
          if (outcome === "completed") evidence.credit = paintCredit(childId,
            reads(childId, "paint").sort((a, b) => a.acceptanceOrder - b.acceptanceOrder), attempt);
        }
        if (activity === "puzzle" && outcome === "completed" && evidence.pieces < 25) {
          evidence.credit = puzzleCredit(reads(childId, "puzzle"), attempt);
        }
        if (evidence.boardType === "readiness") evidence.readinessRuleVersion = 2;
        if (activity === "path" && evidence.checkAttempts) {
          evidence.checkAttempts = evidence.checkAttempts.filter(priorId => sql(`SELECT 1 FROM pilot_attempts
            WHERE id = ? AND child_id = ? AND activity = 'path' AND outcome = 'completed'`).get(priorId, childId));
        }
        const originalPlayTime = activity === "crayon" && contentId === "visit" ? startedAt : endedAt;
        if (evidence.foregroundRanges) {
          evidence.foregroundByDate = foregroundByDate(session.household_id, evidence.foregroundRanges);
          delete evidence.foregroundRanges;
        }
        const playDate = localDate(originalPlayTime, currentZone(session.household_id, originalPlayTime));
        sql("INSERT INTO pilot_attempts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .run(id, childId, session.device_id, activity, runId, outcome, contentId, contentVersion, startedAt, endedAt,
            playDate, now(), JSON.stringify(evidence), signature);
        if (endedAt > now() - 90 * DAY) {
          for (const [sequence, event] of events.entries()) saveEvent.run(event.id, id, endedAt, sequence, JSON.stringify(event));
        }
        noteAccess(childId, Math.min(now(), endedAt));
        accepted.push(id);
        affected.set(`${childId}/${activity}`, { childId, activity });
      }

      for (const pref of preferences) {
        if (!pref || !isUuid(pref.id)) continue;
        const { id, childId, activity, field, value, changedAt, sequence } = pref;
        if (!isUuid(childId) || typeof activity !== "string" || !Object.hasOwn(ACTIVITY, activity)
          || !integer(changedAt, now() - 90 * DAY, now() + 10 * 60_000)
          || !integer(sequence, 1, 1_000_000_000) || !childAllowed(session, childId)) {
          rejectedPreferences.push(id);
          continue;
        }
        const allowedValue = preferenceValue(activity, field, value);
        if (allowedValue === null) {
          rejectedPreferences.push(id);
          continue;
        }
        sql(`
          INSERT INTO pilot_preferences VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(child_id, activity, field) DO UPDATE SET value = excluded.value,
            changed_at = excluded.changed_at, device_id = excluded.device_id, sequence = excluded.sequence
          WHERE (excluded.changed_at, excluded.device_id, excluded.sequence) > (changed_at, device_id, sequence)
        `).run(childId, activity, field, JSON.stringify(allowedValue), changedAt, session.device_id, sequence);
        acceptedPreferences.push(id);
      }

      for (const { childId, activity } of affected.values()) {
        const all = reads(childId, activity);
        for (const { key, attempt, creditedRuns } of activityCompletions(all, activity)) {
          if (sql("SELECT 1 FROM pilot_reports WHERE child_id = ? AND kind = 'activity' AND activity = ? AND logical_key = ?")
            .get(childId, activity, key)) continue;
          const included = all.filter(row => row.outcome === "completed" && row.endedAt <= attempt.endedAt &&
            (creditedRuns ? creditedRuns.has(row.runId) : row.runId === attempt.runId));
          const from = included[0]?.playDate || attempt.playDate;
          publish(session.household_id, childId, "activity", activity, key, from, attempt.playDate, included, origin, all);
        }
      }
    });
    return { accepted, rejected, acceptedPreferences, rejectedPreferences, progress: progress(session.child_id, session.device_id) };
  }

  function mergeVisit(session, attempt, signature) {
    const { id, childId, startedAt, endedAt, outcome, evidence } = attempt;
    const prior = sql(`SELECT ended_at, outcome, evidence, play_date FROM pilot_attempts
      WHERE id = ? AND child_id = ? AND started_at = ? AND activity = 'crayon' AND content_id = 'visit'`)
      .get(id, childId, startedAt);
    if (!prior) return false;
    const previous = JSON.parse(prior.evidence);
    const daily = { ...(previous.foregroundByDate || { [prior.play_date]: previous.activeMs }) };
    const incoming = evidence.foregroundRanges
      ? foregroundByDate(session.household_id, evidence.foregroundRanges) : { [prior.play_date]: evidence.activeMs };
    for (const [day, duration] of Object.entries(incoming)) daily[day] = Math.max(daily[day] || 0, duration);
    const activeMs = Object.values(daily).reduce((total, ms) => total + ms, 0);
    const last = Math.max(prior.ended_at, endedAt);
    if (activeMs > last - startedAt) return false;
    const nextOutcome = prior.outcome === "open" ? outcome : prior.outcome;
    if (last === prior.ended_at && nextOutcome === prior.outcome && activeMs === previous.activeMs) return true;
    const merged = { receipt: false, visitId: id, foregroundByDate: daily, activeMs };
    sql("UPDATE pilot_attempts SET outcome = ?, ended_at = ?, accepted_at = ?, evidence = ?, signature = ? WHERE id = ?")
      .run(nextOutcome, last, now(), JSON.stringify(merged), signature, id);
    noteAccess(childId, Math.min(now(), last));
    return true;
  }

  function paintHistory(childId) {
    const completed = reads(childId, "paint").filter(row => row.outcome === "completed")
      .sort((a, b) => a.acceptanceOrder - b.acceptanceOrder);
    const prior = [];
    return new Map(completed.map(attempt => {
      const credit = attempt.evidence.credit || paintCredit(childId, prior, attempt);
      prior.push(attempt);
      return [attempt.id, credit];
    }));
  }

  function observationGroups(rows, history, historicalCredits, from, to) {
    const inPeriod = day => day >= from && day <= to;
    return Object.entries(ACTIVITY).flatMap(([activity, [title, nextStep]]) => {
      const matches = rows.filter(row => row.activity === activity);
      if (!matches.length) return [];
      const changes = new Map();
      if (activity.startsWith("picnic-") || activity.startsWith("sound-")) {
        boardRuns(history.filter(row => row.activity === activity), activity, changes);
      }
      const observations = matches.map(({ id, playDate, contentId, evidence, outcome }) => {
        let progression = changes.get(id);
        if (activity === "paint" && outcome === "completed") {
          const credit = evidence.credit || historicalCredits.get(id);
          if (credit) evidence = { ...evidence, credit };
          if (credit?.stageBefore === "one" && credit.stageAfter === "two") {
            progression = "After three one-type pictures, the next picture will mix two label types.";
          } else if (credit?.stageBefore === "two" && credit.stageAfter === "random") {
            progression = "After two two-type pictures, the next picture will mix all four label types.";
          } else if (credit?.stageBefore === "one" && credit.stageAfter === "random") {
            progression = "Three one-type pictures and two two-type pictures are now recorded. The next picture will mix all four label types.";
          }
        }
        if (activity === "puzzle" && evidence.credit?.nextPieces) {
          const { timed, tally, nextPieces, targetMs } = evidence.credit;
          const target = "a hint-free finish within " + (targetMs / 60_000) + " minutes";
          const tallyReason = "three hint-free finishes";
          const reason = timed && tally ? target + " and " + tallyReason : timed ? target : tallyReason;
          progression = "Earned the " + nextPieces + "-piece level with " + reason + "." +
            (evidence.credit.firstAttemptAtLevel ? " A picture at this level has been started." : " It is ready for the next picture.");
        }
        const summary = boardSummary(activity, evidence);
        return { id, playDate, contentId, evidence, outcome,
          ...(summary ? { summary } : {}), ...(progression ? { progression } : {}) };
      });
      const crayon = activity === "crayon";
      const visits = crayon ? matches.filter(row => row.contentId === "visit" && inPeriod(row.playDate)).length : matches.length;
      const activeMs = crayon ? matches.reduce((total, row) => {
        const { foregroundByDate: daily, activeMs: elapsed } = row.evidence;
        if (daily) return total + Object.entries(daily).reduce((sum, [day, ms]) => sum + (inPeriod(day) ? ms : 0), 0);
        return total + (row.contentId === "visit" && inPeriod(row.playDate) ? elapsed : 0);
      }, 0) : 0;
      return [{
        activity, title, skill: skill[activity], nextStep: nextPractice(activity, matches.at(-1).evidence, nextStep),
        trend: comparableTrend(matches), visits, completed: matches.filter(row => row.outcome === "completed").length, observations,
        ...(crayon ? { activeMs } : {})
      }];
    });
  }

  function reportContent(householdId, childId, from, to, rows, history = rows) {
    const child = sql("SELECT nickname FROM children WHERE household_id = ? AND id = ?").get(householdId, childId);
    const inPeriod = day => day >= from && day <= to;
    const selected = rows.filter(row => inPeriod(row.playDate) || (row.activity === "crayon" &&
      Object.keys(row.evidence.foregroundByDate || {}).some(inPeriod)));
    const historicalCredits = selected.some(row => row.activity === "paint" && row.outcome === "completed" && !row.evidence.credit)
      ? paintHistory(childId) : new Map();
    return {
      childId, childName: child?.nickname || "Child", from, to, timeZone: currentZone(householdId),
      updatedAt: selected.length ? selected.reduce((latest, row) => Math.max(latest, row.acceptedAt), 0) : null,
      interpretation: "unavailable", activities: observationGroups(selected, history, historicalCredits, from, to)
    };
  }

  function live(householdId, childId, from, to) {
    if (consent(childId, "core") !== "confirmed") return null;
    const today = localDate(now(), currentZone(householdId));
    from ||= datePlus(today, -6);
    to ||= today;
    if (!validDate(from) || !validDate(to) || from > to) return null;
    noteAccess(childId, now());
    return reportContent(householdId, childId, from, to, reads(childId));
  }

  function addDelivery(householdId, email, reportId, subject, message, id = randomUUID(), due = now()) {
    sql(`INSERT INTO pilot_deliveries (id, household_id, report_id, recipient, subject, message, state, next_try)
      VALUES (?, ?, ?, ?, ?, ?, 'queued', ?) ON CONFLICT(id) DO NOTHING`)
      .run(id, householdId, reportId, email, subject, message, due);
  }

  function publish(householdId, childId, kind, activity, key, from, to, rows, origin, history = rows) {
    const id = randomUUID();
    const snapshot = reportContent(householdId, childId, from, to, rows, history);
    if (kind === "activity" && activity === "crayon" && snapshot.activities[0]) {
      snapshot.activities[0].finishedPage = true;
      snapshot.activities[0].nextStep = "Look at a shell or a leaf together and see which details catch your eye.";
    }
    const result = sql("INSERT OR IGNORE INTO pilot_reports VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, householdId, childId, kind, activity, key, from, to, now(), JSON.stringify(snapshot));
    if (!result.changes) return null;
    const caregiver = sql(`SELECT h.email FROM households h JOIN pilot_accounts a ON a.household_id = h.id
      WHERE h.id = ? AND a.verified_at IS NOT NULL`).get(householdId);
    // A snapshot cannot tell which later report IDs or logical reports were already emailed.
    // Publish in the portal and hold new notifications until a recovery publication policy is implemented.
    if (caregiver && checkpoint()?.restored_at == null) addDelivery(householdId, caregiver.email, id, "A snapdly report is ready",
      `A saved report is ready in your caregiver account. Sign in to view it at ${origin}/reports/${id}`);
    return id;
  }

  function reportInfo(row) {
    const snapshot = JSON.parse(row.snapshot);
    return {
      id: row.id, childId: row.child_id, childName: snapshot.childName, kind: row.kind, activity: row.activity,
      from: row.date_from, to: row.date_to, generatedAt: row.generated_at, deliveryState: row.delivery_state
    };
  }

  function reports(householdId, childId) {
    const matching = sql(`SELECT r.*, d.state AS delivery_state FROM pilot_reports r LEFT JOIN pilot_deliveries d ON d.report_id = r.id
      WHERE r.household_id = ? AND (? IS NULL OR child_id = ?) ORDER BY generated_at DESC, r.id`).all(householdId, childId || null, childId || null);
    return matching.map(reportInfo);
  }

  function savedReport(householdId, id, viewed = false) {
    const row = sql(`SELECT r.*, d.state AS delivery_state FROM pilot_reports r LEFT JOIN pilot_deliveries d ON d.report_id = r.id
      WHERE r.id = ? AND r.household_id = ?`).get(id, householdId);
    if (viewed && row && consent(row.child_id, "core") === "confirmed") noteAccess(row.child_id, now());
    return row ? { ...reportInfo(row), snapshot: JSON.parse(row.snapshot) } : null;
  }

  function closeWeeks(origin) {
    return transaction(() => {
      const children = sql(`
        SELECT c.id, c.household_id, p.confirmed_at FROM children c JOIN pilot_consents p ON p.child_id = c.id
        WHERE p.scope = 'core' AND p.state = 'confirmed'
      `).all();
      let created = 0;
      for (const { id, household_id: householdId, confirmed_at: confirmedAt } of children) {
        const zone = currentZone(householdId);
        const openWeek = weekStart(localDate(now(), zone));
        const started = weekStart(localDate(confirmedAt, currentZone(householdId, confirmedAt)));
        const last = sql("SELECT MAX(logical_key) AS last FROM pilot_reports WHERE child_id = ? AND kind = 'weekly'").get(id).last;
        let week = last ? datePlus(last, 7) : started;
        while (week < openWeek) {
          const end = datePlus(week, 6);
          const rows = reads(id).filter(row => localDate(row.acceptedAt, zone) <= end);
          if (publish(householdId, id, "weekly", "", week, week, end, rows, origin)) created++;
          week = datePlus(week, 7);
        }
      }
      return created;
    });
  }

  function disposeAccountMail() {
    sql(`DELETE FROM pilot_deliveries WHERE state != 'sent' AND (
      lookup_until <= ? OR (account_token_hash IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pilot_account_tokens t WHERE t.hash = account_token_hash AND t.expires_at > ?)))`).run(now(), now());
  }

  function claimDelivery() {
    return transaction(() => {
      disposeAccountMail();
      const row = sql(`
        SELECT d.* FROM pilot_deliveries d LEFT JOIN pilot_reports r ON d.report_id = r.id
          LEFT JOIN pilot_consents c ON c.delivery_id = d.id
        WHERE d.state != 'sent' AND d.next_try <= ?
          AND (c.delivery_id IS NULL OR (? AND c.state = 'pending' AND c.submitted_at > ?))
          AND (r.id IS NULL OR EXISTS (SELECT 1 FROM pilot_consents WHERE child_id = r.child_id AND scope = 'core' AND state = 'confirmed')
            OR NOT EXISTS (SELECT 1 FROM children WHERE id = r.child_id))
        ORDER BY d.next_try, d.rowid LIMIT 1
      `).get(now(), emailPlusDelayMs ? 1 : 0, now() - 30 * DAY);
      if (!row) return null;
      sql("UPDATE pilot_deliveries SET state = 'sending', next_try = ?, attempts = attempts + 1 WHERE id = ?")
        .run(now() + 60_000, row.id);
      return row;
    });
  }

  function deliveryIds(id) {
    return [id, ...sql("SELECT previous_id FROM pilot_delivery_aliases WHERE delivery_id = ?").all(id).map(row => row.previous_id)];
  }

  function deliveryForSend(id) {
    const delivery = sql(`SELECT d.* FROM pilot_deliveries d WHERE id = ? AND state = 'sending'
      AND NOT EXISTS (SELECT 1 FROM pilot_consents c WHERE c.delivery_id = d.id AND (c.state != 'pending' OR c.submitted_at <= ?))
      AND lookup_until IS NULL AND (account_token_hash IS NULL OR EXISTS (
        SELECT 1 FROM pilot_account_tokens t WHERE t.hash = d.account_token_hash AND t.expires_at > ?))`).get(id, now() - 30 * DAY, now());
    if (!delivery) return null;
    const { recipient, subject, sealed_message: sealed, account_token_hash: hash } = delivery;
    const message = sealed ? unseal(sealed, encryptionKey, id, hash) : delivery.message;
    return { id, recipient, subject, message };
  }

  function finishDelivery(id, successful) {
    transaction(() => {
      if (successful) {
        if (!emailPlusDelayMs && sql("SELECT 1 FROM pilot_consents WHERE delivery_id = ? AND state = 'pending'").get(id)) return;
        sql("UPDATE pilot_inactivity SET notice_at = ? WHERE notice_delivery_id = ? AND notice_at IS NULL").run(now(), id);
        const grant = sql(`UPDATE pilot_consents SET state = 'confirmed', dispatched_at = ?, confirmed_at = ?
          WHERE delivery_id = ? AND method = 'email-plus' AND state = 'pending' AND submitted_at > ?
          RETURNING child_id, scope`).get(now(), now(), id, now() - 30 * DAY);
        if (grant?.scope === "core") noteAccess(grant.child_id, now());
        sql("DELETE FROM pilot_deliveries WHERE id = ? AND household_id IS NULL").run(id);
        sql(`UPDATE pilot_deliveries SET state = 'sent', message = '', sealed_message = NULL,
          account_token_hash = NULL, lookup_until = NULL WHERE id = ?`).run(id);
        sql("DELETE FROM pilot_delivery_aliases WHERE delivery_id = ?").run(id);
      } else {
        sql("UPDATE pilot_deliveries SET state = 'failed', next_try = ? WHERE id = ? AND state = 'sending'").run(now() + 60_000, id);
      }
    });
  }

  function discardLegacyDelivery(id) {
    sql("DELETE FROM pilot_deliveries WHERE id = ? AND lookup_until IS NOT NULL").run(id);
  }

  function unreconciledDeliveries() {
    return sql("SELECT id FROM pilot_deliveries WHERE state != 'sent'").all();
  }

  function createPrivacy(session, child, action, id = randomUUID()) {
    const state = "received";
    const requestedAt = now();
    const expectedBy = requestedAt + 7 * DAY;
    return transaction(() => {
      const previous = sql("SELECT * FROM pilot_privacy WHERE id = ?").get(id);
      if (previous) {
        if (previous.household_id !== session.household_id || previous.child_id !== child || previous.action !== action) return null;
        return { id, state: previous.state, requestedAt: previous.requested_at, expectedBy: previous.expected_by };
      }
      sql("INSERT INTO pilot_privacy VALUES (?, ?, ?, ?, ?, ?, ?, NULL)")
        .run(id, session.household_id, child || null, action, state, requestedAt, expectedBy);
      addDelivery(session.household_id, session.email, null, "snapdly privacy request received",
        `We received your request. Reference ${id}. We will follow up after verification. Target date ${localDate(expectedBy, currentZone(session.household_id))}.`);
      return { id, state, requestedAt, expectedBy };
    });
  }

  function privacyRequests(householdId) {
    return sql(`SELECT id, child_id AS childId, action, state, requested_at AS requestedAt,
      expected_by AS expectedBy, closed_at AS closedAt FROM pilot_privacy WHERE household_id = ? ORDER BY requested_at DESC`).all(householdId);
  }

  function pendingPrivacy() {
    return sql(`SELECT id, household_id AS householdId, child_id AS childId, action,
      requested_at AS requestedAt, expected_by AS expectedBy FROM pilot_privacy WHERE state = 'received' ORDER BY requested_at`).all();
  }

  function privacyExport(id) {
    const request = sql("SELECT * FROM pilot_privacy WHERE id = ? AND state = 'received' AND action = 'review'").get(id);
    if (!request) return null;
    const { household_id: household, child_id: child } = request;
    const profiles = sql("SELECT id, nickname, icon FROM children WHERE household_id = ? AND (? IS NULL OR id = ?)")
      .all(household, child, child);
    return {
      requestId: id,
      account: account(household),
      profiles: profiles.map(profile => {
        const avatar = sql("SELECT version, image FROM avatars WHERE child_id = ?").get(profile.id);
        const preferences = sql(`SELECT activity, field, value, changed_at AS changedAt FROM pilot_preferences
          WHERE child_id = ? ORDER BY activity, field`).all(profile.id);
        const events = sql(`SELECT e.attempt_id AS attemptId, e.recorded_at AS recordedAt, e.event FROM pilot_events e
          JOIN pilot_attempts a ON e.attempt_id = a.id WHERE a.child_id = ? ORDER BY a.ended_at, a.id, e.sequence`).all(profile.id);
        return {
          ...describeChild(profile),
          consents: sql(`SELECT scope, method, state, notice, authorized_uses AS authorizedUses, submitted_at AS submittedAt,
            confirmed_at AS confirmedAt, dispatched_at AS dispatchedAt, bounced_at AS bouncedAt FROM pilot_consents WHERE child_id = ?`).all(profile.id),
          attempts: reads(profile.id),
          events: events.map(row => ({ ...row, event: JSON.parse(row.event) })),
          preferences: preferences.map(row => ({ ...row, value: JSON.parse(row.value) })),
          difficulty: sql("SELECT game, level FROM difficulty WHERE child_id = ?").all(profile.id),
          approvedAvatar: avatar?.version || null,
          approvedAvatarPng: avatar ? Buffer.from(avatar.image).toString("base64") : null
        };
      }),
      savedReports: reports(household, child).map(report => savedReport(household, report.id))
    };
  }

  function privacyScope(id) {
    const request = sql("SELECT child_id, action FROM pilot_privacy WHERE id = ? AND state = 'received'").get(id);
    return request && `${request.child_id ? "child" : "household"}:${request.action}`;
  }

  async function fulfillPrivacy(id) {
    await reconcile();
    const request = sql("SELECT * FROM pilot_privacy WHERE id = ? AND state = 'received'").get(id);
    if (!request) return false;
    const { household_id: household, child_id: child, action } = request;
    const email = sql("SELECT email FROM households WHERE id = ?").get(household)?.email;
    const notify = () => {
      if (email) addDelivery(child || action === "review" ? household : null, email, null, "snapdly privacy request complete",
        `We completed the verified request ${id}. Encrypted backups are scheduled to expire within 30 days.`, id);
    };
    if (action === "review") {
      transaction(() => {
        sql("UPDATE pilot_privacy SET state = 'closed', closed_at = ? WHERE id = ?").run(now(), id);
        notify();
      });
    } else {
      const record = { id, household_id: household, child_id: child, action, verified_at: now() };
      const snapshot = await ledger.append(record);
      if (!snapshot.records.some(row => row.id === id)) throw new Error("Removal authority did not persist the request.");
      replay(snapshot);
      if (!child || sql("SELECT 1 FROM households WHERE id = ?").get(household)) notify();
    }
    return true;
  }

  function expire(origin) {
    const time = now();
    transaction(() => {
      sql("DELETE FROM pilot_events WHERE recorded_at <= ?").run(time - 90 * DAY);
      sql("DELETE FROM pilot_account_tokens WHERE expires_at <= ?").run(time);
      disposeAccountMail();
      sql("DELETE FROM pilot_consents WHERE state IN ('pending', 'needs-correction') AND submitted_at <= ?").run(time - 30 * DAY);
      const inactive = sql(`
        SELECT i.*, c.household_id, h.email FROM pilot_inactivity i JOIN children c ON c.id = i.child_id
        JOIN households h ON h.id = c.household_id WHERE i.last_access <= ?
      `).all(time - 335 * DAY);
      for (const child of inactive) {
        const anniversary = new Date(child.last_access);
        const month = anniversary.getUTCMonth();
        anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
        if (anniversary.getUTCMonth() !== month) anniversary.setUTCDate(0);
        if (time < anniversary.getTime() - 30 * DAY) continue;
        if (!child.notice_delivery_id) {
          const id = randomUUID();
          addDelivery(child.household_id, child.email, null, "A snapdly profile is scheduled to expire",
            `A profile has been inactive. Sign in to review it at ${origin}/. Saved reports remain available.`, id);
          sql("UPDATE pilot_inactivity SET notice_delivery_id = ? WHERE child_id = ?").run(id, child.child_id);
        } else if (child.notice_at !== null && child.notice_at <= time - 30 * DAY && anniversary.getTime() <= time) {
          sql("DELETE FROM children WHERE id = ?").run(child.child_id);
        }
      }
    });
  }

  return {
    allowSoundFixtures: synthetic === true,
    account, registerHousehold, bindInvite, inviteMatches, setZone, issueAccountLink, consumeAccountLink,
    device, touch, selectChild, devices, revokeDevice,
    consent, describeChild, submitConsent, submitEmailConsent, restrictBouncedConsent, approveConsent, pendingConsents, pendingConsentForm,
    progress, sync, live, reports, savedReport, closeWeeks, curriculum,
    claimDelivery, deliveryIds, deliveryForSend, finishDelivery, discardLegacyDelivery, unreconciledDeliveries,
    createPrivacy, privacyRequests, pendingPrivacy, privacyExport, privacyScope, fulfillPrivacy, reconcile, prepareRestore, recoveryRequired, expire,
    onRemovals: observer => { removalObserver = observer; },
    close: () => ledger.close()
  };
}

module.exports = { openPilot, validZone, validDate, localDate, datePlus, weekStart };
