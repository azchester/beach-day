"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { randomBytes, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, readdir, readFile, writeFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { get: httpsGet } = require("node:https");
const { join, resolve } = require("node:path");
const { createServer } = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const { check } = require("./check");

const root = resolve(__dirname, "../..");
const secret = () => randomBytes(32).toString("hex");
const authorization = value => ({ Authorization: "Bearer " + value });

test("Release units reject missing authority, relay credentials and synthetic configuration", () => {
  const app = { NODE_ENV: "production", SNAPDLY_PILOT: "1", SNAPDLY_ORIGIN: "https://pilot.example.test",
    SNAPDLY_DB: "/var/lib/snapdly/households.sqlite", SNAPDLY_ACCOUNT_MAIL_KEY: secret(),
    SNAPDLY_REMOVAL_ORIGIN: "http://127.0.0.1:8771", SNAPDLY_REMOVAL_ID: randomUUID(),
    SNAPDLY_REMOVAL_READ_TOKEN: secret(), SNAPDLY_MAIL_ORIGIN: "http://127.0.0.1:8770", SNAPDLY_MAIL_TOKEN: secret() };
  assert.doesNotThrow(() => check("app", app));
  assert.throws(() => check("app", { ...app, SNAPDLY_REMOVAL_ID: "" }), /REMOVAL_ID/);
  assert.throws(() => check("app", { ...app, SNAPDLY_MAIL_ORIGIN: "" }), /MAIL_ORIGIN/);
  assert.throws(() => check("app", { ...app, SNAPDLY_REMOVAL_WRITE_TOKEN: secret() }), /authority writes/);
  assert.throws(() => check("app", { ...app, HOST: "0.0.0.0" }), /loopback/);
  assert.throws(() => check("app", { ...app, SNAPDLY_SYNTHETIC: "1" }), /production/);
  const mail = { NODE_ENV: "production", SNAPDLY_RELAY_MODE: "live", SNAPDLY_RELAY_DATABASE: "/safe/receipts.sqlite",
    SNAPDLY_MAIL_TOKEN: secret(), SNAPDLY_RELAY_UPSTREAM_ORIGIN: "http://127.0.0.1:8772", SNAPDLY_RELAY_UPSTREAM_TOKEN: secret() };
  assert.doesNotThrow(() => check("mail", mail));
  assert.throws(() => check("mail", { ...mail, SNAPDLY_RELAY_UPSTREAM_ORIGIN: "" }), /UPSTREAM_ORIGIN/);
  const ledger = { NODE_ENV: "production", SNAPDLY_REMOVAL_LEDGER: "/srv/removal/db", SNAPDLY_REMOVAL_WITNESS: "/srv/witness/db",
    SNAPDLY_REMOVAL_READ_TOKEN: secret(), SNAPDLY_REMOVAL_WRITE_TOKEN: secret() };
  assert.doesNotThrow(() => check("removals", ledger));
  assert.throws(() => check("removals", { ...ledger, SNAPDLY_REMOVAL_WRITE_TOKEN: ledger.SNAPDLY_REMOVAL_READ_TOKEN }), /separate/);
});

