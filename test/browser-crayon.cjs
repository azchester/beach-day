"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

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
  async function eventually(work, timeout = 15_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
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
    await enterTabletTheme(page);
    await page.getByRole("option", { name: /Crayon/ }).tap();
    // A gallery-only checkpoint can reach the caregiver while the visit is still open.
    await eventually(async () => {
      const live = await parent.request.get(origin + "/api/parent/live/" + child.id);
      const entry = (await live.json()).activities.find(item => item.activity === "crayon");
      return entry?.visits === 1 && entry.activeMs > 0;
    }, 60_000);
    await page.getByRole("button", { name: "Shell", exact: true }).tap();
    await page.getByRole("button", { name: "Look at a shell" }).tap();
    await page.getByRole("button", { name: "Close shell detail" }).tap();
    const canvas = page.locator("#crayon-canvas");
    const bounds = await canvas.boundingBox();
    const pointer = { pointerId: 99, isPrimary: true, button: 0, clientX: bounds.x + 20, clientY: bounds.y + 20 };
    await canvas.dispatchEvent("pointerdown", pointer);
    await canvas.dispatchEvent("pointermove", { ...pointer, clientX: pointer.clientX + 30 });
    await canvas.dispatchEvent("pointercancel", pointer);
    assert.equal(await page.locator("#crayon-undo").isEnabled(), true);
    await canvas.tap();
    await page.locator("#crayon-undo").tap();
    assert.equal(await page.locator("#crayon-undo").isEnabled(), true);

    let offlineReceipt;
    let retryAccepted = false;
    await page.route("**/api/player/sync", async route => {
      const { attempts } = route.request().postDataJSON();
      seen.push(...attempts);
      const receipt = attempts.find(attempt => attempt.contentId === "page");
      if (!receipt || (offlineReceipt && receipt.id !== offlineReceipt)) return route.continue();
      const response = await route.fetch();
      assert.ok(response.ok());
      assert.ok((await response.json()).accepted.includes(receipt.id));
      if (!offlineReceipt) {
        offlineReceipt = receipt.id;
        return route.abort("failed");
      }
      retryAccepted = true;
      return route.fulfill({ response });
    });
    await page.evaluate(() => {
      const finish = BeachPilot.finish;
      const writeRecord = BeachPilot.writeRecord;
      window.crayonFixture = { failure: "receipt", failPng: true, receipts: [], pngAttempts: [] };
      BeachPilot.finish = async function (record, ...args) {
        const test = window.crayonFixture;
        const loseAcknowledgement = record?.evidence.receipt && test.failure === "ack";
        if (loseAcknowledgement) test.failure = null;
        const saved = await finish(record, ...args);
        return loseAcknowledgement ? false : saved;
      };
      BeachPilot.writeRecord = async function (record) {
        const test = window.crayonFixture;
        if (record.evidence?.receipt) {
          const { id, startedAt, endedAt } = record;
          test.receipts.push({ id, startedAt, endedAt });
          if (test.failure === "receipt") {
            test.failure = null;
            throw new Error("Synthetic receipt write failure");
          }
        }
        if (record.outcome === "drawing") {
          test.pngAttempts.push(record.id);
          if (test.failPng) {
            test.failPng = false;
            throw new Error("Synthetic PNG write failure");
          }
        }
        return writeRecord(record);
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
    await eventually(() => retryAccepted);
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
    const { receipts, pngAttempts } = await page.evaluate(() => window.crayonFixture);
    assert.deepEqual(receipts, [receipts[0], receipts[0], receipts[2]]);
    assert.notEqual(receipts[0].id, receipts[2].id);
    assert.deepEqual(pngAttempts, [first.id, first.id, "drawing:" + receipts[2].id]);
    for (const receipt of seen.filter(attempt => attempt.activity === "crayon" && attempt.contentId === "page")) {
      assert.deepEqual(receipt.events, []);
      assert.deepEqual(Object.keys(receipt.evidence).sort(), ["activeMs", "receipt", "visitId"]);
    }
    assert.deepEqual(errors, []);
    const output = "PASS Crayon receipt failure, PNG-only retry, offline completion with lost sync acknowledgement, distinct blank page, and no drawing content in uploaded receipts.";
    await writeFile(join(evidenceDir, "crayon-result.txt"), output + "\n");
    console.log(output);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
