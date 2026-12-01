"use strict";

const { createHash, randomUUID } = require("node:crypto");
const { existsSync, mkdirSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { isUuid } = require("./pilot-evidence");

const GENESIS = "0".repeat(64);
const actions = ["remove", "withdraw-core", "withdraw-photo", "restrict-core", "restrict-photo"];

function validRemoval({ id, household_id, child_id, action, verified_at }) {
  return isUuid(id) && isUuid(household_id) && actions.includes(action)
    && (isUuid(child_id) || (child_id === null && action === "remove"))
    && Number.isSafeInteger(verified_at) && verified_at > 0;
}

function advance(head, { id, household_id, child_id, action, verified_at }) {
  return createHash("sha256").update(JSON.stringify([head, id, household_id, child_id, action, verified_at])).digest("hex");
}

function openRemovalLedger(path, { initialize = false, witnessPath } = {}) {
  if (!initialize && !existsSync(path)) throw new Error("Removal ledger is missing. Restore requires the authoritative ledger.");
  if (path !== ":memory:" && initialize) mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  if (witnessPath) {
    if (resolve(witnessPath) === resolve(path)) throw new Error("The removal ledger and witness must use separate files.");
    if (!initialize && !existsSync(witnessPath)) throw new Error("The independent removal witness is missing.");
    if (initialize) mkdirSync(dirname(witnessPath), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA synchronous = EXTRA; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;");
    if (witnessPath) {
      db.prepare("ATTACH DATABASE ? AS witness").run(witnessPath);
      db.exec("PRAGMA main.journal_mode = DELETE; PRAGMA witness.journal_mode = DELETE; PRAGMA witness.synchronous = EXTRA;");
    }
    if (initialize) db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS removals (
        id TEXT PRIMARY KEY,
        household_id TEXT NOT NULL,
        child_id TEXT,
        action TEXT NOT NULL,
        verified_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS removal_identity (id TEXT NOT NULL PRIMARY KEY) STRICT;
      CREATE TABLE IF NOT EXISTS removal_anchor (
        singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
        sequence INTEGER NOT NULL,
        head TEXT NOT NULL
      ) STRICT;
      COMMIT;
    `);
    if (initialize) {
      if (db.prepare("PRAGMA table_info(removals)").all().some(column => column.name === "reference")) {
        db.exec("ALTER TABLE removals DROP COLUMN reference");
      }
      db.prepare("INSERT INTO removal_identity SELECT ? WHERE NOT EXISTS (SELECT 1 FROM removal_identity)").run(randomUUID());
      db.prepare("INSERT OR IGNORE INTO removal_anchor VALUES (1, 0, ?)").run(GENESIS);
    }
    const [identity, ...extra] = db.prepare("SELECT id FROM removal_identity").all();
    if (!isUuid(identity?.id) || extra.length) throw new Error("Removal ledger has no verified identity.");
    const read = db.prepare("SELECT id, household_id, child_id, action, verified_at FROM removals ORDER BY rowid");
    const insert = db.prepare("INSERT INTO removals (id, household_id, child_id, action, verified_at) VALUES (?, ?, ?, ?, ?)");
    function readState() {
      const anchor = db.prepare("SELECT sequence, head FROM removal_anchor WHERE singleton = 1").get();
      if (!anchor || !Number.isSafeInteger(anchor.sequence) || anchor.sequence < 0 || !/^[a-f0-9]{64}$/.test(anchor.head)) {
        throw new Error("Removal ledger anchor is missing or invalid.");
      }
      const records = read.all();
      if (!records.every(validRemoval)) throw new Error("Removal ledger contains invalid records.");
      const head = records.reduce(advance, anchor.head);
      return { id: identity.id, head, sequence: anchor.sequence + records.length,
        baseSequence: anchor.sequence, baseHead: anchor.head, records };
    }

    if (initialize && witnessPath) {
      db.exec(`CREATE TABLE IF NOT EXISTS witness.removal_head (
        ledger_id TEXT PRIMARY KEY, sequence INTEGER NOT NULL, head TEXT NOT NULL
      ) STRICT;`);
      const state = readState();
      db.prepare("INSERT INTO witness.removal_head VALUES (?, ?, ?)").run(state.id, state.sequence, state.head);
    }
    const readHead = witnessPath && db.prepare("SELECT ledger_id, sequence, head FROM witness.removal_head");
    const writeHead = witnessPath && db.prepare("UPDATE witness.removal_head SET sequence = ?, head = ? WHERE ledger_id = ?");
    function verifiedState() {
      const state = readState();
      if (readHead) {
        const [witness, ...extraWitnesses] = readHead.all();
        if (extraWitnesses.length || witness?.ledger_id !== state.id || witness.sequence !== state.sequence || witness.head !== state.head) {
          throw new Error("Removal ledger disagrees with the independent witness. Recover the current authority before proceeding.");
        }
      }
      return state;
    }

    function snapshot() {
      db.exec("BEGIN");
      try {
        const state = verifiedState();
        db.exec("COMMIT");
        return state;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }

    function append(record) {
      if (!validRemoval(record)) throw new Error("Invalid removal record.");
      db.exec("BEGIN IMMEDIATE");
      try {
        const previous = verifiedState();
        const existing = db.prepare("SELECT household_id, child_id, action FROM removals WHERE id = ?").get(record.id);
        if (!existing) {
          insert.run(record.id, record.household_id, record.child_id, record.action, record.verified_at);
          writeHead?.run(previous.sequence + 1, advance(previous.head, record), previous.id);
        } else if (["household_id", "child_id", "action"].some(field => existing[field] !== record[field])) {
          throw new Error("Removal reference was reused for a different request.");
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return snapshot();
    }

    function prune(before) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const state = verifiedState();
        let sequence = state.baseSequence;
        let head = state.baseHead;
        const remove = db.prepare("DELETE FROM removals WHERE id = ?");
        for (const record of state.records) {
          if (record.verified_at >= before) break;
          head = advance(head, record);
          sequence++;
          remove.run(record.id);
        }
        db.prepare("UPDATE removal_anchor SET sequence = ?, head = ? WHERE singleton = 1").run(sequence, head);
        db.exec("COMMIT");
        return sequence - state.baseSequence;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }

    snapshot();
    return { snapshot, append, prune, close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}

function remoteRemovalLedger({ origin, readToken, writeToken, id }) {
  function request(method, body) {
    const nonce = randomUUID();
    return (async () => {
      const response = await fetch(`${origin}/v1/removals?nonce=${nonce}`, {
        method, body: body && JSON.stringify(body), cache: "no-store", redirect: "error",
        headers: { Authorization: `Bearer ${method === "GET" ? readToken : writeToken}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(5_000)
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("Removal ledger authority could not confirm current state.");
      }
      const result = await response.json();
      if (result.nonce !== nonce || result.id !== id) throw new Error("Removal ledger authority or freshness could not be verified.");
      return result;
    })();
  }

  return {
    snapshot: () => request("GET"),
    append: record => request("POST", record),
    close() {}
  };
}

