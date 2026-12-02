"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium } = require("playwright");
const Paint = require("../paint");

async function main() {
  const [fixturePath, evidenceDir] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir) throw new Error("Usage: node test/android-paint.cjs SYNTHETIC_HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, password, children: [child] } = JSON.parse(await readFile(fixturePath, "utf8"));
  if (!/^https:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) throw new Error("Use a private emulator HTTPS fixture.");
  await mkdir(evidenceDir, { recursive: true });

  const adb = process.env.SNAPDLY_ADB || "adb";
  const serial = process.env.SNAPDLY_EMULATOR_SERIAL || "emulator-5560";
  if (!/^emulator-\d+$/.test(serial) && process.env.SNAPDLY_TEST_PHYSICAL_ANDROID !== "1") {
    throw new Error("Use an isolated emulator or explicitly select the dedicated physical test device.");
  }
  const tlsPort = new URL(origin).port;
  const devPort = process.env.SNAPDLY_WEBVIEW_CDP_PORT || "18871";
  const pkg = "com.snapdly.app";
  const android = (...args) => execFileSync(adb, ["-s", serial, ...args], { encoding: "utf8" }).trim();
  const endpoint = "tcp:" + tlsPort;
  let browser;

  function forward() { android("reverse", endpoint, endpoint); }
  async function connect() {
    const cdpOrigin = "http://127.0.0.1:" + devPort;
    let available = false;
    for (let i = 0; i < 50 && !available; i++) {
      try {
        const pid = android("shell", "pidof", pkg);
        if (pid) {
          android("forward", "tcp:" + devPort, "localabstract:webview_devtools_remote_" + pid);
          const response = await fetch(cdpOrigin + "/json/version", { signal: AbortSignal.timeout(400) });
          available = response.ok;
        }
      } catch {}
      if (!available) await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.ok(available, "Installed app did not expose its WebView debug socket.");
    browser = await chromium.connectOverCDP(cdpOrigin, { timeout: 12000 });
    const context = browser.contexts()[0];
    const page = context.pages()[0];
    assert.ok(page, "Installed app did not expose its WebView.");
    const cdp = await context.newCDPSession(page);
    async function tap(locator) {
      await locator.waitFor({ state: "visible" });
      await locator.scrollIntoViewIfNeeded();
      const point = await locator.evaluate(element => {
        const box = element.getBoundingClientRect();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [point]
      });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    return { page, tap };
  }

  let cookie;
  async function parentApi(path, body) {
    const headers = { Origin: origin, "Content-Type": "application/json" };
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined
    });
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    assert.ok(response.ok, path + " " + response.status);
    return response.json();
  }
  async function reports() {
    return (await parentApi("parent/reports?childId=" + child.id)).reports.filter(report => report.activity === "paint");
  }

  try {
    forward();
    await parentApi("login", { email, password, kind: "web" });
    assert.equal((await reports()).length, 0, "Use a fresh synthetic household.");
    let { page, tap } = await connect();
    page.setDefaultTimeout(15000);
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));
    const retry = page.getByRole("button", { name: "Try again", exact: true });
    const emailField = page.getByLabel("Email address", { exact: true });
    await emailField.filter({visible:true}).or(retry.filter({visible:true})).first().waitFor();
    if (await retry.isVisible()) await retry.click();
    await emailField.fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: "Play with default as " + child.nickname, exact: true }).click();
    await enterTabletTheme(page);
    await page.getByRole("option", { name: /Paint by Number/ }).click();
    await page.getByRole("button", { name: "Sun", exact: true }).click();
    assert.equal(await page.locator("#paint-screen .kid-art").getAttribute("src"), "assets/kid.png");
    assert.ok(await page.evaluate(() => innerWidth > innerHeight), "The installed app must be landscape.");

    const pot = n => page.locator(`#paint-pots [data-color="${n}"]`);
    const mark = n => page.locator(`#paint-labels [data-cell="${n}"]`);
    const cells = Paint.layout(0);
    const first = cells[0];
    const mode = process.env.SNAPDLY_TEST_LESSON;
    if (mode && !["live","fallback"].includes(mode)) throw new Error("SNAPDLY_TEST_LESSON accepts live or fallback.");
    if (mode) {
      // Observe the first-party response while leaving the request and its timeout untouched.
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = async function(input, options) {
          const response = await original.call(this,input,options);
          if (input === "/api/player/lesson-decision") {
            const {decision} = await response.clone().json();
            window.observedLesson = decision && {strategy:decision.strategyId,source:decision.source,reason:decision.reason,
              model:decision.model,latency:decision.latencyMs,fallback:decision.fallback};
          }
          return response;
        };
      });
      const examples = cells.filter(r => r.color === 5);
      assert.ok(examples.length >= 3);
      await tap(pot(2));
      await tap(mark(examples[0].id));
      await tap(mark(examples[1].id));
      await tap(page.getByRole("button", { name: "Show a match" }));
      await page.waitForFunction(() => window.observedLesson !== undefined);
      const decision = await page.evaluate(() => window.observedLesson);
      assert.ok(decision, "The server recognized the two comparable independent errors.");
      if (mode === "live") assert.equal(decision.source,"model","The approved Bedrock route must return a valid in-deadline result.");
      else assert.equal(decision.source,"unavailable");
      if (decision.strategy !== "continue") {
        assert.ok(["compare-marks","match-mark"].includes(decision.strategy));
        await tap(page.getByRole("button", {name:"Show me",exact:true}));
        const demo=page.getByRole("dialog",{name:/Look at both marks|Match the mark/});
        await demo.waitFor();
        await tap(demo.getByRole("button",{name:"Keep playing"}));
      }
      // The hint revealed a region for pot 2. This third pot-5 region was never revealed.
      await tap(pot(5));
      await tap(mark(examples[2].id));
      await writeFile(join(evidenceDir,"android-lesson-result.json"),JSON.stringify(decision,null,2)+"\n");
    }
    android("reverse", "--remove", endpoint);
    await tap(pot(first.color === 1 ? 2 : 1));
    await tap(mark(first.id));
    assert.equal(await mark(first.id).count(), 1);
    await tap(pot(first.color));
    await tap(mark(first.id));
    await tap(page.getByRole("button", { name: "Show a match" }));
    const hint = page.locator("#paint-blobs .kid-hint-target");
    await hint.waitFor();
    await page.screenshot({ path: join(evidenceDir, "android-paint-offline-hint.png") });

    for (const { id, color } of cells) {
      if (!await mark(id).count()) continue;
      await tap(pot(color));
      await tap(mark(id));
    }
    await page.getByRole("button", { name: "Pick a picture", exact: true }).waitFor();
    await page.screenshot({ path: join(evidenceDir, "android-paint-offline-finish.png") });
    assert.equal((await reports()).length, 0);

    android("shell", "am", "force-stop", pkg);
    forward();
    android("shell", "am", "start", "-n", pkg + "/.MainActivity");
    ({ page, tap } = await connect());
    page.setDefaultTimeout(15000);
    await page.getByRole("button", { name: "Play as " + child.nickname, exact: true }).click();
    await enterTabletTheme(page);
    await page.getByRole("option", { name: /Paint by Number/ }).waitFor();
    let archive = [];
    for (let i = 0; i < 60 && !archive.length; i++) {
      archive = await reports();
      if (!archive.length) await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(archive.length, 1);
    const saved = await parentApi("parent/reports/" + archive[0].id);
    const paint = saved.snapshot.activities.find(activity => activity.activity === "paint").observations[0];
    assert.equal(paint.evidence.mistakes, mode ? 3 : 1);
    assert.equal(paint.evidence.corrections, mode ? 3 : 1);
    assert.equal(paint.evidence.hints, mode ? 2 : 1);
    assert.equal(paint.evidence.filled, 20);
    assert.deepEqual(problems, []);
    const platform = /^emulator-/.test(serial) ? "Pixel Tablet emulator" : android("shell", "getprop", "ro.product.model");
    const androidVersion = android("shell", "getprop", "ro.build.version.release");
    const paintNotes = "PASS Android " + androidVersion + " " + platform +
      ". Installed landscape app signed in over private HTTPS, rendered bundled Paint with default avatar, showed a hint, finished offline, survived process termination, and synced one dated report after restart.";
    await writeFile(join(evidenceDir, "android-paint-result.txt"), paintNotes + "\n");
    console.log(paintNotes);

    await page.getByRole("option", { name: /Beach Sound Hunt/ }).click();
    await page.getByRole("button", { name: "Match letters", exact: true }).click();
    await page.locator(".hunt-target").first().waitFor();
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      window.playedBundledClips = [];
      HTMLMediaElement.prototype.play = function () {
        return play.call(this).then(() => window.playedBundledClips.push(this.currentSrc));
      };
    });
    android("reverse", "--remove", endpoint);
    await tap(page.locator(".hunt-target .hunt-speaker").first());
    await page.waitForFunction(() => window.playedBundledClips.some(src => /\/assets\/sound-hunt\/.*\.wav$/.test(src)));
    await page.screenshot({ path: join(evidenceDir, "android-sound-offline.png") });
    assert.deepEqual(problems, []);
    const soundNotes = "PASS Android " + androidVersion + " " + platform +
      ". The installed app played a bundled letter cue with the backend disconnected.";
    await writeFile(join(evidenceDir, "android-sound-result.txt"), soundNotes + "\n");
    console.log(soundNotes);
    forward();
    await page.getByRole("button", { name: /Games$/ }).last().click();
    await page.getByRole("option", { name: /Sand Letters/ }).click();
    await page.getByRole("button", { name: "Choose a letter" }).click();
    await page.getByRole("button", { name: "Practice capital L", exact: true }).click();
    const trace = page.getByRole("button", { name: "Trace it", exact: true });
    if (await trace.isVisible()) await trace.click();
    const surface = page.getByRole("img", { name: "Writing surface", exact: true });
    await surface.waitFor();
    android("reverse", "--remove", endpoint);
    const bounds = await surface.boundingBox();
    const touch = await page.context().newCDPSession(page);
    // A finger draws the vertical and horizontal of L as one continuous stroke.
    const stroke = [[28,16], [28,35], [28,60], [28,84], [50,84], [75,84]];
    for (const [i, [x, y]] of stroke.entries()) {
      await touch.send("Input.dispatchTouchEvent", { type: i ? "touchMove" : "touchStart", touchPoints: [
        {x: bounds.x + x * bounds.width / 100, y: bounds.y + y * bounds.height / 100}
      ] });
    }
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.getByText("You made it!", { exact: true }).waitFor();
    await page.screenshot({ path: join(evidenceDir, "android-sand-offline-trace.png") });
    const outcome = await page.evaluate(() => {
      const board = [...BeachPilot.active.values()].find(attempt =>
        attempt.activity === "sand-letters" && attempt.evidence.stage === "trace");
      return board && SnapdlyLessons.deriveOpportunities(board).map(({target, stage, outcome}) => ({target, stage, outcome}));
    });
    assert.deepEqual(outcome, [{target:"L", stage:"trace", outcome:"success"}]);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    assert.deepEqual(problems, []);
    const sandNotes = "PASS Android " + androidVersion + " " + platform +
      ". A finger traced a capital L with the reverse mapping removed. The bundled handwriting scorer recognized it and recorded one independent trace.";
    await writeFile(join(evidenceDir, "android-sand-result.txt"), sandNotes + "\n");
    console.log(sandNotes);
  } finally {
    try { forward(); } catch {}
    await browser?.close().catch(() => {});
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
