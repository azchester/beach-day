"use strict";

const assert = require("node:assert/strict");
const { createCipheriv, createHash, randomBytes } = require("node:crypto");
const { readdirSync } = require("node:fs");
const { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { createBackup, restoreBackup } = require("../server/pilot-backup");
const { openRemovalLedger } = require("../server/removal-ledger");
const { openStore } = require("../server/store");

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "snapdly-recovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const app = join(root, "app"), archives = join(root, "archives");
  await mkdir(app);
  await mkdir(archives);
  const database = join(app, "households.sqlite");
  const pilot = { synthetic: true, ledgerPath: join(root, "ledger.sqlite") };
  return { root, app, database, archives, pilot, key: randomBytes(32) };
}

test("pilot data cannot reopen in legacy mode, including a pilot from before the recovery migration", async t => {
  const { database, pilot } = await fixture(t);
  openStore(database).close();
  const legacyPilot = new DatabaseSync(database);
  legacyPilot.exec("CREATE TABLE pilot_accounts (household_id TEXT PRIMARY KEY, verified_at INTEGER, created_at INTEGER NOT NULL) STRICT");
  legacyPilot.close();
  assert.throws(() => openStore(database), /pilot database/);
  const upgraded = openStore(database, Date.now, pilot);
  await upgraded.pilot.reconcile();
  upgraded.close();
  assert.throws(() => openStore(database), /pilot database/);
});

test("backup stages plaintext only on the application side, including for symlinked paths and interrupted encryption", async t => {
  const { root, app, database, archives, pilot, key } = await fixture(t);
  const store = openStore(database, Date.now, pilot);
  await store.pilot.reconcile();
  store.close();
  const alias = join(archives, "source-alias.sqlite");
  await symlink(database, alias);
  await assert.rejects(createBackup({ database: alias, directory: archives, key, now() {
    const staging = readdirSync(app).filter(name => name.startsWith(".snapdly-"));
    assert.equal(staging.length, 1);
    assert(readdirSync(join(app, staging[0])).includes("snapshot.sqlite"));
    assert.deepEqual(readdirSync(archives), ["source-alias.sqlite"]);
    throw new Error("synthetic interruption");
  } }), /synthetic interruption/);
  assert(!(await readdir(app)).some(name => name.startsWith(".snapdly-")));
  await assert.rejects(createBackup({ database, directory: root, key }), /outside the backup directory/);
  const archiveAlias = join(root, "backup-alias");
  await symlink(app, archiveAlias);
  await assert.rejects(createBackup({ database, directory: archiveAlias, key }), /outside the backup directory/);
  await rm(alias);
  const sealed = await createBackup({ database, directory: archives, key });
  assert.equal((await readFile(sealed)).subarray(0, 8).toString(), "SNAPDLY1");
  assert.equal((await readdir(archives)).length, 1);
});

test("recovery requires the snapshot's own ledger binding before it can publish a database", async t => {
  const { app, database, archives, pilot, key } = await fixture(t);
  const time = Date.now();
  const store = openStore(database, Date.now, pilot);
  store.close(); // A pre-checkpoint pilot file has never verified its authority.
  await assert.rejects(createBackup({ database, directory: archives, key }), /lacks a verified removal ledger checkpoint/);

  // Write the historical encrypted file format using a legitimate unbound synthetic database.
  const nonce = randomBytes(12);
  const header = Buffer.alloc(28);
  header.write("SNAPDLY1");
  header.writeBigUInt64BE(BigInt(time), 8);
  nonce.copy(header, 16);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(header);
  const input = join(archives, "old.backup");
  await writeFile(input, Buffer.concat([header, cipher.update(await readFile(database)), cipher.final(), cipher.getAuthTag()]));
  const authority = openRemovalLedger(pilot.ledgerPath);
  const { id, sequence, head } = authority.snapshot();
  authority.close();
  const output = join(app, "restored.sqlite");
  const options = { input, output, key, pilotOptions: pilot, removalCheckpoint: [id, sequence, head].join(":"),
    provider: { lookup: async () => false } };
  await assert.rejects(restoreBackup(options), /lacks a verified removal ledger checkpoint/);
  await assert.rejects(access(output), { code: "ENOENT" });
  await assert.rejects(restoreBackup({ ...options, output: join(archives, "restored.sqlite") }), /outside the backup directory/);

  const live = openStore(database, Date.now, pilot);
  await live.pilot.reconcile();
  const email = "family@example.test";
  const invite = live.issueInvite(email);
  const household = live.redeemInvite(invite, email, "fixture-hash", email);
  live.pilot.registerHousehold(household, "UTC");
  const cookie = live.startSession(household, time + 10000, null, { kind: "tablet", platform: "Browser" });
  const archive = await createBackup({ database, directory: archives, key });
  live.pilot.revokeDevice(household, live.sessionFor(cookie).device_id, false);
  live.close();
  await restoreBackup({ ...options, input: archive });
  const recovered = openStore(output, Date.now, pilot);
  try {
    assert.equal(recovered.sessionFor(cookie), null);
    assert.equal(recovered.householdByEmail(email).password_hash, "");
    assert.equal(recovered.pilot.recoveryRequired(household), true);
  } finally { recovered.close(); }
});

