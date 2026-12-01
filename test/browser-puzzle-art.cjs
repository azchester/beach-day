"use strict";

const assert = require("node:assert/strict");
const { readFile, mkdir } = require("node:fs/promises");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const { openStore } = require("../server/store");
const { settings } = require("../server/settings");
const { enterTabletTheme } = require("./tablet-theme.cjs");
const { assemblePuzzle } = require("./browser-activity-runs.cjs");

async function main() {
  const [fixturePath, output] = process.argv.slice(2);
  if (!fixturePath || !output) throw new Error("Supply a fresh synthetic household JSON and evidence directory.");
  const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
  const config = settings();
  assert.ok(config.pilot?.synthetic && config.origin === fixture.origin &&
    /^http:\/\/127\.0\.0\.1:[0-9]+$/.test(fixture.origin) && fixture.email.endsWith(".test"));
  await mkdir(output, { recursive: true });
  const store = openStore(config.database, Date.now, config.pilot);
  const browser = await chromium.launch();
  try {
    // Fixtures are bundled fictional illustrations. All reads below use the normal authorized tablet session.
    for (const [index, name] of ["kid-think.png", "kid-cele-3.png"].entries()) {
      const { id } = fixture.children[index];
      assert.ok(!store.avatarVersion(id) && store.pilot.consent(id, "photo") !== "confirmed");
      const revision = store.pilot.submitConsent(id, "photo", Buffer.from("%PDF-synthetic"));
      assert.ok(store.pilot.approveConsent(id, "photo", revision));
      store.saveAvatar(id, randomUUID(), await readFile(join(__dirname, "../assets", name)));
    }
    const tablet = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    const page = await tablet.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(fixture.origin + "/?tablet=1");
    await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
    await page.getByLabel("Password", { exact: true }).fill(fixture.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const samples = [];

    for (const [index, child] of fixture.children.slice(0, 2).entries()) {
      await page.getByRole("button", { name: "Play as " + child.nickname, exact: true }).click();
      await page.waitForURL("**/games");
      await enterTabletTheme(page);
      await page.waitForFunction(() => window.BeachPilot?.device && !BeachPilot.blocked);
      await page.locator('[data-game="puzzle"]').click();
      await page.locator("#puzzle-picker[open]").waitFor();
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll(".puzzle-option img")];
        return images.length === 12 && images.every(img => img.src.startsWith("blob:") && img.complete && img.naturalWidth > 0);
      });
      const measurements = await page.evaluate(async () => {
        const images = [...document.querySelectorAll(".puzzle-option img")];
        return Promise.all(images.map(async (composed, index) => {
          const base = new Image();
          base.src = Puzzle.pictures[index].src.replace("/puzzles/", "/puzzles/backgrounds/").replace(".jpg", ".webp");
          await base.decode();
          const sample = image => {
            const canvas = document.createElement("canvas");
            canvas.width = 96;
            canvas.height = 72;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0, 96, 72);
            return ctx.getImageData(0, 0, 96, 72).data;
          };
          const scene = sample(composed), empty = sample(base);
          let changed = 0;
          for (let i = 0; i < scene.length; i += 4) {
            if (Math.max(...[0,1,2].map(c => Math.abs(scene[i+c] - empty[i+c]))) > 40) changed++;
          }
          const digest = await crypto.subtle.digest("SHA-256", scene);
          return { changed, digest: Array.from(new Uint8Array(digest)).join(",") };
        }));
      });
      assert.ok(measurements.every(scene => scene.changed > 120), "Every background has visible avatar pixels");
      samples.push(measurements.map(scene => scene.digest));
      await page.locator("#puzzle-options").screenshot({ path: join(output, "gallery-" + (index + 1) + ".png") });
      await page.getByRole("button", { name: "Beach", exact: true }).click();
      await tablet.setOffline(true);
      await page.locator("#puzzle-preview").click();
      const coherent = await page.evaluate(() => {
        const scene = document.querySelector(".puzzle-option img").src;
        return document.querySelector("#puzzle-preview-img").src === scene &&
          document.querySelector("#puzzle-peek-img").src === scene &&
          [...document.querySelectorAll(".jig image")].every(piece => piece.getAttribute("href") === scene);
      });
      assert.ok(coherent, "Pieces and previews must use the same local composition");
      await page.locator("#puzzle-peek-close").click();
      await assemblePuzzle(page, 3);
      assert.ok(await page.evaluate(() => {
        const reference = document.querySelector(".puzzle-option img").src;
        return [...document.querySelectorAll("#puzzle-screen.is-won .jig image")].filter(
          piece => piece.getAttribute("href") === reference).length === 9;
      }), "The assembled offline picture uses the active child's artwork");
      await tablet.setOffline(false);
      await page.getByRole("button", { name: "More games", exact: true }).click();
      if (!index) await page.locator("#choose-profile").click();
    }
    assert.ok(samples[0].every((digest, i) => samples[1][i] !== digest), "Siblings have different rendered art in all twelve scenes");
    store.deleteAvatar(fixture.children[1].id);
    await page.evaluate(() => BeachPilot.probe());
    assert.ok(await page.locator(".puzzle-option img").evaluateAll(imgs =>
      imgs.every((img, i) => img.getAttribute("src") === Puzzle.pictures[i].src)));
    assert.deepEqual(errors, []);
    console.log("PASS all twelve personalized puzzles, shared offline pixels, sibling switch and original-art fallback.");
  } finally {
    await browser.close();
    store.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
