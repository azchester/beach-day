"use strict";

const { createHash } = require("node:crypto");
const { mkdirSync } = require("node:fs");
const { createServer } = require("node:http");
const { dirname, resolve } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { localDataPath } = require("../server/local-data");
const { isUuid } = require("../server/pilot-evidence");
const { localMailProvider, previewProvider } = require("../server/pilot-mail");
const { ServiceError, token, authorize, address, origin, expectType, readJson, reply, fail } = require("./local-http");

function deliveryPayload(id, { recipient, subject, message }, synthetic) {
  if (typeof recipient !== "string" || recipient.length > 254 || !/^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(recipient) ||
      typeof subject !== "string" || !subject.trim() || subject.length > 160 || /[\x00-\x1f\x7f]/.test(subject) ||
      typeof message !== "string" || !message.trim() || message.length > 8000 || message.includes("\0")) {
    throw new ServiceError(400, "Invalid delivery.");
  }
  if (synthetic && !/@(?:[a-z0-9-]+\.)+test$/i.test(recipient)) {
    throw new ServiceError(400, "Use a synthetic recipient in the .test domain.");
  }
  return { id, recipient, subject, message };
}

function openReceipts(path) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      digest TEXT NOT NULL,
      accepted_at INTEGER
    ) STRICT;`);
  const insert = db.prepare("INSERT OR IGNORE INTO receipts (id, digest) VALUES (?, ?)");
  const read = db.prepare("SELECT digest, accepted_at FROM receipts WHERE id = ?");
  const confirm = db.prepare("UPDATE receipts SET accepted_at = coalesce(accepted_at, ?) WHERE id = ?");
  return {
    close: () => db.close(),
    lookup: id => read.get(id),
    register(id, digest) {
      insert.run(id, digest);
      const existing = read.get(id);
      if (existing.digest !== digest) throw new ServiceError(409, "Delivery key was reused with a different message.");
      return existing;
    },
    accept(id, time) { confirm.run(time, id); }
  };
}

function createMailRelay({ secret, database, provider, synthetic = false, now = Date.now, afterProviderAccept }) {
  const receipts = openReceipts(database);
  const inFlight = new Map();

  async function reconcile(id, existing) {
    if (existing.accepted_at !== null) return true;
    if (!await provider.lookup(id)) return false;
    receipts.accept(id, now());
    return true;
  }

  async function put(payload, digest) {
    const existing = receipts.register(payload.id, digest);
    if (await reconcile(payload.id, existing)) return;
    // The upstream acceptance must be durable and keyed by this exact ID.
    await provider.send(payload);
    await afterProviderAccept?.(payload.id);
    receipts.accept(payload.id, now());
  }

  const server = createServer(async (request, response) => {
    try {
      authorize(request, secret);
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      if (request.method === "GET" && path === "/health") return reply(response, 200, { status: "ready" });
      const match = /^\/v1\/mail\/([a-f0-9-]{36})$/.exec(path);
      if (!match || !isUuid(match[1])) throw new ServiceError(404, "Route unavailable.");
      const id = match[1];
      if (request.method === "GET") {
        const existing = receipts.lookup(id);
        const accepted = existing ? await reconcile(id, existing) : await provider.lookup(id);
        if (!accepted) throw new ServiceError(404, "No accepted delivery.");
        return reply(response, 200, { accepted: true });
      }
      if (request.method !== "PUT") throw new ServiceError(404, "Route unavailable.");
      expectType(request, "application/json");
      const payload = deliveryPayload(id, await readJson(request, 64 * 1024), synthetic);
      const digest = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
      let operation = inFlight.get(id);
      if (operation && operation.digest !== digest) throw new ServiceError(409, "Delivery key was reused with a different message.");
      if (!operation) {
        if (inFlight.size >= 8) throw new ServiceError(503, "The local relay is busy.");
        operation = { digest, result: put(payload, digest) };
        inFlight.set(id, operation);
      }
      try {
        await operation.result;
        return reply(response, 200, { accepted: true });
      } finally {
        if (inFlight.get(id) === operation) inFlight.delete(id);
      }
    } catch (error) {
      if (!request.complete) request.resume();
      return fail(response, error);
    }
  });
  server.once("close", () => receipts.close());
  return server;
}

if (require.main === module) {
  process.umask(0o077);
  const env = process.env;
  const secret = token(env.SNAPDLY_MAIL_TOKEN, "SNAPDLY_MAIL_TOKEN");
  const bind = address(env.SNAPDLY_RELAY_HOST, env.SNAPDLY_RELAY_PORT, 8770);
  const database = env.SNAPDLY_RELAY_DATABASE
    ? resolve(env.SNAPDLY_RELAY_DATABASE) : localDataPath("relay-receipts.sqlite");
  const synthetic = env.SNAPDLY_RELAY_MODE === "preview";
  let provider;
  if (synthetic) {
    if (env.SNAPDLY_SYNTHETIC !== "1" || env.NODE_ENV === "production" || !env.MAIL_PREVIEW_DIR) {
      throw new Error("Preview mode requires a synthetic pilot and a private MAIL_PREVIEW_DIR.");
    }
    provider = previewProvider(resolve(env.MAIL_PREVIEW_DIR));
  } else {
    const upstream = origin(env.SNAPDLY_RELAY_UPSTREAM_ORIGIN, "SNAPDLY_RELAY_UPSTREAM_ORIGIN");
    const upstreamToken = token(env.SNAPDLY_RELAY_UPSTREAM_TOKEN, "SNAPDLY_RELAY_UPSTREAM_TOKEN");
    if (new URL(upstream).port === String(bind.port)) throw new Error("The relay upstream cannot point to the relay itself.");
    provider = localMailProvider(upstream, upstreamToken);
  }
  createMailRelay({ secret, database, provider, synthetic }).listen(bind, () => console.log("Local mail relay is ready."));
}

module.exports = { createMailRelay, deliveryPayload };
