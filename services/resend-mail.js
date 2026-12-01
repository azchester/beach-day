"use strict";

const { createHash } = require("node:crypto");
const { closeSync, openSync, existsSync } = require("node:fs");
const { createServer } = require("node:http");
const { isAbsolute } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { Webhook } = require("svix");
const { isUuid } = require("../server/pilot-evidence");
const { deliveryPayload } = require("./mail-relay");
const { ServiceError, token, authorize, address, expectType, readBytes, readJson, reply, fail } = require("./local-http");

const deliveryTag = "snapdly_delivery";

function initializeReceipts(path) {
  closeSync(openSync(path, "wx", 0o600));
  const db = new DatabaseSync(path);
  try {
    db.exec(`CREATE TABLE deliveries (
      id TEXT PRIMARY KEY,
      digest TEXT NOT NULL,
      provider_id TEXT UNIQUE,
      accepted_at INTEGER,
      bounced_at INTEGER
    ) STRICT;`);
  } finally {
    db.close();
  }
}

function openReceipts(path) {
  if (!existsSync(path)) throw new Error("Restore the existing Resend receipts or initialize a new deployment explicitly.");
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;");
    const read = db.prepare("SELECT digest, provider_id, bounced_at FROM deliveries WHERE id = ?");
    const register = db.prepare("INSERT OR IGNORE INTO deliveries (id, digest) VALUES (?, ?)");
    const reject = db.prepare("DELETE FROM deliveries WHERE id = ? AND provider_id IS NULL");
    const accept = db.prepare(`UPDATE deliveries SET provider_id = ?,
      accepted_at = coalesce(accepted_at, ?), bounced_at = coalesce(bounced_at, ?)
      WHERE id = ? AND (provider_id IS NULL OR provider_id = ?)`);
    return {
      read: id => read.get(id),
      register: (id, digest) => Boolean(register.run(id, digest).changes),
      reject: id => reject.run(id),
      accept(id, providerId, time, bounced) {
        if (!accept.run(providerId, time, bounced ? time : null, id, providerId).changes) {
          throw new ServiceError(503, "Delivery evidence does not match the receipt ledger.");
        }
      },
      close: () => db.close()
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

function createResendProvider({ database, apiKey, from, requestEmail = fetch, now = Date.now }) {
  if (!from?.trim() || /[\x00-\x1f\x7f]/.test(from)) throw new Error("Set SNAPDLY_RESEND_FROM to the verified sender.");
  const receipts = openReceipts(database);

  async function send({ id: deliveryId, ...messageFields }) {
    if (!isUuid(deliveryId)) throw new ServiceError(400, "Invalid delivery ID.");
    const payload = deliveryPayload(deliveryId, messageFields, false);
    const digest = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    const { id, recipient, subject, message } = payload;
    if (!receipts.register(id, digest)) {
      const receipt = receipts.read(id);
      if (receipt.digest !== digest) throw new ServiceError(409, "Delivery key was reused with a different message.");
      if (receipt.provider_id) return;
      throw new ServiceError(503, "Delivery is awaiting verified acceptance.");
    }
    const response = await requestEmail("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `snapdly/${id}`
      },
      body: JSON.stringify({ from, to: [recipient], subject, text: message, tags: [{ name: deliveryTag, value: id }] }),
      redirect: "error",
      signal: AbortSignal.timeout(4500)
    });
    if (!response.ok) {
      await response.body?.cancel();
      // These responses establish that the request was rejected before acceptance.
      if ([400, 401, 403, 422, 429].includes(response.status)) receipts.reject(id);
      throw new ServiceError(503, "Resend did not confirm acceptance.");
    }
    const accepted = await response.json();
    if (!isUuid(accepted?.id)) throw new ServiceError(503, "Resend did not return a valid receipt.");
    receipts.accept(id, accepted.id, now(), false);
  }

  return {
    send,
    async lookup(id) {
      const receipt = receipts.read(id);
      if (!receipt) return false;
      if (!receipt.provider_id) throw new ServiceError(503, "Delivery is awaiting verified acceptance.");
      return true;
    },
    acceptEvent(id, providerId, time, bounced) {
      if (receipts.read(id)) receipts.accept(id, providerId, time, bounced);
    },
    close: receipts.close
  };
}

