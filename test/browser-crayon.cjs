"use strict";

const assert = require("node:assert/strict");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");

async function main() {
  const [fixturePath, evidenceDir] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir) throw new Error("Usage: npm run test:browser:crayon -- HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, password, children: [child] } = JSON.parse(await readFile(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) {
    throw new Error("Use a new loopback synthetic fixture.");
  }
  await mkdir(evidenceDir, { recursive: true });

  const browser = await chromium.launch();
  const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await tablet.newPage();
  const parent = await browser.newPage();
  const seen = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  const login = async (target, path) => {
    await target.goto(origin + path);
    await target.getByLabel("Email address", { exact: true }).fill(email);
    await target.getByLabel("Password", { exact: true }).fill(password);
    await target.getByRole("button", { name: "Sign in", exact: true }).click();
    await target.getByRole("heading", { name: "Parent portal", exact: true }).waitFor();
  };
  const reports = async () => {
    const response = await parent.request.get(origin + "/api/parent/reports?childId=" + child.id);
    assert.ok(response.ok());
    return (await response.json()).reports.filter(report => report.activity === "crayon");
  };
  async function eventually(work) {
    for (let i = 0; i < 100; i++) {
      const result = await work();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    throw new Error("Timed out waiting for the Crayon result");
  }
  const drawings = () => page.evaluate(async () => (await BeachPilot.drawings()).map(({ id, png }) => ({
    id, format: png.slice(0, 34)
  })));

  try {
    await login(parent, "/");
    assert.equal((await reports()).length, 0);
    await login(page, "/?tablet=1");
    await page.getByRole("button", { name: "Play with default as " + child.nickname, exact: true }).click();
    await page.getByRole("option", { name: /Crayon/ }).tap();
    await page.getByRole("button", { name: "Shell", exact: true }).tap();
    await page.getByRole("button", { name: "Look at a shell" }).tap();
    await page.getByRole("button", { name: "Close shell detail" }).tap();
    await page.locator("#crayon-canvas").tap();
    assert.equal(await page.locator("#crayon-undo").isEnabled(), true);

    await page.route("**/api/player/sync", async route => {
      seen.push(...route.request().postDataJSON().attempts);
      await route.continue();
    });
    await page.evaluate(() => {
      const finish = BeachPilot.finish;
      const saveDrawing = BeachPilot.saveDrawing;
      window.crayonFixture = { failure: "receipt", failPng: true, receipts: [] };
      BeachPilot.finish = async function (record, ...args) {
        if (!record?.evidence.receipt) return finish(record, ...args);
        const test = window.crayonFixture;
        test.receipts.push(record.id);
        const failure = test.failure;
        test.failure = null;
        if (failure === "receipt") return false;
        const saved = await finish(record, ...args);
        return failure === "ack" ? false : saved;
      };
      BeachPilot.saveDrawing = async function (...args) {
        if (window.crayonFixture.failPng) {
          window.crayonFixture.failPng = false;
          return false;
        }
        return saveDrawing(...args);
      };
    });
    await tablet.setOffline(true);
    await page.locator("#crayon-done").tap();
    await page.getByRole("button", { name: "Retry finish", exact: true }).waitFor();
    assert.deepEqual(await drawings(), []);
    assert.equal((await reports()).length, 0);

    await page.getByRole("button", { name: "Retry finish", exact: true }).tap();
    await page.getByRole("button", { name: "Retry save", exact: true }).waitFor();
    assert.deepEqual(await drawings(), []);
    await page.screenshot({ path: join(evidenceDir, "crayon-retry-save.png") });
    await page.getByRole("button", { name: "Retry save", exact: true }).tap();
    const [first] = await eventually(async () => (await drawings()).length === 1 && drawings());
    assert.ok(first.format.startsWith("data:image/png;base64,iVBORw0KGgo"));
    await tablet.setOffline(false);
    await eventually(async () => (await reports()).length === 1);
    assert.equal((await reports()).length, 1);

    await page.getByRole("button", { name: "Pick a picture", exact: true }).tap();
    await page.getByRole("button", { name: "Shell", exact: true }).tap();
    await page.evaluate(() => { window.crayonFixture.failure = "ack"; });
    await page.locator("#crayon-done").tap();
    await page.getByRole("button", { name: "Retry finish", exact: true }).waitFor();
    assert.equal((await drawings()).length, 1);
    await eventually(async () => (await reports()).length === 2);
    await page.getByRole("button", { name: "Retry finish", exact: true }).tap();
    await eventually(async () => (await drawings()).length === 2);
    await page.getByRole("button", { name: "More games", exact: true }).tap();
    await eventually(() => seen.some(attempt => attempt.contentId === "visit"));
    assert.equal((await reports()).length, 2);
    const ids = await page.evaluate(() => window.crayonFixture.receipts);
    assert.deepEqual(ids, [ids[0], ids[0], ids[2], ids[2]]);
    assert.notEqual(ids[0], ids[2]);
    for (const receipt of seen.filter(attempt => attempt.activity === "crayon" && attempt.contentId === "page")) {
      assert.deepEqual(receipt.events, []);
      assert.deepEqual(Object.keys(receipt.evidence).sort(), ["activeMs", "receipt", "visitId"]);
    }
    assert.deepEqual(errors, []);
    const output = "PASS Crayon receipt failure, PNG-only retry, lost receipt acknowledgement, distinct blank page, and no drawing content in uploaded receipts.";
    await writeFile(join(evidenceDir, "crayon-result.txt"), output + "\n");
    console.log(output);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
