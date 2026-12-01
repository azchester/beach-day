"use strict";

const { setTimeout: delay } = require("node:timers/promises");
async function ready() {
  const response = await fetch("http://127.0.0.1:8766/api/session", {
    redirect: "error", signal: AbortSignal.timeout(3000)
  });
  if (!response.ok) {
    await response.body?.cancel();
    return false;
  }
  const session = await response.json();
  return session.pilot === true && session.signedIn === false;
}

async function main() {
  const deadline = Date.now() + 30_000;
  do {
    try {
      if (await ready()) return;
    } catch {
      // The app starts asynchronously. Keep failures private while retrying.
    }
    await delay(500);
  } while (Date.now() < deadline);
  throw new Error("Pilot session endpoint unavailable.");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
