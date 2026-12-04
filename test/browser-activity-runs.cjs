"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

const assert = require("node:assert/strict");
const { browserSignIn } = require("./sso-fixture.cjs");
const { mkdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { chromium } = require("playwright");
const Content = require("../sound-hunt-content");
const Crab = require("../crab-pilot");
const Tidy = require("../tidy-pilot");

const byLabel = new Map(Content.words.map(word => [word.name, word]));
const pictureMode = { activity: "sound-picture", title: "Match pictures" };
const letterMode = { activity: "sound-letter", title: "Match letters" };
const tabletOptions = { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" };
const items = ["plate", "cup", "fork", "napkin"];

async function until(predicate, description, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await predicate();
    if (value) return value;
    await wait(100);
  }
  throw new Error("Timed out waiting for " + description);
}

async function get(page, url) {
  const response = await page.request.get(url);
  assert.ok(response.ok(), url + " returned " + response.status());
  return response.json();
}

async function signIn(browser, fixture, child, errors) {
  const context = await browser.newContext(child ? tabletOptions : {});
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(fixture.origin + (child ? "/?tablet=1" : "/"));
  await browserSignIn(page, fixture, child ? "tablet" : "web");
  if (child) {
    await page.getByRole("button", { name: "Play with default as " + child.nickname, exact: true }).click();
    await page.waitForURL("**/games");
    if (JSON.parse(await page.locator("#player-settings").textContent()).pilot) await enterTabletTheme(page);
  } else await page.getByRole("heading", { name: "Parent portal", exact: true }).waitFor();
  return { page, context };
}

async function openPicnic(tablet, title) {
  await tablet.page.locator('[data-game="picnic"]').tap();
  const picnic = tablet.page.locator("#picnic-screen");
  await picnic.getByRole("button", { name: title, exact: true }).tap();
  await picnic.locator(".picnic-board").waitFor();
  return picnic;
}

async function placePicnic(picnic) {
  const destinations = await picnic.locator("[data-zone]").evaluateAll(zones =>
    zones.filter(zone => !zone.getAttribute("aria-label")?.endsWith(", occupied")).map(zone => zone.dataset.zone));
  assert.ok(destinations.length < 17 && destinations.length > 0);
  for (const destination of destinations) {
    const item = destination.split(":").at(-1);
    assert.ok(items.includes(item));
    await picnic.locator(`[data-item="${item}"]`).tap();
    await picnic.locator(`[data-zone="${destination}"]`).tap();
  }
  await picnic.getByText(/^(Every place is ready!|Picnic complete!)$/).waitFor();
}

async function clearPicnic(picnic, lastRound) {
  for (let round = 1; round < lastRound; round++) {
    await picnic.getByRole("button", { name: "Round " + round, exact: true }).waitFor();
    for (let tally = 1; tally <= 3; tally++) {
      await placePicnic(picnic);
      const next = tally < 3 ? "↻ Another turn" : "→ Round " + (round + 1);
      await picnic.getByRole("button", { name: next, exact: true }).tap();
    }
  }
}

function interruptFirstAcknowledgement(tablet, activity, terminalRound) {
  let terminalId;
  let retried = false;
  return tablet.page.route("**/api/player/sync", async route => {
    const { attempts = [] } = route.request().postDataJSON();
    const terminal = attempts.find(attempt => attempt.activity === activity && attempt.evidence.round === terminalRound);
    if (!terminal) return route.continue();
    const response = await route.fetch();
    assert.ok(response.ok());
    const { accepted } = await response.json();
    if (!terminalId) {
      assert.ok(accepted.includes(terminal.id), "backend must accept the attempt before its acknowledgement is lost");
      terminalId = terminal.id;
      return route.abort("failed");
    }
    retried ||= accepted.includes(terminalId);
    return route.fulfill({ response });
  }).then(() => () => retried);
}

async function recommendationFixture(tablet, activity, round, recommendation) {
  const eligibleCalls = [];
  await tablet.page.route("**/api/player/lesson-decision", route => {
    const request = route.request().postDataJSON();
    const eligible = request.activity === activity && request.stage === String(round) &&
      request.available.includes("readiness-check") && request.current.evidence.clean &&
      !request.current.evidence.hints && !request.current.evidence.mistakes;
    if (eligible) eligibleCalls.push(request);
    const { childId, attemptId, target, stage, format, boundary, revision, versions } = request;
    const strategyId = recommendation === "readiness" ? "readiness-check" : recommendation;
    return route.fulfill({ json: { decision: eligible ? { id: crypto.randomUUID(), childId, attemptId, activity, target,
      stage, format, boundary, revision, versions, boardDigest:request.boardDigest,cutoff:request.cutoff,visitId:request.visitId, strategyId, reason: "independent_readiness" } : null } });
  });
  return eligibleCalls;
}

async function openSound(tablet, mode) {
  await tablet.page.locator('[data-game="sound-hunt"]').tap();
  const hunt = tablet.page.locator("#sound-hunt-screen");
  await hunt.getByRole("button", { name: mode.title, exact: true }).tap();
  await hunt.locator(".hunt-target").first().waitFor();
  return hunt;
}

async function playSoundBoard(tablet, hunt, mode, level) {
  const targets = await hunt.locator(".hunt-target").evaluateAll(nodes =>
    nodes.map(node => node.querySelector(".hunt-letter")?.textContent ?? node.querySelector("img").alt));
  const choiceNames = await hunt.locator(".hunt-answer img").evaluateAll(nodes => nodes.map(node => node.alt));
  const matching = mode === letterMode ? targets : targets.map(name => byLabel.get(name).phoneme);
  assert.equal(targets.length, level <= 3 ? 1 : 2);
  assert.equal(new Set(choiceNames).size, choiceNames.length);
  for (const name of choiceNames) {
    const entry = byLabel.get(name);
    assert.ok(entry, "Unknown choice " + name);
    const targetIndex = matching.indexOf(mode === letterMode ? entry.letter : entry.phoneme);
    if (targetIndex === -1) continue;
    const card = hunt.getByRole("button", { name, exact: true });
    if (level <= 3) await card.tap();
    else {
      const from = await card.boundingBox();
      const to = await hunt.locator(".hunt-target").nth(targetIndex).boundingBox();
      assert.ok(from && to);
      await tablet.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await tablet.page.mouse.down();
      await tablet.page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 3 });
      await tablet.page.mouse.up();
    }
  }
  await hunt.getByText(/^(You found the matches!|Sound Hunt complete!)$/).waitFor();
}

