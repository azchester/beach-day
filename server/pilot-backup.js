"use strict";

const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");
const { link, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } = require("node:fs/promises");
const { dirname, isAbsolute, join, relative, resolve, sep } = require("node:path");
const { DatabaseSync, backup } = require("node:sqlite");
const { openStore } = require("./store");
const { settings } = require("./settings");
const { localDataPath } = require("./local-data");
const { DAY, isUuid } = require("./pilot-evidence");
const { acceptedDelivery, localMailProvider, previewProvider } = require("./pilot-mail");

const MAGIC = Buffer.from("SNAPDLY1");
const HEADER = MAGIC.length + 8 + 12;
const TAG = 16;
const MAX_AGE = 30 * DAY;
const BACKUP_NAME = /^snapdly-\d{13}-[a-f0-9]{16}\.backup$/;

function keyFromEnvironment(value) {
  const key = typeof value === "string" && /^[a-f\d]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
  if (!key) throw new Error("Set SNAPDLY_BACKUP_KEY to 32 bytes encoded as 64 hexadecimal characters.");
  return key;
}

function seal(plaintext, key, now) {
  const nonce = randomBytes(12);
  const header = Buffer.alloc(HEADER);
  MAGIC.copy(header);
  header.writeBigUInt64BE(BigInt(now), MAGIC.length);
  nonce.copy(header, MAGIC.length + 8);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(header);
  const sealed = [header, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()];
  return Buffer.concat(sealed);
}

function open(sealed, key, now) {
  const header = sealed.subarray(0, HEADER);
  if (sealed.length < HEADER + TAG || !MAGIC.equals(header.subarray(0, MAGIC.length))) throw new Error("Backup format is unrecognized.");
  const created = Number(header.readBigUInt64BE(MAGIC.length));
  if (created > now + 60_000 || created <= now - MAX_AGE) throw new Error("Backup is outside the 30-day restore window.");
  const decipher = createDecipheriv("aes-256-gcm", key, header.subarray(MAGIC.length + 8));
  decipher.setAAD(header);
  decipher.setAuthTag(sealed.subarray(-TAG));
  return Buffer.concat([decipher.update(sealed.subarray(HEADER, -TAG)), decipher.final()]);
}

async function withTemporary(directory, work) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(join(directory, ".snapdly-"));
  try { return await work(temporary); } finally { await rm(temporary, { recursive: true, force: true }); }
}

async function appDirectoryOutsideBackups(appDirectory, backupDirectory) {
  const appPath = await realpath(appDirectory);
  const backupPath = await realpath(backupDirectory);
  const fromBackup = relative(backupPath, appPath);
  if (!isAbsolute(fromBackup) && fromBackup !== ".." && !fromBackup.startsWith(".." + sep)) {
    throw new Error("Keep the application database and plaintext staging outside the backup directory.");
  }
  return appPath;
}

function requireBoundSnapshot(path) {
  const snapshot = new DatabaseSync(path, { readOnly: true });
  try {
    const hasRecovery = snapshot.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'pilot_recovery'").get();
    const binding = hasRecovery && snapshot.prepare("SELECT * FROM pilot_recovery WHERE singleton = 1").get();
    if (!isUuid(binding?.ledger_id) || !Number.isSafeInteger(binding.removal_sequence) || binding.removal_sequence < 0 ||
      !/^[a-f0-9]{64}$/.test(binding.removal_head)) {
      throw new Error("The snapshot lacks a verified removal ledger checkpoint. Reconcile the live pilot before taking a new backup.");
    }
  } finally {
    snapshot.close();
  }
}

async function createBackup({ database, directory, key, now = Date.now }) {
  const databasePath = await realpath(database);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const appDirectory = await appDirectoryOutsideBackups(dirname(databasePath), directory);
  // The raw SQLite snapshot stays on the app volume. Only the sealed bytes leave it.
  return withTemporary(appDirectory, async temporary => {
    const source = new DatabaseSync(databasePath, { readOnly: true });
    const snapshot = join(temporary, "snapshot.sqlite");
    try { await backup(source, snapshot); } finally { source.close(); }
    requireBoundSnapshot(snapshot);
    const bytes = await readFile(snapshot);
    const time = now();
    try {
      return await withTemporary(directory, async staging => {
        const filename = join(directory, `snapdly-${time}-${randomBytes(8).toString("hex")}.backup`);
        const sealed = join(staging, "sealed");
        await writeFile(sealed, seal(bytes, key, time), { mode: 0o600, flag: "wx", flush: true });
        await link(sealed, filename);
        return filename;
      });
    } finally {
      bytes.fill(0);
    }
  });
}

