"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomBytes } = require("node:crypto");
const { Readable } = require("node:stream");
const { familyPicnics } = require("../server/family-picnic");

test("Family picnic invitations scope both players, expire, and close when consent or device access changes", async t => {
  const origin = "http://localhost";
  const household = randomUUID(), child = randomUUID(), sibling = randomUUID();
  const sessions = { parent: { household_id: household, device_id: "parent", parent: true },
    child: { household_id: household, child_id: child, device_id: "tablet", device_kind: "tablet" },
    sibling: { household_id: household, child_id: sibling, device_id: "other", device_kind: "tablet" } };
  let now = 12345, consent = "confirmed", hostActive = true;
  class ErrorWithStatus extends Error { constructor(status, text) { super(text); this.status = status; } }
  const app = familyPicnics({ now: () => now, origin, HttpError: ErrorWithStatus, jsonBody: req => req.body,
    json(res, status, data) { Object.assign(res, { status, data }); }, reconcileRemovals() {}, throttle() {},
    verifiedParent(session) { if (!session?.parent) throw new ErrorWithStatus(403, "Caregiver required"); return session; },
    store: { child: (family, id) => family === household && [child, sibling].includes(id), pilot: { consent: () => consent },
      sessionFor: token => sessions[token], activeDevice: (_family, device, scopedChild) =>
        device === "parent" || (device === "tablet" && hostActive && scopedChild === sessions.child.child_id) } });
  t.after(() => app.close());
  async function api(action, body, token, guest) {
    const req = Readable.from([]);
    Object.assign(req, { method: "POST", headers: { origin, ...(guest ? { authorization: "Bearer " + guest } : {}) }, body,
      socket: { remoteAddress: "loopback" } });
    const res = {};
    await app.request(req, res, "/api/family-picnic/" + action, token);
    return res.data;
  }
  async function invite() {
    const link = await api("invite", { childId: child }, "parent");
    return new URLSearchParams(new URL(link.url).hash.slice(1)).get("invite");
  }
  await assert.rejects(api("invite", { childId: child }, "child"), { status: 403 });
  const joinKey = () => randomBytes(32).toString("base64url");
  const firstKey = joinKey();
  let code = await invite();
  const participant = await api("join", { invite: code, joinKey: firstKey });
  assert.deepEqual(await api("join", { invite: code, joinKey: firstKey }), participant);
  const { room, guest } = participant;
  assert.deepEqual(Object.keys(participant).sort(), ["childReady","complete","expiresAt","guest","joined","placed","room"]);
  await assert.rejects(api("join", { invite: code, joinKey: joinKey() }), { status: 410 });
  assert.equal(app.offer(sessions.sibling), null);
  assert.equal(app.offer(sessions.child), room);
  await assert.rejects(api("open", { room }, "sibling"), { status: 410 });
  await api("open", { room }, "child");
  const move = { room, item: "fork", slot: "fork", move: randomUUID() };
  await assert.rejects(api("place", move, "child"), { status: 400 });
  assert.equal((await api("place", move, null, guest)).result, "accepted");
  assert.deepEqual((await api("place", move, null, guest)).placed, ["fork"]);
  await assert.rejects(api("place", { ...move, slot: "plate" }, null, guest), { status: 409 });
  await assert.rejects(api("state", { room }, "sibling"), { status: 410 });
  hostActive = false;
  await assert.rejects(api("state", { room }, null, guest), { status: 410 });
  hostActive = true;
  code = await invite();
  now += 31 * 60000;
  await assert.rejects(api("join", { invite: code, joinKey: joinKey() }), { status: 410 });
  code = await invite();
  await api("revoke", { childId: child }, "parent");
  await assert.rejects(api("join", { invite: code, joinKey: joinKey() }), { status: 410 });
  code = await invite();
  consent = "withdrawn";
  await assert.rejects(api("join", { invite: code, joinKey: joinKey() }), { status: 410 });
});
