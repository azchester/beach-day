"use strict";

const { randomUUID } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { userInfo } = require("node:os");
const { DatabaseSync } = require("node:sqlite");

const allRoles = ["invites", "consent", "privacy", "support"];

function operatorIdentity({ synthetic, policy }, env = process.env, user = userInfo()) {
  if (synthetic) return { actor: `synthetic:${user.username}`, roles: allRoles };
  if (!policy) throw new Error("Configure SNAPDLY_OPERATOR_POLICY for authenticated staff commands.");
  const stat = statSync(policy);
  if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o022)) {
    throw new Error("The operator policy file must be root-owned and writable only by root.");
  }
  const { serviceUser, staff } = JSON.parse(readFileSync(policy, "utf8"));
  const login = env.SUDO_USER;
  const entry = login && Object.hasOwn(staff, login) && staff[login];
  if (user.username !== serviceUser || !entry || !Number.isInteger(entry.uid) || entry.uid <= 0 ||
    entry.uid === user.uid || String(entry.uid) !== env.SUDO_UID || !Array.isArray(entry.roles)) {
    throw new Error("Use the restricted sudo command from an authorized named staff account.");
  }
  return { actor: login, roles: entry.roles };
}

function openAudit(path, now = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA synchronous = FULL;
    PRAGMA secure_delete = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS operator_audit (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      at INTEGER NOT NULL,
      action TEXT NOT NULL,
      scope TEXT NOT NULL,
      reference TEXT,
      outcome TEXT NOT NULL CHECK(outcome IN ('started', 'completed', 'denied', 'failed')),
      outcome_at INTEGER,
      notice TEXT
    ) STRICT;
  `);
  return {
    begin({ actor, action, scope, reference, singleUseCase = false }) {
      const id = randomUUID();
      // One atomic statement consumes a signed case even when two requests arrive together.
      const result = db.prepare(`INSERT INTO operator_audit (id, actor, at, action, scope, reference, outcome)
        SELECT ?, ?, ?, ?, ?, ?, 'started' WHERE ? = 0 OR NOT EXISTS
        (SELECT 1 FROM operator_audit WHERE actor = ? AND action = ? AND reference = ?)`)
        .run(id, actor, now(), action, scope, reference, Number(singleUseCase), actor, action, reference);
      if (!result.changes) throw Error("This signed invitation case has already been used.");
      return id;
    },
    setScope(id, scope) {
      db.prepare("UPDATE operator_audit SET scope = ? WHERE id = ? AND outcome = 'started'").run(scope, id);
    },
    finish(id, outcome, notice = null) {
      db.prepare("UPDATE operator_audit SET outcome = ?, outcome_at = ?, notice = ? WHERE id = ? AND outcome = 'started'")
        .run(outcome, now(), notice, id);
    },
    close: () => db.close()
  };
}

module.exports = { operatorIdentity, openAudit };
