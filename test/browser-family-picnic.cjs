"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright");
const { enterTabletTheme } = require("./tablet-theme.cjs");

async function run() {
  const fixture = JSON.parse(readFileSync(process.argv[2], "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture.origin) || !fixture.email.endsWith(".test")) {
    throw new Error("Use a fresh synthetic household on loopback with SNAPDLY_FAMILY_PICNIC=1.");
  }
  const browser = await chromium.launch();
  try {
    const adult = await browser.newContext(), tablet = await browser.newContext({ hasTouch: true }), visitor = await browser.newContext();
    const parent = await adult.newPage(), child = await tablet.newPage(), guest = await visitor.newPage();
    const errors = [];
    for (const page of [parent, child, guest]) page.on("pageerror", error => errors.push(error.message));
    async function login(page, asTablet) {
      await page.goto(fixture.origin + (asTablet ? "/?tablet=1" : "/"));
      await page.getByLabel("Email address", { exact: true }).fill(fixture.email);
      await page.getByLabel("Password", { exact: true }).fill(fixture.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    }
    await login(parent, false);
    await parent.getByRole("button", { name: "Children", exact: true }).click();
    const name = fixture.children[0].nickname;
    await parent.getByRole("button", { name: "Family picnic for " + name }).click();
    const controls = parent.locator("#family-picnic-manage");
    await controls.getByRole("button", { name: "Create invitation" }).click();
    const link = controls.getByLabel("Family picnic invitation link");
    await link.waitFor();
    const url = await link.inputValue();
    await login(child, true);
    await child.getByRole("button", { name: "Play with default as " + name, exact: true }).click();
    await child.waitForURL("**/games");
    await enterTabletTheme(child);
    await child.getByRole("button", { name: "Join family picnic" }).click();
    await guest.goto(url);
    await guest.getByRole("button", {name: "Join picnic", exact: true}).click();
    const board = child.locator("#family-picnic-play");
    await guest.locator('[data-item="fork"]').click();
    await guest.locator('[data-slot="fork"]').click();
    await board.locator('[data-slot="fork"].is-filled').waitFor();
    for (const id of ["plate", "cup"]) {
      await board.locator('[data-item="' + id + '"]').tap();
      await board.locator('[data-slot="' + id + '"]').tap();
    }
    await guest.locator('[data-slot="cup"].is-filled').waitFor();
    await guest.locator('[data-item="napkin"]').click();
    await guest.locator('[data-slot="napkin"]').click();
    await guest.getByText("You set the table together!").waitFor();
    await board.getByText("You set the table together!").waitFor();
    const deadline = Date.now() + 15000;
    let record, reports;
    while (Date.now() < deadline && !record) {
      const response = await adult.request.get(fixture.origin + "/api/parent/live/" + fixture.children[0].id);
      assert.equal(response.status(), 200);
      reports = await response.json();
      record = reports.activities.find(activity => activity.activity === "picnic-set")?.observations.find(o => o.contentId === "family-picnic");
      if (!record) await wait(200);
    }
    assert.ok(record, "Expected a child practice record");
    assert.equal(record.evidence.accepted, 2);
    assert.equal(record.evidence.opportunities, 2);
    assert.equal(record.evidence.boardType, "practice");
    assert.deepEqual(record.evidence.requiredZones, ["seat-0:plate", "seat-0:cup"]);
    const archive = await adult.request.get(fixture.origin + "/api/parent/reports?childId=" + fixture.children[0].id);
    assert.ok(!(await archive.json()).reports.some(row => row.activity === "picnic-set"));
    await controls.getByRole("button", { name: "End picnic and revoke link" }).click();
    await guest.getByText("The family picnic has ended.").waitFor();
    const revoked = await visitor.newPage();
    await revoked.goto(url);
    await revoked.getByRole("button", { name: "Join picnic" }).click();
    await revoked.getByText(/picnic has ended or its invitation is unavailable/).waitFor();
    await controls.getByRole("button", { name: "Create invitation" }).click();
    await link.waitFor();
    await adult.setOffline(true);
    await controls.waitFor({ state: "hidden" });
    assert.equal(await link.inputValue(), "");
    assert.equal(await parent.locator("#family-picnic-title").textContent(), "Family picnic");
    assert.equal(await parent.locator("#family-picnic-info").textContent(), "");
    await adult.setOffline(false);
    await parent.getByRole("button", { name: "Children", exact: true }).click();
    await parent.getByRole("button", { name: "Family picnic for " + name }).click();
    await controls.getByRole("button", { name: "Create invitation" }).click();
    await link.waitFor();
    const locked = await adult.request.post(fixture.origin + "/api/parent/lock", {
      headers: { Origin: fixture.origin }, data: {}
    });
    assert.equal(locked.status(), 200);
    await parent.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await controls.waitFor({ state: "hidden" });
    assert.equal(await link.inputValue(), "");
    assert.deepEqual(errors, []);
    console.log("PASS two devices jointly set one table, child-only practice reached the caregiver, and revocation ended play.");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