async function clearSound(tablet, hunt, mode, lastLevel) {
  for (let level = 1; level < lastLevel; level++) {
    await hunt.locator(`[aria-current="step"][aria-label="Level ${level}"]`).waitFor();
    for (let tally = 1; tally <= 3; tally++) {
      await playSoundBoard(tablet, hunt, mode, level);
      const next = tally < 3 ? "↻ Another board" : "→ Level " + (level + 1);
      await hunt.getByRole("button", { name: next, exact: true }).tap();
    }
  }
}

function puzzlePiece(page, id) {
  return page.locator(`#puzzle-field .jig[data-id="${id}"]`);
}

async function dragPuzzlePiece(page, id, x, y, { releaseX = x, releaseY = y, finish = "pointerup" } = {}) {
  const target = puzzlePiece(page, id);
  const box = await target.boundingBox();
  assert.ok(box, "piece " + id + " is visible");
  if (Math.hypot(x - box.x, y - box.y) < 6) return;
  const center = (left, top) => ({ clientX: left + box.width / 2, clientY: top + box.height / 2 });
  const pointer = { pointerId: id + 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true };
  await target.dispatchEvent("pointerdown", { ...pointer, ...center(box.x, box.y), buttons: 1 });
  await target.dispatchEvent("pointermove", { ...pointer, ...center(x, y), buttons: 1 });
  await target.dispatchEvent(finish, { ...pointer, ...center(releaseX, releaseY), buttons: 0 });
}

async function assemblePuzzle(page, side, retry = false) {
  const pieces = page.locator("#puzzle-field .jig");
  assert.equal(await pieces.count(), side * side);
  const pictureWidth = Number(await pieces.first().locator("image").getAttribute("width"));
  const cell = pictureWidth / side;
  const field = await page.locator("#puzzle-field").boundingBox();
  await dragPuzzlePiece(page, 0, field.x + Math.max(135, (field.width - pictureWidth) / 2), field.y + 50);
  for (let id = 1; id < side * side; id++) {
    const anchor = await puzzlePiece(page, 0).boundingBox();
    await dragPuzzlePiece(page, id, anchor.x + (id % side) * cell, anchor.y + Math.floor(id / side) * cell);
  }
  if (retry) {
    await page.getByRole("button", { name: "Retry finish", exact: true }).tap();
  }
  await page.getByText("What a puzzle!", { exact: true }).waitFor();
}