function createResendAdapter({ secret, webhookSecret, ...options }) {
  const webhook = new Webhook(webhookSecret);
  const provider = createResendProvider(options);

  async function receive(request) {
    expectType(request, "application/json");
    const body = await readBytes(request, 64 * 1024);
    let event;
    try {
      webhook.verify(body, request.headers);
      event = JSON.parse(body.toString("utf8"));
    } catch {
      throw new ServiceError(401, "Webhook signature could not be verified.");
    } finally {
      body.fill(0);
    }
    const id = event?.data?.tags?.[deliveryTag];
    if (!["email.sent", "email.delivered", "email.bounced"].includes(event?.type) ||
        !isUuid(id) || !isUuid(event.data.email_id)) return;
    const timestamp = Date.parse(event.created_at);
    if (!Number.isFinite(timestamp)) throw new ServiceError(400, "Invalid webhook timestamp.");
    provider.acceptEvent(id, event.data.email_id, timestamp, event.type === "email.bounced");
  }

  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      if (request.method === "POST" && path === "/webhooks/resend") {
        await receive(request);
        return reply(response, 200, { received: true });
      }
      authorize(request, secret);
      const id = /^\/v1\/mail\/([a-f0-9-]{36})$/.exec(path)?.[1];
      if (!isUuid(id) || !["GET", "PUT"].includes(request.method)) throw new ServiceError(404, "Route unavailable.");
      if (request.method === "GET") {
        if (!await provider.lookup(id)) throw new ServiceError(404, "No accepted delivery.");
      } else {
        expectType(request, "application/json");
        await provider.send({ ...await readJson(request, 64 * 1024), id });
      }
      return reply(response, 200, { accepted: true });
    } catch (error) {
      if (!request.complete) request.resume();
      return fail(response, error);
    }
  });
  server.once("close", () => provider.close());
  return server;
}

if (require.main === module) {
  process.umask(0o077);
  const env = process.env;
  const database = env.SNAPDLY_RESEND_DATABASE;
  if (!database || !isAbsolute(database)) throw new Error("Set SNAPDLY_RESEND_DATABASE to a durable absolute path.");
  if (process.argv[2] === "initialize") {
    initializeReceipts(database);
  } else if (process.argv[2] === "bounces") {
    const db = new DatabaseSync(database, { readOnly: true });
    try {
      const since = Date.parse(process.argv[3]);
      if (!Number.isFinite(since)) throw new Error("Supply the beginning of the bounce review window as an ISO timestamp.");
      const rows = db.prepare("SELECT id, provider_id, bounced_at FROM deliveries WHERE bounced_at >= ? ORDER BY bounced_at").all(since);
      console.log(JSON.stringify(rows));
    } finally {
      db.close();
    }
  } else {
    if (process.argv.length !== 2) throw new Error("Choose initialize, bounces, or start without an argument.");
    const from = env.SNAPDLY_RESEND_FROM;
    const bind = address(env.SNAPDLY_RESEND_HOST, env.SNAPDLY_RESEND_PORT, 8774);
    createResendAdapter({
      secret: token(env.SNAPDLY_RELAY_UPSTREAM_TOKEN, "SNAPDLY_RELAY_UPSTREAM_TOKEN"),
      database,
      apiKey: token(env.RESEND_API_KEY, "RESEND_API_KEY"),
      from,
      webhookSecret: token(env.RESEND_WEBHOOK_SECRET, "RESEND_WEBHOOK_SECRET")
    }).listen(bind, () => console.log("Resend mail adapter is ready."));
  }
}

module.exports = { createResendAdapter, createResendProvider, initializeReceipts };
