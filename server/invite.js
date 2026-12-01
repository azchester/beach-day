"use strict";

const { settings } = require("./settings");
const { openStore } = require("./store");

process.umask(0o077);
const config = settings();
const store = openStore(config.database, Date.now, config.pilot);
try {
  const email = process.argv[2]?.trim().toLowerCase();
  if (config.pilot && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) {
    throw new Error("Usage: npm run invite -- caregiver@example.test");
  }
  console.log(`${config.origin}/#invite=${store.issueInvite(email)}`);
} finally {
  store.close();
}
