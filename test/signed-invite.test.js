"use strict";

const assert = require("node:assert/strict");
const { generateKeyPairSync, randomUUID, sign } = require("node:crypto");
const { test } = require("node:test");
const { verifyInvite } = require("../server/signed-invite");
const { openAudit } = require("../server/operator-audit");

test("a signed staff invitation authorizes one recipient, origin and case", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const policy = { staff: { test: { roles: ["invites"], publicKey: publicKey.export({ type: "spki", format: "pem" }) } } };
  const origin = "https://pilot.example.test";
  const now = Date.now();
  const fields = { actor: "test", action: "invite", email: "caregiver@example.test", caseId: randomUUID(), origin, expiresAt: now + 60000 };
  const request = JSON.stringify(fields);
  const envelope = { request, signature: sign(null, Buffer.from(request), privateKey).toString("base64") };
  const { identity, args } = verifyInvite(envelope, policy, origin, now);
  assert.deepEqual(args, [fields.email, fields.caseId]);
  assert.deepEqual(identity.roles, ["invites"]);
  assert.throws(() => verifyInvite(envelope, policy, "https://other.example.test", now));
  assert.throws(() => verifyInvite(envelope, policy, origin, fields.expiresAt));
  assert.throws(() => verifyInvite({ ...envelope, request: request.replace("caregiver@", "other@") }, policy, origin, now));
  const audit = openAudit(":memory:");
  try {
    const caseEntry = { ...identity, action: "invite", scope: "household", reference: fields.caseId };
    audit.finish(audit.begin(caseEntry), "completed");
    assert.throws(() => audit.begin(caseEntry), /already been used/);
  } finally { audit.close(); }
});
