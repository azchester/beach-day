"use strict";

const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { copyFile, mkdtemp, rm } = require("node:fs/promises");
const { userInfo, tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { operatorAction } = require("../server/operator");
const { operatorIdentity, openAudit } = require("../server/operator-audit");
const { createDeliveryWorker } = require("../server/pilot-mail");
const { openRemovalLedger, remoteRemovalLedger, validateSnapshot } = require("../server/removal-ledger");
const { openStore } = require("../server/store");
const { settings } = require("../server/settings");
const { createRemovalService } = require("../services/removal-ledger");

const origin = "http://snapdly.example.test";
const time = Date.parse("2026-11-29T18:00:00Z");
const secret = () => randomBytes(32).toString("hex");

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "snapdly-hardening-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return {
    directory, database: join(directory, "pilot.sqlite"),
    pilot: { synthetic: true, ledgerPath: join(directory, "removals.sqlite"), mailKey: randomBytes(32) }
  };
}

function household(store, email = "owner@example.test") {
  const invite = store.issueInvite(email);
  const id = store.redeemInvite(invite, email, "synthetic-password-hash", email);
  store.pilot?.registerHousehold(id, "UTC");
  return id;
}

test("the single-service pilot fulfills removal and binds its local records across restarts", async t => {
  const { database } = await fixture(t);
  const env = {
    NODE_ENV: "production", SNAPDLY_PILOT: "1", SNAPDLY_ORIGIN: "https://pilot.example.test",
    SNAPDLY_LOCAL_REMOVALS: "1", SNAPDLY_DB: database, SNAPDLY_ACCOUNT_MAIL_KEY: secret(),
    SNAPDLY_RESEND_FROM: "pilot@example.test", RESEND_API_KEY: secret()
  };
  const config = settings(env);
  assert.equal(config.mail.resend.database, database + ".mail");
  assert.throws(() => settings({ ...env, HOST: "0.0.0.0" }), /loopback pilot/);
  let store = openStore(database, () => time, config.pilot);
  try {
    await store.pilot.reconcile();
    const email = "owner@example.test";
    const id = household(store, email);
    const request = store.pilot.createPrivacy({ household_id: id, email }, null, "remove");
    assert.equal(await store.pilot.fulfillPrivacy(request.id), true);
    assert.equal(store.householdByEmail(email), undefined);
    store.close();
    store = openStore(database, () => time, config.pilot);
    await store.pilot.reconcile();
    assert.equal(store.householdByEmail(email), undefined);
  } finally {
    store.close();
  }
  await rm(config.pilot.ledgerPath);
  assert.throws(() => openStore(database, () => time, config.pilot), /Removal ledger is missing/);
});

test("SQLite scopes session and device changes to their household and preserves their deletion behavior", async t => {
  const { database, pilot } = await fixture(t);
  const beta = openStore(database, () => time);
  const first = household(beta), second = household(beta, "other@example.test");
  const a = beta.addChild(first, "A", "crab");
  const b = beta.addChild(second, "B", "crab");
  const betaToken = beta.startSession(first, time);
  beta.switchSession(beta.sessionFor(betaToken), a.id, 0);
  beta.close();

  const store = openStore(database, () => time, pilot);
  const sql = new DatabaseSync(database);
  try {
    const one = store.startSession(first, time, null, { kind: "tablet", platform: "Browser" });
    const two = store.startSession(second, time, null, { kind: "tablet", platform: "Browser" });
    const deviceA = store.sessionFor(one).device_id, deviceB = store.sessionFor(two).device_id;
    assert.throws(() => store.switchSession(store.sessionFor(one), b.id, 0), /same household/);
    assert.throws(() => sql.prepare("UPDATE sessions SET device_id = ? WHERE device_id = ?").run(deviceB, deviceA), /same household/);
    assert.throws(() => sql.prepare("INSERT INTO sessions VALUES (?, ?, ?, 0, ?, ?)").run("bad", first, b.id, time, deviceA), /same household/);
    assert.throws(() => sql.prepare("INSERT INTO pilot_device_children VALUES (?, ?, ?)").run(deviceA, b.id, time), /same household/);
    const rotated = store.switchSession(store.sessionFor(one), a.id, 0);
    assert.equal(store.sessionFor(one), null);
    assert.equal(store.sessionFor(rotated).device_id, deviceA);
    assert.throws(() => sql.prepare("UPDATE pilot_device_children SET child_id = ?").run(b.id), /same household/);
    assert.throws(() => sql.prepare("UPDATE children SET household_id = ? WHERE id = ?").run(second, a.id), /cannot change/);
    assert.throws(() => sql.prepare("UPDATE pilot_devices SET household_id = ? WHERE id = ?").run(second, deviceA), /cannot change/);
    sql.prepare("DELETE FROM children WHERE id = ?").run(a.id);
    assert.equal(store.sessionFor(rotated).child_id, null);
    assert.equal(sql.prepare("SELECT * FROM pilot_device_children").all().length, 0);
    store.pilot.revokeDevice(first, deviceA, false);
    assert.equal(store.sessionFor(rotated), null);
    assert.equal(store.sessionFor(two).household_id, second);
  } finally { sql.close(); store.close(); }
});

