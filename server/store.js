"use strict";

const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { mkdirSync } = require("node:fs");
const { dirname } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { migrateSessionScope } = require("./pilot-migration");

const DAY = 24 * 60 * 60 * 1000;
const INVITE_LIFETIME = 7 * DAY;
const SESSION_LIFETIME = 30 * DAY;
const CHILD_ICONS = ["crab", "shell", "castle", "bucket", "sun", "hut"];
const hashToken = token => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const validToken = token => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);

function openStore(filename, now = Date.now, pilotOptions = null) {
  if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA secure_delete = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS invites (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      redeemed_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS households (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS invite_emails (
      token_hash TEXT PRIMARY KEY REFERENCES invites(token_hash) ON DELETE CASCADE,
      email_hash TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS caregiver_identities (
      provider TEXT NOT NULL,
      subject TEXT NOT NULL,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      PRIMARY KEY (provider, subject)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS caregiver_identities_household ON caregiver_identities(household_id);
    CREATE TABLE IF NOT EXISTS caregiver_pins (
      household_id TEXT PRIMARY KEY REFERENCES households(id) ON DELETE CASCADE,
      hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      retry_after INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS children (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      nickname TEXT NOT NULL,
      icon TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS children_household ON children(household_id);
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      child_id TEXT REFERENCES children(id) ON DELETE SET NULL,
      parent_until INTEGER NOT NULL,
      pin_setup_until INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS difficulty (
      child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
      game TEXT NOT NULL CHECK(game IN ('tidy', 'puzzle', 'path')),
      level TEXT NOT NULL CHECK(level IN ('easy', 'medium', 'hard')),
      PRIMARY KEY (child_id, game)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS avatars (
      child_id TEXT PRIMARY KEY REFERENCES children(id) ON DELETE CASCADE,
      version TEXT NOT NULL,
      image BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS deletion_requests (
      id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
      target TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('sending', 'sent', 'failed')),
      updated_at INTEGER NOT NULL,
      UNIQUE(household_id, target)
    ) STRICT;
  `);

  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  let pilot;
  try {
    pilot = transaction(() => {
      if (!pilotOptions && db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'pilot_accounts'").get()) {
        throw new Error("This is a pilot database. Enable SNAPDLY_PILOT and configure its removal authority before opening it.");
      }
      if (!db.prepare("PRAGMA table_info(sessions)").all().some(column => column.name === "pin_setup_until")) {
        db.exec("ALTER TABLE sessions ADD COLUMN pin_setup_until INTEGER NOT NULL DEFAULT 0");
      }
      if (db.prepare("PRAGMA table_info(households)").all().some(column => column.name === "password_hash")) {
        // Keep the households and all their foreign keys intact on existing installations.
        db.exec("UPDATE sessions SET parent_until = 0; UPDATE households SET password_hash = ''; ALTER TABLE households DROP COLUMN password_hash");
      }
      migrateSessionScope(db);
      return pilotOptions && require("./pilot-store").openPilot({
        ...pilotOptions, db, transaction, now,
        ledgerPath: pilotOptions.ledgerPath || (filename === ":memory:" ? filename : `${filename}.removals`)
      });
    });
  } catch (error) {
    db.close();
    throw error;
  }

  function issueInvite(email) {
    const token = newToken();
    transaction(() => {
      db.prepare("INSERT INTO invites VALUES (?, ?, NULL)").run(hashToken(token), now() + INVITE_LIFETIME);
      if (pilot) pilot.bindInvite(hashToken(token), email);
      else if (email) db.prepare("INSERT INTO invite_emails VALUES (?, ?)").run(hashToken(token), hashToken(email));
    });
    return token;
  }

  function householdByEmail(email) {
    return db.prepare("SELECT id, email FROM households WHERE email = ?").get(email);
  }

  function identityHousehold(provider, subject) {
    return db.prepare("SELECT household_id FROM caregiver_identities WHERE provider = ? AND subject = ?")
      .get(provider, subject)?.household_id;
  }

  function federatedHousehold({ provider, subject, email }, { invite, timeZone, origin }) {
    return transaction(() => {
      const linked = identityHousehold(provider, subject);
      if (linked) return { id: linked };
      if (!email) return { error: "email" };
      const household = householdByEmail(email);
      const inviteHash = validToken(invite) ? hashToken(invite) : null;
      const inviteRecord = inviteHash && db.prepare(`SELECT invite_emails.email_hash FROM invites
        LEFT JOIN invite_emails USING (token_hash) WHERE token_hash = ? AND redeemed_at IS NULL AND expires_at > ?`)
        .get(inviteHash, now());
      const bound = inviteRecord && (inviteRecord.email_hash === hashToken(email) || (!inviteRecord.email_hash && pilot?.inviteMatches(inviteHash, email)));
      if (!bound) return { error: "invite" };
      const id = household?.id || randomUUID();
      if (!household) db.prepare("INSERT INTO households (id, email) VALUES (?, ?)").run(id, email);
      db.prepare("UPDATE invites SET redeemed_at = ? WHERE token_hash = ?").run(now(), inviteHash);
      db.prepare("INSERT INTO caregiver_identities VALUES (?, ?, ?)").run(provider, subject, id);
      pilot?.registerHouseholdInTransaction(id, timeZone);
      pilot?.verifyCaregiverInTransaction(id, email, origin);
      return { id };
    });
  }

  function caregiverPin(id) {
    return db.prepare("SELECT hash FROM caregiver_pins WHERE household_id = ?").get(id)?.hash;
  }

  function setCaregiverPin(session, hash, parentUntil) {
    return transaction(() => {
      const existing = db.prepare("SELECT pin_setup_until FROM sessions WHERE token_hash = ? AND expires_at > ?")
        .get(session.token_hash, now());
      if (!(existing?.pin_setup_until > now()) || caregiverPin(session.household_id)) return null;
      db.prepare("INSERT INTO caregiver_pins (household_id, hash) VALUES (?, ?)").run(session.household_id, hash);
      return rotateSession(session, null, parentUntil);
    });
  }

  function takePinAttempt(id) {
    const time = now();
    return db.prepare(`UPDATE caregiver_pins SET
      attempts = CASE WHEN retry_after <= ? THEN 1 ELSE attempts + 1 END,
      retry_after = CASE WHEN retry_after <= ? THEN ? ELSE retry_after END
      WHERE household_id = ? AND (retry_after <= ? OR attempts < 8)
    `).run(time, time, time + 15 * 60 * 1000, id, time).changes > 0;
  }

  function clearPinAttempts(id) {
    db.prepare("UPDATE caregiver_pins SET attempts = 0, retry_after = 0 WHERE household_id = ?").run(id);
  }

  function startSession(householdId, parentUntil, oldToken, metadata = null, pinSetupUntil = 0) {
    const token = newToken();
    return transaction(() => {
      endSession(oldToken);
      db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now());
      db.prepare("INSERT INTO sessions (token_hash, household_id, child_id, parent_until, pin_setup_until, expires_at) VALUES (?, ?, NULL, ?, ?, ?)").run(
        hashToken(token), householdId, parentUntil, pinSetupUntil, now() + SESSION_LIFETIME
      );
      if (pilot && metadata) {
        const id = pilot.device(householdId, metadata.kind, metadata.platform);
        db.prepare("UPDATE sessions SET device_id = ? WHERE token_hash = ?").run(id, hashToken(token));
      }
      return token;
    });
  }

  function sessionFor(token) {
    if (!validToken(token)) return null;
    const deviceQuery = pilot ? ", (SELECT kind FROM pilot_devices WHERE id = sessions.device_id) AS device_kind" : "";
    const session = db.prepare(`
      SELECT sessions.*, households.email ${deviceQuery}
      FROM sessions JOIN households ON households.id = sessions.household_id
      WHERE token_hash = ? AND expires_at > ?
    `).get(hashToken(token), now());
    if (pilot && session?.device_id) pilot.touch(session.device_id);
    return pilot && !session?.device_id ? null : session;
  }

  function switchSession(session, childId, parentUntil) {
    return transaction(() => rotateSession(session, childId, parentUntil));
  }

  function rotateSession(session, childId, parentUntil) {
    const token = newToken();
    const result = db.prepare(`
      UPDATE sessions SET token_hash = ?, child_id = ?, parent_until = ?, pin_setup_until = 0, expires_at = ?
      WHERE token_hash = ? AND expires_at > ?
    `).run(hashToken(token), childId, parentUntil, now() + SESSION_LIFETIME, session.token_hash, now());
    if (!result.changes) return null;
    if (pilot && childId) pilot.selectChild(session.device_id, childId);
    return token;
  }

  function endSession(token) {
    if (!validToken(token)) return;
    if (pilot) {
      db.prepare("DELETE FROM pilot_devices WHERE id = (SELECT device_id FROM sessions WHERE token_hash = ?)").run(hashToken(token));
    }
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  function children(householdId) {
    return db.prepare(`
      SELECT children.id, nickname, icon, avatars.version AS avatar_version
      FROM children LEFT JOIN avatars ON avatars.child_id = children.id
      WHERE household_id = ? ORDER BY children.rowid
    `).all(householdId);
  }

  function child(householdId, childId) {
    return db.prepare("SELECT id, nickname, icon FROM children WHERE household_id = ? AND id = ?").get(householdId, childId);
  }

  function childExists(childId) {
    return Boolean(db.prepare("SELECT 1 FROM children WHERE id = ?").get(childId));
  }

  function addChild(householdId, nickname, icon) {
    const id = randomUUID();
    if (pilot) return pilot.enrollChild(householdId, id, icon);
    db.prepare("INSERT INTO children VALUES (?, ?, ?, ?)").run(id, householdId, nickname, icon);
    return { id, nickname, icon };
  }

  function renameChild(householdId, childId, nickname) {
    const consentCheck = pilot ? ` AND EXISTS (SELECT 1 FROM pilot_consents WHERE child_id = children.id
      AND scope = 'core' AND state = 'confirmed')` : "";
    return db.prepare("UPDATE children SET nickname = ? WHERE household_id = ? AND id = ?" + consentCheck)
      .run(nickname, householdId, childId).changes > 0;
  }

  function preferences(childId) {
    return Object.fromEntries(db.prepare("SELECT game, level FROM difficulty WHERE child_id = ?").all(childId).map(
      ({ game, level }) => [game, level]
    ));
  }

  function saveDifficulty(childId, game, level) {
    db.prepare(`
      INSERT INTO difficulty VALUES (?, ?, ?)
      ON CONFLICT(child_id, game) DO UPDATE SET level = excluded.level
    `).run(childId, game, level);
  }

  function avatarVersion(childId) {
    return db.prepare("SELECT version FROM avatars WHERE child_id = ?").get(childId)?.version || null;
  }

  function avatarImage(childId, version) {
    return db.prepare("SELECT image FROM avatars WHERE child_id = ? AND version = ?").get(childId, version)?.image || null;
  }

  function saveAvatar(childId, version, image) {
    db.prepare(`
      INSERT INTO avatars VALUES (?, ?, ?)
      ON CONFLICT(child_id) DO UPDATE SET version = excluded.version, image = excluded.image
    `).run(childId, version, image);
  }

  function deleteAvatar(childId) {
    db.prepare("DELETE FROM avatars WHERE child_id = ?").run(childId);
  }

  function beginDeletionRequest(householdId, target) {
    return transaction(() => {
      const existing = db.prepare("SELECT * FROM deletion_requests WHERE household_id = ? AND target = ?").get(householdId, target);
      if (existing?.state === "sent") return { id: existing.id, state: "sent" };
      if (existing?.state === "sending" && existing.updated_at > now() - 5 * 60 * 1000) {
        return { id: existing.id, state: "pending" };
      }
      const id = existing?.id || randomUUID();
      db.prepare(`
        INSERT INTO deletion_requests VALUES (?, ?, ?, 'sending', ?)
        ON CONFLICT(household_id, target) DO UPDATE SET state = 'sending', updated_at = excluded.updated_at
      `).run(id, householdId, target, now());
      return { id, state: "sending" };
    });
  }

  function finishDeletionRequest(id, state) {
    db.prepare("UPDATE deletion_requests SET state = ?, updated_at = ? WHERE id = ?").run(state, now(), id);
  }

  return {
    close: () => { pilot?.close(); db.close(); },
    checkpoint() {
      if (db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get().busy) throw new Error("Stop app writers before checkpointing the migration.");
    },
    activeDevice(householdId, deviceId, childId) {
      const row = db.prepare("SELECT child_id FROM sessions WHERE household_id = ? AND device_id = ? AND expires_at > ?").get(householdId, deviceId, now());
      return Boolean(row && (childId === undefined || row.child_id === childId));
    },
    pilot, issueInvite, federatedHousehold, identityHousehold, householdByEmail, caregiverPin, setCaregiverPin, takePinAttempt, clearPinAttempts,
    startSession, sessionFor, switchSession, endSession, children, child, childExists, addChild,
    renameChild, preferences, saveDifficulty, avatarVersion, avatarImage, saveAvatar, deleteAvatar,
    beginDeletionRequest, finishDeletionRequest
  };
}

module.exports = { openStore, CHILD_ICONS, SESSION_LIFETIME };
