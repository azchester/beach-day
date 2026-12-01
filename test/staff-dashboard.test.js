"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, rm } = require("node:fs/promises");
const { once } = require("node:events");
const { randomBytes, randomUUID } = require("node:crypto");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { dashboard } = require("../server/staff/dashboard");
const { openStore } = require("../server/store");
const { openAudit } = require("../server/operator-audit");
const { operatorAction } = require("../server/operator");

test("Named staff use a single-use code, scoped actions and case audit separately from caregiver access", async t => {
  const dir = await mkdtemp(join(tmpdir(), "snapdly-staff-"));
  let time = Date.now();
  const now = () => time;
  const file = join(dir, "households.sqlite");
  const auditFile = join(dir, "audit.sqlite");
  const store = openStore(file, now, { synthetic: true, ledgerPath: join(dir, "ledger"), mailKey: randomBytes(32) });
  const audit = openAudit(auditFile, now);
  const identity = { actor: "emily", roles: ["support", "invites"] };
  const { server, code } = dashboard({ identity: () => identity, run(action, args, output) {
    return operatorAction({ store, identity, audit, origin: "https://snapdly.example.test", output }, action, args);
  } }, now);
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const db = new DatabaseSync(file);
  const log = new DatabaseSync(auditFile);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close(); log.close(); audit.close(); store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const post = (path, credential, data = {}, source = origin) => fetch(origin + path, { method: "POST", headers: {
    Origin: source, "Content-Type": "application/json", Authorization: "Bearer " + credential,
    Cookie: "beach_day_session=caregiver"
  }, body: JSON.stringify(data) });
  assert.equal((await post("/action", "", { action: "privacy-queue", args: [] })).status, 401);
  assert.equal((await post("/session", code, {}, "https://snapdly.example.test")).status, 403);
  const signedResponse = await post("/session", code);
  assert.equal(Number(signedResponse.headers.get("x-staff-session-ttl")), 15 * 60_000);
  const signed = await signedResponse.json();
  assert.equal(signed.actor, identity.actor);
  assert.equal((await post("/session", code)).status, 401);
  const run = (action, args, confirmed = false) => post("/action", signed.key, { action, args, confirmed });
  assert.equal((await run("consent-queue", [])).status, 403);
  const caseId = randomUUID(), email = "household@example.test";
  const invitation = (await (await run("invite", [email, caseId])).json()).result;
  const household = store.redeemInvite(new URL(invitation).hash.slice(8), email, "private hash", email);
  assert.ok(household);
  store.pilot.registerHousehold(household, "America/New_York");
  const child = store.addChild(household, "", "shell");
  assert.equal(store.renameChild(household, child.id, "Private child"), false);
  const caregiverToken = store.startSession(household, time + 15000, null, { kind: "tablet", platform: "iPad" });
  const info = await (await run("household", [email, caseId])).json();
  assert.equal(info.result.timeZone, "America/New_York");
  assert.equal(info.result.id, household);
  assert.equal(info.result.devices.length, 1);
  assert.doesNotMatch(JSON.stringify(info), /Private child|private hash/);
  const device = info.result.devices[0].id;
  assert.equal((await run("sign-out-device", [household, device, caseId])).status, 400);
  assert.equal((await run("sign-out-device", [randomUUID(), device, caseId], true)).status, 400);
  assert.equal((await run("sign-out-device", [household, device, caseId], true)).status, 200);
  assert.equal(store.sessionFor(caregiverToken), null);

  identity.roles = ["consent", "privacy"];
  assert.equal((await run("household", [email, caseId])).status, 403);
  db.prepare("UPDATE pilot_accounts SET verified_at = ? WHERE household_id = ?").run(time, household);
  store.pilot.submitConsent(child.id, "core", Buffer.from("%PDF-sample"));
  const queue = await (await run("consent-queue", [])).json();
  assert.equal(queue.result[0].childId, child.id);
  const download = await run("export-form", [child.id, "core", caseId]);
  assert.match(download.headers.get("content-disposition"), /attachment/);
  assert.equal(await download.text(), "%PDF-sample");
  const firstRevision = download.headers.get("x-reviewed-submission");
  assert.ok(firstRevision);
  assert.equal((await run("approve", [child.id, "core", caseId], true)).status, 400);
  store.pilot.submitConsent(child.id, "core", Buffer.from("%PDF-replacement"));
  for (const decision of ["approve", "needs-correction"]) {
    assert.equal((await run(decision, [child.id, "core", caseId, firstRevision], true)).status, 409);
  }
  const replacement = await run("export-form", [child.id, "core", caseId]);
  assert.equal(await replacement.text(), "%PDF-replacement");
  const revision = replacement.headers.get("x-reviewed-submission");
  assert.ok(revision && revision !== firstRevision);
  assert.equal((await run("approve", [child.id, "core", caseId, revision], true)).status, 200);
  assert.equal(store.renameChild(household, child.id, "Private child"), true);
  assert.deepEqual((await (await run("privacy-queue", [])).json()).result, []);
  const review = store.pilot.createPrivacy({ household_id: household, email }, child.id, "review");
  const reviews = (await (await run("privacy-queue", [])).json()).result;
  assert.equal(reviews[0].id, review.id);
  assert.equal((await run("export-data", [review.id])).status, 400);
  const verifiedExport = await run("export-data", [review.id], true);
  assert.equal(verifiedExport.status, 200);
  assert.equal((await verifiedExport.json()).profiles[0].nickname, "Private child");
  assert.equal((await run("fulfill", [review.id], true)).status, 200);
  assert.deepEqual((await (await run("privacy-queue", [])).json()).result, []);
  const history = log.prepare("SELECT actor,action,outcome,reference FROM operator_audit ORDER BY rowid").all();
  assert.ok(history.every(row => row.actor === "emily"));
  assert.ok(history.some(row => row.action === "sign-out-device" && row.outcome === "completed" && row.reference === caseId));
  assert.doesNotMatch(JSON.stringify(history), /household@example|Private child|%PDF/);
  time += 15 * 60_000;
  assert.equal((await run("privacy-queue", [])).status, 401);
});
