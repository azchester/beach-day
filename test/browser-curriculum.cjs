"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { chromium } = require("playwright");
const Paint = require("../paint");
const PaintProgress = require("../paint-progress");

async function main() {
  const { origin, email, password, children } = JSON.parse(await readFile(process.argv[2], "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test") || children.length < 2) {
    throw new Error("Use a fresh synthetic household with two children on loopback.");
  }
  const browser = await chromium.launch({ executablePath: process.env.SNAPDLY_CHROMIUM_PATH });
  try {
    const tablet = await browser.newContext();
    const post = async (path, data) => {
      const response = await tablet.request.post(origin + "/api/" + path, { headers: { Origin: origin }, data });
      assert(response.ok(), path + " rejected");
      return response.json();
    };
    await post("login", { email, password, kind: "tablet" });
    const [first, sibling] = children;
    await post("player/select", { childId: first.id });
    const layouts = [{ width: 390, height: 844 }, { width: 1366, height: 940 }];
    const views = await Promise.all(layouts.map(async viewport => {
      const ctx = await browser.newContext({ viewport });
      const page = await ctx.newPage();
      await page.goto(origin + "/");
      await page.getByLabel("Email address", { exact: true }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByRole("button", { name: "Curriculum map" }).click();
      await page.locator("#curriculum-child").selectOption(first.id);
      await page.getByRole("button", { name: "Sensorial", exact: true }).click();
      const paint = page.locator('details[data-activity="paint"]');
      await paint.locator("summary").click();
      await paint.locator(".curriculum-state").filter({ hasText: "Available" }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      return { page, paint };
    }));
    // Upload an older completed board from its original tablet session after the maps are already open.
    const id = randomUUID();
    const endedAt = Date.now() - 2 * 86_400_000;
    const attempt = {
      id, runId: id, childId: first.id, activity: "paint", contentId: Paint.PICTURES[0], contentVersion: 1,
      startedAt: endedAt - 3000, endedAt, outcome: "completed",
      events: Paint.layout(0).map(cell => ({ id: randomUUID(), action: "response", regionId: cell.id, potId: cell.color })),
      evidence: { ...PaintProgress.deal(first.id, {}), activeMs: 2300 }
    };
    for (let i = 0; i < 2; i++) assert.deepEqual((await post("player/sync", { attempts: [attempt] })).accepted, [id]);
    await Promise.all(views.map(async ({ page, paint }) => {
      await paint.getByText(/1 recorded attempt · 1 activity completion/).waitFor({ timeout: 35_000 });
      assert(await paint.getByText(/Last played/).isVisible());
      await page.locator("#curriculum-child").selectOption(sibling.id);
      await page.getByRole("button", { name: "Sensorial", exact: true }).click();
      await paint.locator(".curriculum-state").filter({ hasText: "Available" }).waitFor();
      assert.equal(await page.getByText(/1 recorded attempt/).count(), 0);
      await page.locator("#curriculum-suggestion button").click();
      assert.equal(await page.locator("#curriculum-lessons details[open]").count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }));
    console.log("Phone and desktop curriculum maps passed sibling switching, suggested activity, delayed sync and retry.");
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
