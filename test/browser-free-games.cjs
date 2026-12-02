"use strict";

const assert = require("node:assert/strict");
const Paint = require("../paint");
const { assemblePuzzle, signIn, openSound, playSoundBoard, pictureMode, letterMode,
  openPicnic, placePicnic } = require("./browser-activity-runs.cjs");

async function freeGames(browser, household, store) {
  const child = household.children[0];
  const account = store.householdByEmail(household.email);
  // This profile previously played with the tutor and has a stale preference.
  store.saveDifficulty(child.id, "puzzle", "hard");
  assert.ok(store.pilot.setAccess(account.id, child.id, "free", false));
  const errors = [], writes = [];
  const tablet = await signIn(browser, household, child, errors);
  const { page, context } = tablet;
  try {
    page.on("request", req => {
      if (req.method() === "POST") writes.push(new URL(req.url()).pathname);
    });
    await page.reload();
    const profile = await page.locator("#player-settings").textContent();
    assert.equal(JSON.parse(profile).pilot, false);
    assert.deepEqual(JSON.parse(profile).difficulty, {});
    const state = await (await page.request.get(household.origin + "/api/player/state")).json();
    assert.equal(state.access.plan, "free");
    assert.deepEqual(state.difficulty, {});
    const pick = id => page.locator('[data-game="' + id + '"]').tap();
    const moreGames = () => page.locator("#more-games").tap();
    const again = () => page.locator("#play-again").tap();
    await pick("tidy");
    const pieces = page.locator("#sand .piece");
    await pieces.first().waitFor();
    assert.equal(await pieces.count(), 3);
    while (await pieces.count()) {
      const label = await pieces.first().getAttribute("aria-label");
      const pool = { castle: "sandcastles", rock: "rocks", stick: "rocks", shell: "shells" }[label];
      assert.ok(pool, label);
      await pieces.first().tap();
      await page.locator('[data-pool="' + pool + '"]').tap();
    }
    await again();
    assert.equal(await pieces.count(), 3);
    await page.locator("#play-screen [data-back]").tap();
    await pick("path");
    const path = page.locator("#path-board");
    await path.locator(".tile.here").waitFor();
    assert.equal(await path.locator(".tile").count(), 10);
    assert.equal(await path.locator(".tile.rock, .tile.water").count(), 0);
    const position = selector => path.locator(selector).evaluate(tile => ({
      x: Number(tile.dataset.x), y: Number(tile.dataset.y)
    }));
    const crab = await position(".tile.here");
    const bucket = await position(".tile.goal");
    while (crab.x !== bucket.x || crab.y !== bucket.y) {
      if (crab.x !== bucket.x) crab.x += Math.sign(bucket.x - crab.x);
      else crab.y += Math.sign(bucket.y - crab.y);
      await path.locator(`.tile.legal[data-x="${crab.x}"][data-y="${crab.y}"]`).tap();
    }
    await again();
    assert.equal(await path.locator(".tile").count(), 10);
    await page.locator("#path-screen [data-back]").tap();
    await pick("puzzle");
    await page.locator("#puzzle-options button").first().tap();
    await page.locator("#puzzle-field .jig").first().waitFor();
    assert.equal(await page.locator("#puzzle-field .jig").count(), 9);
    assert.equal(await page.locator("[data-change-difficulty]:visible").count(), 0);
    await assemblePuzzle(page, 3);
    await moreGames();
    await pick("paint");
    await page.getByRole("button", { name: "Sun", exact: true }).tap();
    for (const { id, color } of Paint.layout(0)) {
      await page.locator('#paint-pots [data-color="' + color + '"]').tap();
      await page.locator('#paint-labels [data-cell="' + id + '"]').tap();
    }
    await moreGames();
    await pick("crayon");
    await page.getByRole("button", { name: "Sun", exact: true }).tap();
    await page.locator("#crayon-canvas").tap();
    await page.locator("#crayon-done").tap();
    await moreGames();
    for (const title of ["Set a Place", "Serve the Guests"]) {
      const picnic = await openPicnic(tablet, title);
      for (let turn = 0; turn < 3; turn++) {
        assert.equal(await picnic.getByRole("navigation", { name: "Picnic rounds" }).count(), 0);
        await placePicnic(picnic);
        await picnic.getByRole("button", { name: "↻ Another turn" }).tap();
      }
      await picnic.getByRole("button", { name: "‹ Games" }).tap();
    }
    for (const mode of [pictureMode, letterMode]) {
      const hunt = await openSound(tablet, mode);
      for (let turn = 0; turn < 3; turn++) {
        assert.equal(await hunt.getByRole("navigation", { name: "Sound Hunt levels" }).count(), 0);
        assert.equal(await hunt.locator(".hunt-answer").count(), 2);
        await playSoundBoard(tablet, hunt, mode, 1);
        await hunt.getByRole("button", { name: "↻ Another board" }).tap();
      }
      await hunt.getByRole("button", { name: "‹ Games" }).tap();
    }
    assert.deepEqual(await page.evaluate(() => ({
      queued: BeachPilot.pending.size, active: BeachPilot.active.size, dbOpen: Boolean(BeachPilot.db),
      tutor: SnapdlyLessonClient.enabled()
    })), { queued: 0, active: 0, dbOpen: false, tutor: false });
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    const denied = await page.request.post(household.origin + "/api/player/difficulty", {
      headers: { Origin: household.origin }, data: { childId: child.id, game: "puzzle", level: "medium" }
    });
    assert.equal(denied.status(), 403);
    assert.equal(store.preferences(child.id).puzzle, "hard");
    console.log("PASS all seven established free games used a fixed challenge, with no gameplay or preference POST, tutor call or local journal.");
  } finally {
    await context.close();
  }
}

module.exports = { freeGames };