test("Migration stops on existing beta or pilot tenant mismatches before writing outbox changes", async t => {
  const { database, pilot } = await fixture(t);
  const beta = openStore(database, () => time);
  const first = household(beta), second = household(beta, "other@example.test");
  const child = beta.addChild(second, "B", "crab");
  beta.close();
  const sql = new DatabaseSync(database);
  try {
    sql.exec("DROP TRIGGER sessions_scope_insert");
    sql.prepare("INSERT INTO sessions VALUES (?, ?, ?, 0, ?)").run("bad", first, child.id, time);
    assert.throws(() => openStore(database, () => time, pilot), /sessions has 1 child\/household mismatch/);
    assert.equal(sql.prepare("SELECT name FROM sqlite_master WHERE name = 'pilot_deliveries'").get(), undefined);
    sql.exec("DELETE FROM sessions");
    const initialized = openStore(database, () => time, pilot);
    const device = initialized.pilot.device(first, "tablet", "Browser");
    initialized.close();
    sql.exec("DROP TRIGGER pilot_device_children_scope_insert");
    sql.prepare("INSERT INTO pilot_device_children VALUES (?, ?, ?)").run(device, child.id, time);
    assert.throws(() => openStore(database, () => time, pilot), /pilot_device_children has 1 device\/child household mismatch/);
    sql.exec("DELETE FROM pilot_device_children");
    openStore(database, () => time, pilot).close();
  } finally { sql.close(); }
});

test("Outbox migration reconciles all legacy report IDs and never puts a rewritten account link", async t => {
  const { database, pilot } = await fixture(t);
  const oldStore = openStore(database, () => time, pilot);
  const owner = household(oldStore);
  oldStore.close();
  const sql = new DatabaseSync(database);
  t.after(() => sql.close());
  sql.exec(`DROP INDEX pilot_deliveries_one_report;
    ALTER TABLE pilot_deliveries DROP COLUMN sealed_message;
    ALTER TABLE pilot_deliveries DROP COLUMN account_token_hash;
    ALTER TABLE pilot_deliveries DROP COLUMN lookup_until;`);
  const report = randomUUID();
  sql.prepare("INSERT INTO pilot_reports VALUES (?, ?, ?, 'weekly', '', '2026-11-16', '2026-11-16', '2026-11-22', ?, '{}')")
    .run(report, owner, randomUUID(), time);
  const insert = sql.prepare("INSERT INTO pilot_deliveries (id, household_id, report_id, recipient, subject, message, state, next_try, attempts) VALUES (?, ?, ?, 'owner@example.test', ?, ?, ?, ?, ?)");
  const canonical = randomUUID(), accepted = randomUUID(), legacySent = randomUUID(), legacyUnknown = randomUUID(), privacy = randomUUID();
  insert.run(canonical, owner, report, "A report is ready", "Original report link", "failed", time, 1);
  insert.run(accepted, owner, report, "A report is ready", "Other original report link", "sending", time + 60_000, 1);
  insert.run(legacySent, owner, null, "Verify your Snapdly email address", "https://example.test/?verify=old-one", "failed", time, 1);
  insert.run(legacyUnknown, owner, null, "Reset your snapdly password", "https://example.test/?reset=old-two", "queued", time, 0);
  insert.run(privacy, owner, null, "Privacy notice", "A generic notice", "queued", time, 0);
  const store = openStore(database, () => time, pilot);
  t.after(() => store.close());
  assert.throws(() => insert.run(randomUUID(), owner, report, "A report is ready", "Duplicate", "queued", time, 0), /UNIQUE/);
  assert.equal(sql.prepare("SELECT message FROM pilot_deliveries WHERE id = ?").get(legacySent).message, "");
  assert.equal(sql.prepare("SELECT message FROM pilot_deliveries WHERE id = ?").get(legacyUnknown).message, "");
  const lookups = [], sends = [];
  const worker = createDeliveryWorker(store.pilot, {
    async lookup(id) { lookups.push(id); return id === accepted || id === legacySent; },
    async send(message) { sends.push(message.id); }
  });
  await worker.drain();
  assert(lookups.includes(canonical) && lookups.includes(accepted) && lookups.includes(legacySent) && lookups.includes(legacyUnknown));
  assert.deepEqual(sends, [privacy]);
  assert.deepEqual(sql.prepare("SELECT id FROM pilot_deliveries WHERE state = 'sent' ORDER BY rowid").all().map(row => row.id),
    [canonical, legacySent, privacy]);
});

