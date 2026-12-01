"use strict";

const assert = require("node:assert/strict");
const { createHook } = require("node:async_hooks");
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
  const app = makeServer({ store, origin, now, trustedProxies, runPilotJobs: false });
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
  async function post(path, body, forwarding) {
    const headers = { origin, "content-type": "application/json" };
    if (forwarding) headers["x-forwarded-for"] = forwarding;
    const res = await fetch(`http://127.0.0.1:${app.address().port}${path}`, {
      method: "POST", headers, body: JSON.stringify(body)
    });
    return { status: res.status, body: await res.json(), cookie: res.headers.get("set-cookie") };
  }
  async function register(email, newPassword = password) {
    const registration = await post("/api/register", { invite: store.issueInvite(email), email, password: newPassword });
    assert.equal(registration.status, 201);
    await worker.drain();
    const verification = mail.find(item => item.recipient === email && item.message.includes("#verify="));
    assert.equal((await post("/api/account/verify", { token: verification.message.split("#verify=")[1] })).status, 200);
    return registration.cookie.split(";")[0].split("=")[1];
  }
  return { store, post, register, worker, mail, advance: ms => { time += ms; } };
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

test("recovery acknowledges every address and silently caps delivery per normalized address", async t => {
  const { post, register, worker, mail, advance } = await fixture(t);
  await register(owner);
  for (let i = 0; i < 5; i++) {
    for (const email of [i % 2 ? owner.toUpperCase() : owner, "missing@example.test"]) {
      const reply = await post("/api/account/recovery", { email });
      assert.deepEqual(reply, { status: 200, body: { ok: true }, cookie: null });
    }
  }
  await worker.drain();
  const resets = () => mail.filter(item => item.message.includes("#reset="));
  assert.deepEqual(resets().map(item => item.recipient), Array(4).fill(owner));
  advance(15 * 60_000);
  assert.equal((await post("/api/account/recovery", { email: owner })).status, 200);
  await worker.drain();
  assert.equal(resets().length, 5);
});

test("trusted-client recovery limits apply independently of target account and neighboring clients", async t => {
  const { post } = await fixture(t, trustedProxyAddresses("127.0.0.1"));
  for (let i = 0; i < 10; i++) {
    assert.equal((await post("/api/account/recovery", { email: owner }, "198.51.100.3, 203.0.113.1")).status, 200);
  }
  const blocked = await post("/api/account/recovery", { email: "someone@example.test" }, "198.51.100.4, 203.0.113.1");
  assert.equal(blocked.status, 429);
  assert.equal((await post("/api/account/recovery", { email: owner }, "203.0.113.2")).status, 200);
});

test("a direct peer has bounded dummy password work and other households can still sign in", async t => {
  const { post, register, advance } = await fixture(t);
  await register(owner);
  let hashes = 0;
  let maximum = 0;
  const pending = new Set();
  const hook = createHook({
    init(id, type) {
      if (type !== "SCRYPTREQUEST") return;
      hashes++;
      pending.add(id);
      maximum = Math.max(maximum, pending.size);
    },
    before(id) { pending.delete(id); }
  });
  hook.enable();
  t.after(() => hook.disable());
  const login = (email, credential = password, forwarding) => post("/api/login", { email, password: credential }, forwarding);
  const first = await Promise.all(Array.from({ length: 12 }, (_, i) => login(`guest-${i}@example.test`)));
  assert(first.every(reply => reply.status === 401));
  assert(maximum <= 2);
  const used = hashes;
  assert(used > 0 && used <= 12);
  const missing = await login("unregistered@example.test", password, "198.51.100.9");
  assert.equal(hashes, used);
  const invalid = await login(owner, "incorrect synthetic password");
  assert.deepEqual(invalid, missing);
  assert.equal((await login(owner)).status, 200);
  assert.equal(hashes, used + 2);
  advance(15 * 60_000);
  assert.equal((await login("unregistered@example.test")).status, 401);
  assert.equal(hashes, used + 3);
});

test("a password reset that commits before session creation wins over the previously verified credential", async t => {
  const { store, post, register, worker, mail } = await fixture(t);
  const previousSession = await register(owner);
  const newPassword = "Replacement household password";
  const second = "other@example.test";
  await register(second, newPassword);
  const replacementHash = store.householdByEmail(second).password_hash;
  await post("/api/account/recovery", { email: owner });
  await worker.drain();
  const reset = mail.find(item => item.recipient === owner && item.message.includes("#reset=")).message.split("#reset=")[1];
  const startSession = store.startSession;
  t.mock.method(store, "startSession", (...args) => {
    assert(store.pilot.consumeAccountLink(reset, "reset", replacementHash));
    return startSession(...args);
  }, { times: 1 });
  const stale = await post("/api/login", { email: owner, password });
  assert.equal(stale.status, 401);
  assert.equal(stale.cookie, null);
  assert.equal(store.sessionFor(previousSession), null);
  assert.equal((await post("/api/login", { email: owner, password: newPassword })).status, 200);
});