function validateSnapshot(snapshot, checkpoint) {
  const { id, sequence, baseSequence, baseHead, records } = snapshot;
  if (!isUuid(id) || !Array.isArray(records) || !Number.isSafeInteger(baseSequence) || baseSequence < 0 ||
    sequence !== records.length + baseSequence || !/^[a-f0-9]{64}$/.test(baseHead) || (!baseSequence && baseHead !== GENESIS)) {
    throw new Error("Invalid removal ledger state.");
  }
  if (checkpoint && (id !== checkpoint.ledger_id || sequence < checkpoint.removal_sequence)) {
    throw new Error("Removal ledger is stale or has a different identity.");
  }
  if ((checkpoint?.removal_sequence ?? 0) < baseSequence) {
    throw new Error("The database predates retained removal history. Review its backup provenance before opening.");
  }
  let head = baseHead;
  const ids = new Set();
  const checkPrefix = count => {
    if (checkpoint?.removal_sequence === count && checkpoint.removal_head !== head) {
      throw new Error("Removal ledger history diverges from the verified checkpoint.");
    }
  };
  checkPrefix(baseSequence);
  for (const [index, record] of records.entries()) {
    if (!validRemoval(record) || ids.has(record.id)) throw new Error("Invalid removal ledger record.");
    ids.add(record.id);
    head = advance(head, record);
    checkPrefix(baseSequence + index + 1);
  }
  if (snapshot.head !== head) throw new Error("Removal ledger head could not be verified.");
}

module.exports = { openRemovalLedger, remoteRemovalLedger, validateSnapshot };
