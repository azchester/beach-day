"use strict";

const { settings } = require("./settings");
const { openStore } = require("./store");

process.umask(0o077);
const config = settings();
const store = openStore(config.database);
try {
  console.log(`${config.origin}/#invite=${store.issueInvite()}`);
} finally {
  store.close();
}