function acceptance(fixture, caregiver, evidenceDir, errors, browser) {
  const state = async tablet => get(tablet.page, fixture.origin + "/api/player/state");
  const reports = async (child, activity) =>
    (await get(caregiver.page, fixture.origin + "/api/parent/reports?childId=" + child.id)).reports
      .filter(report => report.activity === activity);

  async function completedBoards(child, activity) {
    const live = await get(caregiver.page, fixture.origin + "/api/parent/live/" + child.id);
    return live.activities.find(entry => entry.activity === activity)?.observations.filter(row => row.outcome === "completed").length || 0;
  }

  async function picnicPracticeAfterReplay(tablet, picnic) {
    let practiceRequests = 0;
    await tablet.page.route("**/api/player/lesson-decision", route => {
      const request = route.request().postDataJSON();
      if (request.activity !== "picnic-set" || request.stage !== "4" || !request.available.includes("contrast-items")) return route.continue();
      practiceRequests++;
      const { childId, attemptId, activity, target, stage, format, boundary, revision, versions } = request;
      return route.fulfill({ json: { decision: { id: crypto.randomUUID(), childId, attemptId, activity, target,
        stage, format, boundary, revision, versions, boardDigest:request.boardDigest,cutoff:request.cutoff,visitId:request.visitId, strategyId: "contrast-items", reason: "repeated_contrast" } } });
    });
    await picnic.getByRole("button", { name: "↻ Play again from Round 1", exact: true }).tap();
    await picnic.locator(".picnic-board").waitFor();
    await tablet.page.evaluate(() => { Math.random = () => 0; });
    await picnic.getByRole("button", { name: "Round 4", exact: true }).tap();
    const nextTurn = picnic.getByRole("button", { name: "↻ Another turn", exact: true });
    const tryExample = tablet.page.getByRole("button", { name: "Show me", exact: true });
    const nextRound = picnic.getByRole("button", { name: "→ Round 5", exact: true });
    const napkin = picnic.locator('[data-zone="seat-0:napkin"]');
    const wrongSlot = async () => {
      await picnic.locator('[data-item="fork"]').tap();
      await napkin.tap();
      await picnic.getByText("Try another place.", { exact: true }).waitFor();
      await placePicnic(picnic);
    };

    await picnic.getByRole("button", { name: "Ask the picnic host for a hint", exact: true }).tap();
    await picnic.locator('[data-zone="seat-0:plate"] .picnic-highlight').waitFor();
    assert.equal(await picnic.locator(".picnic-highlight").count(), 2);
    await placePicnic(picnic);
    await nextTurn.tap();
    for (let board = 0; board < 2; board++) {
      assert.doesNotMatch(await napkin.getAttribute("aria-label"), /occupied$/);
      await wrongSlot();
      if (board === 0) await nextTurn.tap();
    }
    await tryExample.waitFor();
    await nextTurn.tap(); // Decline and start collecting fresh evidence.
    await wrongSlot();
    await nextTurn.tap();
    await wrongSlot();
    await tryExample.tap();
    assert.equal(practiceRequests, 2, "one new wrong board cannot reopen a declined offer");
    const demo = tablet.page.getByRole("dialog", { name: "Fork and napkin" });
    await demo.getByRole("button", { name: "Try a practice turn" }).tap();
    assert.equal(await picnic.locator("[data-seat]").count(), 2, "practice shows a full example beside the empty mat");
    await placePicnic(picnic);
    await nextTurn.tap();
    await picnic.locator('[aria-current="step"][aria-label="Round 4"]').waitFor();
    await placePicnic(picnic);
    assert.equal(await nextRound.count(), 0, "practice itself supplies no credit");
    await nextTurn.tap();
    await placePicnic(picnic);
    await nextRound.waitFor();
    console.log("PASS Picnic's pictured host gives a clean-credit hint, and repeated wrong-slot practice preserves the source tally without reusing declined evidence.");
  }

  async function comparePicnicUploads(child, uploadFirst) {
    const activity = "picnic-set";
    const a = await signIn(browser, fixture, child, errors);
    let picnicA = await openPicnic(a, "Set a Place");
    await clearPicnic(picnicA, 6);
    await until(async () => {
      const progress = (await state(a)).progress[activity];
      return progress.clearedRounds.length === 5 && progress.selectedRound === 6 && progress;
    }, "five saved Set a Place rounds");
    const b = await signIn(browser, fixture, child, errors);
    const picnicB = await openPicnic(b, "Set a Place");
    await picnicB.locator('[aria-current="step"][aria-label="Round 6"]').waitFor();
    assert.equal((await state(a)).progress[activity].runId, (await state(b)).progress[activity].runId);

    await Promise.all([a.context.setOffline(true), b.context.setOffline(true)]);
    await Promise.all([(async () => {
      for (let i = 0; i < 2; i++) {
        await placePicnic(picnicA);
        await picnicA.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
      }
    })(), (async () => {
      await placePicnic(picnicB);
      await picnicB.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
    })()]);

    await Promise.all([a.context.setOffline(false), b.context.setOffline(false)]);
    await until(async () => await completedBoards(child, activity) === 18, "both partial round visits to sync");
    assert.equal((await reports(child, activity)).length, 0, "different visits must not combine into one terminal clear");

    await Promise.all([a.context.setOffline(true), b.context.setOffline(true)]);
    await Promise.all([placePicnic(picnicA), (async () => {
      await placePicnic(picnicB);
      await picnicB.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
      await placePicnic(picnicB);
    })()]);
    await Promise.all([picnicA.getByText("Picnic complete!").waitFor(), picnicB.getByText("Picnic complete!").waitFor()]);
    await (uploadFirst === "A" ? a : b).page.screenshot({ path: join(evidenceDir, `picnic-${uploadFirst}-offline.png`) });

    const first = uploadFirst === "A" ? a : b, second = first === a ? b : a;
    const receivedRetry = await interruptFirstAcknowledgement(first, activity, 6);
    await first.context.setOffline(false);
    const [{ id }] = await until(async () => {
      const archive = await reports(child, activity);
      return archive.length === 1 && archive;
    }, "first completed run to publish");
    const saved = await get(caregiver.page, fixture.origin + "/api/parent/reports/" + id);
    await second.context.setOffline(false);
    await until(async () => await completedBoards(child, activity) === 21, "both terminal visits to sync");
    assert.equal((await reports(child, activity)).length, 1);
    const delivered = await until(async () => {
      const report = await get(caregiver.page, fixture.origin + "/api/parent/reports/" + id);
      return report.deliveryState === "sent" && report;
    }, "the single saved report to reach mail preview");
    assert.deepEqual(delivered.snapshot, saved.snapshot);
    assert.equal(delivered.generatedAt, saved.generatedAt);
    await until(receivedRetry, "terminal attempt retry after deliberately lost acknowledgement");
    const authoritative = (await state(a)).lesson;
    const localSkills = await Promise.all([a, b].map(tablet => tablet.page.evaluate(async () => {
      await BeachPilot.flush();
      await BeachPilot.probe();
      return SnapdlyLessonClient.projection().skills;
    })));
    assert.ok(Object.values(authoritative.skills).some(skill => skill.activity === activity && skill.stage === "6" && skill.count > 0));
    for (const skills of localSkills) assert.deepEqual(skills, authoritative.skills, "both tablets converge after a lost acknowledgement");
    console.log(`PASS Set a Place with tablet ${uploadFirst} uploading first, 21 boards retained, two converged skill projections and one immutable completion.`);

    if (uploadFirst === "A") {
      await picnicA.getByRole("button", { name: "↻ Play again from Round 1", exact: true }).tap();
      await picnicB.getByRole("button", { name: "↻ Play again from Round 1", exact: true }).tap();
      await picnicA.locator(".picnic-board").waitFor();
      await picnicA.getByRole("button", { name: "‹ Games" }).tap();
      await until(async () => (await state(a)).progress[activity].runNumber === 2, "the unfinished new run to persist");
      assert.equal((await state(a)).progress[activity].clearedRounds.length, 0);
      await a.page.reload();
      picnicA = await openPicnic(a, "Set a Place");
      await picnicA.locator('[aria-current="step"][aria-label="Round 1"]').waitFor();
      await Promise.all([placePicnic(picnicA), placePicnic(picnicB)]);
      await until(async () => (await state(a)).progress[activity].runNumber === 2, "the shared next run to start");
      assert.equal((await reports(child, activity)).length, 1, "starting a new run does not publish completion");
      await picnicA.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
      await placePicnic(picnicA);
      await picnicA.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
      await placePicnic(picnicA);
      await picnicA.getByRole("button", { name: "→ Round 2", exact: true }).tap();
      // Clear the fresh run through its own rounds, even though every round is already unlocked.
      for (let round = 2; round <= 6; round++) {
        for (let tally = 1; tally <= 3; tally++) {
          await placePicnic(picnicA);
          if (tally < 3) await picnicA.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
          else if (round < 6) await picnicA.getByRole("button", { name: "→ Round " + (round + 1), exact: true }).tap();
        }
      }
      await until(async () => (await reports(child, activity)).length === 2, "a second full run to archive");
      console.log("PASS Set a Place replay kept its new run after an unfinished board and reload, then issued its own report after all rounds cleared.");
      await picnicPracticeAfterReplay(a, picnicA);
    }
    await Promise.all([a.context.close(), b.context.close()]);
  }

  async function completeServe(child) {
    const tablet = await signIn(browser, fixture, child, errors);
    const picnic = await openPicnic(tablet, "Serve the Guests");
    await clearPicnic(picnic, 4);
    for (let tally = 1; tally <= 3; tally++) {
      if (tally === 3) {
        await until(async () => await completedBoards(child, "picnic-serve") === 11, "earlier Serve boards to sync");
        await tablet.context.setOffline(true);
      }
      await placePicnic(picnic);
      if (tally < 3) await picnic.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
    }
    assert.equal((await reports(child, "picnic-serve")).length, 0);
    const receivedRetry = await interruptFirstAcknowledgement(tablet, "picnic-serve", 4);
    await tablet.context.setOffline(false);
    await until(async () => await completedBoards(child, "picnic-serve") === 12, "offline Serve evidence to reach the live report");
    await until(receivedRetry, "Serve terminal attempt retry after lost acknowledgement");
    assert.equal((await reports(child, "picnic-serve")).length, 1);
    await tablet.page.screenshot({ path: join(evidenceDir, "serve-complete.png") });
    console.log("PASS Serve the Guests cleared four rounds and retried its offline finish with one live observation and one archive.");
    await tablet.context.close();
  }

  async function completeSound(child, mode) {
    const tablet = await signIn(browser, fixture, child, errors);
    const hunt = await openSound(tablet, mode);
    await clearSound(tablet, hunt, mode, 6);
    for (let tally = 1; tally <= 3; tally++) {
      if (tally === 3) {
        assert.equal((await reports(child, mode.activity)).length, 0);
        await tablet.context.setOffline(true);
      }
      await playSoundBoard(tablet, hunt, mode, 6);
      if (tally < 3) await hunt.getByRole("button", { name: "↻ Another board", exact: true }).tap();
    }
    await tablet.page.screenshot({ path: join(evidenceDir, `${mode.activity}-complete.png`) });
    assert.equal((await reports(child, mode.activity)).length, 0);
    await tablet.context.setOffline(false);
    await until(async () => (await reports(child, mode.activity)).length === 1, mode.title + " completion archive");
    await hunt.getByRole("button", { name: "Level 6", exact: true }).tap();
    for (let tally = 1; tally <= 3; tally++) {
      await playSoundBoard(tablet, hunt, mode, 6);
      if (tally < 3) await hunt.getByRole("button", { name: "↻ Another board", exact: true }).tap();
    }
    await until(async () => await completedBoards(child, mode.activity) === 21, "three replayed boards to sync");
    assert.equal((await reports(child, mode.activity)).length, 1);
    await hunt.getByRole("button", { name: "↻ Play activity again", exact: true }).tap();
    await hunt.locator('[aria-current="step"][aria-label="Level 1"]').waitFor();
    console.log(`PASS ${mode.title} cleared all six levels including offline final drop; replayed Level 6 without another archive, then restarted at Level 1.`);
    await tablet.context.close();
  }

  async function compareSoundUploads(child, mode, uploadFirst) {
    const activity = mode.activity;
    const a = await signIn(browser, fixture, child, errors);
    const huntA = await openSound(a, mode);
    await clearSound(a, huntA, mode, 6);
    await until(async () => {
      const progress = (await state(a)).progress[activity];
      return progress.clearedRounds.length === 5 && progress.selectedRound === 6;
    }, "Level 6 readiness to sync");
    const b = await signIn(browser, fixture, child, errors);
    const huntB = await openSound(b, mode);
    await huntB.locator('[aria-current="step"][aria-label="Level 6"]').waitFor();
    assert.equal((await state(a)).progress[activity].runId, (await state(b)).progress[activity].runId);

    const playAndContinue = async (tablet, hunt) => {
      await playSoundBoard(tablet, hunt, mode, 6);
      await hunt.getByRole("button", { name: "↻ Another board", exact: true }).tap();
    };
    await Promise.all([a.context.setOffline(true), b.context.setOffline(true)]);
    await Promise.all([(async () => {
      await playAndContinue(a, huntA);
      await playAndContinue(a, huntA);
    })(), playAndContinue(b, huntB)]);
    await Promise.all([a.context.setOffline(false), b.context.setOffline(false)]);
    await until(async () => await completedBoards(child, activity) === 18, "both incomplete Level 6 visits to sync");
    assert.equal((await reports(child, activity)).length, 0);

    await Promise.all([a.context.setOffline(true), b.context.setOffline(true)]);
    await Promise.all([playSoundBoard(a, huntA, mode, 6), (async () => {
      await playAndContinue(b, huntB);
      await playSoundBoard(b, huntB, mode, 6);
    })()]);
    const first = uploadFirst === "A" ? a : b, second = first === a ? b : a;
    await first.page.screenshot({ path: join(evidenceDir, `${activity}-both-offline.png`) });
    const receivedRetry = await interruptFirstAcknowledgement(first, activity, 6);
    await first.context.setOffline(false);
    const [{ id }] = await until(async () => {
      const archive = await reports(child, activity);
      return archive.length === 1 && archive;
    }, "the first Sound Hunt report to archive");
    const saved = await get(caregiver.page, fixture.origin + "/api/parent/reports/" + id);
    await second.context.setOffline(false);
    await until(async () => await completedBoards(child, activity) === 21, "both terminal Level 6 visits to sync");
    await until(receivedRetry, "Sound Hunt terminal attempt retry");
    assert.equal((await reports(child, activity)).length, 1);
    assert.deepEqual((await get(caregiver.page, fixture.origin + "/api/parent/reports/" + id)).snapshot, saved.snapshot);
    console.log(`PASS ${mode.title} preserved 21 boards, kept partial tallies separate, retried after lost acknowledgement, and archived one report with tablet ${uploadFirst} uploading first.`);
    await Promise.all([a.context.close(), b.context.close()]);
  }

  async function picnicRecommendation(child, withHint) {
    const tablet = await signIn(browser, fixture, child, errors);
    const cases = await recommendationFixture(tablet, "picnic-set", 1, "readiness");
    const picnic = await openPicnic(tablet, "Set a Place");
    await placePicnic(picnic);
    await picnic.getByRole("button", { name: "↻ Another turn", exact: true }).tap();
    await placePicnic(picnic);
    await tablet.page.getByRole("button", { name: "Try Round 3", exact: true }).tap();
    assert.equal(cases.length, 1);
    if (withHint) await picnic.getByRole("button", { name: "Show a picnic hint", exact: true }).tap();
    await placePicnic(picnic);
    await picnic.getByRole("button", { name: withHint ? "↻ Another turn" : "→ Round 3", exact: true }).tap();
    const expected = withHint ? 1 : 3;
    await picnic.locator(`[aria-current="step"][aria-label="Round ${expected}"]`).waitFor();
    await until(async () => await completedBoards(child, "picnic-set") === 3, "all readiness evidence to sync");
    assert.deepEqual((await state(tablet)).progress["picnic-set"].clearedRounds, withHint ? [] : [1, 2]);
    if (withHint) {
      await placePicnic(picnic);
      await picnic.getByRole("button", { name: "→ Round 2", exact: true }).waitFor();
      console.log("PASS a hinted Picnic readiness attempt returned to Round 1 and preserved the two local clean credits.");
    } else {
      assert.equal((await reports(child, "picnic-set")).length, 0);
      console.log("PASS a valid Picnic readiness choice cleared Rounds 1 and 2 and opened regular Round 3 without a full-activity report.");
    }
    await tablet.page.screenshot({ path: join(evidenceDir, withHint ? "picnic-readiness-failed.png" : "picnic-readiness-passed.png") });
    await tablet.context.close();
  }

  async function soundRecommendation(child, recommendation) {
    const tablet = await signIn(browser, fixture, child, errors);
    // Seed only the board selector to guarantee two distinct letter targets at Level 2.
    await tablet.page.evaluate(() => {
      let seed = 734;
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2 ** 32;
      };
    });
    const cases = await recommendationFixture(tablet, letterMode.activity, 2, recommendation);
    const hunt = await openSound(tablet, letterMode);
    await clearSound(tablet, hunt, letterMode, 2);
    await playSoundBoard(tablet, hunt, letterMode, 2);
    await hunt.getByRole("button", { name: "↻ Another board", exact: true }).tap();
    await playSoundBoard(tablet, hunt, letterMode, 2);
    await until(() => cases.length === 1, "a Level 2 readiness recommendation for two distinct targets");
    assert.equal(cases[0].current.evidence.clean, true);
    if (recommendation === "readiness") {
      await tablet.page.getByRole("button", { name: "Try Level 4", exact: true }).tap();
      await playSoundBoard(tablet, hunt, letterMode, 4);
      await hunt.getByRole("button", { name: "→ Level 4", exact: true }).tap();
      await until(async () => (await state(tablet)).progress[letterMode.activity].clearedRounds.length === 3, "the Sound Hunt bypass to sync");
      assert.deepEqual((await state(tablet)).progress[letterMode.activity].clearedRounds, [1, 2, 3]);
      console.log("PASS a valid Sound Hunt recommendation offered the later drag board, preserved skipped levels, and opened Level 4 with zero clean credits.");
    } else {
      assert.equal(await tablet.page.getByRole("button", { name: "Try Level 4", exact: true }).count(), 0);
      assert.equal(await hunt.getByRole("button", { name: "Try a smaller board", exact: true }).count(), 0);
      await hunt.getByRole("button", { name: "↻ Another board", exact: true }).tap();
      await playSoundBoard(tablet, hunt, letterMode, 2);
      await hunt.getByRole("button", { name: "→ Level 3", exact: true }).waitFor();
      console.log("PASS an unsupported Sound Hunt recommendation left the ordinary third clean board to unlock Level 3.");
    }
    await tablet.page.screenshot({ path: join(evidenceDir, `sound-recommendation-${recommendation}.png`) });
    await tablet.context.close();
  }

  async function failNextBoardSave(page, activity) {
    await page.evaluate(activity => {
      const write = BeachPilot.writeRecord;
      BeachPilot.writeRecord = async function (record) {
        if (record.activity === activity && record.outcome === "completed") {
          BeachPilot.writeRecord = write;
          throw new Error("Synthetic board finish write failure");
        }
        return write(record);
      };
    }, activity);
  }

  async function completeCrab(child) {
    const tablet = await signIn(browser, fixture, child, errors);
    const { page, context } = tablet;
    await page.locator('[data-game="path"]').tap();
    const path = page.locator("#path-screen");
    const tile = ({ x, y }) => path.locator(`.tile[data-x="${x}"][data-y="${y}"]`);
    for (let round = 1; round <= 9; round++) {
      await path.getByText(`${round}/9`, { exact: true }).waitFor();
      if (round === 8) {
        await until(async () => await completedBoards(child, "path") === 7, "seven Crab Path attempts to sync");
        await context.setOffline(true);
      }
      const scene = await path.locator(".tile").evaluateAll((nodes) => nodes.map(node => ({
        goal: node.classList.contains("goal"), here: node.classList.contains("here"),
        blocked: node.classList.contains("rock") || node.classList.contains("water")
      })));
      assert.equal(scene.length, 24);
      const start = scene.findIndex(cell => cell.here), goal = scene.findIndex(cell => cell.goal);
      const mask = Crab.blocked(scene.flatMap((cell, i) => cell.blocked ? [i] : []));
      const reachable = Crab.route(start, goal, mask);
      assert.ok(reachable?.length <= 11);
      if (round === 1) {
        await failNextBoardSave(page, "path");
        const hint = path.getByRole("button", { name: "Ask for a hint" });
        await hint.tap();
        await hint.tap();
        await tile(Crab.point(reachable[1])).tap();
        await hint.tap();
        await tile(Crab.point(reachable[2])).tap();
        await hint.tap();
        assert.equal(await path.locator(".tile.legal").count(), 1);
      }
      for (const cell of reachable.slice(round === 1 ? 3 : 1)) await tile(Crab.point(cell)).tap();
      if (round === 1) await path.getByRole("button", { name: "Retry finish", exact: true }).tap();
    }
    await page.getByRole("button", { name: "More games", exact: true }).waitFor();
    await page.screenshot({ path: join(evidenceDir, "crab-full-offline.png") });
    assert.equal((await reports(child, "path")).length, 0);
    await context.setOffline(false);
    await until(async () => (await reports(child, "path")).length === 1, "the Crab Path completion archive");
    assert.equal(await completedBoards(child, "path"), 9);
    const live = await get(caregiver.page, fixture.origin + "/api/parent/live/" + child.id);
    const pathRecords = live.activities.find(entry => entry.activity === "path").observations;
    const opening = pathRecords.find(row => row.evidence.round === 1);
    assert.equal(opening.evidence.hints, 3);
    assert.equal(opening.evidence.support, "guided");
    assert.equal(opening.evidence.guidedSteps, 3);
    const detour = pathRecords.find(row => row.evidence.round === 2);
    assert.equal(detour.evidence.previousAttemptId, opening.id);
    assert.ok(detour.evidence.routeBlocks.length);
    assert.deepEqual(detour.evidence.detourConditions, {
      uniqueRoute: true, independent: true, noObstacleTaps: true, withinTwoMoves: true
    });
    console.log("PASS Crab Path reached the bucket on all nine boards, completed rounds eight and nine offline, and archived one completion.");
    await context.close();
  }

  async function completeTidy(child) {
    const tablet = await signIn(browser, fixture, child, errors);
    const { page, context } = tablet;
    await page.locator('[data-game="tidy"]').tap();
    const tidy = page.locator("#play-screen");
    const tray = tidy.locator("#sand [data-id]");
    const pools = tidy.locator("[data-pool]");
    const pieces = new Map(Tidy.collections.flat().map(item => [item.id, item]));
    const nextPool = (piece, poolIds) => {
      const { kind, color, size } = piece;
      const matching = [kind, color, size, kind + "-" + color, kind + "-" + size, color + "-" + size].filter(id => poolIds.includes(id));
      assert.equal(matching.length, 1);
      return matching[0];
    };
    const placeAll = async () => {
      const poolIds = await pools.evaluateAll(list => list.map(pool => pool.dataset.pool));
      // Completing the final placement can render the next board before the
      // browser returns control. Play only the pieces dealt on this board.
      const ids = await tray.evaluateAll(nodes => nodes.map(node => node.dataset.id));
      for (const id of ids) {
        const piece = pieces.get(id);
        assert.ok(piece, id);
        const pool = nextPool(piece, poolIds);
        await tidy.locator(`#sand [data-id="${id}"]`).tap();
        await tidy.locator(`[data-pool="${pool}"]`).tap();
      }
    };
    const finishWithMismatch = async () => {
      const poolIds = await pools.evaluateAll(list => list.map(pool => pool.dataset.pool));
      const item = pieces.get(await tray.first().getAttribute("data-id"));
      const matching = nextPool(item, poolIds);
      const wrong = poolIds.find(id => id !== matching);
      await tray.first().tap();
      await tidy.locator(`[data-pool="${wrong}"]`).tap();
      assert.equal(await tray.count(), 6, "a rejected placement stays on the beach");
      await tidy.locator(`[data-pool="${matching}"]`).tap();
      await placeAll();
    };
    const waitForPieces = count => until(async () => await tray.count() === count, count + " pieces to appear on the tray");

    for (let circuit = 1; circuit <= 3; circuit++) {
      for (let round = 1; round <= 4; round++) {
        await tidy.getByText(`${round}/4`, { exact: true }).waitFor();
        await tray.first().waitFor();
        if (circuit === 1 && round === 2) {
          await finishWithMismatch();
          await waitForPieces(6);
          await finishWithMismatch();
          await waitForPieces(2);
          assert.ok(await tidy.locator(".kid-hint-target").count(), "mandatory practice highlights the first match");
          await placeAll();
          await waitForPieces(6);
        }
        if (circuit === 3 && round === 4) {
          await until(async () => await completedBoards(child, "tidy") === 14, "eleven cleared and three practice sorting boards to sync");
          await context.setOffline(true);
        }
        assert.equal(await tray.count(), 6);
        const retry = circuit === 3 && round === 4;
        if (retry) await failNextBoardSave(tablet.page, "tidy");
        await placeAll();
        if (retry) await tidy.getByRole("button", { name: "Retry finish", exact: true }).tap();
      }
      if (circuit < 3) {
        assert.equal((await reports(child, "tidy")).length, 0);
        await page.getByRole("button", { name: "Continue", exact: true }).tap();
      }
    }
    await page.getByRole("button", { name: "More games", exact: true }).waitFor();
    await page.screenshot({ path: join(evidenceDir, "tidy-three-circuits.png") });
    assert.equal((await reports(child, "tidy")).length, 0);
    await context.setOffline(false);
    await until(async () => (await reports(child, "tidy")).length === 1, "one three-circuit Tidy archive");
    assert.equal(await completedBoards(child, "tidy"), 15);
    console.log("PASS Tide Pool Tidy required smaller practice after two errors, returned to the original board, and archived one three-circuit group after the final offline round.");
    await context.close();
  }

  async function completePuzzle(child) {
    const { page, context } = await signIn(browser, fixture, child, errors);
    const gallery = page.locator("#puzzle-picker");
    const puzzleOptions = gallery.locator(".puzzle-option");
    await page.locator('[data-game="puzzle"]').tap();
    assert.equal(await puzzleOptions.count(), 12);
    await puzzleOptions.first().tap();
    const joins = () => page.evaluate(() => [...BeachPilot.active.values()]
      .find(row => row.activity === "puzzle" && row.outcome === "open").evidence.joins);
    const field = await page.locator("#puzzle-field").boundingBox();
    const cell = Number(await puzzlePiece(page, 0).locator("image").getAttribute("width")) / 3;
    await dragPuzzlePiece(page, 0, field.x + 180, field.y + 35);
    const anchor = await puzzlePiece(page, 0).boundingBox();
    const loose = await puzzlePiece(page, 1).boundingBox();
    const seatX = anchor.x + cell;
    await dragPuzzlePiece(page, 1, seatX, anchor.y, { finish: "pointercancel" });
    assert.deepEqual(await puzzlePiece(page, 1).boundingBox(), loose);
    await dragPuzzlePiece(page, 1, seatX, anchor.y, { finish: "lostpointercapture" });
    assert.deepEqual(await puzzlePiece(page, 1).boundingBox(), loose);
    await dragPuzzlePiece(page, 1, seatX, anchor.y, { releaseX: seatX + cell / 3 + 2 });
    assert.equal(await joins(), 0, "a release outside the snap radius leaves the piece separate");
    await dragPuzzlePiece(page, 1, seatX + cell / 3 + 10, anchor.y + 10, { releaseX: seatX });
    assert.equal(await joins(), 1);
    const joined = await puzzlePiece(page, 1).boundingBox();
    await page.getByRole("button", { name: "finished picture", exact: true }).tap();
    await page.locator("#puzzle-peek-close").tap();
    assert.deepEqual(await puzzlePiece(page, 1).boundingBox(), joined);
    await page.getByRole("button", { name: "Tidy", exact: true }).tap();
    const [left, right] = await Promise.all([puzzlePiece(page, 0).boundingBox(), puzzlePiece(page, 1).boundingBox()]);
    assert.equal(right.x - left.x, cell);
    assert.equal(right.y, left.y);
    await context.setOffline(true);
    await page.evaluate(() => {
      const write = BeachPilot.writeRecord;
      BeachPilot.writeRecord = async function (record) {
        if (record.activity === "puzzle" && record.outcome === "completed") {
          BeachPilot.writeRecord = write;
          throw new Error("Synthetic puzzle finish write failure");
        }
        return write(record);
      };
    });
    for (const side of [3, 4, 5]) {
      await assemblePuzzle(page, side, side === 3);
      if (side < 5) {
        await page.getByRole("button", { name: "Continue", exact: true }).tap();
      }
    }
    await page.screenshot({ path: join(evidenceDir, "puzzle-25-offline.png") });
    assert.equal((await reports(child, "puzzle")).length, 0);
    await page.getByRole("button", { name: "Play again", exact: true }).tap();
    await puzzleOptions.last().tap();
    assert.equal(await page.locator("#puzzle-field .jig").count(), 25);
    await context.setOffline(false);
    const [report] = await until(async () => {
      const archive = await reports(child, "puzzle");
      return archive.length === 1 && archive;
    }, "only the final puzzle to receive a report");
    const saved = await get(caregiver.page, fixture.origin + "/api/parent/reports/" + report.id);
    const observation = saved.snapshot.activities.find(entry => entry.activity === "puzzle").observations[0];
    assert.equal(observation.evidence.pieces, 25);
    assert.equal(observation.evidence.joins, 24);
    const live = await get(caregiver.page, fixture.origin + "/api/parent/live/" + child.id);
    const finished = live.activities.find(entry => entry.activity === "puzzle").observations
      .filter(item => item.outcome === "completed");
    assert.deepEqual(finished.map(item => item.evidence.pieces), [9, 16, 25]);
    assert.equal(finished[0].evidence.previews, 1);
    assert.equal(finished[0].evidence.tidyUses, 1);
    assert.equal(finished[0].evidence.credit.nextPieces, 16);
    assert.equal(finished[1].evidence.credit.nextPieces, 25);
    assert.equal(finished[1].evidence.entry, "continue");
    assert.equal(finished[1].evidence.previousAttemptId, finished[0].id);
    assert.equal(finished[1].evidence.advancementAttemptId, finished[0].id);
    assert.equal(finished[0].evidence.credit.firstAttemptAtLevel, finished[1].id);
    assert.equal(finished[2].evidence.advancementAttemptId, finished[1].id);
    assert.match(finished[0].progression, /within 5 minutes/);
    assert.match(finished[1].progression, /within 10 minutes/);
    await context.close();
    console.log("PASS Beach Puzzle joined 9, 16 and 25 pieces via drag handlers while offline, advanced twice via Continue, and archived only the 25-piece finish. Gallery replay retained the earned level.");
  }

  return { comparePicnicUploads, completeServe, completeSound, compareSoundUploads, picnicRecommendation, soundRecommendation, completeCrab, completeTidy, completePuzzle };
}

