"use strict";

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { execFile } = require("node:child_process");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { promisify } = require("node:util");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright");
const { makeServer } = require("../server");
const { settings } = require("../server/settings");
const { openStore } = require("../server/store");
const { previewProvider } = require("../server/pilot-mail");
const Paint = require("../paint");
const Crab = require("../crab-pilot");
const Tidy = require("../tidy-pilot");
const SoundContent = require("../sound-hunt-content");
const { assemblePuzzle, signIn, openSound, clearSound, playSoundBoard, pictureMode, letterMode,
  openPicnic, clearPicnic, placePicnic } = require("./browser-activity-runs.cjs");
const { freeGames } = require("./browser-free-games.cjs");
const run = promisify(execFile);
const cwd = resolve(__dirname, "..");

async function eventually(read, describe) {
  for (let i = 0; i < 80; i++) {
    const value = await read();
    if (value) return value;
    await wait(100);
  }
  throw new Error(describe);
}

async function playHistory(tablet, offset) {
  const hunt = await openSound(tablet, pictureMode);
  for (const days of [-2, -1]) {
    await tablet.page.evaluate(offset => { window.fixtureDayOffset = offset; }, days * 86400000);
    // Open this historical board after setting the clock.
    await hunt.getByRole("button", { name: "Level 1", exact: true }).tap();
    await playSoundBoard(tablet, hunt, pictureMode, 1);
    await tablet.page.evaluate(() => BeachPilot.flush());
  }
  await tablet.page.evaluate(offset => { window.fixtureDayOffset = offset; }, offset);
  await hunt.getByRole("button", { name: "‹ Games" }).tap();
}

async function missSoundContrast(tablet, hunt, returning = false) {
  let lastWrong;
  for (let trial = 0; trial < 2; trial++) {
    const wrong = hunt.locator('.hunt-answer:has(img[alt^="m"])').first();
    lastWrong = await wrong.locator("img").getAttribute("alt");
    await wrong.tap();
    await playSoundBoard(tablet, hunt, letterMode, 2);
    if (returning && !trial) {
      const offer = tablet.page.getByRole("button", { name:"Show me", exact:true });
      if (await offer.waitFor({ timeout:2100 }).then(() => true, () => false)) break;
    }
    if (!trial) await hunt.getByRole("button", { name: "↻ Another board" }).tap();
  }
  return lastWrong;
}

async function takeSoundLesson(tablet, hunt, strategy, previousWrong) {
  const bridge = strategy === "picture-letter-bridge";
  await tablet.page.getByRole("button", { name: "Show me", exact: true }).tap();
  const demo = tablet.page.getByRole("dialog", { name: bridge ? "From a picture to a letter" : "Listen to both sounds" });
  await demo.waitFor();
  const shown = await demo.locator("figure img").evaluateAll(nodes => nodes.map(node => node.alt));
  assert.ok(shown.length >= (bridge ? 1 : 2));
  await demo.getByRole("button", { name: "Try a practice turn" }).tap();
  await playSoundBoard(tablet, hunt, letterMode, 1);
  await hunt.getByRole("button", { name: "↻ Another board" }).tap();
  const fresh = await hunt.locator(".hunt-answer img").evaluateAll(nodes => nodes.map(node => node.alt));
  assert.ok(fresh.every(name => !shown.includes(name)), "fresh check excludes pictured examples");
  if (previousWrong) {
    const wrong = fresh.find(name => name !== previousWrong &&
      SoundContent.words.some(word => word.name === name && word.letter !== "S"));
    assert.ok(wrong, "unsuccessful bridge check has a fresh distractor");
    await hunt.getByRole("button", { name: wrong, exact: true }).tap();
  }
  await playSoundBoard(tablet, hunt, letterMode, 2);
  return [...shown, ...fresh];
}