async function restoreBackup({ input, output, pilotOptions, removalCheckpoint, provider, receiptCanary, key, now = Date.now }) {
  const [ledgerId, sequence, head, ...extra] = (removalCheckpoint || "").split(":");
  if (!isUuid(ledgerId) || !/^\d+$/.test(sequence) || !/^[a-f0-9]{64}$/.test(head) || extra.length) {
    throw new Error("Restore requires the current independent removal checkpoint (ID:SEQUENCE:HEAD).");
  }
  if (!pilotOptions?.remoteLedger && (!pilotOptions?.synthetic || !pilotOptions.ledgerPath
    || resolve(pilotOptions.ledgerPath) === resolve(output))) {
    throw new Error("Restore requires a separate authoritative removal ledger.");
  }
  if (resolve(input) === resolve(output)) throw new Error("Restore requires a new database path.");
  if (!provider || (!pilotOptions.synthetic && !isUuid(receiptCanary))) {
    throw new Error("Restore requires the authoritative mail acceptance lookup and a known accepted receipt canary.");
  }
  await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const appDirectory = await appDirectoryOutsideBackups(dirname(output), dirname(await realpath(input)));
  return withTemporary(appDirectory, async temporary => {
    const plaintext = open(await readFile(input), key, now());
    const candidate = join(temporary, "restored.sqlite");
    try { await writeFile(candidate, plaintext, { mode: 0o600, flag: "wx" }); } finally { plaintext.fill(0); }
    requireBoundSnapshot(candidate);
    const store = openStore(candidate, now, { ...pilotOptions, requireExistingLedger: true });
    try {
      // Verify before replay, then remove restored bearer credentials and account mail before any delivery can run.
      await store.pilot.reconcile(removalCheckpoint);
      store.pilot.prepareRestore();
      if (receiptCanary && !await provider.lookup(receiptCanary)) throw new Error("The mail receipt canary was not found. Verify current acceptance state.");
      for (const { id } of store.pilot.unreconciledDeliveries()) {
        if (await acceptedDelivery(store.pilot, provider, id)) store.pilot.finishDelivery(id, true);
      }
      // A moving checkpoint signals the restore must be repeated with a fresh release record.
      await store.pilot.reconcile(removalCheckpoint);
    } finally {
      store.close();
    }
    const checkpoint = new DatabaseSync(candidate);
    try {
      const integrity = checkpoint.prepare("PRAGMA quick_check").get();
      if (integrity.quick_check !== "ok") throw new Error("Restored SQLite integrity check failed.");
      if (checkpoint.prepare("PRAGMA foreign_key_check").get()) throw new Error("Restored SQLite foreign key check failed.");
      const status = checkpoint.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
      if (status.busy) throw new Error("Could not checkpoint the restored database.");
    } finally {
      checkpoint.close();
    }
    await link(candidate, output);
    return output;
  });
}

async function pruneBackups({ directory, now = Date.now }) {
  const entries = await readdir(directory, { withFileTypes: true });
  const expired = entries.filter(entry => entry.isFile() && BACKUP_NAME.test(entry.name)
    && Number(entry.name.split("-")[1]) <= now() - MAX_AGE);
  for (const entry of expired) await rm(join(directory, entry.name));
  return expired.length;
}

async function main() {
  process.umask(0o077);
  const config = settings();
  if (!config.pilot) throw new Error("Set SNAPDLY_PILOT=1 for backup operations.");
  const [command, input, output] = process.argv.slice(2);
  const directory = process.env.SNAPDLY_BACKUP_DIR
    ? resolve(process.env.SNAPDLY_BACKUP_DIR) : localDataPath("backups");
  if (command === "prune") {
    console.log(`Expired backups removed: ${await pruneBackups({ directory })}.`);
    return;
  }
  const key = keyFromEnvironment(process.env.SNAPDLY_BACKUP_KEY);
  try {
    if (command === "create") {
      console.log(await createBackup({ database: config.database, directory, key }));
    } else if (command === "restore" && input && output) {
      const provider = config.mail.previewDir ? previewProvider(config.mail.previewDir)
        : config.mail.localOrigin && localMailProvider(config.mail.localOrigin, config.mail.localToken);
      console.log(await restoreBackup({
        input: resolve(input), output: resolve(output), key, provider,
        pilotOptions: { ...config.pilot, ledgerPath: config.pilot.ledgerPath || `${config.database}.removals` },
        removalCheckpoint: process.env.SNAPDLY_RESTORE_CHECKPOINT,
        receiptCanary: process.env.SNAPDLY_MAIL_RECEIPT_CANARY
      }));
    } else throw new Error("Choose create, prune, or restore ENCRYPTED_BACKUP NEW_DATABASE.");
  } finally {
    key.fill(0);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { createBackup, restoreBackup, pruneBackups };
