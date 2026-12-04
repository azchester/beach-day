"use strict";

const assert = require("node:assert/strict");
const { pin, seedIdentity } = require("./sso-fixture.cjs");
const { once } = require("node:events");
const { test } = require("node:test");
const { forwardedClient, socketPeer, trustedProxyAddresses } = require("../server/client-address");
const { makeServer } = require("../server/index");
const { createDeliveryWorker } = require("../server/pilot-mail");
const { openStore } = require("../server/store");

const origin = "http://snapdly.example.test";
const password = "Synthetic household password";
const owner = "caregiver@example.test";

async function fixture(t, trustedProxies = new Set()) {
  let time = Date.now();
  const now = () => time;
  const store = openStore(":memory:", now, { synthetic: true });
  const app = makeServer({ store, origin, now, trustedProxies, ssoProviders: { google: { clientId: "test", secret: "test" } }, syntheticSso: true, runPilotJobs: false });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  t.after(async () => {
    await new Promise(resolve => app.close(resolve));
    store.close();
  });
  const mail = [];
  const worker = createDeliveryWorker(store.pilot, {
    async lookup() { return false; },
    async send(payload) { mail.push(payload); }
  });
  let cookie;
  async function post(path, body, forwarding) {
    const headers = { origin, "content-type": "application/json" };
    if (cookie) headers.cookie = cookie;
    if (forwarding) headers["x-forwarded-for"] = forwarding;
    const res = await fetch(`http://127.0.0.1:${app.address().port}${path}`, {
      method: "POST", headers, body: JSON.stringify(body)
    });
    if (res.headers.has("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
    return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie") };
  }
  return { store, post, worker, mail, advance: ms => { time += ms; } };
}

test("proxy identities use the nearest untrusted numeric hop from a configured socket peer", () => {
  const trusted = trustedProxyAddresses("127.0.0.1, ::1, 192.0.2.9");
  const request = (peer, forwarded) => ({ socket: { remoteAddress: peer }, headers: { "x-forwarded-for": forwarded } });
  const chain = request("::ffff:127.0.0.1", "198.51.100.7, 203.0.113.9, 192.0.2.9");
  assert.equal(socketPeer(chain), "127.0.0.1");
  assert.equal(forwardedClient(chain, trusted), "203.0.113.9");
  assert.equal(forwardedClient(request("203.0.113.5", "198.51.100.7"), trusted), null);
  assert.equal(forwardedClient(request("::1", "198.51.100.7, malformed"), trusted), null);
  assert.equal(forwardedClient(request("::1", "192.0.2.9"), trusted), null);
  assert.throws(() => trustedProxyAddresses("ingress.example.test"), /literal/);
});

test("Password sign-in, registration, and recovery endpoints are retired", async t => {
  const { post, worker, mail } = await fixture(t);
  for (const path of ["login", "register", "account/recovery", "account/reset", "account/verify"]) {
    const result = await post("/api/" + path, { email: owner, password });
    assert.equal(result.status, 404);
    assert.equal(result.cookie, null);
  }
  await worker.drain();
  assert.deepEqual(mail, []);
});

test("SSO start limits apply independently to trusted clients", async t => {
  const { post } = await fixture(t, trustedProxyAddresses("127.0.0.1"));
  const start = address => post("/api/auth/start", { provider: "google" }, address);
  for (let i = 0; i < 45; i++) assert.equal((await start("203.0.113.1")).status, 200);
  assert.equal((await start("203.0.113.1")).status, 429);
  assert.equal((await start("203.0.113.2")).status, 200);
});

test("Caregiver PIN attempts are capped across sign-ins to the same household", async t => {
  const { store, post, advance } = await fixture(t);
  const token = seedIdentity(store, owner);
  await post("/api/auth/synthetic", { token });
  assert.equal((await post("/api/parent/pin", { pin, confirm: pin })).status, 200);
  await post("/api/parent/lock", {});
  for (let i = 0; i < 8; i++) assert.equal((await post("/api/parent/unlock", { pin: "000000" })).status, 403);
  await post("/api/auth/synthetic", { token });
  assert.equal((await post("/api/parent/unlock", { pin })).status, 429);
  advance(15 * 60_000);
  assert.equal((await post("/api/parent/unlock", { pin })).status, 200);
});