async function exercise(browser, household, bridge) {
  const errors = [];
  const child = household.children[0];
  const tablet = await signIn(browser, household, child, errors);
  const caregiver = await signIn(browser, household, null, errors);
  const { page, context } = tablet;
  try {
    await page.waitForFunction(() => window.SnapdlyLessonClient?.enabled());
    // Pin only the synthetic board inputs. Play uses the actual tablet handlers,
    // sync, accepted history, authorized decision API and authored demonstrations.
    await page.evaluate(() => {
      const realNow = Date.now;
      window.fixtureDayOffset = 0;
      Date.now = () => realNow() + window.fixtureDayOffset;
      const create = SoundHunt.createBoard;
      let draw = 0;
      SoundHunt.createBoard = (activity, level, spec) => {
        if (activity !== "sound-picture" && activity !== "sound-letter") return create(activity, level, spec);
        const contrast = ["moon", "milk", "mitten", "mat"][draw++ % 4];
        return create(activity, level, { ...spec, requested: [activity === "sound-letter" ? "S" : "s"], contrast });
      };
    });
    await playHistory(tablet, 0);
    let hunt = await openSound(tablet, letterMode);
    await clearSound(tablet, hunt, letterMode, 2);
    async function checkReported(strategy, outcome) {
      return eventually(async () => {
        await page.evaluate(() => BeachPilot.flush());
        const response = await caregiver.page.request.get(household.origin + "/api/parent/live/" + child.id);
        assert.ok(response.ok());
        const report = await response.json();
        return report.activities.find(group => group.activity === "sound-letter")?.teaching.find(row =>
          row.strategyId === strategy && row.immediate?.outcome === outcome && row.status === "delivered");
      }, "No delivered " + strategy + " with a fresh independent " + outcome);
    }
    if (!bridge) {
      await playSoundBoard(tablet, hunt, letterMode, 2);
      await hunt.getByRole("button", { name: "↻ Another board" }).tap();
      const lastWrong = await missSoundContrast(tablet, hunt);
      await takeSoundLesson(tablet, hunt, "picture-letter-bridge", lastWrong);
      await checkReported("picture-letter-bridge", "error");
      await hunt.getByRole("button", { name: "‹ Games" }).tap();
      hunt = await openSound(tablet, letterMode);
    }
    await missSoundContrast(tablet, hunt, !bridge);
    const strategy = bridge ? "picture-letter-bridge" : "compare-sounds";
    const pictures = await takeSoundLesson(tablet, hunt, strategy);
    await checkReported(strategy, "success");
    assert.deepEqual(errors, []);
    console.log("PASS " + (bridge ? "picture-to-letter bridge using two independent picture dates" : "contrast after a prior unsuccessful bridge and new M distractor choices") +
      ", guided play and fresh uncued Level 2 check.");
    return pictures;
  } finally {
    await context.close();
    await caregiver.context.close();
  }
}

async function laterSoundCheck(browser, household, earlierPictures, offset) {
  const errors = [];
  const child = household.children[0];
  const tablet = await signIn(browser, household, child, errors);
  const caregiver = await signIn(browser, household, null, errors);
  try {
    await tablet.page.evaluate(({ earlierPictures, offset }) => {
      const realNow = Date.now;
      Date.now = () => realNow() + offset;
      const create = SoundHunt.createBoard;
      SoundHunt.createBoard = (activity, level, spec) => activity === "sound-letter" ?
        create(activity, level, { ...spec, requested: ["S"], words: spec.words.filter(word => !earlierPictures.includes(word.name)) }) :
        create(activity, level, spec);
    }, { earlierPictures, offset });
    const hunt = await openSound(tablet, letterMode);
    await playSoundBoard(tablet, hunt, letterMode, 2);
    await eventually(async () => {
      await tablet.page.evaluate(() => BeachPilot.flush());
      const response = await caregiver.page.request.get(household.origin + "/api/parent/live/" + child.id);
      const group = (await response.json()).activities.find(g => g.activity === "sound-letter");
      return group?.teaching.some(d => d.immediate?.outcome === "success" && d.later?.outcome === "success" &&
        d.later.playDate > d.immediate.playDate && d.later.id !== d.immediate.id);
    }, "The next-day fresh match was not linked in the caregiver view");
    assert.deepEqual(errors, []);
  } finally {
    await tablet.context.close();
    await caregiver.context.close();
  }
}

