"use strict";

const { existsSync } = require("node:fs");
const { createServer } = require("node:http");
const { resolve } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { openRemovalLedger } = require("../server/removal-ledger");
const { DAY, isUuid } = require("../server/pilot-evidence");
const { ServiceError, token, authorize, address, expectType, readJson, reply, fail } = require("./local-http");

function createRemovalService({ ledger, readToken, writeToken }) {
  const server = createServer(async (request, response) => {
    try {
      const isRead = request.method === "GET";
      authorize(request, isRead ? readToken : writeToken);
      const { pathname, searchParams } = new URL(request.url, "http://127.0.0.1");
      const nonce = searchParams.get("nonce");
      if (pathname !== "/v1/removals" || !isUuid(nonce) || (!isRead && request.method !== "POST")) {
        throw new ServiceError(404, "Route unavailable.");
      }
      let state;
      if (isRead) state = ledger.snapshot();
      else {
        expectType(request, "application/json");
        state = ledger.append(await readJson(request, 4096));
      }
      return reply(response, 200, { nonce, ...state });
    } catch (error) {
      if (!request.complete) request.resume();
      return fail(response, error);
    }
  });
  server.once("close", () => ledger.close());
  return server;
}

function main() {
  process.umask(0o077);
  const env = process.env;
  if (!env.SNAPDLY_REMOVAL_LEDGER) throw new Error("Set SNAPDLY_REMOVAL_LEDGER on the removal authority.");
  if (!env.SNAPDLY_REMOVAL_WITNESS) throw new Error("Set SNAPDLY_REMOVAL_WITNESS to the independent witness database.");
  const database = resolve(env.SNAPDLY_REMOVAL_LEDGER);
  const witnessPath = resolve(env.SNAPDLY_REMOVAL_WITNESS);
  const [command, previous] = process.argv.slice(2);
  if (command === "initialize" || command === "checkpoint") {
    const initialize = command === "initialize";
    if (initialize && (existsSync(database) || existsSync(witnessPath))) {
      throw new Error("Initialize requires new ledger and witness paths. Preserve the existing authority.");
    }
    let records = [];
    if (initialize && previous) {
      const source = new DatabaseSync(resolve(previous), { readOnly: true });
      try {
        records = source.prepare("SELECT id, household_id, child_id, action, verified_at FROM removals ORDER BY rowid").all();
      } finally {
        source.close();
      }
    }
    const ledger = openRemovalLedger(database, { initialize, witnessPath });
    try {
      for (const record of records) ledger.append(record);
      const { id, sequence, head } = ledger.snapshot();
      console.log(`${id}:${sequence}:${head}`);
    } finally {
      ledger.close();
    }
    return;
  }
  if (command === "prune" && previous === "--backups-expired") {
    const ledger = openRemovalLedger(database, { witnessPath });
    try {
      // Allow one additional day for snapshot publication and clock skew.
      console.log(`Expired removal records pruned: ${ledger.prune(Date.now() - 31 * DAY)}.`);
    } finally {
      ledger.close();
    }
    return;
  }
  if (command) throw new Error("Choose initialize [OLD_LEDGER], checkpoint, prune --backups-expired, or omit the command to serve.");
  const readToken = token(env.SNAPDLY_REMOVAL_READ_TOKEN, "SNAPDLY_REMOVAL_READ_TOKEN");
  const writeToken = token(env.SNAPDLY_REMOVAL_WRITE_TOKEN, "SNAPDLY_REMOVAL_WRITE_TOKEN");
  if (readToken === writeToken) throw new Error("Use separate removal read and write credentials.");
  const bind = address(env.SNAPDLY_REMOVAL_HOST, env.SNAPDLY_REMOVAL_PORT, 8771);
  const ledger = openRemovalLedger(database, { witnessPath });
  createRemovalService({ ledger, readToken, writeToken }).listen(bind, () => console.log("Removal ledger authority is ready."));
}

if (require.main === module) main();

module.exports = { createRemovalService };
