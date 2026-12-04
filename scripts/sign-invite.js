"use strict";

const { randomUUID, sign } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error("Provide the invited email address.");
const request = JSON.stringify({
  action: "invite", actor: "aaronchester", origin: "https://beta.snapdly.com",
  email, caseId: randomUUID(), expiresAt: Date.now() + 10 * 60_000
});
const key = readFileSync(join(homedir(), ".ssh", "snapdly-caregiver-invites.pem"));
const signature = sign(null, Buffer.from(request), key).toString("base64");
console.log(JSON.stringify({ request, signature }));
