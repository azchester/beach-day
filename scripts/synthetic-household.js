"use strict";

const { randomBytes, randomUUID, randomInt } = require("node:crypto");
const { mkdir, writeFile } = require("node:fs/promises");
const { dirname, resolve } = require("node:path");
const { openStore } = require("../server/store");
const { fixtureSubject } = require("../server/sso");
const { settings } = require("../server/settings");
const { openOperator } = require("../server/operator");

async function main() {
  process.umask(0o077);
  const config = settings();
  if (!config.pilot?.synthetic || !config.mail.previewDir) {
    throw new Error("Start a synthetic pilot with MAIL_PREVIEW_DIR before running this command.");
  }
  const email = process.env.SNAPDLY_DEMO_EMAIL || `demo-${randomBytes(4).toString("hex")}@example.test`;
  if (!/^[\w.-]+@[\w.-]+\.test$/.test(email)) throw new Error("Use an address under the reserved .test domain.");
  const token = randomBytes(32).toString("base64url");
  const pin = String(randomInt(1000000)).padStart(6, "0");
  const output = resolve(process.argv[2] || ".snapdly/synthetic-household.json");
  if (!process.argv[2]) await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const operator = openOperator(config);
  const store = openStore(config.database, Date.now, config.pilot);
  let cookie;
  async function post(path, body) {
    const headers = { Origin: config.origin, "Content-Type": "application/json" };
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(config.origin + path, {
      method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
    });
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    const data = await response.json();
    if (!response.ok) throw new Error(`${path} failed (${response.status}): ${data.error}`);
    return data;
  }

  try {
    let invite;
    await operator.run("invite", [email, randomUUID()], { write: link => { invite = new URL(link.trim()).hash.slice(8); } });
    const { id } = store.federatedHousehold({ provider: "synthetic", subject: fixtureSubject(token), email }, {
      invite, origin: config.origin, timeZone: "America/New_York"
    });
    if (!id) throw new Error("Choose a fresh synthetic household email.");
    await post("/api/auth/synthetic", { token, kind: "web" });
    await post("/api/parent/pin", { pin, confirm: pin });
    const children = [];
    for (const [nickname, icon] of [["Sunny", "sun"], ["Shelly", "shell"]]) {
      const { id } = await post("/api/children", { nickname: "", icon, ageConfirmed: true });
      const form = Buffer.from("%PDF-1.4\n% Synthetic integration fixture. No child data.\n%%EOF").toString("base64");
      await post("/api/parent/consent", { childId: id, scope: "core", attested: true, form, noticeVersion: "snapdly-pilot-2" });
      const review = [id, "core", randomUUID()];
      const revision = await operator.run("export-form", review, { write(bytes, done) {
        done(bytes.toString("base64") === form ? null : new Error("Synthetic review copy differs from the fixture."));
      } });
      await operator.run("approve", [...review, revision]);
      await post("/api/parent/child", { childId: id, nickname });
      children.push({ id, nickname, icon });
    }
    await writeFile(output, JSON.stringify({ origin: config.origin, email, token, pin, children }, null, 2) + "\n", {
      flag: "wx", mode: 0o600
    });
    console.log(`Created a synthetic invited household. Credentials are saved in ${output}`);
  } finally {
    store.close();
    operator.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
