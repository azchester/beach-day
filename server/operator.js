"use strict";

const { writeFileSync } = require("node:fs");
const { settings } = require("./settings");
const { openStore } = require("./store");
const { UUID } = require("./pilot-evidence");

process.umask(0o077);
const config = settings();
if (!config.pilot) throw new Error("Set SNAPDLY_PILOT=1 for operator actions.");
const [action, subject, scope, reference] = process.argv.slice(2);
const store = openStore(config.database, Date.now, config.pilot);
try {
  if (action === "migrate") {
    console.log("Pilot schema and removal ledger are ready.");
  } else if (action === "approve" || action === "needs-correction") {
    if (!UUID.test(subject) || !["core", "photo"].includes(scope) || !/^[A-Za-z0-9_-]{1,64}$/.test(reference || "")) {
      throw new Error(`Usage: node server/operator.js ${action} CHILD_UUID core|photo VERIFIED_REFERENCE`);
    }
    const decision = action === "approve" ? "confirmed" : "needs-correction";
    if (!store.pilot.approveConsent(subject, scope, reference, decision)) throw new Error("No pending consent form for a verified household.");
    console.log(`Recorded ${decision} for ${scope} consent.`);
  } else if (action === "consent-queue") {
    const items = store.pilot.pendingConsents();
    console.log(JSON.stringify(items, null, 2));
  } else if (action === "export-form") {
    if (!UUID.test(subject) || !["core", "photo"].includes(scope) || !reference) {
      throw new Error("Usage: node server/operator.js export-form CHILD_UUID core|photo PRIVATE_OUTPUT_PATH");
    }
    const form = store.pilot.pendingConsentForm(subject, scope);
    if (!form) throw new Error("No pending form matches this child and scope.");
    try {
      writeFileSync(reference, form, { flag: "wx", mode: 0o600 });
      console.log("Exported the consent form to the specified private path.");
    } finally {
      form.fill(0);
    }
  } else if (action === "privacy-queue") {
    console.log(JSON.stringify(store.pilot.pendingPrivacy(), null, 2));
  } else if (action === "export-data") {
    if (!UUID.test(subject) || !scope) throw new Error("Usage: node server/operator.js export-data REQUEST_UUID PRIVATE_OUTPUT_PATH");
    const data = store.pilot.privacyExport(subject);
    if (!data) throw new Error("No open review request matches this identifier.");
    writeFileSync(scope, JSON.stringify(data, null, 2), { flag: "wx", mode: 0o600 });
    console.log("Exported the scoped evidence to the specified private path.");
  } else if (action === "fulfill") {
    if (!UUID.test(subject) || !/^[A-Za-z0-9_-]{1,64}$/.test(scope || "")) {
      throw new Error("Usage: node server/operator.js fulfill REQUEST_UUID VERIFIED_REFERENCE");
    }
    if (!store.pilot.fulfillPrivacy(subject, scope)) throw new Error("No open privacy request matches this identifier.");
    console.log("Verified request fulfilled and restore protections applied.");
  } else if (action === "maintain") {
    const reports = store.pilot.closeWeeks(config.origin);
    store.pilot.expire(config.origin);
    console.log(`Closed weekly reports: ${reports}.`);
  } else {
    throw new Error("Choose migrate, consent-queue, export-form, approve, needs-correction, privacy-queue, export-data, fulfill, or maintain.");
  }
} finally {
  store.close();
}