async function paintDemonstration(browser, household) {
  const errors = [];
  const child = household.children[1];
  const tablet = await signIn(browser, household, child, errors);
  const caregiver = await signIn(browser, household, null, errors);
  const { page, context } = tablet;
  try {
    await page.getByRole("option", { name: /Paint by Number/ }).tap();
    await page.getByRole("button", { name: "Sun", exact: true }).tap();
    const cells = Paint.layout(0);
    const target = cells.find(c => cells.filter(r => r.color === c.color).length >= 4).color;
    const regions = cells.filter(c => c.color === target);
    const other = cells.find(c => c.color !== target).color;
    const pot = id => page.locator('#paint-pots [data-color="' + id + '"]');
    const region = id => page.locator('#paint-labels [data-cell="' + id + '"]');
    for (const cell of regions.slice(0, 2)) {
      await pot(other).tap();
      await region(cell.id).tap();
      if (cell === regions[0]) {
        const firstOffer = page.getByRole("complementary", {name:"Optional teaching example"});
        await firstOffer.getByRole("button", {name:"Keep playing"}).tap();
      }
      await pot(target).tap();
      await region(cell.id).tap();
    }
    await pot(target).tap();
    await page.locator("#paint-screen [data-kid] button").tap();
    const demo = page.getByRole("dialog", { name: "Look at both marks" });
    await demo.waitFor();
    assert.equal(await demo.locator("figure").count(), 3);
    await demo.getByRole("button", { name: "Keep playing" }).tap();
    await pot(target).tap();
    await region(regions[3].id).tap();
    await context.setOffline(true);
    await page.evaluate(cells => {
      for (const { id, color } of cells) {
        const label = '#paint-labels [data-cell="' + id + '"]';
        if (!document.querySelector(label)) continue;
        document.querySelector('#paint-pots [data-color="' + color + '"]').click();
        document.querySelector(label).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
    }, cells);
    await page.getByRole("button", { name: "Pick a picture", exact: true }).waitFor().catch(async cause => {
      const state = await page.evaluate(() => ({ remaining: document.querySelectorAll("#paint-labels [data-cell]").length,
        retry: !document.querySelector("#paint-retry").hidden, status: document.querySelector("#pilot-status").textContent }));
      throw new Error("Paint completion failed " + JSON.stringify({ state, errors }), { cause });
    });
    await context.setOffline(false);
    await eventually(async () => {
      await page.evaluate(() => BeachPilot.flush());
      const response = await caregiver.page.request.get(household.origin + "/api/parent/live/" + child.id);
      const group = (await response.json()).activities.find(g => g.activity === "paint");
      return group?.teaching.some(d => d.strategyId === "compare-marks" && d.immediate?.outcome === "success");
    }, "Paint caregiver follow-up is missing");
    const reports = await caregiver.page.request.get(household.origin + "/api/parent/reports?childId=" + child.id);
    assert.equal((await reports.json()).reports.filter(report => report.activity === "paint").length, 1);
    assert.deepEqual(errors, []);
    console.log("PASS two corrected Paint errors, an explicit Help request, a model-selected mark comparison, a fresh region and one offline picture report.");
    await page.getByRole("button", { name: "More games", exact: true }).tap();
    const picnic = await openPicnic(tablet, "Set a Place");
    await placePicnic(picnic);
    await picnic.getByRole("button", { name: "↻ Another turn" }).tap();
    await placePicnic(picnic);
    await page.getByRole("button", { name: "Try Round 3", exact: true }).tap();
    await placePicnic(picnic);
    await picnic.getByRole("button", { name: "→ Round 3", exact: true }).tap();
    await picnic.getByRole("button", { name: "‹ Games" }).tap();
    await page.evaluate(() => {
      const create = SoundHunt.createBoard;
      let draw = 0;
      SoundHunt.createBoard = (activity, level, spec) => activity === "sound-letter" && level === 2 ?
        create(activity, level, { ...spec, requested: [draw++ % 2 ? "T" : "S"] }) : create(activity, level, spec);
    });
    const hunt = await openSound(tablet, letterMode);
    await clearSound(tablet, hunt, letterMode, 2);
    await playSoundBoard(tablet, hunt, letterMode, 2);
    await hunt.getByRole("button", { name: "↻ Another board" }).tap();
    await playSoundBoard(tablet, hunt, letterMode, 2);
    await page.getByRole("button", { name: "Try Level 4", exact: true }).tap();
    await playSoundBoard(tablet, hunt, letterMode, 4);
    await hunt.getByRole("button", { name: "→ Level 4", exact: true }).tap();
    await eventually(async () => {
      const response = await page.request.get(household.origin + "/api/player/state");
      const { progress } = await response.json();
      if (progress["picnic-set"].clearedRounds.join() !== "1,2" || progress["sound-letter"].clearedRounds.join() !== "1,2,3") return false;
      const live = await caregiver.page.request.get(household.origin + "/api/parent/live/" + child.id);
      const { activities } = await live.json();
      return [["picnic-set", "3"], ["sound-letter", "4"]].every(([id, stage]) =>
        activities.find(a => a.activity === id)?.teaching.some(d => d.strategyId === "readiness-check" &&
          d.immediate?.outcome === "success" && d.immediate.stage === stage));
    }, "Independent destination checks did not retain earned progress and link to the originating offer");
    console.log("PASS clean boards qualified through the real decision API, unlocked both destinations and linked the assessed destination responses in the caregiver view.");
  } finally {
    await context.close();
    await caregiver.context.close();
  }
}

async function boardDemonstrations(browser, household) {
  const errors = [];
  const tablet = await signIn(browser, household, household.children[1], errors);
  const { page, context } = tablet;
  async function seeDemo(title) {
    await page.getByRole("button", { name: "Show me", exact: true }).tap();
    const demo = page.getByRole("dialog", { name: title, exact: true });
    await demo.getByRole("button", { name: "Keep playing", exact: true }).tap();
  }
  try {
    await page.locator('[data-game="puzzle"]').tap();
    await page.locator(".puzzle-option").first().tap();
    for (let board = 0; board < 2; board++) {
      await page.locator("#puzzle-screen .kid-button").tap();
      await assemblePuzzle(page, 3);
      if (!board) await page.getByRole("button", { name: "Try again", exact: true }).tap();
    }
    await seeDemo("Look at the edges");
    await page.getByRole("button", { name: "More games", exact: true }).tap();
    await page.locator('[data-game="tidy"]').tap();
    const tidy = page.locator("#play-screen");
    const tray = tidy.locator("#sand [data-id]");
    const pieces = new Map(Tidy.collections.flat().map(piece => [piece.id, piece]));
    for (let board = 0; board < 2; board++) {
      await tray.first().waitFor();
      const first = pieces.get(await tray.first().getAttribute("data-id"));
      await tray.first().tap();
      await tidy.locator('[data-pool]:not([data-pool="' + first.kind + '"])').first().tap();
      await tidy.locator('[data-pool="' + first.kind + '"]').tap();
      while (await tray.count()) {
        const item = pieces.get(await tray.first().getAttribute("data-id"));
        await tray.first().tap();
        await tidy.locator('[data-pool="' + item.kind + '"]').tap();
        // The second unsuccessful board immediately opens the mandatory example.
        if (await tidy.locator("#sand .kid-hint-target").count()) break;
      }
    }
    await seeDemo("Look at these two");
    assert.ok(await tidy.locator("#sand .kid-hint-target").count(), "required practice cue survives the demo");
    await tidy.getByRole("button", { name: /Games/ }).first().tap();
    await page.locator('[data-game="path"]').tap();
    const path = page.locator("#path-screen");
    for (let round = 1; round <= 3; round++) {
      await path.getByText(round + "/9", { exact: true }).waitFor();
      if (round > 1) await path.getByRole("button", { name: "Ask for a hint" }).tap();
      const scene = await path.locator(".tile").evaluateAll(nodes => nodes.map(node => ({
        start: node.classList.contains("here"), goal: node.classList.contains("goal"),
        blocked: node.classList.contains("rock") || node.classList.contains("water")
      })));
      const mask = Crab.blocked(scene.flatMap((cell, index) => cell.blocked ? [index] : []));
      const route = Crab.route(scene.findIndex(cell => cell.start), scene.findIndex(cell => cell.goal), mask);
      for (const id of route.slice(1)) {
        const { x, y } = Crab.point(id);
        await path.locator('.tile[data-x="' + x + '"][data-y="' + y + '"]').tap();
      }
    }
    await seeDemo("A new way around");
    await path.getByText("4/9", { exact: true }).waitFor();
    await path.getByRole("button", { name: "Games", exact: true }).tap();
    const picnic = await openPicnic(tablet, "Serve the Guests");
    await clearPicnic(picnic, 2);
    for (let turn = 0; turn < 2; turn++) {
      await picnic.locator('[data-item="plate"]').tap();
      await picnic.locator('[data-zone="seat-0:plate"]').tap();
      await placePicnic(picnic);
      if (!turn) await picnic.getByRole("button", { name: "↻ Another turn" }).tap();
    }
    await page.getByRole("button", { name: "Show me" }).tap();
    const scan = page.getByRole("dialog", { name: "Look at each place" });
    await scan.getByRole("button", { name: "Try a practice turn" }).tap();
    await placePicnic(picnic);
    await picnic.getByRole("button", { name: "↻ Another turn" }).tap();
    await picnic.locator('[aria-current="step"][aria-label="Round 2"]').waitFor();
    await placePicnic(picnic);
    assert.deepEqual(errors, []);
    console.log("PASS cued Puzzle boards, mandatory Tidy practice, supported Crab detours and completed-seat Picnic errors each led to their authored demonstration and a return to play.");
  } finally {
    await context.close();
  }
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), "snapdly-sound-teaching-"));
  let offset = 0;
  const now = () => Date.now() + offset;
  const port = Number(process.env.SNAPDLY_TUTOR_TEST_PORT || 18772);
  const env = { PATH: process.env.PATH, HOME: process.env.HOME,
    SNAPDLY_SYNTHETIC: "1", SNAPDLY_PILOT: "1", HOST: "127.0.0.1", PORT: String(port),
    SNAPDLY_ORIGIN: "http://127.0.0.1:" + port, SNAPDLY_DB: join(dir, "pilot.sqlite"),
    MAIL_PREVIEW_DIR: join(dir, "mail"), SNAPDLY_ACCOUNT_MAIL_KEY: randomBytes(32).toString("hex") };
  let store, browser, server;
  try {
    await run(process.execPath, ["server/operator.js", "migrate"], { env, cwd });
    const config = settings(env);
    store = openStore(config.database, now, config.pilot);
    // Only inference is canned. The server derives and validates each eligible
    // option and the selected reason from the synthetic child's own record.
    const soundDecisions = [];
    function chooseLesson(input) {
      if (input.assessment?.action === "help-request" && input.activity !== "paint") {
        return require("./lesson-fixture.cjs").answer(input, "continue");
      }
      if (input.activity === "paint" && input.assessment?.moment === "play-response") {
        const option = input.bkt.n === 1 && input.evidence.some(f => f.outcome === "error" && !f.corrected)
          ? "compare-marks" : "continue";
        return require("./lesson-fixture.cjs").answer(input,option);
      }
      const earlierBridgeFailed = input.prior.some(row =>
        row.strategyId === "picture-letter-bridge" && row.delivered && row.immediate === "error");
      const soundOrder = earlierBridgeFailed ? ["compare-sounds", "picture-letter-bridge"] : ["picture-letter-bridge", "compare-sounds"];
      const option = [...soundOrder, "compare-marks", "matching-edge", "contrast-objects",
        "contrast-routes", "scan-seats", "readiness-check"].map(id =>
        input.options.find(option => option.id === id)).find(Boolean);
      if (input.activity === "sound-letter" && input.stage === "2" && input.target === "S") {
        soundDecisions.push({ input, selected: option?.id });
      }
      return require("./lesson-fixture.cjs").answer(input,option?.id || "continue");
    }
    server = makeServer({
      store, now, origin: config.origin, syntheticSso: true,
      mailPreview: true, pilotProvider: previewProvider(config.mail.previewDir), chooseLesson
    });
    await new Promise((ready, fail) => server.once("error", fail).listen(port, "127.0.0.1", ready));
    browser = await chromium.launch();
    const households = await Promise.all([0, 1].map(async index => {
      const filename = join(dir, "household-" + index + ".json");
      await run(process.execPath, ["scripts/synthetic-household.js", filename], { env, cwd });
      return JSON.parse(await readFile(filename, "utf8"));
    }));
    const pictures = await Promise.all(households.map((household, index) => exercise(browser, household, index === 0)));
    assert.ok(soundDecisions.some(({ input, selected }) =>
      selected === "compare-sounds" && input.bkt.successes >= 1 && input.bkt.errors >= 2 &&
      input.prior.some(row => row.strategyId === "picture-letter-bridge" && row.delivered && row.immediate === "error") &&
      input.options.some(option => option.id === "compare-sounds" && option.reason === "in_activity_support")),
    "the server supplies the earlier unsuccessful bridge, independent S history and eligible contrast to the decision");
    await Promise.all([paintDemonstration(browser, households[0]), boardDemonstrations(browser, households[1])]);
    offset = 86400000;
    await Promise.all(households.map((household, i) => laterSoundCheck(browser, household, pictures[i], offset)));
    console.log("PASS both households' later-day fresh matches appeared on separate original play dates in their caregiver views.");
    await freeGames(browser, households[0], store);
  } finally {
    await browser?.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store?.close();
    await rm(dir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
