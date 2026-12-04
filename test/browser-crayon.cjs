"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

const assert = require("node:assert/strict");
const { browserSignIn } = require("./sso-fixture.cjs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium, webkit } = require("playwright");

async function main() {
  const [fixturePath, evidenceDir] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir) throw new Error("Usage: npm run test:browser:crayon -- HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, token, pin, children: [child] } = JSON.parse(await readFile(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) {
    throw new Error("Use a new loopback synthetic fixture.");
  }
  await mkdir(evidenceDir, { recursive: true });

  const browser = await (process.env.SNAPDLY_TEST_BROWSER === "webkit" ? webkit : chromium).launch();
  const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await tablet.newPage();
  const parent = await browser.newPage();
  const seen = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  const login = async (target, path) => {
    await target.goto(origin + path);
    await browserSignIn(target, { token, pin }, path.includes("tablet=1") ? "tablet" : "web");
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
  const drawings = () => page.evaluate(async () => (await BeachPilot.drawingEnvelopes()).map(record => ({
    id: record.id, sealed: record.ciphertext.byteLength > 0 && !Object.hasOwn(record, "png")
  })));

  try {
    await login(parent, "/");
    assert.equal((await reports()).length, 0);
    await login(page, "/?tablet=1");
    await page.getByRole("button", { name: "Play with default as " + child.nickname, exact: true }).click();
    await enterTabletTheme(page);
    const lessonRequests = [];
    page.on("request", request => {
      if (new URL(request.url()).pathname === "/api/player/lesson-decision") lessonRequests.push(request.url());
    });
    await page.getByRole("option", { name: /Crayon/ }).tap();
    // A gallery-only checkpoint can reach the caregiver while the visit is still open.
    await eventually(async () => {
      const live = await parent.request.get(origin + "/api/parent/live/" + child.id);
      const entry = (await live.json()).activities.find(item => item.activity === "crayon");
      return entry?.visits === 1 && entry.activeMs > 0;
    }, 60_000);
    await page.getByRole("button", { name: "Shell", exact: true }).tap();
    await page.locator("#crayon-screen .kid-button").tap();
    assert.equal(await page.locator("#crayon-screen .kid-hint-target, #crayon-screen .kid-hint:visible, .lesson-offer:visible").count(), 0);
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
    assert.ok(first.sealed, "completed drawing is sealed for caregiver access");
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
    assert.deepEqual(lessonRequests, []);
    await eventually(() => seen.some(attempt => attempt.contentId === "visit"));
    assert.equal((await reports()).length, 2);
    const { receipts, pngAttempts } = await page.evaluate(() => window.crayonFixture);
    assert.deepEqual(receipts, [receipts[0], receipts[0], receipts[2]]);
    assert.notEqual(receipts[0].id, receipts[2].id);
    assert.deepEqual(pngAttempts, [first.id, first.id, "drawing:" + receipts[2].id]);
    for (const record of seen.filter(attempt => attempt.activity === "crayon")) {
      assert.deepEqual(record.events, []);
      assert.ok(!Object.hasOwn(record, "versions") && !Object.hasOwn(record, "predictions"));
      if (record.contentId === "page") assert.deepEqual(Object.keys(record.evidence).sort(), ["activeMs", "receipt", "visitId"]);
    }
    // The same tablet can export its original local PNG only after caregiver unlock.
    await page.evaluate(async () => {
      const id = "drawing:" + crypto.randomUUID();
      const record = { id, deviceId: BeachPilot.device, childId: BeachPilot.profile.childId, outcome: "drawing",
        createdAt: Date.now(), png: document.createElement("canvas").toDataURL("image/png") };
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, BeachPilot.key,
        new TextEncoder().encode(JSON.stringify(record)));
      const tx = BeachPilot.db.transaction("records", "readwrite");
      tx.objectStore("records").add({ id, nonce, sealed });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    });
    await page.goto(origin + "/?tablet=1");
    await page.locator("#open-caregiver").click();
    await page.getByLabel("Caregiver PIN", { exact: true }).fill(pin);
    await page.locator("#unlock-form button[type=submit]").click();
    const gallery = page.locator("#tablet-downloads");
    await gallery.locator("summary").click();
    const save = page.getByRole("button", { name: "Save PNG" });
    await save.first().waitFor();
    assert.equal(await save.count(), 3, "the two new drawings and the migrated legacy drawing are available");
    const downloaded = page.waitForEvent("download");
    await save.first().click();
    const downloadPath = await (await downloaded).path();
    assert.equal((await readFile(downloadPath)).subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    // Native pickers can remain open across a lock or network loss. No key is requested until selection.
    await page.evaluate(() => {
      window.SnapdlyNative = true;
      window.nativeExportFixture = { picks: 0, saves: [] };
      window.Capacitor = { Plugins: { SnapdlyDrawingExport: {
        pick: () => new Promise(resolve => {
          window.nativeExportFixture.picks++;
          window.nativeExportFixture.choose = () => resolve({ token: "synthetic-destination" });
        }),
        save: async ({ token, png }) => {
          window.nativeExportFixture.saves.push([token, png.slice(0, 11)]);
          return { saved: true };
        }
      } } };
    });
    let grants = 0;
    await page.route("**/api/parent/drawing-key", route => {
      grants++;
      return grants === 1 ? route.fulfill({ status: 403, json: {} }) : route.continue();
    });
    const chooseAfter = async picks => {
      await save.first().click();
      await page.waitForFunction(count => window.nativeExportFixture.picks === count, picks);
    };
    await chooseAfter(1);
    assert.equal(grants, 0);
    await page.evaluate(() => window.nativeExportFixture.choose());
    await eventually(async () => grants === 1 && await save.first().isEnabled());
    assert.deepEqual(await page.evaluate(() => window.nativeExportFixture.saves), []);
    await chooseAfter(2);
    await page.evaluate(() => window.nativeExportFixture.choose());
    await eventually(() => page.evaluate(() => window.nativeExportFixture.saves.length === 1));
    assert.deepEqual(await page.evaluate(() => window.nativeExportFixture.saves[0]), ["synthetic-destination", "iVBORw0KGgo"]);
    await chooseAfter(3);
    await tablet.setOffline(true);
    await page.waitForFunction(() => document.getElementById("tablet-download-list").childElementCount === 0);
    await page.evaluate(() => {
      window.nativeExportFixture.choose();
      window.SnapdlyNative = false;
    });
    assert.equal(grants, 2);
    assert.equal(await page.evaluate(() => window.nativeExportFixture.saves.length), 1);
    await page.unroute("**/api/parent/drawing-key");
    assert.equal(await gallery.isVisible(), false);
    await tablet.setOffline(false);
    await page.waitForFunction(() => !document.getElementById("tablet-downloads").hidden);
    await gallery.locator("summary").click();
    await page.getByRole("button", { name: "Delete from tablet" }).first().click();
    await eventually(async () => (await save.count()) === 2);
    await page.route("**/api/session", async route => {
      const response = await route.fetch();
      const session = await response.json();
      if (session.parent) session.parentUntil = session.serverTime + 2000;
      await route.fulfill({ response, json: session });
    });
    await page.reload();
    await gallery.locator("summary").click();
    await save.first().waitFor();
    await page.waitForFunction(() => document.getElementById("tablet-downloads").hidden);
    assert.equal(await save.count(), 0, "local expiry clears authorized drawing actions between session polls");
    await page.unroute("**/api/session");
    await page.reload();
    await page.getByRole("button", { name: "Edit nickname for " + child.nickname, exact: true }).click();
    await page.locator("#nickname-entry").fill("Unsubmitted draft");
    await page.locator("#nickname-cancel").click();
    await page.getByRole("button", { name: "Optional photo consent for " + child.nickname, exact: true }).click();
    await page.locator("#consent-form input[type=checkbox]").check();
    await page.locator("#consent-file").setInputFiles({ name: "synthetic.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-") });
    await page.locator("#consent-cancel").click();
    await page.getByRole("button", { name: "Request profile deletion for " + child.nickname, exact: true }).click();
    assert.match(await page.locator("#portal-confirm-detail").innerText(), new RegExp(child.nickname));
    await tablet.setOffline(true);
    await page.waitForFunction(() => !document.getElementById("portal-confirm").open);
    assert.equal(await page.locator("#nickname-entry").inputValue(), "");
    assert.equal(await page.locator("#nickname-title").textContent(), "Edit nickname");
    assert.equal(await page.locator("#consent-title").textContent(), "Submit consent");
    assert.equal(await page.locator("#consent-file").inputValue(), "");
    assert.equal(await page.locator("#consent-form input[type=checkbox]").isChecked(), false);
    assert.equal(await page.locator("#portal-confirm-detail").textContent(), "");
    assert.deepEqual(errors, []);
    const output = "PASS Crayon receipt failure, PNG-only retry, offline completion with lost sync acknowledgement, distinct blank page, sealed offline media, caregiver-authorized PNG export and deletion, offline caregiver locking, and no PNG content in uploads.";
    await writeFile(join(evidenceDir, "crayon-result.txt"), output + "\n");
    console.log(output);
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
