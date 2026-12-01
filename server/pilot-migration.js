"use strict";

const { DAY } = require("./pilot-evidence");
const { randomUUID } = require("node:crypto");

function ownershipTriggers(db, table, columns, invalid, message, name = table) {
  for (const [suffix, event] of [["insert", "INSERT"], ["update", `UPDATE OF ${columns}`]]) {
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS ${name}_scope_${suffix} BEFORE ${event} ON ${table}
      WHEN ${invalid} BEGIN SELECT RAISE(ABORT, '${message}'); END;
    `);
  }
}

function migrateSessionScope(db) {
  const childMismatch = alias => `${alias}.child_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM children c WHERE c.id = ${alias}.child_id AND c.household_id = ${alias}.household_id)`;
  const missing = db.prepare(`SELECT count(*) AS count FROM sessions WHERE ${childMismatch("sessions")}`).get().count;
  if (missing) throw new Error(`Pilot migration blocked: sessions has ${missing} child/household mismatch(es). Review existing rows offline.`);
  ownershipTriggers(db, "sessions", "child_id, household_id", childMismatch("NEW"),
    "Session child must belong to the same household");
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS children_household_immutable BEFORE UPDATE OF household_id ON children
    WHEN NEW.household_id != OLD.household_id
    BEGIN SELECT RAISE(ABORT, 'Child household cannot change'); END;
  `);
}

