"use strict";

const { createPublicKey, verify } = require("node:crypto");
const { readFileSync, statSync } = require("node:fs");
const { userInfo } = require("node:os");
const { isUuid } = require("./pilot-evidence");

function verifyInvite(envelope, policy, origin, now = Date.now()) {
  if (typeof envelope.request !== "string" || envelope.request.length > 2048 || typeof envelope.signature !== "string") {
    throw Error("Invalid signed invitation request.");
  }
  const fields = JSON.parse(envelope.request);
  const entry = Object.hasOwn(policy.staff, fields.actor) && policy.staff[fields.actor];
  if (!entry?.roles?.includes("invites") || !entry.publicKey ||
      !verify(null, Buffer.from(envelope.request), createPublicKey(entry.publicKey), Buffer.from(envelope.signature, "base64"))) {
    throw Error("Invitation signature could not be verified.");
  }
  if (fields.action !== "invite" || fields.origin !== origin || !isUuid(fields.caseId) ||
      typeof fields.email !== "string" || fields.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ||
      !Number.isSafeInteger(fields.expiresAt) || fields.expiresAt <= now || fields.expiresAt > now + 10 * 60_000) {
    throw Error("The signed invitation is expired or invalid.");
  }
  return { identity: { actor: fields.actor, roles: ["invites"], singleUseCase: true }, args: [fields.email, fields.caseId] };
}

function readSignedInvite(origin) {
  const path = process.env.SNAPDLY_OPERATOR_POLICY;
  const stat = statSync(path);
  if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o022)) throw Error("A root-owned invitation policy is required.");
  const policy = JSON.parse(readFileSync(path, "utf8"));
  if (userInfo().username !== policy.serviceUser) throw Error("Run the invite command as the Snapdly service user.");
  return verifyInvite(JSON.parse(readFileSync(0, "utf8")), policy, origin);
}

module.exports = { readSignedInvite, verifyInvite };
