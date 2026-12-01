"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");
const { mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const Content = require("../sound-hunt-content");
const Tidy = require("../tidy-pilot");

async function main() {
  const [fixturePath, evidenceDir] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir) throw new Error("Usage: node test/browser-games.cjs HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, password, children } = JSON.parse(readFileSync(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) throw new Error("Use a loopback synthetic fixture.");
  mkdirSync(evidenceDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    const touch = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const tablet = await touch.newPage();
    const errors = [];
    tablet.on("pageerror", error => errors.push(error.message));
    await tablet.goto(origin + "/?tablet=1");
    await tablet.getByLabel("Email address", { exact: true }).fill(email);
    await tablet.getByLabel("Password", { exact: true }).fill(password);
    await tablet.getByRole("button", { name: "Sign in", exact: true }).click();
    await tablet.getByRole("button", { name: "Play with default as " + children[0].nickname, exact: true }).click();
    await enterTabletTheme(tablet);
    await tablet.waitForURL("**/games");
    const game = id => tablet.locator(`[data-game="${id}"]`).tap();
    const snap = name => tablet.screenshot({ path: join(evidenceDir, `${name}.png`) });

    await game("picnic");
    const picnic = tablet.locator("#picnic-screen");
    await picnic.getByRole("button", { name: "Set a Place", exact: true }).tap();
    await picnic.getByRole("button", { name: "Show a picnic hint" }).tap();
    assert.equal(await picnic.locator(".picnic-highlight").count(), 2);
    const picnicItem = item => picnic.locator(`[data-item="${item}"]`).tap();
    const picnicTarget = (item, seat = 1) => picnic.locator(`[data-zone="seat-${seat}:${item}"]`).tap();
    await picnicItem("fork");
    await picnicTarget("plate");
    await picnic.getByText("Try another place.").waitFor();
    await touch.setOffline(true);
    for (const item of ["plate","cup","fork","napkin"]) {
      await picnicItem(item);
      await picnicTarget(item);
    }
    await picnic.getByText("Every place is ready!").waitFor();
    await snap("picnic-set-offline");
    await touch.setOffline(false);
    await picnic.getByRole("button", { name: "Serve the Guests", exact: true }).tap();
    for (const item of ["plate","cup","fork","napkin"]) {
      await picnicItem(item);
      await picnicTarget(item);
    }
    await picnic.getByText("Every place is ready!").waitFor();
    await snap("picnic-serve-finished");
    console.log("PASS browser Picnic: Set hint, wrong-item return, offline board finish, then Serve finish.");
    await picnic.getByRole("button", { name: "‹ Games" }).tap();

    await game("sound-hunt");
    const hunt = tablet.locator("#sound-hunt-screen");
    for (const [title, mode] of [["Match pictures", "picture"], ["Match letters", "letter"]]) {
      await hunt.getByRole("button", { name: title, exact: true }).tap();
      const target = hunt.locator(".hunt-target");
      await target.waitFor();
      let matching;
      if (mode === "letter") matching = (await target.locator(".hunt-letter").textContent()).trim();
      if (mode === "picture") {
        const name = await target.locator("img").getAttribute("alt");
        matching = Content.words.find(entry => entry.name === name).phoneme;
      }
      const media = tablet.waitForResponse(response => response.url().endsWith(".wav") && response.ok());
      await target.getByRole("button", { name: /^Listen to/ }).tap();
      await media;
      const images = hunt.locator(".hunt-answer img");
      for (const image of await images.all()) {
        const name = await image.getAttribute("alt");
        const word = Content.words.find(entry => entry.name === name);
        if ((mode === "letter" ? word.letter : word.phoneme) === matching) {
          await hunt.getByRole("button", { name, exact: true }).tap();
          break;
        }
      }
      await hunt.getByText("You found the matches!").waitFor();
      await snap(`sound-${mode}-finished`);
      await hunt.getByRole("button", { name: "‹ Sound Hunt" }).tap();
    }
    await hunt.getByRole("button", { name: "‹ Games" }).tap();
    console.log("PASS browser Sound Hunt: both picker modes, each target clip served and one correct board finished.");

    await game("tidy");
    const tidy = tablet.locator("#play-screen");
    await tidy.waitFor();
    const tray = tidy.locator("#sand [data-id]");
    assert.equal(await tray.count(), 6);
    while (await tray.count()) {
      const id = await tray.first().getAttribute("data-id");
      const item = Tidy.collections.flat().find(piece => piece.id === id);
      assert.ok(item);
      await tray.first().tap();
      await tidy.locator(`[data-pool="${item.kind}"]`).tap();
    }
    await tidy.locator(".tidy-pool-swatch").first().waitFor();
    assert.equal(await tidy.locator("#sand [data-id]").count(), 6);
    await snap("tidy-color-second-round");
    await tidy.locator("[data-back]").tap();
    console.log("PASS browser Tide Pool Tidy: normal entry, six touch placements, same-piece transition to color swatches.");

    await game("path");
    const path = tablet.locator("#path-screen");
    await path.waitFor();
    assert.equal(await path.locator(".tile").count(), 24);
    assert.equal(await path.locator(".tile.rock,.tile.water").count(), 0);
    const target = path.locator(".tile.goal");
    const row = await target.getAttribute("data-y");
    for (let x = 4; x >= 0; x--) await path.locator(`.tile.legal[data-x="${x}"][data-y="${row}"]`).tap();
    await path.locator(".tile.rock,.tile.water").first().waitFor();
    assert.equal(await path.locator(".tile.rock,.tile.water").count(), 2);
    await snap("crab-second-round");
    console.log("PASS browser Crab Path: normal entry, 6×4 grid, five touch moves, two certified obstacles next round.");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
