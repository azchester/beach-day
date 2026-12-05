"use strict";

const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { settings } = require("./settings");
const { openStore } = require("./store");
const { isUuid } = require("./pilot-evidence");
const { operatorIdentity, openAudit } = require("./operator-audit");

const staffRoles = new Map([
  ["invite", "invites"], ["household", "support"], ["entitlement", "support"], ["tutor-health", "support"], ["sign-out-device", "support"],
  ["consent-queue", "consent"], ["export-form", "consent"], ["approve", "consent"], ["needs-correction", "consent"], ["consent-bounce", "consent"],
  ["privacy-queue", "privacy"], ["export-data", "privacy"], ["fulfill", "privacy"]
]);

async function operatorAction({ store, identity, audit, origin, output = process.stdout }, action, args) {
  const role = staffRoles.get(action);
  if (!role) throw new Error("Choose a staff action from " + [...staffRoles.keys()].join(", ") + ".");
  const pilot = store.pilot;
  const [subject, scope, reference, submissionId] = args;
  const consentScope = role === "consent" && ["core", "photo"].includes(scope) ? scope : null;
  const auditReference = role === "support" ? args.at(-1) : role === "privacy" ? subject : role === "consent" && action !== "consent-bounce" ? reference : scope;
  const id = audit.begin({
    actor: identity.actor, action, singleUseCase: identity.singleUseCase, scope: consentScope || (role === "invites" ? "household" : role),
    reference: isUuid(auditReference) ? auditReference : null
  });
  if (!identity.roles.includes(role)) {
    audit.finish(id, "denied");
    throw new Error("This operator role does not permit the requested action.");
  }
  let notice;
  let response;
  let exportedRevision;
  try {
    await pilot.reconcile();
    if (role === "privacy" && isUuid(subject)) {
      const actualScope = pilot.privacyScope(subject);
      if (actualScope) audit.setScope(id, actualScope);
    }
    if (role === "support") {
      if (!isUuid(args.at(-1))) throw new Error("Provide an opaque support case UUID.");
      if (action === "entitlement") {
        const [household,child,plan,tutor,caseId] = args;
        if (!isUuid(caseId) || !["on","off"].includes(tutor) || !pilot.setAccess(household,child,plan,tutor === "on")) {
          throw new Error("Provide HOUSEHOLD_UUID CHILD_UUID pilot|all-access|free on|off CASE_UUID.");
        }
        response = "Updated activity access for the selected child.\n";
      } else if (action === "tutor-health") {
        const from=Date.parse(args[0]), to=Date.parse(args[1]);
        const usage = args.length === 4 && args[2] === "--usage";
        if ((!usage && args.length !== 3) || !Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new Error("Provide START_ISO END_ISO CASE_UUID.");
        response=JSON.stringify(usage ? pilot.lessonUsage(from,to) : pilot.lessonMetrics(from,to),null,2)+"\n";
      } else if (action === "household") {
        const household = store.householdByEmail(String(subject).trim().toLowerCase());
        response = JSON.stringify(household ? { id: household.id, email: household.email,
          ...pilot.account(household.id), devices: pilot.devices({ household_id: household.id })
        } : null) + "\n";
      } else {
        if (!isUuid(subject) || !isUuid(scope) || !pilot.devices({ household_id: subject }).some(device => device.id === scope)) {
          throw new Error("No active device matches this household.");
        }
        pilot.revokeDevice(subject, scope, false);
        response = "Device signed out.\n";
      }
    } else if (action === "invite") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject || "") || !isUuid(scope)) throw new Error("Provide a caregiver email and an opaque case UUID.");
      response = `${origin}/#invite=${store.issueInvite(subject)}\n`;
    } else if (action === "consent-bounce") {
      if (!isUuid(subject) || !isUuid(scope)) throw new Error("Provide the bounced delivery UUID and an opaque case UUID.");
      const restricted = await pilot.restrictBouncedConsent(subject);
      if (!restricted) throw new Error("No current consent matches the bounced delivery.");
      audit.setScope(id, restricted);
      response = "Restricted the affected permission. Ask the caregiver to confirm through signed-form review.\n";
    } else if (action === "approve" || action === "needs-correction") {
      if (!isUuid(subject) || !consentScope || !isUuid(reference) || !isUuid(submissionId)) {
        throw new Error("Provide CHILD_UUID core|photo CASE_UUID REVIEWED_SUBMISSION_UUID from the form export.");
      }
      const decision = action === "approve" ? "confirmed" : "needs-correction";
      const result = pilot.approveConsent(subject, consentScope, submissionId, decision);
      if (!result) throw new Error("The reviewed submission is no longer pending. Export and review the current form.");
      notice = result.notice;
      response = `Recorded ${decision} for ${consentScope} consent.\n`;
    } else if (action === "export-form") {
      if (!isUuid(subject) || !consentScope || !isUuid(reference)) throw new Error("Provide CHILD_UUID core|photo CASE_UUID.");
      const form = pilot.pendingConsentForm(subject, consentScope);
      if (!form) throw new Error("No pending form matches this child and scope.");
      // The stream can retain the bytes until the write callback. The named operator owns redirection.
      await new Promise((resolve, reject) => output.write(form.bytes, error => error ? reject(error) : resolve()))
        .finally(() => form.bytes.fill(0));
      exportedRevision = form.submissionId;
    } else if (action === "export-data") {
      if (!isUuid(subject)) throw new Error("Provide REQUEST_UUID.");
      const data = pilot.privacyExport(subject);
      if (!data) throw new Error("No open review request matches this identifier.");
      await new Promise((resolve, reject) => output.write(JSON.stringify(data, null, 2) + "\n", error => error ? reject(error) : resolve()));
    } else if (action === "fulfill") {
      if (!isUuid(subject)) throw new Error("Provide the UUID of the verified privacy request.");
      if (!await pilot.fulfillPrivacy(subject)) throw new Error("No open privacy request matches this identifier.");
      response = "Verified request fulfilled and restore protections applied.\n";
    } else {
      const items = action === "consent-queue" ? pilot.pendingConsents() : pilot.pendingPrivacy();
      response = JSON.stringify(items, null, 2) + "\n";
    }
  } catch (error) {
    audit.finish(id, "failed");
    throw error;
  }
  audit.finish(id, "completed", notice);
  if (response) output.write(response);
  return exportedRevision;
}

