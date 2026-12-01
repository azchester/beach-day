"use strict";

const { setTimeout: delay } = require("node:timers/promises");
const { remoteRemovalLedger } = require("../../server/removal-ledger");

async function json(url, headers) {
  const response = await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(3000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Service unavailable");
  }
  return response.json();
}

async function ready(stage) {
  if (stage === "upstreams") {
    const authority = remoteRemovalLedger({
      origin: process.env.SNAPDLY_REMOVAL_ORIGIN,
      readToken: process.env.SNAPDLY_REMOVAL_READ_TOKEN,
      id: process.env.SNAPDLY_REMOVAL_ID
    });
    const mail = await json(process.env.SNAPDLY_MAIL_ORIGIN + "/health", {
      Authorization: "Bearer " + process.env.SNAPDLY_MAIL_TOKEN
    });
    if (mail.status !== "ready") return false;
    await authority.snapshot();
    return true;
  }

  const session = await json("http://127.0.0.1:8766/api/session");
  return session.pilot === true && session.signedIn === false;
}

async function main() {
  const stage = process.argv[2];
  if (!["upstreams", "app"].includes(stage)) throw new Error("Unknown readiness check.");
  const deadline = Date.now() + 30_000;
  do {
    try {
      if (await ready(stage)) return;
    } catch {
      // SSH and the app start asynchronously. Keep failures private while retrying.
    }
    await delay(500);
  } while (Date.now() < deadline);
  throw new Error(stage === "upstreams" ? "Mail relay or removal authority unavailable." : "Pilot session endpoint unavailable.");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
