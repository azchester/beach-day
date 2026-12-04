"use strict";

const { randomUUID } = require("node:crypto");
const { settings } = require("./settings");
const { openStore } = require("./store");
const { openOperator } = require("./operator");

async function main() {
  process.umask(0o077);
  const config = settings();
  const email = process.argv[2]?.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) throw new Error("Provide a caregiver email address.");
  if (config.pilot) {
    if (!config.pilot.synthetic) throw new Error("Issue pilot invitations through the restricted operator invite command.");
    const operator = openOperator(config);
    try {
      await operator.run("invite", [email, randomUUID()]);
    } finally {
      operator.close();
    }
    return;
  }
  const store = openStore(config.database);
  try {
    console.log(`${config.origin}/#invite=${store.issueInvite(email)}`);
  } finally {
    store.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
