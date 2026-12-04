"use strict";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { fixtureSubject } = require("../server/sso");

const pin = "024681";

function inviteHousehold(store, email, invite, timeZone = "UTC") {
  return store.federatedHousehold({ provider: "google", subject: email, email }, {
    invite, timeZone, origin: "https://snapdly.example.test"
  }).id;
}

function seedIdentity(store, email) {
  const token = randomBytes(32).toString("base64url");
  const { id } = store.federatedHousehold({ provider: "synthetic", subject: fixtureSubject(token), email }, {
    invite: store.issueInvite(email), origin: "https://snapdly.example.test", timeZone: "America/New_York"
  });
  assert.ok(id);
  return token;
}

async function browserSignIn(page, { token, pin }, kind = "tablet") {
  if (kind === "tablet") await page.getByRole("heading", { name: "Caregiver sign-in" }).waitFor();
  await page.evaluate(async ({ token, kind }) => {
    const result = await fetch("/api/auth/synthetic", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, kind })
    });
    if (!result.ok) throw new Error("Synthetic sign-in failed: " + result.status);
  }, { token, kind });
  await page.reload();
  await page.getByRole("heading", {
    name: kind === "tablet" ? "Who's playing?" : "Unlock caregiver controls", exact: true
  }).waitFor();
  if (kind === "tablet") await page.getByRole("button", { name: "Caregiver profile", exact: true }).click();
  await page.getByLabel("Caregiver PIN", { exact: true }).fill(pin);
  await page.getByRole("button", { name: "Unlock caregiver controls", exact: true }).click();
  await page.getByRole("heading", { name: "Parent portal", exact: true }).waitFor();
}

module.exports = { inviteHousehold, pin, seedIdentity, browserSignIn };