function migratePilot(db, now) {
  const sql = statement => db.prepare(statement);
  const info = table => sql(`PRAGMA table_info(${table})`).all();
  if (!info("pilot_consents").some(column => column.name === "submission_id")) {
    db.exec(`ALTER TABLE pilot_consents ADD COLUMN submission_id TEXT;
      CREATE TABLE pilot_pending_profiles (
        child_id TEXT PRIMARY KEY REFERENCES children(id) ON DELETE CASCADE,
        last_setup INTEGER NOT NULL
      ) STRICT;`);
    const update = sql("UPDATE pilot_consents SET submission_id = ? WHERE rowid = ?");
    for (const row of sql("SELECT rowid FROM pilot_consents WHERE state = 'pending'").all()) {
      update.run(randomUUID(), row.rowid);
    }
    sql(`INSERT INTO pilot_pending_profiles SELECT c.id, ? FROM children c WHERE NOT EXISTS
      (SELECT 1 FROM pilot_consents p WHERE p.child_id = c.id AND p.scope = 'core' AND p.state = 'confirmed')`).run(now);
    // Older releases sent bearer tokens in query strings. Previously delivered links
    // cannot be recalled or distinguished after mail acceptance, so expire them once.
    db.exec("DELETE FROM pilot_account_tokens");
    db.exec("UPDATE children SET nickname = '' WHERE id IN (SELECT child_id FROM pilot_pending_profiles)");
  }
  if (!info("sessions").some(column => column.name === "device_id")) {
    db.exec("ALTER TABLE sessions ADD COLUMN device_id TEXT REFERENCES pilot_devices(id) ON DELETE CASCADE");
  }
  const device = alias => `${alias}.device_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pilot_devices d WHERE d.id = ${alias}.device_id AND d.household_id = ${alias}.household_id)`;
  const mapping = alias => `NOT EXISTS (
    SELECT 1 FROM pilot_devices d JOIN children c ON c.household_id = d.household_id
    WHERE d.id = ${alias}.device_id AND c.id = ${alias}.child_id)`;
  for (const [table, columns, predicate, label] of [
    ["sessions", "device_id, household_id", device, "device/household"],
    ["pilot_device_children", "device_id, child_id", mapping, "device/child household"]
  ]) {
    const count = sql(`SELECT count(*) AS count FROM ${table} WHERE ${predicate(table)}`).get().count;
    if (count) throw new Error(`Pilot migration blocked: ${table} has ${count} ${label} mismatch(es). Review existing rows offline.`);
    ownershipTriggers(db, table, columns, predicate("NEW"),
      "Device and associated records must belong to the same household", table === "sessions" ? "sessions_device" : table);
  }
  const broken = sql("PRAGMA foreign_key_check").get();
  if (broken) throw new Error(`Pilot migration blocked: ${broken.table} has an invalid foreign key. Review existing rows offline.`);
  db.exec(`
    CREATE TRIGGER IF NOT EXISTS pilot_devices_household_immutable BEFORE UPDATE OF household_id ON pilot_devices
    WHEN NEW.household_id != OLD.household_id
    BEGIN SELECT RAISE(ABORT, 'Device household cannot change'); END;
    CREATE TABLE IF NOT EXISTS pilot_delivery_aliases (
      delivery_id TEXT NOT NULL REFERENCES pilot_deliveries(id) ON DELETE CASCADE,
      previous_id TEXT NOT NULL PRIMARY KEY
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_recovery (
      singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
      ledger_id TEXT NOT NULL,
      removal_sequence INTEGER NOT NULL,
      removal_head TEXT NOT NULL,
      restored_at INTEGER
    ) STRICT;
    CREATE TABLE IF NOT EXISTS pilot_recovery_accounts (
      household_id TEXT PRIMARY KEY REFERENCES households(id) ON DELETE CASCADE
    ) STRICT;
  `);
  if (!info("pilot_deliveries").some(column => column.name === "sealed_message")) {
    db.exec(`
      ALTER TABLE pilot_deliveries ADD COLUMN sealed_message BLOB;
      ALTER TABLE pilot_deliveries ADD COLUMN account_token_hash TEXT;
      ALTER TABLE pilot_deliveries ADD COLUMN lookup_until INTEGER;
    `);
    sql(`UPDATE pilot_deliveries SET message = '', lookup_until = CASE WHEN state != 'sent' THEN ? END
      WHERE report_id IS NULL AND lower(subject) IN ('verify your snapdly email address', 'reset your snapdly password')`).run(now + DAY);
    db.exec("UPDATE pilot_consents SET form = NULL, reference = NULL WHERE state != 'pending'");
  }
  if (!info("pilot_consents").some(column => column.name === "method")) {
    db.exec(`
      ALTER TABLE pilot_consents ADD COLUMN method TEXT NOT NULL DEFAULT 'signed-form' CHECK(method IN ('signed-form','email-plus'));
      ALTER TABLE pilot_consents ADD COLUMN delivery_id TEXT;
      ALTER TABLE pilot_consents ADD COLUMN dispatched_at INTEGER;
      ALTER TABLE pilot_consents ADD COLUMN bounced_at INTEGER;
      CREATE UNIQUE INDEX pilot_consent_delivery ON pilot_consents(delivery_id) WHERE delivery_id IS NOT NULL;
      CREATE TRIGGER pilot_consent_mail_deleted AFTER DELETE ON pilot_consents WHEN OLD.delivery_id IS NOT NULL BEGIN
        DELETE FROM pilot_deliveries WHERE id = OLD.delivery_id;
      END;
      CREATE TRIGGER pilot_consent_mail_replaced AFTER UPDATE OF delivery_id ON pilot_consents
        WHEN OLD.delivery_id IS NOT NULL AND NEW.delivery_id IS NOT OLD.delivery_id BEGIN
        DELETE FROM pilot_deliveries WHERE id = OLD.delivery_id;
      END;
    `);
  }
  if (!info("pilot_consents").some(column => column.name === "authorized_uses")) {
    db.exec("ALTER TABLE pilot_consents ADD COLUMN authorized_uses TEXT");
  }
  if (!info("pilot_inactivity").some(column => column.name === "notice_delivery_id")) {
    db.exec(`
      ALTER TABLE pilot_inactivity ADD COLUMN notice_delivery_id TEXT;
      CREATE UNIQUE INDEX pilot_inactivity_delivery ON pilot_inactivity(notice_delivery_id) WHERE notice_delivery_id IS NOT NULL;
      CREATE TRIGGER pilot_inactivity_mail_deleted AFTER DELETE ON pilot_inactivity WHEN OLD.notice_delivery_id IS NOT NULL BEGIN
        DELETE FROM pilot_deliveries WHERE id = OLD.notice_delivery_id;
      END;
      CREATE TRIGGER pilot_inactivity_mail_replaced AFTER UPDATE OF notice_delivery_id ON pilot_inactivity
        WHEN OLD.notice_delivery_id IS NOT NULL AND NEW.notice_delivery_id IS NOT OLD.notice_delivery_id BEGIN
        DELETE FROM pilot_deliveries WHERE id = OLD.notice_delivery_id;
      END;
      UPDATE pilot_inactivity SET notice_at = NULL WHERE notice_at IS NOT NULL;
      DELETE FROM pilot_deliveries WHERE state != 'sent' AND report_id IS NULL AND lower(subject) = 'a snapdly profile is scheduled to expire';
    `);
  }
  const duplicateReports = sql("SELECT report_id FROM pilot_deliveries WHERE report_id IS NOT NULL GROUP BY report_id HAVING count(*) > 1").all();
  for (const { report_id: report } of duplicateReports) {
    const [keep, ...duplicates] = sql(`SELECT id, state FROM pilot_deliveries WHERE report_id = ?
      ORDER BY (state = 'sent') DESC, (attempts > 0 OR state IN ('sending', 'failed')) DESC, rowid`).all(report);
    for (const duplicate of duplicates) {
      if (keep.state !== "sent") sql("INSERT INTO pilot_delivery_aliases VALUES (?, ?)").run(keep.id, duplicate.id);
      sql("DELETE FROM pilot_deliveries WHERE id = ?").run(duplicate.id);
    }
    if (keep.state !== "sent") {
      sql("UPDATE pilot_deliveries SET next_try = min(next_try, ?) WHERE id = ?").run(now, keep.id);
    }
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS pilot_deliveries_one_report ON pilot_deliveries(report_id) WHERE report_id IS NOT NULL");
}

module.exports = { migrateSessionScope, migratePilot };