test("restoring a bound prior-schema backup migrates pending enrollment without changing a confirmed sibling", async t => {
  const { app, database, archives, pilot, key } = await fixture(t);
  const live = openStore(database, Date.now, pilot);
  await live.pilot.reconcile();
  const email = "siblings@example.test";
  const household = live.redeemInvite(live.issueInvite(email), email, "fixture-hash", email);
  live.pilot.registerHousehold(household, "UTC");
  const pending = live.addChild(household, "", "crab");
  const confirmed = live.addChild(household, "", "shell");
  live.close();

  const prior = new DatabaseSync(database);
  let currentCheckpoint;
  try {
    prior.exec("DROP TABLE pilot_pending_profiles; ALTER TABLE pilot_consents DROP COLUMN submission_id");
    const addConsent = prior.prepare(`INSERT INTO pilot_consents
      (child_id, scope, state, notice, submitted_at, confirmed_at, form) VALUES (?, 'core', ?, 'prior-notice', ?, ?, ?)`);
    addConsent.run(pending.id, "pending", Date.now(), null, Buffer.from("%PDF-1.4 synthetic form"));
    addConsent.run(confirmed.id, "confirmed", Date.now(), Date.now(), null);
    const name = prior.prepare("UPDATE children SET nickname = ? WHERE id = ?");
    name.run("Pending fixture", pending.id);
    name.run("Confirmed fixture", confirmed.id);
    const binding = prior.prepare("SELECT * FROM pilot_recovery").get();
    currentCheckpoint = [binding.ledger_id, binding.removal_sequence, binding.removal_head].join(":");
  } finally { prior.close(); }

  const input = await createBackup({ database, directory: archives, key });
  const upgraded = openStore(database, Date.now, pilot);
  try {
    assert.equal(upgraded.child(household, pending.id).nickname, "");
    assert.match(upgraded.pilot.pendingConsentForm(pending.id, "core").submissionId, /^[a-f0-9-]{36}$/);
  } finally { upgraded.close(); }
  const output = join(app, "restored.sqlite");
  await restoreBackup({ input, output, key, pilotOptions: pilot, removalCheckpoint: currentCheckpoint,
    provider: { lookup: async () => false } });
  const recovered = openStore(output, Date.now, pilot);
  try {
    assert.equal(recovered.child(household, pending.id).nickname, "");
    assert.equal(recovered.pilot.consent(pending.id, "core"), "not-submitted");
    assert.equal(recovered.pilot.pendingConsentForm(pending.id, "core"), null);
    assert.equal(recovered.child(household, confirmed.id).nickname, "Confirmed fixture");
    assert.equal(recovered.pilot.consent(confirmed.id, "core"), "confirmed");
  } finally { recovered.close(); }
});

test("restore retires pending signed reviews and email confirmations before reconciling mail receipts", async t => {
  const { app, database, archives, pilot, key } = await fixture(t);
  pilot.emailPlusDelayMs = 60_000;
  const live = openStore(database, Date.now, pilot);
  await live.pilot.reconcile();
  const email = "pending@example.test";
  const household = live.redeemInvite(live.issueInvite(email), email, "fixture-hash", email);
  live.pilot.registerHousehold(household, "UTC");
  const source = new DatabaseSync(database);
  source.prepare("UPDATE pilot_accounts SET verified_at = ? WHERE household_id = ?").run(Date.now(), household);
  const child = live.addChild(household, "", "shell");
  const revision = live.pilot.submitConsent(child.id, "core", Buffer.from("%PDF-synthetic"));
  assert(live.pilot.submitEmailConsent(child.id, "photo", "https://snapdly.example.test"));
  const notification = source.prepare("SELECT delivery_id FROM pilot_consents WHERE child_id = ? AND scope = 'photo'").get(child.id).delivery_id;
  const binding = source.prepare("SELECT * FROM pilot_recovery").get();
  source.close();
  live.close();
  const input = await createBackup({ database, directory: archives, key });
  const output = join(app, "recovered.sqlite");
  const checked = [];
  await restoreBackup({ input, output, key, pilotOptions: pilot,
    removalCheckpoint: [binding.ledger_id, binding.removal_sequence, binding.removal_head].join(":"),
    provider: { async lookup(id) { checked.push(id); return true; } } });
  const recovered = openStore(output, Date.now, pilot);
  try {
    assert(!checked.includes(notification));
    assert.equal(recovered.pilot.approveConsent(child.id, "core", revision), false);
    assert.equal(recovered.pilot.consent(child.id, "photo"), "not-submitted");
    assert.equal(recovered.pilot.deliveryForSend(notification), null);
  } finally { recovered.close(); }
});

test("upgrading invalidates outstanding account links once and preserves new fragment links on restart", async t => {
  const { database, pilot } = await fixture(t);
  let store = openStore(database, Date.now, pilot);
  const email = "upgrade@example.test";
  const id = store.redeemInvite(store.issueInvite(email), email, "fixture-hash", email);
  store.pilot.registerHousehold(id, "UTC");
  store.close();
  const db = new DatabaseSync(database);
  const putToken = db.prepare("INSERT INTO pilot_account_tokens VALUES (?, ?, ?, ?)");
  function seed(kind) {
    const value = randomBytes(32).toString("base64url");
    putToken.run(createHash("sha256").update(value).digest("hex"), id, kind, Date.now() + 60_000);
    return value;
  }
  try {
    db.exec("DROP TABLE pilot_pending_profiles; ALTER TABLE pilot_consents DROP COLUMN submission_id");
    const verify = seed("verify"), reset = seed("reset");
    store = openStore(database, Date.now, pilot);
    assert.ok(!store.pilot.accountLink(verify, "verify"));
    assert.ok(!store.pilot.accountLink(reset, "reset"));
    store.pilot.issueAccountLink(id, email, "verify", "https://snapdly.example.test");
    const delivery = store.pilot.claimDelivery();
    const message = store.pilot.deliveryForSend(delivery.id).message;
    const fresh = message.match(/#verify=([A-Za-z0-9_-]{43})/)[1];
    store.close();
    store = openStore(database, Date.now, pilot);
    assert.equal(store.pilot.accountLink(fresh, "verify").household_id, id);
    store.close();
  } finally { db.close(); }
});