test("Encrypted account payloads expire, clear after acceptance, and reconcile across process opens", async t => {
  const { database, pilot } = await fixture(t);
  let now = time;
  let store = openStore(database, () => now, pilot);
  const owner = household(store);
  store.pilot.issueAccountLink(owner, "owner@example.test", "verify", origin);
  const inspection = new DatabaseSync(database);
  t.after(() => inspection.close());
  const getDelivery = () => inspection.prepare("SELECT * FROM pilot_deliveries WHERE subject LIKE 'Verify%'").get();
  const job = getDelivery();
  const accepted = new Map();
  const provider = { async lookup(id) { return accepted.has(id); }, async send(payload) { accepted.set(payload.id, payload); } };
  await assert.rejects(createDeliveryWorker(store.pilot, provider).sendOne({
    afterProviderAccept() { throw new Error("worker crashed"); }
  }), /worker crashed/);
  const token = accepted.get(job.id).message.split("#verify=")[1];
  assert.equal(job.message, "");
  assert(job.sealed_message.byteLength > 16 && !Buffer.from(job.sealed_message).includes(Buffer.from(token)));
  assert.equal(inspection.prepare("SELECT hash FROM pilot_account_tokens").get().hash, createHash("sha256").update(token).digest("hex"));
  store.close();
  now += 60_001;
  store = openStore(database, () => now, pilot);
  t.after(() => store.close());
  await createDeliveryWorker(store.pilot, { ...provider, async send() { assert.fail("accepted mail was put again"); } }).drain();
  assert.equal(getDelivery().state, "sent");
  assert.equal(getDelivery().sealed_message, null);
  assert(store.pilot.consumeAccountLink(token, "verify"));
  await createDeliveryWorker(store.pilot, provider).drain();

  store.pilot.issueAccountLink(owner, "owner@example.test", "reset", origin);
  const reset = inspection.prepare("SELECT id FROM pilot_deliveries WHERE subject LIKE 'Reset%'").get();
  const crossing = createDeliveryWorker(store.pilot, {
    async lookup() { now += 30 * 60_000; return false; },
    async send() { assert.fail("expired token mail was sent"); }
  });
  assert.equal(await crossing.sendOne(), true);
  store.pilot.expire(origin);
  assert.equal(inspection.prepare("SELECT * FROM pilot_deliveries WHERE id = ?").get(reset.id), undefined);
  assert.equal(inspection.prepare("SELECT * FROM pilot_account_tokens").all().length, 0);
});

