"use strict";

const { randomBytes, randomUUID } = require("node:crypto");
const { mkdir, readFile, readdir, writeFile } = require("node:fs/promises");
const { dirname, join, resolve } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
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
  const password = randomBytes(18).toString("base64url");
  const output = resolve(process.argv[2] || ".snapdly/synthetic-household.json");
  if (!process.argv[2]) await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const operator = openOperator(config);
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
    await post("/api/register", { invite, email, password, kind: "web", timeZone: "America/New_York" });
    let verify;
    for (let i = 0; i < 45 && !verify; i++) {
      for (const name of await readdir(config.mail.previewDir).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return [];
      })) {
        if (!name.endsWith(".eml")) continue;
        const message = await readFile(join(config.mail.previewDir, name), "utf8");
        if (message.startsWith(`To: ${email}\r\n`)) verify = message.match(/[#?&]verify=([A-Za-z0-9_-]{43})/)?.[1];
        if (verify) break;
      }
      if (!verify) await wait(500);
    }
    if (!verify) throw new Error("The local verification email did not reach the preview directory.");
    await post("/api/account/verify", { token: verify });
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
    await writeFile(output, JSON.stringify({ origin: config.origin, email, password, children }, null, 2) + "\n", {
      flag: "wx", mode: 0o600
    });
    console.log(`Created a synthetic invited household. Credentials are saved in ${output}`);
  } finally {
    operator.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