function openOperator(config, resolveIdentity = () => operatorIdentity({
    synthetic: config.pilot.synthetic,
    policy: process.env.SNAPDLY_OPERATOR_POLICY
  })) {
  const identity = resolveIdentity();
  const auditLocation = process.env.SNAPDLY_OPERATOR_AUDIT;
  if (!auditLocation && !config.pilot.synthetic) throw new Error("Set SNAPDLY_OPERATOR_AUDIT to the restricted audit database.");
  const auditPath = resolve(auditLocation || `${config.database}.audit`);
  if ([config.database, config.pilot.ledgerPath].includes(auditPath)) throw new Error("Use a separate operator audit database.");
  const store = openStore(config.database, Date.now, config.pilot);
  let audit;
  try {
    audit = openAudit(auditPath);
  } catch (error) {
    store.close();
    throw error;
  }
  return {
    identity: () => {
      const current = resolveIdentity();
      if (current.actor !== identity.actor) throw new Error("Staff identity changed.");
      return current;
    },
    run(action, args, output) {
      return operatorAction({ store, identity: this.identity(), audit, origin: config.origin, output }, action, args);
    },
    close() { audit.close(); store.close(); }
  };
}

async function main() {
  process.umask(0o077);
  const config = settings();
  if (!config.pilot) throw new Error("Set SNAPDLY_PILOT=1 for operator actions.");
  const [action, ...args] = process.argv.slice(2);
  if (action === "migrate" || action === "maintain") {
    // Infrastructure service identity runs maintenance. The staff wrapper only exposes staff commands.
    const store = openStore(config.database, Date.now, config.pilot);
    try {
      await store.pilot.reconcile();
      if (action === "migrate") {
        store.checkpoint();
        console.log("Pilot schema and removal ledger are ready.");
      } else {
        const reports = store.pilot.closeWeeks(config.origin);
        store.pilot.expire(config.origin);
        console.log(`Closed weekly reports: ${reports}.`);
      }
    } finally {
      store.close();
    }
    return;
  }
  if (action === "dashboard") {
    const { startDashboard } = require("./staff/dashboard");
    await startDashboard(config, openOperator);
    return;
  }
  if (action === "signed-invite") {
    const { readSignedInvite } = require("./signed-invite");
    const signed = readSignedInvite(config.origin);
    const operator = openOperator(config, () => signed.identity);
    try { await operator.run("invite", signed.args); } finally { operator.close(); }
    return;
  }
  const operator = openOperator(config);
  try {
    if (action === "invite") args.unshift(readFileSync(0, "utf8").trim().toLowerCase());
    const exportedRevision = await operator.run(action, args);
    if (exportedRevision) process.stderr.write(`Reviewed submission ID: ${exportedRevision}\n`);
  } finally {
    operator.close();
  }
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = { operatorAction, openOperator };