async function main() {
  const [fixturePath, evidenceDir, selection = "all"] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir || !["all", "picnic", "sound", "boards", "adaptive", "puzzle"].includes(selection)) {
    throw new Error("Usage: node test/browser-activity-runs.cjs HOUSEHOLD_JSON EVIDENCE_DIR [picnic|sound|boards|adaptive|puzzle]");
  }
  const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture.origin) || !fixture.email.endsWith(".test") || fixture.children.length < 2) {
    throw new Error("Use a fresh loopback synthetic household with two approved children.");
  }
  mkdirSync(evidenceDir, { recursive: true });
  const browser = await chromium.launch();
  try {
    const errors = [];
    const [first, second] = fixture.children;
    const caregiver = await signIn(browser, fixture, null, errors);
    const tests = acceptance(fixture, caregiver, evidenceDir, errors, browser);
    if (selection === "picnic" || selection === "all") {
      await tests.comparePicnicUploads(first, "A");
      await tests.comparePicnicUploads(second, "B");
      await tests.completeServe(first);
    }
    if (selection === "sound" || selection === "all") {
      await tests.completeSound(first, pictureMode);
      await tests.completeSound(first, letterMode);
      await tests.compareSoundUploads(second, pictureMode, "A");
      await tests.compareSoundUploads(second, letterMode, "B");
    }
    if (selection === "boards" || selection === "all") {
      await tests.completeCrab(first);
      await tests.completeTidy(second);
    }
    if (selection === "puzzle" || selection === "all") await tests.completePuzzle(first);
    if (selection === "adaptive") {
      await tests.picnicRecommendation(first, false);
      await tests.picnicRecommendation(second, true);
      await tests.soundRecommendation(first, "readiness");
      await tests.soundRecommendation(second, "practice");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { assemblePuzzle, signIn, openSound, playSoundBoard, clearSound, pictureMode, letterMode, openPicnic, clearPicnic, placePicnic };
