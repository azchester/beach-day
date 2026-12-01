"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, rm } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { Webhook } = require("svix");
const { createResendAdapter, initializeReceipts } = require("../services/resend-mail");
const { localMailProvider } = require("../server/pilot-mail");
const { createMailRelay } = require("../services/mail-relay");

test("Resend receipts reconcile lost responses, accept signed bounces and survive restarts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "snapdly-resend-"));
  const database = join(dir, "resend.sqlite");
  const relayDatabase = join(dir, "relay.sqlite");
  const secret = "A".repeat(32);
  const webhookSecret = "whsec_" + Buffer.alloc(32, 1).toString("base64");
  const signer = new Webhook(webhookSecret);
  const from = "pilot@example.test";
  const payload = { recipient: "caregiver@example.test", subject: "Verify your email", message: "A reserved test link" };
  const ambiguousId = randomUUID();
  const acceptedId = randomUUID();
  const providerId = randomUUID();
  let attempts = 0;
  async function requestEmail(url, request) {
    attempts++;
    assert.equal(url, "https://api.resend.com/emails");
    const { tags, text } = JSON.parse(request.body);
    const id = tags[0].value;
    assert.equal(request.headers["Idempotency-Key"], "snapdly/" + id);
    assert.equal(text, payload.message);
    if (id === ambiguousId) throw new Error("Provider accepted, but the reply was lost");
    return Response.json({ id: randomUUID() });
  }
  const options = { secret, database, apiKey: "unused", from, webhookSecret, requestEmail };
  async function listen(server) {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return "http://127.0.0.1:" + server.address().port;
  }
  const close = server => new Promise(resolve => server.close(resolve));
  let adapter, relay;
  try {
    assert.throws(() => createResendAdapter(options), /Restore the existing/);
    initializeReceipts(database);
    assert.throws(() => initializeReceipts(database), { code: "EEXIST" });
    adapter = createResendAdapter(options);
    const origin = await listen(adapter);
    relay = createMailRelay({ secret, database: relayDatabase, provider: localMailProvider(origin, secret) });
    const relayOrigin = await listen(relay);
    function relayRequest(id, method) {
      return fetch(relayOrigin + "/v1/mail/" + id, {
        method, headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify(payload) : undefined
      });
    }
    async function status(response, expected) {
      assert.equal(response.status, expected);
      await response.body.cancel();
    }
    await status(await relayRequest(ambiguousId, "GET"), 404);
    await status(await relayRequest(ambiguousId, "PUT"), 503);
    await status(await relayRequest(ambiguousId, "GET"), 503);
    await status(await relayRequest(ambiguousId, "PUT"), 503);
    assert.equal(attempts, 1);
    const eventTime = new Date();
    async function hook(type, sign) {
      const body = JSON.stringify({
        type, created_at: eventTime.toISOString(),
        data: { email_id: providerId, tags: { snapdly_delivery: ambiguousId }, to: [payload.recipient] }
      });
      const id = "msg_" + randomUUID();
      return fetch(origin + "/webhooks/resend", {
        method: "POST", body,
        headers: {
          "Content-Type": "application/json", "svix-id": id,
          "svix-timestamp": String(Math.floor(eventTime.getTime() / 1000)),
          "svix-signature": sign ? signer.sign(id, eventTime, body) : "v1,invalid"
        }
      });
    }
    await status(await hook("email.sent", false), 401);
    await status(await hook("email.sent", true), 200);
    await status(await relayRequest(ambiguousId, "GET"), 200);
    await status(await hook("email.bounced", true), 200);
    await status(await hook("email.bounced", true), 200);
    await status(await relayRequest(acceptedId, "PUT"), 200);
    await status(await relayRequest(acceptedId, "PUT"), 200);
    assert.equal(attempts, 2);
    const db = new DatabaseSync(database, { readOnly: true });
    try {
      const receipt = db.prepare("SELECT * FROM deliveries WHERE id = ?").get(ambiguousId);
      assert.equal(receipt.provider_id, providerId);
      assert.equal(receipt.bounced_at, eventTime.getTime());
      assert.equal(JSON.stringify(receipt).includes(payload.recipient), false);
    } finally {
      db.close();
    }
    await close(adapter);
    adapter = createResendAdapter(options);
    const restarted = localMailProvider(await listen(adapter), secret);
    assert.equal(await restarted.lookup(ambiguousId), true);
    assert.equal(await restarted.lookup(acceptedId), true);
    assert.equal(attempts, 2);
  } finally {
    if (relay?.listening) await close(relay);
    if (adapter?.listening) await close(adapter);
    await rm(dir, { recursive: true, force: true });
  }
});