test("The app uses a separate read-only authority connection and a restart-safe file-only mail relay", async t => {
  const directory = await mkdtemp(join(tmpdir(), "snapdly-host-"));
  const processes = new Set();
  async function stop(child) {
    if (child.exitCode === null && !child.signalCode) {
      const stopped = once(child, "exit");
      child.kill("SIGTERM");
      await stopped;
    }
    processes.delete(child);
  }
  t.after(async () => {
    await Promise.all([...processes].map(stop));
    await rm(directory, { recursive: true, force: true });
  });
  const holders = await Promise.all([0, 1, 2, 3].map(async () => {
    const holder = createServer().listen(0, "127.0.0.1");
    await once(holder, "listening"); return holder;
  }));
  const [appPort, relayPort, ledgerPort, tlsPort] = holders.map(holder => holder.address().port);
  await Promise.all(holders.map(holder => new Promise(resolve => holder.close(resolve))));
  const appOrigin = "http://127.0.0.1:" + appPort, relayOrigin = "http://127.0.0.1:" + relayPort;
  const ledgerOrigin = "http://127.0.0.1:" + ledgerPort, relayToken = secret();
  const ledger = { SNAPDLY_REMOVAL_LEDGER: join(directory, "removals.sqlite"),
    SNAPDLY_REMOVAL_WITNESS: join(directory, "witness.sqlite"), SNAPDLY_REMOVAL_READ_TOKEN: secret(),
    SNAPDLY_REMOVAL_WRITE_TOKEN: secret(), SNAPDLY_REMOVAL_PORT: String(ledgerPort) };
  const initialize = execFileSync(process.execPath, ["services/removal-ledger.js", "initialize"], { cwd: root, env: ledger, encoding: "utf8" }).trim();
  const app = { SNAPDLY_PILOT: "1", SNAPDLY_SYNTHETIC: "1", SNAPDLY_SYNTHETIC_MAIL_RELAY: "1", PORT: String(appPort),
    SNAPDLY_ORIGIN: appOrigin, SNAPDLY_DB: join(directory, "app.sqlite"), SNAPDLY_ACCOUNT_MAIL_KEY: secret(),
    SNAPDLY_REMOVAL_ID: initialize.split(":")[0], SNAPDLY_REMOVAL_ORIGIN: ledgerOrigin,
    SNAPDLY_REMOVAL_READ_TOKEN: ledger.SNAPDLY_REMOVAL_READ_TOKEN, SNAPDLY_MAIL_ORIGIN: relayOrigin, SNAPDLY_MAIL_TOKEN: relayToken };
  const relay = { SNAPDLY_SYNTHETIC: "1", SNAPDLY_RELAY_MODE: "preview", SNAPDLY_RELAY_PORT: String(relayPort),
    SNAPDLY_MAIL_TOKEN: relayToken, SNAPDLY_RELAY_DATABASE: join(directory, "mail.sqlite"), MAIL_PREVIEW_DIR: join(directory, "outbox") };
  async function start(script, env, probe, binary = process.execPath, args = [script]) {
    const child = spawn(binary, args, { cwd: root, env, stdio: "ignore" });
    processes.add(child);
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw new Error(script + " exited before readiness");
      if (await probe().catch(() => false)) return child;
      await delay(100);
    }
    throw new Error(script + " never became ready");
  }
  const ledgerPath = ledgerOrigin + "/v1/removals?nonce=" + randomUUID();
  const ledgerProcess = await start("services/removal-ledger.js", ledger, async () =>
    (await fetch(ledgerPath, { headers: authorization(ledger.SNAPDLY_REMOVAL_READ_TOKEN) })).ok);
  assert.equal((await fetch(ledgerPath, { method: "POST", headers: authorization(app.SNAPDLY_REMOVAL_READ_TOKEN) })).status, 401);
  const relayReady = async () => (await fetch(relayOrigin + "/health", { headers: authorization(relayToken) })).ok;
  const relayProcess = await start("services/mail-relay.js", relay, relayReady);
  await start("server/index.js", app, async () => (await fetch(appOrigin + "/api/session")).ok);
  if (process.env.SNAPDLY_TEST_CADDY) {
    const cert = join(directory, "loopback.crt"), key = join(directory, "loopback.key");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", "/CN=pilot.example.test", "-addext", "subjectAltName=DNS:pilot.example.test", "-out", cert, "-keyout", key],
      { stdio: "ignore" });
    const config = join(directory, "Caddyfile");
    const source = await readFile(join(__dirname, "Caddyfile"), "utf8");
    await writeFile(config, `{
	admin off
	auto_https disable_redirects
}
` + source.replace(" {", " {\n\tbind 127.0.0.1"));
    const ca = await readFile(cert);
    const tlsRequest = () => new Promise((resolve, reject) => {
      const req = httpsGet({ host: "127.0.0.1", port: tlsPort, path: "/api/session", servername: "pilot.example.test",
        headers: { Host: "pilot.example.test:" + tlsPort }, ca }, res => {
        res.resume();
        res.on("end", () => resolve(res.statusCode === 200 && res.headers["strict-transport-security"] === "max-age=31536000"));
      });
      req.on("error", reject);
    });
    await start("Caddy TLS ingress", { SNAPDLY_PUBLIC_HOST: "pilot.example.test:" + tlsPort,
      SNAPDLY_TLS_CERT: cert, SNAPDLY_TLS_KEY: key, SNAPDLY_APP_PORT: String(appPort),
      XDG_CONFIG_HOME: directory, XDG_DATA_HOME: directory }, tlsRequest, process.env.SNAPDLY_TEST_CADDY,
      ["run", "--config", config, "--adapter", "caddyfile"]);
    assert.ok(await tlsRequest());
  }
  const email = "host-check@example.test";
  const invite = execFileSync(process.execPath, ["server/operator.js", "invite", randomUUID()], {
    cwd: root, env: app, input: email, encoding: "utf8" }).trim();
  const registered = await fetch(appOrigin + "/api/register", { method: "POST", headers: {
    "Content-Type": "application/json", Origin: appOrigin
  }, body: JSON.stringify({ invite: new URL(invite).hash.slice(8), email, password: secret(), kind: "web", timeZone: "UTC" }) });
  assert.equal(registered.status, 201);
  let files = [];
  for (let i = 0; i < 60 && !files.length; i++) {
    files = (await readdir(relay.MAIL_PREVIEW_DIR).catch(() => [])).filter(file => file.endsWith(".eml"));
    if (!files.length) await delay(100);
  }
  assert.equal(files.length, 1);
  assert.match(await readFile(join(relay.MAIL_PREVIEW_DIR, files[0]), "utf8"), /host-check@example.test/);
  const receipt = relayOrigin + "/v1/mail/" + files[0].slice(0, -4);
  assert.equal((await fetch(receipt)).status, 401);
  await stop(relayProcess);
  await start("services/mail-relay.js", relay, relayReady);
  assert.equal((await fetch(receipt, { headers: authorization(relayToken) })).status, 200);
  await stop(ledgerProcess);
  const status = await fetch(appOrigin + "/api/session", { headers: { Cookie: registered.headers.get("set-cookie").split(";")[0] } });
  assert.equal(status.status, 503);
});
