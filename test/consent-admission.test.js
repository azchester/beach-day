"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makePilotApi } = require("../server/pilot-http");

test("consent uploads hold a bounded slot through ledger reconciliation and recheck authorization", async () => {
  const sessions = new Map(Array.from({ length: 5 }, (_, index) => [index, { household_id: index }]));
  const pending = [];
  let parsed = 0;
  let saved = 0;
  const child = "14485db8-3d41-42b5-927f-4deaa6bb53e8";
  const origin = "https://snapdly.example.test";
  const api = makePilotApi({
    origin,
    store: {
      sessionFor: token => sessions.get(token),
      child: () => ({ id: child }),
      pilot: { submitConsent: () => ++saved }
    },
    throttle() {},
    sessionRequired(session) { assert.ok(session); return session; },
    verifiedParent(session) {
      if (!session) throw new Error("Caregiver access expired");
      return session;
    },
    HttpError: class extends Error {
      constructor(status, message) { super(message); this.status = status; }
    },
    json: (res, status) => { res.status = status; },
    jsonBody: async () => {
      parsed++;
      return { attested: true, childId: child, scope: "core", form: Buffer.from("%PDF-synthetic").toString("base64") };
    },
    reconcileRemovals: () => new Promise(resolve => pending.push(resolve))
  });
  const post = token => api({ method: "POST", headers: { origin } }, {}, "/api/parent/consent", token);
  const uploads = [0, 1, 2, 3].map(post);
  await Promise.resolve();
  assert.equal(pending.length, 4);
  await assert.rejects(post(0), { status: 429 });
  await assert.rejects(post(4), { status: 429 });
  await assert.rejects(api({ method: "POST", headers: { origin } }, {}, "/api/player/attempt", 0), { status: 429 });
  assert.equal(parsed, 4);
  sessions.delete(0);
  pending.splice(0).forEach(finish => finish());
  await assert.rejects(uploads[0], /expired/);
  await Promise.all(uploads.slice(1));
  assert.equal(saved, 3);
  const next = post(4);
  await Promise.resolve();
  pending.shift()();
  await next;
  assert.equal(saved, 4);
});
