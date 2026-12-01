"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

const assert = require("node:assert/strict");
const { mkdir, readFile, readdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");
const Paint = require("../paint");

async function main() {
  const fixturePath = process.argv[2];
  const evidenceDir = process.argv[3];
  if (!fixturePath || !evidenceDir) throw new Error("Usage: npm run test:browser -- HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, password, children: [sunny, shelly] } = JSON.parse(await readFile(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) throw new Error("Use a loopback synthetic fixture.");
  await mkdir(evidenceDir, { recursive: true });
  const browser = await chromium.launch();
  const parentContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const tabletContext = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
  const parent = await parentContext.newPage();
  let tablet = await tabletContext.newPage();
  const browserErrors = [];
  const trackErrors = page => page.on("pageerror", error => browserErrors.push(error.message));
  trackErrors(parent);
  trackErrors(tablet);
  const notes = [];

  const linkPage = await parentContext.newPage();
  const sentURLs = [];
  linkPage.on("request", request => sentURLs.push(request.url()));
  const marker = "synthetic-account-link";
  await linkPage.goto(origin + "/#reset=" + marker);
  await linkPage.getByRole("heading", { name: "Choose a new password" }).waitFor();
  assert.ok(!linkPage.url().includes(marker), "remove the link secret from the current history entry");
  assert.ok(sentURLs.every(url => !url.includes(marker)), "the fragment secret stays out of HTTP requests");
  await linkPage.goto(origin + "/?reset=" + marker);
  await linkPage.getByRole("heading", { name: "Recover access", exact: true }).waitFor();
  assert.ok(!linkPage.url().includes(marker), "retire historical query links and offer fresh recovery");
  await linkPage.close();

  // Start with an existing queue encryption key, as on a returning browser tablet.
  await tablet.route("**/api/session", route => route.abort("internetdisconnected"));
  await tablet.goto(origin + "/?tablet=1");
  await tablet.getByText("Reconnect to load your profiles.").waitFor();
  await tablet.unroute("**/api/session");
  await tablet.getByRole("button", { name: "Try again", exact: true }).click();
  const invitation = tablet.locator("#tablet-invitation");
  await invitation.locator("summary").click();
  const token = "t".repeat(43);
  const linkField = tablet.getByLabel("Paste the invitation link from your email");
  await linkField.fill("https://unrelated.example.test/#invite=" + token);
  await tablet.getByRole("button", { name: "Continue with invitation" }).click();
  await tablet.getByText("Paste the complete snapdly invitation link from your email.").waitFor();
  await linkField.fill(origin + "/#invite=" + token);
  await tablet.getByRole("button", { name: "Continue with invitation" }).click();
  await tablet.getByRole("heading", { name: "Set up your household" }).waitFor();
  assert.ok(!tablet.url().includes(token), "Pasting an invitation does not put the token in browser history");
  await tablet.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await tablet.getByRole("heading", { name: "Caregiver sign-in" }).waitFor();
  await tablet.evaluate(async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("snapdly-play-queue", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction("records", "readwrite");
        transaction.objectStore("records").add({ id: "storage-key", key });
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  });

  async function checkPortalBrand(page) {
    assert.equal(await page.title(), "snapdly · Parent portal");
    await page.getByRole("heading", { level: 1, name: "snapdly", exact: true }).waitFor();
  }
  async function signIn(page, path) {
    await page.goto(origin + path);
    await checkPortalBrand(page);
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: "Parent portal", exact: true }).waitFor();
    await checkPortalBrand(page);
  }
  async function playAs(child, labeled = "Play with default as ") {
    await tablet.getByRole("button", { name: labeled + child.nickname, exact: true }).click();
    await enterTabletTheme(tablet);
    await tablet.waitForURL("**/games");
  }
  async function openPaint() {
    await tablet.getByRole("option", { name: /Paint by Number/ }).tap();
    await tablet.getByRole("button", { name: "Sun", exact: true }).tap();
    await tablet.locator("#paint-screen").waitFor();
    assert.equal(await tablet.locator("#paint-screen .kid-art").getAttribute("src"), "assets/kid.png");
  }
  async function selectPot(pot) { await tablet.locator(`#paint-pots [data-color="${pot}"]`).tap(); }
  async function touchRegion(id) { await tablet.locator(`#paint-labels [data-cell="${id}"]`).tap(); }
  async function fillPicture({ correctAndHint = false } = {}) {
    const layout = Paint.layout(0);
    const first = layout[0];
    if (correctAndHint) {
      await selectPot(first.color === 1 ? 2 : 1);
      await touchRegion(first.id);
      assert.equal(await tablet.locator(`#paint-labels [data-cell="${first.id}"]`).count(), 1);
      await selectPot(first.color);
      await touchRegion(first.id);
      await tablet.getByRole("button", { name: "Show a match" }).tap();
      await tablet.locator("#paint-pots .kid-hint-target").waitFor();
      const pot = Number(await tablet.locator("#paint-pots .kid-hint-target").getAttribute("data-color"));
      const region = Number(await tablet.locator("#paint-blobs .kid-hint-target").getAttribute("data-cell"));
      await tablet.screenshot({ path: join(evidenceDir, "01-paint-offline-hint.png") });
      await selectPot(pot);
      await touchRegion(region);
    }
    for (const { id, color } of layout) {
      if (!await tablet.locator(`#paint-labels [data-cell="${id}"]`).count()) continue;
      await selectPot(color);
      await touchRegion(id);
    }
    await tablet.getByRole("button", { name: "More games", exact: true }).waitFor();
    assert.ok(await tablet.locator("#puzzle-continue").isHidden(), "Paint must hide the puzzle continuation button");
  }
  async function get(page, path) {
    const response = await page.request.get(origin + path);
    assert.ok(response.ok(), path + " " + response.status());
    return response.json();
  }
  async function reports(childId) {
    return (await get(parent, "/api/parent/reports?childId=" + childId)).reports.filter(report => report.activity === "paint");
  }
  async function localQueueKeys() {
    return tablet.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("snapdly-play-queue");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("records", "readonly").objectStore("records").getAllKeys();
        read.onerror = () => { db.close(); reject(read.error); };
        read.onsuccess = () => { db.close(); resolve(read.result); };
      };
    }));
  }
  async function revokeTablet() {
    await parent.goto(origin);
    await parent.locator('[data-view="devices"]').click();
    await parent.locator("#devices-list li").filter({ hasText: "snapdly tablet" }).getByRole("button", { name: /^Sign out/ }).click();
    await parent.getByRole("button", { name: "Sign out device", exact: true }).click();
  }
  async function checkSignedOut() {
    await tablet.getByRole("heading", { name: "Caregiver sign-in", exact: true }).waitFor();
    assert.deepEqual(await localQueueKeys(), [], "the encrypted queue and key are removed");
    assert.equal((await tabletContext.cookies(origin)).some(cookie => cookie.name === "snapdly_session"), false);
    assert.equal((await reports(shelly.id)).length, 0);
  }
  async function eventually(check, limit = 30000) {
    const started = Date.now();
    do {
      const value = await check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 200));
    } while (Date.now() - started < limit);
    throw new Error("Timed out checking pilot acceptance");
  }

  try {
    await signIn(parent, "/");
    await parent.getByRole("link", { name: "Privacy notice", exact: true }).click();
    await parent.getByRole("heading", { name: "snapdly pilot privacy notice", exact: true }).waitFor();
    await parent.getByRole("link", { name: "Return to snapdly", exact: true }).click();
    await parent.locator('[data-view="reports"]').click();
    await parent.locator("#report-child").selectOption(sunny.id);
    assert.equal((await reports(sunny.id)).length, 0, "use a fresh synthetic household");

    await signIn(tablet, "/?tablet=1");
    await playAs(sunny);
    await openPaint();
    await tabletContext.setOffline(true);
    await fillPicture({ correctAndHint: true });
    await tablet.screenshot({ path: join(evidenceDir, "02-paint-offline-finish.png") });
    await tablet.getByRole("button", { name: "Pick a picture", exact: true }).tap();
    await tablet.locator("#picture-picker").waitFor();
    await tablet.locator("#picture-picker .picker-close").tap();
    await tablet.locator("#picture-picker").waitFor({ state: "hidden" });
    await tablet.getByRole("button", { name: "More games", exact: true }).tap();
    await tablet.getByRole("option", { name: /Crayon/ }).tap();
    await tablet.getByText("Reconnect to open a game.", { exact: true }).waitFor();
    assert.equal((await reports(sunny.id)).length, 0);

    // Close the gameplay page before acknowledgement. The browser context retains its device and encrypted queue.
    await tablet.close();
    tablet = await tabletContext.newPage();
    trackErrors(tablet);
    let interruptedAck = false;
    let repeatAcks = 0;
    let acceptedAt;
    await tablet.route("**/api/player/sync", async route => {
      const upstream = await route.fetch();
      if (upstream.ok() && !interruptedAck) {
        interruptedAck = true;
        acceptedAt = Date.now();
        await route.abort();
      } else {
        if (upstream.ok()) repeatAcks++;
        await route.fulfill({ response: upstream });
      }
    });
    await tabletContext.setOffline(false);
    await tablet.goto(origin + "/games");
    const [saved] = await eventually(async () => (await reports(sunny.id)).length && reports(sunny.id));
    await parent.locator("#live-evidence").getByText(/Matched .* attempted regions/).waitFor({ timeout: 60000 });
    const liveMs = Date.now() - acceptedAt;
    assert.ok(liveMs < 60000, "live evidence must arrive within 60 seconds");
    const evidence = await get(parent, "/api/parent/live/" + sunny.id);
    assert.match(JSON.stringify(evidence), /"mistakes":1/);
    assert.match(JSON.stringify(evidence), /"corrections":1/);
    assert.match(JSON.stringify(evidence), /"hints":1/);
    assert.ok(["pending", "unavailable"].includes(evidence.interpretation));
    assert.ok(evidence.activities[0].observations[0].evidence.activeMs > 0);
    await parent.screenshot({ path: join(evidenceDir, "03-caregiver-live-report.png") });
    await eventually(() => repeatAcks > 0);
    assert.equal((await reports(sunny.id)).length, 1);
    const snapshot = await get(parent, "/api/parent/reports/" + saved.id);
    await parent.goto(origin + "/reports/" + saved.id);
    await parent.locator("#saved-evidence").getByText(/Matched .* attempted regions/).waitFor();
    await checkPortalBrand(parent);
    await parent.screenshot({ path: join(evidenceDir, "04-caregiver-saved-report.png") });
    assert.deepEqual(await get(parent, "/api/parent/reports/" + saved.id), snapshot);
    const mailDir = join(fixturePath, "..", "mail");
    const found = await eventually(async () => {
      const files = (await readdir(mailDir)).filter(name => name.endsWith(".eml"));
      const messages = await Promise.all(files.map(name => readFile(join(mailDir, name), "utf8")));
      return messages.filter(message => message.includes("/reports/" + saved.id)).length;
    });
    assert.equal(found, 1);
    notes.push(`Offline Paint, device restart, blocked offline launch, interrupted acknowledgement, retry, one saved report, one preview mail. Open parent brief refreshed in ${liveMs} ms after acceptance.`);

    await openPaint();
    await tabletContext.setOffline(true);
    await fillPicture();
    await tablet.getByRole("button", { name: "More games", exact: true }).tap();
    await tablet.unroute("**/api/player/sync");
    let heldUploads = 0;
    await tabletContext.route("**/api/player/sync", async route => {
      heldUploads++;
      await route.abort();
    });
    await tabletContext.setOffline(false);
    await tablet.getByRole("link", { name: "Profiles", exact: true }).tap();
    await tablet.getByRole("button", { name: "Play as " + shelly.nickname, exact: true }).click();
    await enterTabletTheme(tablet);
    await tablet.waitForURL("**/games");
    await eventually(() => heldUploads > 0);
    await tabletContext.unroute("**/api/player/sync");
    await eventually(async () => (await reports(sunny.id)).length === 2);
    assert.equal((await reports(shelly.id)).length, 0);
    assert.deepEqual(await get(parent, "/api/parent/reports/" + saved.id), snapshot);
    notes.push("A queued Sunny finish uploaded after selecting Shelly and generated no Shelly report. The original saved report remained fixed.");

    await openPaint();
    await tabletContext.setOffline(true);
    await fillPicture();
    assert.ok((await localQueueKeys()).some(key => key !== "storage-key"));
    await revokeTablet();
    let postRevokeUploads = 0;
    await tabletContext.route("**/api/player/sync", route => { postRevokeUploads++; return route.continue(); });
    await tabletContext.setOffline(false);
    await checkSignedOut();
    assert.equal(postRevokeUploads, 0);

    await signIn(tablet, "/?tablet=1");
    await playAs(shelly);
    await openPaint();
    await tabletContext.setOffline(true);
    await fillPicture();
    assert.ok((await localQueueKeys()).some(key => key !== "storage-key"));
    await tablet.close();
    await revokeTablet();
    tablet = await tabletContext.newPage();
    trackErrors(tablet);
    await tabletContext.setOffline(false);
    await tablet.goto(origin + "/games");
    await checkSignedOut();
    assert.equal(postRevokeUploads, 0);
    assert.deepEqual(browserErrors, []);
    notes.push("Remote sign-out removed the local session, encrypted queue and key before any upload, both when reconnecting in game and after closing the app. No uncaught page errors.");
    await writeFile(join(evidenceDir, "paint-browser-result.txt"), notes.join("\n") + "\n");
    console.log(notes.join("\n"));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