test("Operator audit attributes actions and consent decisions without retaining form, token, email or child ID", async t => {
  const { directory, database, pilot } = await fixture(t);
  const store = openStore(database, () => time, pilot);
  const auditFile = join(directory, "audit.sqlite");
  const audit = openAudit(auditFile, () => time);
  t.after(() => { audit.close(); store.close(); });
  const identity = operatorIdentity({ synthetic: true }, { SUDO_USER: "forged" });
  const rows = new DatabaseSync(auditFile, { readOnly: true });
  t.after(() => rows.close());
  const owner = household(store);
  const appDb = new DatabaseSync(database);
  appDb.prepare("UPDATE pilot_accounts SET verified_at = ? WHERE household_id = ?").run(time, owner);
  t.after(() => appDb.close());
  const child = store.addChild(owner, "Hidden child", "shell");
  const form = Buffer.from("%PDF-Synthetic secret");
  store.pilot.submitConsent(child.id, "core", form, "snapdly-pilot-2");
  const caseId = randomUUID();
  const output = { write(value, done) { if (done) { assert.deepEqual(value, form); done(); } } };
  const run = (action, args) => operatorAction({ store, identity, audit, output, origin }, action, args);
  await run("invite", ["invitee@example.test", randomUUID()]);
  await operatorAction({ store, identity: { ...identity, roles: ["invites"] }, audit, output, origin }, "approve",
    [child.id, "core", caseId]).then(() => assert.fail("consent role check bypassed"), error => assert.match(error.message, /role/));
  const revision = await run("export-form", [child.id, "core", caseId]);
  await run("needs-correction", [child.id, "core", caseId, revision]);
  assert.equal(store.pilot.consent(child.id, "core"), "needs-correction");
  store.pilot.submitConsent(child.id, "core", form, "snapdly-pilot-2");
  await assert.rejects(run("approve", [child.id, "core", caseId, revision]), /no longer pending/);
  const replacement = await run("export-form", [child.id, "core", caseId]);
  assert.notEqual(replacement, revision);
  await run("approve", [child.id, "core", caseId, replacement]);
  assert.equal(store.pilot.consent(child.id, "core"), "confirmed");
  assert.equal(store.pilot.consent(child.id, "photo"), "not-submitted");
  assert.equal(appDb.prepare("SELECT form FROM pilot_consents WHERE child_id = ?").get(child.id).form, null);
  const items = rows.prepare("SELECT * FROM operator_audit ORDER BY rowid").all();
  assert.deepEqual(items.map(row => row.outcome), ["completed", "denied", "completed", "completed", "failed", "completed", "completed"]);
  assert(items.every(row => row.actor === `synthetic:${userInfo().username}` && row.at === time));
  assert.equal(items.at(-1).reference, caseId);
  assert.equal(items.at(-1).scope, "core");
  assert.equal(items.at(-1).notice, "snapdly-pilot-2");
  for (const sensitive of [child.id, "Hidden child", "Synthetic secret", "invitee@example.test", "#invite="]) {
    assert(!JSON.stringify(items).includes(sensitive));
  }
  const entitlement = [owner, child.id, "free", "off", caseId];
  const other = { ...identity, roles: ["invites"] };
  await assert.rejects(operatorAction({ store, identity: other, audit, output, origin }, "entitlement", entitlement), /role/);
  await run("entitlement", entitlement);
  assert.equal(appDb.prepare("SELECT plan FROM pilot_access WHERE child=?").get(child.id).plan, "free");
  await run("tutor-health", ["2026-11-01", "2026-11-30", caseId]);
  const support = rows.prepare("SELECT action,outcome,reference FROM operator_audit WHERE scope='support' ORDER BY rowid").all();
  assert.deepEqual(support.map(r => [r.action,r.outcome]), [
    ["entitlement","denied"], ["entitlement","completed"], ["tutor-health","completed"]
  ]);
  assert.ok(support.every(r => r.reference === caseId));
});

test("Off-host ledger acknowledges only durable changes and rejects stale, empty or missing state", async t => {
  const { directory } = await fixture(t);
  const path = join(directory, "authority.sqlite");
  const witnessPath = join(directory, "independent.sqlite");
  const ledger = openRemovalLedger(path, { witnessPath, initialize: true });
  const identity = ledger.snapshot().id;
  const stale = join(directory, "stale.sqlite");
  await copyFile(path, stale);
  const readToken = secret(), writeToken = secret();
  const authority = createRemovalService({ ledger, readToken, writeToken });
  authority.listen(0, "127.0.0.1");
  await once(authority, "listening");
  let closed = false;
  const close = async () => {
    if (!closed) await new Promise(resolve => authority.close(resolve));
    closed = true;
  };
  t.after(close);
  const config = { origin: `http://127.0.0.1:${authority.address().port}`, id: identity, readToken, writeToken };
  const client = remoteRemovalLedger(config);
  const record = { id: randomUUID(), household_id: randomUUID(), child_id: randomUUID(), action: "remove", verified_at: time };
  await assert.rejects(remoteRemovalLedger({ ...config, writeToken: readToken }).append(record), /could not confirm/);
  assert.equal((await client.snapshot()).sequence, 0);
  const applied = await client.append(record);
  assert.equal(applied.sequence, 1);
  assert.equal((await client.append(record)).head, applied.head);
  await close();
  const current = openRemovalLedger(path, { witnessPath });
  assert.equal(current.snapshot().head, applied.head);
  assert.equal(current.prune(time), 0);
  assert.equal(current.prune(time + 1), 1);
  const pruned = current.snapshot();
  assert.deepEqual(pruned.records, []);
  assert.equal(pruned.sequence, applied.sequence);
  assert.equal(pruned.head, applied.head);
  assert.throws(() => validateSnapshot(pruned), /predates retained removal history/);
  validateSnapshot(pruned, { ledger_id: identity, removal_sequence: applied.sequence, removal_head: applied.head });
  current.close();
  assert.throws(() => openRemovalLedger(stale, { witnessPath }), /disagrees with the independent witness/);
  assert.throws(() => openRemovalLedger(join(directory, "missing"), { witnessPath }), /ledger is missing/);
  assert.throws(() => openRemovalLedger(path, { witnessPath: join(directory, "missing") }), /witness is missing/);
});
