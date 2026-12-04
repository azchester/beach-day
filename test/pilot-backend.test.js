"use strict";

const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, readdir, readFile, rm } = require("node:fs/promises");
const { Writable } = require("node:stream");
const { setTimeout: wait } = require("node:timers/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const Paint = require("../paint");
const PaintProgress = require("../paint-progress");
const { makeServer } = require("../server/index");
const { runId, DAY } = require("../server/pilot-evidence");
const { createBackup, pruneBackups, restoreBackup } = require("../server/pilot-backup");
const { localBriefInterpreter, localGameRecommender } = require("../server/pilot-inference");
const { createDeliveryWorker, previewProvider } = require("../server/pilot-mail");
const { localDate, weekStart } = require("../server/pilot-store");
const { openStore } = require("../server/store");
const { curriculumMap } = require("../server/curriculum-map");
const { openRemovalLedger } = require("../server/removal-ledger");
const { createRemovalService } = require("../services/removal-ledger");
const { bedrockModel, createInferenceServer } = require("../services/inference");

const origin = "http://snapdly.example.test";
const { pin, seedIdentity } = require("./sso-fixture.cjs");
const terminal = Date.parse("2026-11-29T23:50:00-05:00");
const uid = randomUUID;

function paint(childId, endedAt, { complete = true, scene = 0, counts = {}, mismatch = false, hint = false } = {}) {
  const id = uid();
  const cells = Paint.layout(scene);
  const events = [];
  if (mismatch) events.push({ id: uid(), action: "response", regionId: 0, potId: (cells[0].color % 8) + 1 });
  if (hint) events.push({ id: uid(), action: "hint", regionId: 1, potId: cells[1].color, shown: true });
  for (const cell of complete ? cells : cells.slice(0, 2)) {
    events.push({ id: uid(), action: "response", regionId: cell.id, potId: cell.color });
  }
  return {
    id, runId: id, childId, activity: "paint", contentId: Paint.PICTURES[scene], contentVersion: 1,
    startedAt: endedAt - 3000, endedAt, outcome: complete ? "completed" : "left", events,
    evidence: { ...PaintProgress.deal(childId, counts), activeMs: 2300 }
  };
}

async function fixture(t, { now = () => terminal, renderAvatar, interpretBrief, recommendGame, chooseLesson, remoteRemoval = false, emailPlusDelayMs } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "snapdly-pilot-test-"));
  const file = join(dir, "pilot.sqlite");
  const options = { synthetic: true, ledgerPath: join(dir, "removal-ledger.sqlite"), emailPlusDelayMs };
  let authority;
  let witnessPath;
  if (remoteRemoval) {
    witnessPath = join(dir, "removal-witness.sqlite");
    const ledger = openRemovalLedger(options.ledgerPath, { initialize: true, witnessPath });
    const readToken = randomBytes(32).toString("hex"), writeToken = randomBytes(32).toString("hex");
    options.remoteLedger = { id: ledger.snapshot().id, readToken, writeToken };
    authority = createRemovalService({ ledger, readToken, writeToken });
    authority.listen(0, "127.0.0.1");
    await once(authority, "listening");
    options.remoteLedger.origin = `http://127.0.0.1:${authority.address().port}`;
  }
  const store = openStore(file, now, options);
  const worker = createDeliveryWorker(store.pilot, previewProvider(join(dir, "mail")));
  const server = makeServer({ store, origin, now, pilotProvider: null, runPilotJobs: false, syntheticSso: true,
    avatarMode: renderAvatar ? "sample" : "off", renderAvatar, interpretBrief, recommendGame, chooseLesson });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    store.close();
    if (authority) await new Promise(resolve => authority.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  function client() {
    let cookie = "";
    return {
      rawCookie() { return cookie; },
      async request(path, data, cookieOverride) {
        const binary = Buffer.isBuffer(data);
        const headers = { Origin: origin, Cookie: cookieOverride ?? cookie };
        if (data) headers["Content-Type"] = binary ? "image/png" : "application/json";
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
          method: data ? "POST" : "GET", headers, redirect: "manual",
          body: binary ? data : data ? JSON.stringify(data) : undefined
        });
        if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
        const type = response.headers.get("content-type");
        const result = type === "application/pdf" ? Buffer.from(await response.arrayBuffer()) :
          type?.includes("json") ? await response.json() : await response.text();
        return { status: response.status, result, headers: response.headers };
      }
    };
  }
  async function inbox() {
    return Promise.all((await readdir(join(dir, "mail"))).map(filename => readFile(join(dir, "mail", filename), "utf8")));
  }
  async function family(email, children = ["Milo", "Quinn"]) {
    const caregiver = client();
    const token = seedIdentity(store, email);
    assert.equal((await caregiver.request("/api/auth/synthetic", { token, kind: "web" })).status, 200);
    assert.equal((await caregiver.request("/api/children", { icon: "crab", nickname: "Denied", ageConfirmed: true })).status, 403);
    assert.equal((await caregiver.request("/api/parent/pin", { pin, confirm: pin })).status, 200);
    await worker.drain();
    assert((await inbox()).some(message => message.includes(`To: ${email}`) && message.includes("snapdly caregiver notice")));
    const profiles = [];
    for (const nickname of children) {
      const { result: child, status } = await caregiver.request("/api/children", { icon: "shell", nickname: "", ageConfirmed: true });
      assert.equal(status, 201);
      assert.equal(child.nickname, "");
      assert.equal((await caregiver.request("/api/parent/child", { childId: child.id, nickname })).status, 403);
      assert.equal((await caregiver.request("/api/player/select", { childId: child.id })).status, 403);
      const form = Buffer.from("%PDF-1.4 synthetic test form").toString("base64");
      assert.equal((await caregiver.request("/api/parent/consent", { childId: child.id, scope: "core", form, attested: true, noticeVersion: "snapdly-pilot-2" })).status, 201);
      const review = store.pilot.pendingConsentForm(child.id, "core");
      assert.equal(review.bytes.toString("base64"), form);
      assert(store.pilot.approveConsent(child.id, "core", review.submissionId));
      assert.equal((await caregiver.request("/api/parent/child", { childId: child.id, nickname })).status, 200);
      profiles.push({ ...child, nickname });
    }
    async function tablet(child) {
      const player = client();
      assert.equal((await player.request("/api/auth/synthetic", { token, kind: "tablet" })).status, 200);
      assert.equal((await player.request("/api/player/select", { childId: child.id })).status, 200);
      const { result } = await player.request("/api/player/state");
      assert.equal(result.childId, child.id);
      return player;
    }
    caregiver.signIn = async () => {
      assert.equal((await caregiver.request("/api/auth/synthetic", { token, kind: "web" })).status, 200);
      assert.equal((await caregiver.request("/api/parent/unlock", { pin })).status, 200);
    };
    return { caregiver, profiles, tablet, token, householdId: store.householdByEmail(email).id };
  }
  return { dir, file, baseUrl: `http://127.0.0.1:${server.address().port}`, options, store, worker, family, inbox, client, witnessPath };
}

test("Email-plus confirms only an accepted, delayed, child-scoped follow-up and restricts a late bounce", async t => {
  let time = terminal;
  const delay = DAY;
  const { family, store, worker, file, dir, options } = await fixture(t, { now: () => time, emailPlusDelayMs: delay });
  const { caregiver } = await family("email-plus@example.test", []);
  const { caregiver: other } = await family("other-consent@example.test", []);
  await worker.drain();
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  const add = () => caregiver.request("/api/children", { icon: "crab", nickname: "", ageConfirmed: true });
  const { result: first } = await add(), { result: sibling } = await add();
  const request = { childId: first.id, scope: "core", method: "email-plus", attested: true, noticeVersion: "snapdly-pilot-2" };
  const submit = change => caregiver.request("/api/parent/consent", { ...request, ...change });
  const consentRow = scope => db.prepare("SELECT * FROM pilot_consents WHERE child_id = ? AND scope = ?").get(first.id, scope);
  assert.equal((await other.request("/api/parent/consent", request)).status, 404);
  assert.equal((await submit({ attested: false })).status, 400);
  assert.equal((await caregiver.request("/api/parent/child", { childId: first.id, nickname: "Too early" })).status, 403);
  assert.equal((await submit()).status, 201);
  const id = consentRow("core").delivery_id;
  assert.equal((await submit()).status, 201);
  assert.equal(consentRow("core").delivery_id, id);
  assert.equal(store.pilot.approveConsent(first.id, "core"), false);
  time += delay - 1;
  assert.equal(await worker.sendOne(), false);
  await caregiver.signIn();
  assert.equal((await submit({ scope: "photo" })).status, 201);
  time++;
  let attempts = 0;
  const sent = new Set();
  const deliveryWorker = createDeliveryWorker(store.pilot, {
    async lookup(key) { return sent.has(key); },
    async send(message) {
      assert.equal(message.id, id);
      assert.match(message.message, /progress.*caregiver reports/);
      assert.match(message.message, /withdraw/);
      assert(!message.message.includes(first.id));
      if (!attempts++) throw new Error("test relay unavailable");
      sent.add(message.id);
    }
  });
  await deliveryWorker.sendOne();
  assert.equal(consentRow("core").state, "pending");
  time += 60_000;
  await assert.rejects(deliveryWorker.sendOne({ afterProviderAccept() { throw new Error("lost acknowledgement"); } }));
  time += 60_000;
  await deliveryWorker.sendOne();
  assert.equal(attempts, 2);
  assert.equal(consentRow("core").state, "confirmed");
  assert.equal(consentRow("core").dispatched_at, time);
  const pendingSetup = db.prepare("SELECT last_setup FROM pilot_pending_profiles WHERE child_id = ?");
  assert.equal(pendingSetup.get(first.id), undefined);
  assert.equal((await caregiver.request("/api/parent/child", { childId: first.id, nickname: "Approved name" })).status, 200);
  assert.equal(consentRow("photo").state, "pending");
  assert.equal(store.pilot.consent(sibling.id, "core"), "not-submitted");
  assert.equal((await caregiver.request("/api/parent/live/" + first.id)).status, 200);
  const requestId = uid();
  const review = { requestId, scope: "child", childId: first.id, action: "review" };
  const originalReceipt = await caregiver.request("/api/parent/privacy", review);
  assert.equal(originalReceipt.status, 201);
  assert.deepEqual((await caregiver.request("/api/parent/privacy", review)).result, originalReceipt.result);
  assert.equal((await caregiver.request("/api/parent/privacy", { ...review, childId: sibling.id })).status, 409);
  assert.equal(store.pilot.privacyExport(requestId).profiles.length, 1);
  assert.equal(store.pilot.privacyExport(requestId).profiles[0].consents.find(item => item.scope === "core").method, "email-plus");
  const beforeBounce = join(dir, "before-bounce.sqlite");
  db.prepare("VACUUM INTO ?").run(beforeBounce);
  assert.equal(await store.pilot.restrictBouncedConsent(id), "core");
  const restored = openStore(beforeBounce, () => time, options);
  try {
    await restored.pilot.reconcile();
    assert.equal(restored.pilot.consent(first.id, "core"), "needs-correction");
    assert.equal(restored.pilot.consent(first.id, "photo"), "pending");
  } finally {
    restored.close();
  }
  assert.equal(consentRow("core").state, "needs-correction");
  assert.equal(store.child(store.householdByEmail("email-plus@example.test").id, first.id).nickname, "");
  assert.ok(pendingSetup.get(first.id));
  store.pilot.finishDelivery(id, true);
  assert.equal((await caregiver.request("/api/player/select", { childId: first.id })).status, 403);
  assert.equal((await submit()).status, 409);
  assert.equal((await submit({ method: "signed-form", form: Buffer.from("%PDF-synthetic").toString("base64") })).status, 201);
  assert(store.pilot.approveConsent(first.id, "core", store.pilot.pendingConsentForm(first.id, "core").submissionId));
  assert.equal(pendingSetup.get(first.id), undefined);
  assert.equal(await store.pilot.restrictBouncedConsent(id), null);
  const photoDelivery = consentRow("photo").delivery_id;
  const { result: withdrawal } = await caregiver.request("/api/parent/privacy", { scope: "child", childId: first.id, action: "withdraw-photo" });
  assert(await store.pilot.fulfillPrivacy(withdrawal.id));
  assert.equal(consentRow("photo"), undefined);
  assert.equal(db.prepare("SELECT 1 FROM pilot_deliveries WHERE id = ?").get(photoDelivery), undefined);
  assert.equal(store.pilot.consent(first.id, "core"), "confirmed");
});

test("Paint keeps original child, date, observations, saved report and mail after lost acknowledgement and retry", async t => {
  const { family, worker, inbox } = await fixture(t);
  const { caregiver, profiles: [milo, quinn], tablet } = await family("paint@example.test");
  const player = await tablet(milo);
  const previousCookie = player.rawCookie();
  const { result: before } = await player.request("/api/player/state");
  const attempt = paint(milo.id, terminal - 70_000, { mismatch: true, hint: true });
  assert.equal(before.avatar, null);
  assert.equal((await player.request("/api/player/select", { childId: quinn.id })).status, 200);
  assert.equal((await player.request("/api/player/state")).result.deviceId, before.deviceId);
  assert.equal((await player.request("/api/player/state", null, previousCookie)).status, 401);
  assert.equal((await player.request(`/api/parent/live/${milo.id}`)).status, 403);

  // Discard the first successful response, as when the connection drops after acceptance.
  const payload = { attempts: [attempt] };
  await player.request("/api/player/sync", payload);
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [attempt.id]);

  const { result: miloReport } = await caregiver.request(`/api/parent/live/${milo.id}`);
  assert.equal(miloReport.interpretation, "unavailable");
  assert.equal(miloReport.updatedAt, terminal);
  const [activity] = miloReport.activities;
  assert.equal(activity.visits, 1);
  assert.equal(activity.completed, 1);
  const [observation] = activity.observations;
  assert.equal(observation.playDate, "2026-11-29");
  assert.equal(observation.evidence.firstIndependent, 18);
  assert.equal(observation.evidence.firstAssisted, 1);
  assert.equal(observation.evidence.corrections, 1);
  assert.equal(observation.evidence.mistakes, 1);
  assert.equal((await caregiver.request(`/api/parent/live/${quinn.id}`)).result.activities.length, 0);
  const { result: { reports: [saved] } } = await caregiver.request("/api/parent/reports");
  const snapshot = (await caregiver.request(`/api/parent/reports/${saved.id}`)).result.snapshot;
  await worker.drain();
  const emails = (await inbox()).filter(message => message.includes(`/reports/${saved.id}`));
  assert.equal(emails.length, 1);
  assert(!emails[0].includes("Milo"));
  assert(!emails[0].includes(milo.id));

  const unrelated = await family("other-paint@example.test", []);
  assert.equal((await unrelated.caregiver.request(`/api/parent/live/${milo.id}`)).status, 404);
  assert.equal((await unrelated.caregiver.request(`/api/parent/reports/${saved.id}`)).status, 404);
  const partial = paint(quinn.id, terminal - 42_000, { complete: false });
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [partial] })).result.accepted, [partial.id]);
  assert.equal((await caregiver.request("/api/parent/reports")).result.reports.length, 1);
  assert.deepEqual((await caregiver.request(`/api/parent/reports/${saved.id}`)).result.snapshot, snapshot);

  assert.equal((await caregiver.request("/api/parent/devices")).result.devices.length, 2);
  assert.equal((await caregiver.request("/api/parent/devices/revoke", { deviceId: before.deviceId })).status, 200);
  assert.equal((await player.request("/api/player/state")).status, 401);
  assert.equal((await player.request("/api/player/sync", { attempts: [paint(quinn.id, terminal)] })).status, 401);
  assert.equal((await caregiver.request(`/api/parent/live/${quinn.id}`)).result.activities[0].visits, 1);
});

test("Curriculum map reflects accepted late play once for the selected child and keeps unapproved and sibling profiles isolated", async t => {
  const { family } = await fixture(t);
  const { caregiver, profiles: [child, sibling], tablet } = await family("curriculum-map@example.test");
  const { caregiver: other } = await family("other-map@example.test", []);
  const player = await tablet(child);
  const map = id => caregiver.request("/api/parent/curriculum/" + id);
  const paintNode = payload => payload.result.areas.flatMap(area => area.activities).find(node => node.id === "paint");
  assert.equal((await other.request("/api/parent/curriculum/" + child.id)).status, 404);
  assert.equal((await player.request("/api/parent/curriculum/" + child.id)).status, 403);
  const { result: pending } = await caregiver.request("/api/children", { icon: "sun", nickname: "", ageConfirmed: true });
  assert.equal((await map(pending.id)).status, 404);
  const before = await map(child.id);
  assert.equal(before.result.areas.length, 5);
  assert.equal(paintNode(before).status, "available");
  const older = paint(child.id, terminal - 3 * DAY);
  for (let n = 0; n < 2; n++) await player.request("/api/player/sync", { attempts: [older] });
  const synced = paintNode(await map(child.id));
  assert.equal(synced.status, "completed");
  assert.equal(synced.lastPlayed, localDate(older.endedAt, "America/New_York"));
  assert.equal(synced.attempts, 1);
  assert.equal(synced.completions, 1);
  assert.equal(paintNode(await map(sibling.id)).status, "available");
});

test("Only explicitly approved future lessons appear on the map and cannot become a suggested playable activity", () => {
  const planned = { area: "sensorial", title: "Future fixture", skill: "Future skill", objective: "A synthetic objective." };
  const map = curriculumMap(uid(), [], [], [{ ...planned, id: "draft" }, { ...planned, id: "approved", approved: true }]);
  const nodes = map.areas.flatMap(area => area.activities);
  assert.equal(map.plannedCount, 1);
  assert(!nodes.some(node => node.id === "draft"));
  assert.equal(nodes.find(node => node.id === "approved").status, "planned");
  assert.equal(nodes.find(node => node.id === map.suggested).status, "available");
});

test("Crayon visits remain visible when all lessons are completed without changing the suggested lesson", () => {
  const childId = uid();
  const activities = curriculumMap(childId, [], []).areas.flatMap(area => area.activities);
  const reports = activities.filter(node => node.id !== "crayon").map(node => ({ activity: node.id }));
  const history = [{ ...paint(childId, terminal), playDate: "2026-11-29" }];
  const before = curriculumMap(childId, history, reports);
  const visit = { activity: "crayon", contentId: "visit", playDate: "2026-11-30", evidence: { activeMs: 12_000 } };
  const after = curriculumMap(childId, [...history, visit], reports);
  const freePlay = after.areas.flatMap(area => area.activities).find(node => node.id === "crayon");
  assert.equal(freePlay.status, "played");
  assert.deepEqual([freePlay.attempts, freePlay.foregroundMs, freePlay.lastPlayed], [1, 12_000, visit.playDate]);
  assert.notEqual(before.suggested, "crayon");
  assert.equal(after.suggested, before.suggested);
});

test("Paint awards each threshold once, including with concurrent finishes and date-filtered reports", async t => {
  const { family, store, worker, inbox } = await fixture(t);
  const { caregiver, profiles, tablet } = await family("paint-thresholds@example.test");
  for (const [order, child] of profiles.entries()) {
    const a = await tablet(child), b = await tablet(child);
    const upload = async (player, ...attempts) => {
      const { result } = await player.request("/api/player/sync", { attempts });
      assert.deepEqual(result.accepted, attempts.map(attempt => attempt.id));
      return result.progress.paint;
    };
    const first = paint(child.id, terminal - 2 * DAY);
    const second = paint(child.id, terminal - DAY, { counts: { one: 1 } });
    await upload(a, first, second);
    const offline = {
      a: paint(child.id, terminal - 90_000, { counts: { one: 2 } }),
      b: paint(child.id, terminal - 80_000, { counts: { one: 2 } })
    };
    const both = order ? [[b, offline.b], [a, offline.a]] : [[a, offline.a], [b, offline.b]];
    const [creditedDevice, threshold] = both[0];
    await upload(...both[0]); // Simulate losing this successful acknowledgement.
    const afterAccept = (await creditedDevice.request("/api/player/state")).result.progress.paint;
    assert.ok(afterAccept.acceptedAttemptIds.includes(threshold.id));
    assert.deepEqual(afterAccept.counts, { one: 3, two: 0, random: 0 });
    const afterBoth = await upload(...both[1]);
    assert.deepEqual(afterBoth.counts, { one: 4, two: 0, random: 0 });
    assert.equal(afterBoth.stage, "two");
    assert.ok(!afterBoth.acceptedAttemptIds.includes(threshold.id), "only this installation's receipts are returned");
    await upload(...both[0]);
    await upload(...both[1]);

    const list = async () => (await caregiver.request(`/api/parent/reports?childId=${child.id}`)).result.reports;
    const saved = async id => {
      for (const report of await list()) {
        const { result } = await caregiver.request(`/api/parent/reports/${report.id}`);
        if (result.snapshot.activities[0].observations[0].id === id) return result;
      }
    };
    const archive = await saved(threshold.id);
    assert.match(archive.snapshot.activities[0].observations[0].progression, /three one-type pictures/);
    assert.equal((await saved(both[1][1].id)).snapshot.activities[0].observations[0].progression, undefined);
    const live = async () => (await caregiver.request(
      `/api/parent/live/${child.id}?from=2026-11-29&to=2026-11-29`
    )).result.activities[0].observations;
    assert.equal((await live()).filter(observation => observation.progression).length, 1);

    const fourth = paint(child.id, terminal - 60_000, { counts: { one: 4, two: 0 } });
    fourth.evidence.stageCount = 0;
    fourth.evidence.previousAttemptId = offline.a.id;
    const fifth = paint(child.id, terminal - 40_000, { counts: { one: 4, two: 1 }, mismatch: true });
    const cell = Paint.layout(0)[0];
    fifth.events.splice(1, 0, { id: uid(), action: "hint", regionId: cell.id, potId: cell.color, shown: true });
    assert.equal((await upload(a, fourth)).stage, "two");
    assert.equal((await upload(b, fifth)).stage, "random");
    assert.equal((await upload(b, fifth)).stage, "random");
    const finished = await saved(fifth.id);
    const [observation] = finished.snapshot.activities[0].observations;
    assert.match(observation.progression, /mix all four label types/);
    assert.deepEqual(observation.evidence.credit.thresholdAttemptIds, [fourth.id, fifth.id]);
    assert.equal(observation.evidence.assistedCorrections, 1);
    assert.equal(Object.values(observation.evidence.byLabelType).reduce((total, type) => total + type.filled, 0), 20);
    const replay = (await live()).find(item => item.id === fourth.id);
    assert.equal(replay.evidence.previousAttemptId, offline.a.id);
    assert.equal(replay.evidence.stageCount, 0);
    assert.deepEqual((await saved(threshold.id)).snapshot, archive.snapshot);
    await worker.drain();
    assert.equal((await inbox()).filter(message => message.includes(`/reports/${finished.id}`)).length, 1);
    assert.deepEqual(store.pilot.progress(child.id).paint.counts, { one: 4, two: 2, random: 0 });
    assert.equal((await list()).length, 6);
  }
});

test("Paint retries still acknowledge receipts written with the earlier evidence schema", async t => {
  const { family, file } = await fixture(t);
  const { caregiver, profiles: [child], tablet } = await family("paint-upgrade@example.test", ["June"]);
  const player = await tablet(child);
  const attempt = paint(child.id, terminal - 10_000);
  const payload = { attempts: [attempt] };
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [attempt.id]);
  const { childId, activity, id, runId, outcome, contentId, contentVersion, startedAt, endedAt } = attempt;
  const layout = Paint.layout(0);
  const labels = attempt.evidence.labels.map(({ type, id: labelId }) => ({ type, id: labelId }));
  const matchedLabels = [...new Set(layout.map(region => region.color))].map(pot => labels[pot - 1]);
  const evidence = { stage: "one", labels, labelTypes: ["numbers"], offered: 20, attempted: 20, filled: 20,
    firstIndependent: 20, firstAssisted: 0, mistakes: 0, corrections: 0, hints: 0, matchedLabels, activeMs: 2300 };
  const events = attempt.events.map(event => ({
    ...event, first: true, match: true, assisted: false, regionSize: layout[event.regionId].size
  }));
  const signature = createHash("sha256").update(JSON.stringify({
    childId, activity, id, runId, outcome, contentId, contentVersion, startedAt, endedAt, evidence, events
  })).digest("hex");
  const db = new DatabaseSync(file);
  try {
    db.prepare("UPDATE pilot_attempts SET evidence = ?, signature = ? WHERE id = ?")
      .run(JSON.stringify(evidence), signature, attempt.id);
  } finally {
    db.close();
  }
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [attempt.id]);
  const changed = { ...attempt, endedAt: attempt.endedAt + 1 };
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [changed] })).result.rejected, [attempt.id]);
  assert.equal((await caregiver.request("/api/parent/reports")).result.reports.length, 1);
});

function ordinaryBoards(childId, activity, num, round, start, number = 3, visitId = uid()) {
  const activityRun = runId(childId, activity, num);
  return Array.from({ length: number }, (_, index) => ({
    id: uid(), runId: activityRun, childId, activity, contentId: `round-${round}`, contentVersion: 1,
    startedAt: start + index * 500, endedAt: start + index * 500 + 400, outcome: "completed", events: [],
    evidence: { runNumber: num, predecessorRunId: num > 1 ? runId(childId, activity, num - 1) : null,
      visitId, boardInVisit: index + 1, round, boardType: "ordinary", opportunities: 4, accepted: 4,
      mistakes: 0, hints: 0, clean: true, activeMs: 400 }
  }));
}

test("Picnic retains both tablets' ordinary evidence and awards one logical finish in either upload order", async t => {
  const { family } = await fixture(t);
  const { caregiver, profiles, tablet } = await family("picnic@example.test");
  for (const [order, child] of profiles.entries()) {
    const activity = "picnic-set";
    const a = await tablet(child), b = await tablet(child);
    const data = [];
    for (let round = 1; round <= 5; round++) data.push(...ordinaryBoards(child.id, activity, 1, round, terminal - 80_000 + round * 2_000));
    const state = (await a.request("/api/player/sync", { attempts: data })).result.progress[activity];
    assert.deepEqual(state.unlockedRounds, [1, 2, 3, 4, 5, 6]);
    await a.request("/api/player/sync", { attempts: ordinaryBoards(child.id, activity, 1, 6, terminal - 60_000, 2) });
    await b.request("/api/player/sync", { attempts: ordinaryBoards(child.id, activity, 1, 6, terminal - 50_000, 1) });
    assert.equal((await caregiver.request(`/api/parent/reports?childId=${child.id}`)).result.reports.length, 0);

    const pref = (value, seq) => ({ id: uid(), childId: child.id, activity, field: "round", value,
      changedAt: terminal - 10000, sequence: seq });
    const selectedAt = [pref(5, 1), pref(6, 1)];
    const devices = await Promise.all([a, b].map(async player => (await player.request("/api/player/state")).result.deviceId));
    const expected = selectedAt[devices[0] > devices[1] ? 0 : 1].value;
    const uploads = [
      [a, ordinaryBoards(child.id, activity, 1, 6, terminal - 40_000), selectedAt[0]],
      [b, ordinaryBoards(child.id, activity, 1, 6, terminal - 30_000), selectedAt[1]]
    ];
    if (order) uploads.reverse();
    for (const [player, attempts, preference] of uploads) {
      const batch = { attempts, preferences: [preference] };
      const result = (await player.request("/api/player/sync", batch)).result;
      assert.equal(result.accepted.length, 3);
      assert.deepEqual(result.acceptedPreferences, [preference.id]);
      await player.request("/api/player/sync", batch);
    }
    const selected = (await a.request("/api/player/state")).result.progress[activity];
    assert.equal(selected.selectedRound, expected);
    assert.deepEqual(selected.roundPreference, {
      changedAt: terminal - 10000, deviceId: [...devices].sort().at(-1), sequence: 1
    });
    const { result: live } = await caregiver.request(`/api/parent/live/${child.id}`);
    assert.equal(live.activities[0].visits, 24);
    assert.equal((await caregiver.request(`/api/parent/reports?childId=${child.id}`)).result.reports.length, 1);

    const newer = { ...pref(3, 1), changedAt: terminal - 5000 };
    const older = { ...pref(4, 9), changedAt: terminal - 6000 };
    await b.request("/api/player/sync", { attempts: [], preferences: [newer] });
    await a.request("/api/player/sync", { attempts: [], preferences: [older] });
    assert.equal((await b.request("/api/player/state")).result.progress[activity].selectedRound, 3);
    const [replay] = ordinaryBoards(child.id, activity, 2, 1, terminal - 21_000, 1);
    replay.outcome = "left";
    replay.evidence.accepted = 1;
    replay.evidence.clean = false;
    const nextRun = (await a.request("/api/player/sync", { attempts: [replay] })).result.progress[activity];
    assert.equal(nextRun.runNumber, 2);
    assert.deepEqual(nextRun.clearedRounds, []);
    assert.equal(nextRun.finished, false);
    const second = [];
    for (let round = 1; round <= 6; round++) second.push(...ordinaryBoards(child.id, activity, 2, round, terminal - 20_000 + round * 2_000));
    assert.equal((await a.request("/api/player/sync", { attempts: second })).result.progress[activity].runNumber, 2);
    assert.equal((await caregiver.request(`/api/parent/reports?childId=${child.id}`)).result.reports.length, 2);
  }
});

test("Readiness credit uses varied sound classes, basket orders or guest settings and independent destination play", async t => {
  const { family } = await fixture(t);
  const { profiles, tablet } = await family("readiness-evidence@example.test", ["Same examples", "Varied examples", "Assisted"]);
  for (const [index, child] of profiles.entries()) {
    const varied = index > 0;
    const player = await tablet(child);
    for (const activity of ["sound-picture", "picnic-set", "picnic-serve"]) {
      const source = activity === "sound-picture" ? 2 : 1;
      const roundsBefore = source === 2 ? ordinaryBoards(child.id, activity, 1, 1, terminal - 90_000) : [];
      const visitId = uid();
      const ordinary = ordinaryBoards(child.id, activity, 1, source, terminal - 70_000, 2, visitId);
      const extras = activity === "sound-picture"
        ? [{ targets: ["cup"], targetClasses: ["sound-6b"] }, {
          targets: [varied ? "dog" : "kite"], targetClasses: ["sound-64"] // Server uses the actual word.
        }]
        : activity === "picnic-set"
          ? [{ basketOrder: ["plate", "cup", "fork", "napkin"] }, {
            basketOrder: varied ? ["cup", "plate", "fork", "napkin"] : ["plate", "cup", "fork", "napkin"]
          }]
          : [{ guestExemplar: "crab", guestSeatId: "seat-1" }, { guestExemplar: "crab", guestSeatId: varied ? "seat-2" : "seat-1" }];
      for (const [i, board] of ordinary.entries()) Object.assign(board.evidence, extras[i], { independent: 4 });
      const [check] = ordinaryBoards(child.id, activity, 1, source + 2, terminal - 60_000, 1, visitId);
      Object.assign(check.evidence, {
        boardType: "readiness", boardInVisit: 3, adaptiveFrom: source, adaptiveTo: source + 2,
        independent: index === 2 ? 3 : 4
      });
      const { result } = await player.request("/api/player/sync", { attempts: [...roundsBefore, ...ordinary, check] });
      assert.equal(result.progress[activity].nextRequired, index === 1 ? source + 2 : source);
    }
  }
});

test("Crayon attributes foreground time across midnight without repeating the visit or receipt", async t => {
  const midnight = Date.parse("2026-11-30T00:00:00-05:00");
  const { family, file } = await fixture(t, { now: () => midnight + 180_000 });
  const { caregiver, profiles: [child], tablet } = await family("crayon-midnight@example.test", ["June"]);
  const player = await tablet(child);
  const id = uid(), pageId = uid();
  const visit = {
    id, runId: id, childId: child.id, activity: "crayon", contentId: "visit", contentVersion: 1,
    startedAt: midnight - 120_000, endedAt: midnight + 60_000, outcome: "left", events: [],
    evidence: { receipt: false, activeMs: 180_000,
      foregroundRanges: [[midnight - 50_000, midnight + 15_000], [midnight + 30_000, midnight + 60_000]] }
  };
  const page = { ...visit, id: pageId, runId: pageId, contentId: "page", startedAt: midnight + 60_000,
    endedAt: midnight + 60_000, outcome: "completed", evidence: { receipt: true, visitId: id, activeMs: 0 } };
  const payload = { attempts: [visit, page] };
  const checkpoint = { ...visit, outcome: "open", endedAt: midnight + 15_000,
    evidence: { foregroundRanges: [visit.evidence.foregroundRanges[0]], receipt: false } };
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [checkpoint] })).result.accepted, [id]);
  const duringPlay = (await caregiver.request(`/api/parent/live/${child.id}?from=2026-11-30&to=2026-11-30`)).result.activities[0];
  assert.deepEqual([duringPlay.visits, duringPlay.activeMs, duringPlay.completed], [0, 15_000, 0]);
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [id, pageId]);
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [checkpoint] })).result.accepted, [id]);
  const { result: retry } = await player.request("/api/player/sync", payload);
  assert.deepEqual(retry.accepted, [id, pageId]);
  assert.deepEqual(retry.progress.crayon, {});
  assert.deepEqual(retry.acknowledgedOpportunities, []);
  assert.equal(retry.lesson.revision, 0);
  assert.deepEqual(retry.lesson.skills, {});
  const db = new DatabaseSync(file, { readOnly: true });
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT 1 FROM pilot_game_progress WHERE activity = 'crayon' AND child = ?").get(child.id), undefined);
  const day = async date => (await caregiver.request(
    `/api/parent/live/${child.id}?from=${date}&to=${date}`
  )).result.activities[0];
  const sunday = await day("2026-11-29"), monday = await day("2026-11-30");
  assert.deepEqual([sunday.visits, sunday.activeMs, sunday.completed], [1, 50_000, 0]);
  assert.deepEqual([monday.visits, monday.activeMs, monday.completed], [0, 45_000, 1]);
  assert.equal("foregroundRanges" in sunday.observations[0].evidence, false);
  assert.equal(sunday.observations[0].outcome, "left");
  const { reports } = (await caregiver.request("/api/parent/reports")).result;
  assert.equal(reports.length, 1);
  const { snapshot } = (await caregiver.request("/api/parent/reports/" + reports[0].id)).result;
  assert.equal(snapshot.activities[0].finishedPage, true);
  assert.ok(!snapshot.activities[0].nextStep);
  const invalid = { ...visit, id: uid(), evidence: { foregroundRanges: [
    [midnight - 30_000, midnight + 30_000], [midnight + 15_000, midnight + 60_000]
  ] } };
  invalid.runId = invalid.id;
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [invalid] })).result.rejected, [invalid.id]);
});

test("Archived weekly and activity templates export the authorized frozen report", async t => {
  let time = terminal;
  const { baseUrl, family, store, dir, client } = await fixture(t, { now: () => time });
  const { caregiver, profiles: [first, sibling], tablet, householdId } = await family("pdf@example.test", ["Renée", "Other sibling"]);
  const other = await family("separate-pdf@example.test", []);
  const player = await tablet(first);
  await player.request("/api/player/sync", { attempts: [paint(first.id, time, { mismatch: true })] });
  time += 10 * 60_000;
  assert.equal(store.pilot.closeWeeks(origin), 2);
  const reports = store.pilot.reports(householdId, first.id);
  assert.deepEqual(reports.map(report => report.kind).sort(), ["activity", "weekly"]);
  const emptyWeek = store.pilot.reports(householdId, sibling.id)[0];
  for (const report of [...reports, emptyWeek]) {
    const path = "/api/parent/reports/" + report.id + "/pdf";
    assert.equal((await client().request(path)).status, 401);
    assert.equal((await player.request(path)).status, 403);
    assert.equal((await other.caregiver.request(path)).status, 404);
    const downloaded = await caregiver.request(path);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.headers.get("cache-control"), "private, no-store");
    assert.match(downloaded.headers.get("content-disposition"), /^attachment; filename="snapdly-[a-z]+-[\d-]+\.pdf"$/);
    assert.equal(downloaded.result.subarray(0, 5).toString(), "%PDF-");
    assert.deepEqual((await caregiver.request(path)).result, downloaded.result);
  }
  // Later play and a profile rename cannot change the saved document.
  const original = await caregiver.request("/api/parent/reports/" + reports[0].id + "/pdf");
  await player.request("/api/player/sync", { attempts: [paint(first.id, time)] });
  await caregiver.request("/api/parent/child", { childId: first.id, nickname: "Changed since publication" });
  assert.deepEqual((await caregiver.request("/api/parent/reports/" + reports[0].id + "/pdf")).result, original.result);
  if (process.env.SNAPDLY_CHECK_REPORT_BROWSER === "1") {
    await require("./browser-report-templates.cjs")({ baseUrl, dir, cookie: caregiver.rawCookie(), reports, emptyWeek });
  }
});

test("Weekly snapshot stays fixed after late Sunday upload, clock validation and zone correction", async t => {
  let time = terminal;
  const { family, store } = await fixture(t, { now: () => time });
  const { profiles: [child], tablet, householdId, caregiver } = await family("weekly@example.test", ["June"]);
  const player = await tablet(child);
  const late = paint(child.id, terminal);
  time += 10 * 60_000;
  assert.equal(store.pilot.closeWeeks(origin), 1);
  const weekly = store.pilot.reports(householdId)[0];
  const initial = store.pilot.savedReport(householdId, weekly.id).snapshot;
  assert.deepEqual(initial.activities, []);
  assert.equal(initial.from, "2026-11-23");
  assert.equal(initial.to, "2026-11-29");
  assert.equal((await caregiver.request("/api/parent/time-zone", { timeZone: "Asia/Tokyo" })).status, 200);
  assert.equal((await player.request("/api/player/sync", { attempts: [late] })).result.accepted.length, 1);
  assert.equal(store.pilot.live(householdId, child.id, "2026-11-29", "2026-11-29").activities[0].observations[0].playDate, "2026-11-29");
  assert.deepEqual(store.pilot.savedReport(householdId, weekly.id).snapshot, initial);
  assert.equal(store.pilot.closeWeeks(origin), 0);
  const future = paint(child.id, time + 11 * 60_000);
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [future] })).result.rejected, [future.id]);
});

test("Week boundary follows local civil time after both daylight-saving transitions", () => {
  for (const [lastSundayMinute, monday, sunday] of [
    ["2026-03-09T03:59:00Z", "2026-03-09", "2026-03-08"],
    ["2026-11-02T04:59:00Z", "2026-11-02", "2026-11-01"]
  ]) {
    const minute = Date.parse(lastSundayMinute);
    const before = localDate(minute, "America/New_York");
    const after = localDate(minute + 60_000, "America/New_York");
    assert.equal(before, sunday);
    assert.equal(after, monday);
    assert.notEqual(weekStart(before), weekStart(after));
    assert.equal(weekStart(after), monday);
  }
});

test("Worker reconciles lost provider acknowledgement and retries the same report after failure", async t => {
  let time = terminal;
  const { family, store, worker } = await fixture(t, { now: () => time });
  const { profiles: [child], tablet, householdId } = await family("delivery@example.test", ["June"]);
  await worker.drain();
  const player = await tablet(child);
  await player.request("/api/player/sync", { attempts: [paint(child.id, time)] });
  const accepted = new Map();
  let failures = 1;
  let sends = 0;
  const provider = {
    async lookup(key) { return accepted.has(key); },
    async send(job) {
      sends++;
      if (failures-- > 0) throw new Error("first send failed");
      accepted.set(job.id, job.message);
    }
  };
  const sender = createDeliveryWorker(store.pilot, provider);
  await sender.sendOne();
  const [report] = store.pilot.reports(householdId);
  assert.equal(report.deliveryState, "failed");
  assert(store.pilot.savedReport(householdId, report.id));
  time += 61_000;
  await assert.rejects(sender.sendOne({ afterProviderAccept: () => { throw new Error("worker stopped"); } }), /worker stopped/);
  assert.equal(store.pilot.reports(householdId)[0].deliveryState, "sending");
  time += 61_000;
  await sender.sendOne();
  assert.equal(sends, 2);
  assert.equal(accepted.size, 1);
  assert.equal(store.pilot.reports(householdId)[0].deliveryState, "sent");
  assert([...accepted.values()][0].includes(`/reports/${report.id}`));
});

test("Verified removal blocks queued play, an in-flight avatar and pending report mail and survives backup restore", async t => {
  const image = await readFile(join(__dirname, "../assets/kid.png"));
  let completeRender;
  let source;
  const renderAvatar = (photo) => new Promise(resolve => { source = photo; completeRender = resolve; });
  const { family, store, dir, file, options, worker, inbox, witnessPath } = await fixture(t, { renderAvatar, remoteRemoval: true });
  const { caregiver, profiles: [milo, quinn], tablet, token, householdId } = await family("privacy@example.test");
  const player = await tablet(milo);
  const sibling = await tablet(quinn);
  const revision = store.pilot.submitConsent(milo.id, "photo", Buffer.from("%PDF-photo fixture"));
  assert(store.pilot.approveConsent(milo.id, "photo", revision));
  await player.request("/api/player/sync", { attempts: [paint(milo.id, terminal)] });
  await sibling.request("/api/player/sync", { attempts: [paint(quinn.id, terminal - 2_000)] });
  const kidReport = store.pilot.reports(householdId, milo.id)[0];
  const siblingReport = store.pilot.reports(householdId, quinn.id)[0];

  assert.equal((await caregiver.request(`/api/avatars/${milo.id}/photo`, image)).status, 202);
  assert(completeRender, "avatar generation is pending");
  const queued = paint(milo.id, terminal);
  const key = randomBytes(32);
  const backupDirectory = join(dir, "backups");
  const encrypted = await createBackup({ database: file, directory: backupDirectory, key, now: () => terminal });
  assert.notEqual((await readFile(encrypted)).subarray(0, 15).toString(), "SQLite format 3");

  const { result: removal } = await caregiver.request("/api/parent/privacy", { scope: "child", childId: milo.id, action: "remove" });
  const operator = openStore(file, () => terminal, options);
  assert(await operator.pilot.fulfillPrivacy(removal.id));
  operator.close();
  assert.equal((await caregiver.request(`/api/avatars/${milo.id}`)).status, 404);
  assert(source.every(byte => byte === 0), "draft source cleared after removal");
  completeRender(image);
  assert.equal((await caregiver.request(`/api/parent/reports/${kidReport.id}`)).status, 404);
  assert.equal((await caregiver.request(`/api/parent/reports/${siblingReport.id}`)).status, 200);
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [queued] })).result.rejected, [queued.id]);
  await worker.drain();
  assert(!(await inbox()).some(message => message.includes(kidReport.id)), "pending child's report email was removed");

  const backupPath = join(dir, "recovered.sqlite");
  const ledger = openRemovalLedger(options.ledgerPath, { witnessPath });
  const { id, sequence, head } = ledger.snapshot();
  ledger.close();
  const provider = previewProvider(join(dir, "mail"));
  const restoration = { input: encrypted, pilotOptions: options, provider, key, removalCheckpoint: `${id}:${sequence}:${head}` };
  await assert.rejects(restoreBackup({ ...restoration, now: () => terminal, output: backupPath, removalCheckpoint: undefined }), /checkpoint/);
  const emptyPath = join(dir, "empty-ledger.sqlite");
  openRemovalLedger(emptyPath, { initialize: true }).close();
  await assert.rejects(restoreBackup({ ...restoration, now: () => terminal, output: backupPath,
    pilotOptions: { ...options, remoteLedger: null, ledgerPath: emptyPath } }), /checkpoint/);
  await assert.rejects(restoreBackup({ ...restoration, now: () => terminal, output: backupPath,
    provider: { async lookup() { throw new Error("Receipt lookup unavailable"); } } }), /Receipt lookup unavailable/);
  await restoreBackup({ ...restoration, output: backupPath, now: () => terminal });
  const restored = openStore(backupPath, () => terminal, options);
  try {
    assert(!restored.child(householdId, milo.id));
    assert(!restored.pilot.savedReport(householdId, kidReport.id));
    assert(restored.child(householdId, quinn.id));
    assert.equal(restored.pilot.savedReport(householdId, siblingReport.id).deliveryState, "sent");
    assert(restored.pilot.recoveryRequired(householdId));

    const sender = createDeliveryWorker(restored.pilot, { ...provider, async send() { assert.fail("Previously accepted mail was resent."); } });
    await sender.drain();
    assert.equal(restored.pilot.unreconciledDeliveries().length, 0);

    const recoveredApp = makeServer({ store: restored, origin, syntheticSso: true, now: () => terminal, runPilotJobs: false });
    recoveredApp.listen(0, "127.0.0.1");
    await once(recoveredApp, "listening");
    let restoredCookie = caregiver.rawCookie();
    const request = async (path, body) => {
      const response = await fetch(`http://127.0.0.1:${recoveredApp.address().port}${path}`, {
        method: body ? "POST" : "GET", headers: { Origin: origin, Cookie: restoredCookie, "Content-Type": "application/json" },
        body: body && JSON.stringify(body)
      });
      if (response.headers.has("set-cookie")) restoredCookie = response.headers.get("set-cookie").split(";")[0];
      await response.body.cancel();
      return response.status;
    };
    try {
      assert.equal(await request(`/api/parent/reports/${siblingReport.id}`), 401);
      const email = "privacy@example.test";
      assert.equal(await request("/api/auth/synthetic", { token }), 401);
      const newIdentity = seedIdentity(restored, email);
      assert.equal(await request("/api/auth/synthetic", { token: newIdentity }), 200);
      assert.equal(await request("/api/parent/pin", { pin, confirm: pin }), 200);
      assert.equal(await request(`/api/parent/reports/${siblingReport.id}`), 200);
      assert.equal(await request(`/api/parent/reports/${kidReport.id}`), 404);
      assert.equal(await request("/api/player/select", { childId: quinn.id }), 200);
      assert.equal(await request("/api/player/sync", { attempts: [paint(quinn.id, terminal - 60_000)] }), 200);
      assert.equal(restored.pilot.reports(householdId, quinn.id).length, 2);
      assert.deepEqual(restored.pilot.unreconciledDeliveries(), []);
    } finally {
      await new Promise(resolve => recoveredApp.close(resolve));
    }
  } finally {
    restored.close();
  }
  await assert.rejects(restoreBackup({ ...restoration, output: join(dir, "expired.sqlite"),
    now: () => terminal + 30 * DAY }), /restore window/);
  assert.equal(await pruneBackups({ directory: backupDirectory, now: () => terminal + 30 * DAY }), 1);
  key.fill(0);
});

test("Large offline boards sync atomically, retain original event order and survive a lost acknowledgement", async t => {
  const { runInNewContext } = require("node:vm");
  const { family, file, client, worker, inbox } = await fixture(t);
  const { caregiver, profiles: [child, sibling], tablet } = await family("large-board@example.test");
  const player = await tablet(child);
  const state = (await player.request("/api/player/state")).result;
  const long = paint(child.id, terminal - 1000);
  const wrongPot = (Paint.layout(0)[0].color % 8) + 1;
  const retries = Array.from({ length: 6800 }, () => ({
    id: uid(), action: "response", regionId: 0, potId: wrongPot
  }));
  long.events.unshift(...retries);
  assert.ok(Buffer.byteLength(JSON.stringify(long)) > 512 * 1024);
  assert.equal((await player.request("/api/player/sync", { attempts: [long] })).status, 413);
  assert.equal((await client().request("/api/player/attempt", long)).status, 401);
  assert.deepEqual((await caregiver.request("/api/player/attempt", long)).result.rejected, [long.id]);
  assert.deepEqual((await player.request("/api/player/attempt", { ...long, childId: sibling.id })).result.rejected, [long.id]);
  const brokenEvents = [...long.events.slice(0, -1), long.events[0]];
  assert.deepEqual((await player.request("/api/player/attempt", { ...long, events: brokenEvents })).result.rejected, [long.id]);
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT count(*) AS n FROM pilot_attempts").get().n, 0);

  // The sibling now holds the tablet. Both queued finishes must still reach the original profile.
  assert.equal((await player.request("/api/player/select", { childId: sibling.id })).status, 200);
  const smaller = paint(child.id, terminal);
  const window = {};
  const calls = [];
  runInNewContext(await readFile(require.resolve("../pilot"), "utf8"), {
    window, TextEncoder, AbortSignal,
    fetch: async (path, { body }) => {
      calls.push(path);
      const response = await player.request(path, JSON.parse(body));
      assert.equal(response.status, 200);
      // The service committed the first request but the tablet never got its receipt.
      if (calls.length === 1) throw new Error("Connection dropped");
      return { ok: true, json: async () => response.result };
    }
  });
  const pilot = window.BeachPilot;
  pilot.probe = async () => true;
  pilot.profile = { childId: sibling.id };
  const pendingSince = smaller.startedAt;
  window.SnapdlyLessonClient = { pendingSince: () => pendingSince, receive() {} };
  pilot.saveLessonCache = async () => {};
  pilot.status = () => {};
  pilot.db = { transaction() {
    const transaction = { objectStore: () => ({ delete: () => ({}) }) };
    queueMicrotask(() => transaction.oncomplete());
    return transaction;
  } };
  for (const attempt of [long, smaller]) pilot.pending.set(attempt.id, { ...attempt, deviceId: state.deviceId });
  await pilot.flush();
  assert.equal(pilot.pending.size, 2);
  assert.equal(db.prepare("SELECT count(*) AS n FROM pilot_reports").get().n, 1);
  await pilot.flush();
  const rebasedUpload = "/api/player/attempt?since=" + pendingSince;
  assert.deepEqual(calls, [rebasedUpload, rebasedUpload, "/api/player/sync"]);
  assert.equal(pilot.pending.size, 0);
  const ordered = db.prepare("SELECT id FROM pilot_events WHERE attempt_id = ? ORDER BY sequence").all(long.id);
  assert.deepEqual(ordered.map(row => row.id), long.events.map(event => event.id));
  assert.equal((await caregiver.request("/api/parent/live/" + sibling.id)).result.activities.length, 0);
  const observed = (await caregiver.request("/api/parent/live/" + child.id)).result.activities[0].observations;
  assert.equal(observed.length, 2);
  assert.equal(observed[0].evidence.mistakes, retries.length);
  assert.equal(observed[0].evidence.filled, Paint.layout(0).length);
  const reports = (await caregiver.request("/api/parent/reports")).result.reports;
  assert.equal(reports.length, 2);
  await worker.drain();
  const messages = await inbox();
  for (const report of reports) assert.equal(messages.filter(message => message.includes("/reports/" + report.id)).length, 1);
  await caregiver.request("/api/parent/devices/revoke", { deviceId: state.deviceId });
  assert.equal((await player.request("/api/player/attempt", long)).status, 401);
});

test("Longitudinal comparisons retain comparable observed play after event expiry", async t => {
  let time = terminal;
  const { family, store, file } = await fixture(t, { now: () => time });
  const email = "longitudinal@example.test";
  const { profiles: [child], tablet, caregiver, householdId } = await family(email, ["June"]);
  const first = await tablet(child);
  const deviceId = (await first.request("/api/player/state")).result.deviceId;
  const attempt = paint(child.id, time, { mismatch: true });
  assert.deepEqual((await first.request("/api/player/sync", { attempts: [attempt] })).result.accepted, [attempt.id]);
  time += 124 * DAY;
  store.pilot.expire(origin);
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  assert.equal(db.prepare("SELECT count(*) AS n FROM pilot_events WHERE attempt_id = ?").get(attempt.id).n, 0);
  const session = { household_id: householdId, child_id: child.id, device_id: deviceId };
  assert.deepEqual(store.pilot.sync(session, [attempt], [], origin).accepted, [attempt.id]);
  assert.equal(store.pilot.sync(session, [{ ...attempt, endedAt: attempt.endedAt + 1 }], [], origin).accepted.length, 0);
  const second = await tablet(child);
  const independent = paint(child.id, time - 3000);
  const assisted = paint(child.id, time, { hint: true });
  assert.equal((await second.request("/api/player/sync", { attempts: [independent, assisted] })).result.accepted.length, 2);
  await caregiver.signIn();
  const date = localDate(time, "America/New_York");
  const report = async from => (await caregiver.request(`/api/parent/live/${child.id}?from=${from}&to=${date}`)).result;
  const full = (await report("2026-11-29")).activities[0];
  assert.equal(full.visits, 3);
  assert.match(full.trend, /19 of 20 .* to 20 of 20/);
  assert.equal((await report(date)).activities[0].trend, null);
  assert.equal(store.pilot.reports(householdId).length, 3);
});

test("Detailed gameplay expires while derived progress and immutable report stay accessible", async t => {
  let time = terminal;
  const { family, store, file, worker } = await fixture(t, { now: () => time });
  const { caregiver, profiles: [child], tablet, householdId } = await family("retention@example.test", ["June"]);
  const player = await tablet(child);
  const attempt = paint(child.id, time);
  await player.request("/api/player/sync", { attempts: [attempt] });
  const [report] = store.pilot.reports(householdId);
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  const eventCount = () => db.prepare("SELECT COUNT(*) AS n FROM pilot_events").get().n;
  assert(eventCount() > 0);
  time += 90 * DAY;
  store.pilot.expire(origin);
  assert.equal(eventCount(), 0);
  assert.equal(store.pilot.progress(child.id).paint.counts.one, 1);
  assert(store.pilot.savedReport(householdId, report.id));
  time += 246 * DAY;
  store.pilot.expire(origin);
  assert(store.child(householdId, child.id), "notice precedes expiry");
  time += 30 * DAY;
  store.pilot.expire(origin);
  assert(store.child(householdId, child.id), "an unsent notice cannot start the 30-day countdown");
  await worker.drain();
  time += 29 * DAY;
  store.pilot.expire(origin);
  assert(store.child(householdId, child.id), "the caregiver gets a full 30 days after delivery acceptance");
  await caregiver.signIn();
  assert.equal((await caregiver.request("/api/parent/reports/" + report.id)).status, 200);
  time += 2 * DAY;
  store.pilot.expire(origin);
  assert(store.child(householdId, child.id), "reading the archived report for an active child renewed the profile");
  time += 335 * DAY;
  store.pilot.expire(origin);
  await worker.drain();
  time += 30 * DAY;
  store.pilot.expire(origin);
  assert(!store.child(householdId, child.id));
  assert(store.pilot.savedReport(householdId, report.id), "routine expiry retains the archived report");
});

test("All nine activity keys archive only a qualifying finish through the sync API", async t => {
  const { family, worker, inbox } = await fixture(t);
  const { profiles: [child, sibling], tablet, caregiver } = await family("completion-keys@example.test", ["June", "Rowan"]);
  const player = await tablet(child);
  let time = terminal - 300_000;
  const board = (activity, evidence, logicalRun, outcome = "completed") => {
    const id = uid();
    return { activity, id, runId: logicalRun || id, childId: child.id, evidence, outcome,
      contentId: activity === "crayon" ? (evidence.receipt ? "page" : "visit") : "board-fixture",
      contentVersion: 1, startedAt: time, endedAt: (time += 200), events: [] };
  };
  const boards = [];
  const incompleteBoards = [];
  const name = ["picnic-set", "picnic-serve", "sound-picture", "sound-letter"];
  for (const activity of name) {
    const [interrupted] = ordinaryBoards(child.id, activity, 1, 1, time - 1000, 1);
    interrupted.outcome = "interrupted";
    Object.assign(interrupted.evidence, { accepted: 1, clean: false });
    incompleteBoards.push(interrupted);
    const rounds = activity === "picnic-serve" ? 4 : 6;
    for (let round = 1; round <= rounds; round++) {
      const visit = ordinaryBoards(child.id, activity, 1, round, time);
      boards.push(...visit);
      time += 3000;
    }
  }
  const visit = board("crayon", { receipt: false, activeMs: 100 }, null, "left");
  const page = board("crayon", { receipt: true, visitId: visit.id, activeMs: 0 });
  const ninePieces = board("puzzle", { pieces: 9, hints: 0, activeMs: 200 });
  const partialPuzzle = board("puzzle", { pieces: 25, hints: 0, activeMs: 200 }, null, "left");
  const twentyFive = board("puzzle", { pieces: 25, hints: 2, activeMs: 200 });
  const path = uid();
  const partialPath = board("path", { round: 1 }, uid(), "left");
  const pathRounds = Array.from({ length: 9 }, (_, i) => board("path", { round: i + 1 }, path));
  const tidyRounds = [];
  for (let circuit = 1; circuit <= 3; circuit++) {
    const layout = uid();
    for (let round = 1; round <= 4; round++) tidyRounds.push(board("tidy", { circuit, round }, layout));
  }
  const abandonedCircuit = uid();
  const abandonedTidy = [
    board("tidy", { circuit: 3, round: 1 }, abandonedCircuit),
    board("tidy", { circuit: 3, round: 2 }, abandonedCircuit, "left")
  ];
  const partialPaint = paint(child.id, time, { complete: false });
  const liveOnly = [...incompleteBoards, visit, ninePieces, partialPuzzle, partialPath, ...abandonedTidy, partialPaint];
  const partial = [...boards.filter(record => record.evidence.round < (record.activity === "picnic-serve" ? 4 : 6)),
    ...pathRounds.slice(0, 8), ...tidyRounds.slice(0, 11), ...liveOnly];
  assert.equal((await player.request("/api/player/sync", { attempts: partial })).result.accepted.length, partial.length);
  assert.equal((await caregiver.request("/api/parent/reports")).result.reports.length, 0);

  const finish = [...boards.filter(record => !partial.includes(record)),
    page, twentyFive, pathRounds[8], tidyRounds[11], paint(child.id, time)];
  assert.equal((await player.request("/api/player/select", { childId: sibling.id })).status, 200);
  const { result: synced } = await player.request("/api/player/sync", { attempts: finish });
  assert.equal(synced.accepted.length, finish.length);
  assert.deepEqual(synced.progress.paint.counts, { one: 0, two: 0, random: 0 });
  assert.equal(synced.progress.puzzle.pieces, 9);
  assert.deepEqual((await caregiver.request("/api/parent/live/" + sibling.id)).result.activities, []);
  await player.request("/api/player/sync", { attempts: finish });
  const { result: { reports } } = await caregiver.request("/api/parent/reports");
  assert.deepEqual(reports.map(report => report.activity).sort(),
    [...name, "paint", "crayon", "puzzle", "path", "tidy"].sort());
  const liveOnlyIds = new Set(liveOnly.map(record => record.id));
  for (const report of reports) {
    assert.equal(report.childId, child.id);
    const { result: saved } = await caregiver.request("/api/parent/reports/" + report.id);
    const observations = saved.snapshot.activities[0].observations;
    assert.ok(observations.length, report.activity);
    assert.ok(observations.every(observation => observation.outcome === "completed" && !liveOnlyIds.has(observation.id)),
      `${report.activity} must exclude partial play from the saved report`);
    assert.equal(report.to, localDate(finish.findLast(record => record.activity === report.activity).endedAt, "America/New_York"));
  }
  await worker.drain();
  await worker.drain();
  const messages = await inbox();
  for (const report of reports) {
    assert.equal(messages.filter(message => message.includes(`Sign in to view it at ${origin}/reports/${report.id}`)).length, 1,
      `${report.activity} must email exactly one sign-in link`);
  }
  const tidyReport = reports.find(report => report.activity === "tidy");
  const { result: { snapshot } } = await caregiver.request("/api/parent/reports/" + tidyReport.id);
  assert.deepEqual(snapshot.activities[0].observations.map(observation => observation.id),
    tidyRounds.map(record => record.id));
  const { result: live } = await caregiver.request("/api/parent/live/" + child.id);
  const liveIds = new Set(live.activities.flatMap(activity => activity.observations.map(observation => observation.id)));
  assert.ok(liveOnly.every(record => liveIds.has(record.id)), "partial play remains visible in the live report");
});

test("Signing in again requires the household PIN before reopening caregiver controls", async t => {
  const { family, client } = await fixture(t);
  const { caregiver, profiles: [child], tablet } = await family("locked@example.test", ["June"]);
  const player = await tablet(child);
  const guest = client();
  assert.equal((await guest.request("/api/account/recovery", { email: "locked@example.test" })).status, 404);
  assert.equal((await player.request("/api/parent/pin", { pin: "111111", confirm: "111111" })).status, 403);
  assert.equal((await player.request("/api/parent/reports")).status, 403);
  assert.equal((await player.request("/api/parent/unlock", { pin })).status, 200);
  assert.equal((await player.request("/api/parent/reports")).status, 200);
  assert.equal((await caregiver.request("/api/parent/reports")).status, 200);
});

test("Local inference receives evidence totals and applies only an offered factual interpretation", async () => {
  const report = {
    childName: "Private synthetic child", childId: uid(), interpretation: "unavailable",
    activities: [{ activity: "paint", title: "Paint by Number", visits: 1, completed: 1,
      observations: [{ id: uid(), evidence: { firstIndependent: 18, hints: 1, corrections: 1 } }] }]
  };
  const adapter = localBriefInterpreter("http://127.0.0.1:9150", async (url, request) => {
    assert.equal(url, "http://127.0.0.1:9150/v1/brief");
    assert.equal(request.redirect, "error");
    const { observations } = JSON.parse(request.body);
    assert.deepEqual(observations, [{ activity: "paint", visits: 1, completed: 1,
      firstResponses: 18, hints: 1, corrections: 1, options: ["attempts", "first-response", "assistance"] }]);
    return Response.json({ activityIndex: 0, option: "first-response" });
  });
  assert.equal(adapter(report).interpretation, "pending");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(adapter(report).interpretation, "ready");
  assert.equal(adapter(report).summary, "In Paint by Number, play included 18 independent first responses.");
  const unsupported = localBriefInterpreter("http://127.0.0.1:9150", async () => Response.json({
    activityIndex: 0, option: "fabricated diagnosis"
  }));
  assert.equal(unsupported(report).interpretation, "pending");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(unsupported(report).interpretation, "unavailable");
  assert.equal(unsupported(report).activities, report.activities);
});

test("Game recommendation falls back to standard progression on unsupported or unavailable inference", async t => {
  let outputs = 0;
  const recommendGame = localGameRecommender("http://127.0.0.1:9150", async (url, request) => {
    assert.equal(url, "http://127.0.0.1:9150/v1/recommendation");
    const input = JSON.parse(request.body);
    assert.deepEqual(input, {
      activity: "sound-letter", round: 3, options: ["readiness"],
      evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 2 }
    });
    outputs++;
    if (outputs === 1) return Response.json({ recommendation: "practice" });
    if (outputs === 2) return new Response("", { status: 503 });
    return Response.json({ recommendation: "readiness" });
  });
  const { family } = await fixture(t, { recommendGame });
  const { tablet, profiles: [child], caregiver } = await family("recommend@example.test", ["June"]);
  const player = await tablet(child);
  const request = { activity: "sound-letter", round: 3, options: ["readiness"], childId: child.id,
    evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 2 } };
  assert.equal((await caregiver.request("/api/player/recommendation", request)).status, 403);
  assert.equal((await player.request("/api/player/recommendation", { ...request, round: 1 })).result.recommendation, null);
  assert.equal(outputs, 0);
  assert.equal((await player.request("/api/player/recommendation", request)).result.recommendation, null);
  assert.equal((await player.request("/api/player/recommendation", request)).result.recommendation, null);
  assert.equal((await player.request("/api/player/recommendation", request)).result.recommendation, "readiness");
});

test("Ergo synthetic rehearsal serves caregiver briefs and adaptive recommendations", async t => {
  const live = process.env.SNAPDLY_PILOT_LIVE_BEDROCK === "1";
  const secret = randomBytes(32).toString("hex");
  const seen = [];
  const model = bedrockModel(process.env.SNAPDLY_BEDROCK_PYTHON || "python3", live ? undefined
    : (_file, [_worker, kind], _options, done) => ({
      stdin: new Writable({
        write(chunk, _encoding, complete) {
          const input = JSON.parse(chunk);
          const result = kind === "brief"
            ? { activityIndex: 0, option: input.observations[0].options.at(-1) }
            : { recommendation: input.options[0] };
          done(null, JSON.stringify(result));
          complete();
        }
      })
    }));
  const gateway = createInferenceServer({ secret, syntheticTextOnly: true, async chooseText(kind, input, signal) {
    seen.push({ kind, input });
    try { return await model(kind, input, signal); }
    catch (error) {
      if (live) t.diagnostic(error.message);
      throw error;
    }
  } });
  gateway.listen(0, "127.0.0.1");
  await once(gateway, "listening");
  t.after(() => new Promise(resolve => gateway.close(resolve)));
  const modelOrigin = `http://127.0.0.1:${gateway.address().port}`;
  const { family, file } = await fixture(t, {
    interpretBrief: localBriefInterpreter(modelOrigin, fetch, secret),
    recommendGame: localGameRecommender(modelOrigin, fetch, secret)
  });
  const { caregiver, tablet, profiles: [child], householdId } = await family("ergo@example.test", ["Synthetic June"]);
  const player = await tablet(child);
  assert.equal((await player.request("/api/player/sync", {
    attempts: [paint(child.id, terminal - 1000, { mismatch: true, hint: true })]
  })).status, 200);
  const reportPath = `/api/parent/live/${child.id}`;
  let report = (await caregiver.request(reportPath)).result;
  for (let i = 0; report.interpretation === "pending" && i < 80; i++) {
    await wait(50);
    report = (await caregiver.request(reportPath)).result;
  }
  assert.equal(report.interpretation, "ready");
  assert.match(report.summary, /Paint by Number/);
  const request = { activity: "sound-letter", round: 3, options: ["readiness"], childId: child.id,
    evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 2 } };
  assert.equal((await player.request("/api/player/recommendation", request)).result.recommendation, "readiness");
  assert.deepEqual(seen.map(item => item.kind), ["brief", "recommendation"]);
  assert.equal(seen[0].input.observations[0].activity, "paint");
  assert.deepEqual(seen[1].input, {
    activity: request.activity, round: request.round, options: request.options, evidence: request.evidence
  });
  assert.doesNotMatch(JSON.stringify(seen), new RegExp(`${child.id}|Synthetic June|ergo@example`));

  const db = new DatabaseSync(file);
  try { db.prepare("UPDATE households SET email = ? WHERE id = ?").run("existing@example.com", householdId); }
  finally { db.close(); }
  assert.equal((await player.request("/api/player/recommendation", request)).result.recommendation, null);
  assert.equal((await caregiver.request(reportPath)).result.interpretation, "pending");
  for (let i = 0; report.interpretation !== "unavailable" && i < 20; i++) {
    await wait(25);
    report = (await caregiver.request(reportPath)).result;
  }
  assert.equal(report.interpretation, "unavailable");
  assert.equal(seen.length, 2);
});

test("Photo withdrawal preserves play and reports while core withdrawal and account removal purge report mail and old links", async t => {
  const { family, worker, inbox, store } = await fixture(t);
  const { caregiver, profiles: [first, sibling], tablet, householdId } = await family("withdrawals@example.test");
  const player = await tablet(first);
  const secondPlayer = await tablet(sibling);
  const revision = store.pilot.submitConsent(first.id, "photo", Buffer.from("%PDF-photo fixture"));
  assert(store.pilot.approveConsent(first.id, "photo", revision));
  store.saveAvatar(first.id, uid(), Buffer.from("synthetic image"));
  const reportFor = child => store.pilot.reports(householdId, child.id)[0];
  await player.request("/api/player/sync", { attempts: [paint(first.id, terminal)] });
  await secondPlayer.request("/api/player/sync", { attempts: [paint(sibling.id, terminal)] });
  const firstReport = reportFor(first), siblingReport = reportFor(sibling);
  const remove = async (scope, action, child) => {
    const { result, status } = await caregiver.request("/api/parent/privacy", { scope, action, childId: child?.id });
    assert.equal(status, 201);
    assert(await store.pilot.fulfillPrivacy(result.id));
  };

  await remove("child", "withdraw-photo", first);
  assert.equal(store.avatarVersion(first.id), null);
  assert.equal(store.pilot.consent(first.id, "photo"), "not-submitted");
  assert.equal(store.pilot.consent(first.id, "core"), "confirmed");
  assert.equal((await player.request("/api/player/state")).result.childId, first.id);
  assert.equal((await caregiver.request(`/api/parent/reports/${firstReport.id}`)).status, 200);
  assert.equal(reportFor(first).deliveryState, "queued");

  await remove("child", "withdraw-core", first);
  assert.equal((await caregiver.request(`/api/parent/reports/${firstReport.id}`)).status, 404);
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [paint(first.id, terminal)] })).result.accepted, []);
  assert.equal((await caregiver.request(`/api/parent/reports/${siblingReport.id}`)).status, 200);
  await remove("household", "remove");
  assert.equal((await caregiver.request(`/api/parent/reports/${siblingReport.id}`)).status, 401);
  await worker.drain();
  const messages = await inbox();
  for (const report of [firstReport, siblingReport]) assert(!messages.some(message => message.includes(report.id)));
  assert(messages.some(message => message.includes("privacy request complete")));
});

test("drawing keys require the originating enrollment, confirmed child and a current caregiver unlock", async t => {
  let time = terminal;
  const { family, store } = await fixture(t, { now: () => time });
  const { caregiver, tablet, profiles: [first, sibling] } = await family("drawings@example.test");
  const player = await tablet(first);
  const { result: state } = await player.request("/api/player/state");
  const crypto = require("node:crypto");
  const recipient = state.children.find(child => child.id === first.id).drawingPublicKey;
  const ephemeral = crypto.createECDH("prime256v1");
  ephemeral.generateKeys();
  const drawing = { deviceId: state.deviceId, childId: first.id, drawingId: uid(), createdAt: time,
    ephemeral: ephemeral.getPublicKey("base64"), nonce: randomBytes(12).toString("base64") };
  const release = (client, body = drawing) => client.request("/api/parent/drawing-key", body);
  assert.equal((await release(player)).status, 403);
  assert.equal((await release(caregiver)).status, 403);
  assert.equal((await player.request("/api/parent/unlock", { pin })).status, 200);
  const grant = await release(player);
  assert.equal(grant.status, 200);
  const context = JSON.stringify(["snapdly-drawing-v1", state.deviceId, first.id, drawing.drawingId, time]);
  const expected = crypto.hkdfSync("sha256", ephemeral.computeSecret(Buffer.from(recipient, "base64")),
    Buffer.from(drawing.nonce, "base64"), context, 32);
  assert.equal(grant.result.key, Buffer.from(expected).toString("base64"));
  assert.notEqual((await release(player, { ...drawing, childId: sibling.id })).result.key, grant.result.key);
  const request = store.pilot.createPrivacy(store.sessionFor(player.rawCookie().split("=")[1]), first.id, "withdraw-core");
  await store.pilot.fulfillPrivacy(request.id, "drawing-test");
  assert.ok([403, 404].includes((await release(player)).status));
  time += 15 * 60_000;
  assert.equal((await release(player, { ...drawing, childId: sibling.id })).status, 403);
});

test("Puzzle sync keeps single-completion archives and bounded receipts across an existing play history", async t => {
  const { family, store, file, options } = await fixture(t);
  const { caregiver, profiles: [child], tablet, householdId } = await family("puzzle-history@example.test", ["June"]);
  const player = await tablet(child);
  const { result: { deviceId } } = await player.request("/api/player/state");
  const run = uid();
  function puzzle(index, pieces) {
    const endedAt = terminal - DAY + index * 1000;
    return { childId: child.id, id: uid(), runId: run, activity: "puzzle", contentId: "gallery",
      contentVersion: 1, startedAt: endedAt - 500, endedAt, outcome: "completed", events: [],
      evidence: { pieces, hints: 0, activeMs: 500, entry: "gallery" } };
  }
  const history = Array.from({ length: 180 }, (_, index) => puzzle(index, 9));
  for (const slice of [history.slice(0, 90), history.slice(90)]) {
    assert.deepEqual((await player.request("/api/player/sync", { attempts: slice })).result.accepted, slice.map(row => row.id));
  }
  const finishes = [puzzle(180, 25), puzzle(181, 25)];
  await player.request("/api/player/sync", { attempts: finishes });
  const reports = (await caregiver.request("/api/parent/reports")).result.reports;
  assert.equal(reports.length, 2);
  const observed = [];
  for (const report of reports) {
    const snapshot = store.pilot.savedReport(householdId, report.id).snapshot;
    assert.equal(snapshot.activities[0].observations.length, 1);
    observed.push(snapshot.activities[0].observations[0].id);
  }
  assert.deepEqual(observed.sort(), finishes.map(row => row.id).sort());

  const base = (await player.request("/api/player/state")).result.progress.puzzle;
  assert.equal(base.counts[9], history.length);
  assert.equal(base.acceptedAttemptIds.length, 100);
  const missing = history.find(record => !base.acceptedAttemptIds.includes(record.id));
  const targeted = await player.request("/api/player/state?receipt=" + missing.id);
  assert.ok(targeted.result.progress.puzzle.acceptedAttemptIds.includes(missing.id));
  const otherTablet = await tablet(child);
  assert.equal((await otherTablet.request("/api/player/state?receipt=" + missing.id)).result.progress.puzzle.acceptedAttemptIds.length, 0);

  // Re-open a copy of the pre-aggregation schema and verify the one-time backfill.
  const { backup } = require("node:sqlite");
  const legacy = join(require("node:path").dirname(file), "pre-aggregate.sqlite");
  const source = new DatabaseSync(file, { readOnly: true });
  try { await backup(source, legacy); } finally { source.close(); }
  const db = new DatabaseSync(legacy);
  db.exec("DROP TABLE pilot_game_progress; DROP TABLE pilot_progress_work; DROP TABLE pilot_progress_scratch");
  db.close();
  const migrated = openStore(legacy, () => terminal, options);
  try {
    assert.deepEqual(migrated.pilot.progress(child.id, deviceId).puzzle, base);
    assert.deepEqual(migrated.pilot.reports(householdId).map(report => report.id).sort(), reports.map(report => report.id).sort());
  } finally { migrated.close(); }
});

test("Late sequence evidence replays in bounded pages, survives restart and preserves completed reports", async t => {
  let time = terminal;
  const { family, store, file, options } = await fixture(t, { now: () => time });
  const { profiles: [child], householdId, tablet } = await family("replay-history@example.test", ["Milo"]);
  const player = await tablet(child);
  const other = await family("separate-history@example.test", ["Rose"]);
  const sibling = other.profiles[0];
  const independent = await other.tablet(sibling);
  const activity = "picnic-set";
  const practice = ordinaryBoards(child.id, activity, 1, 1, terminal - 900_000, 260);
  for (const attempt of practice) attempt.evidence.boardType = "practice";
  const rounds = Array.from({ length: 5 }, (_, i) =>
    ordinaryBoards(child.id, activity, 1, i + 2, terminal - 600_000 + i * 3000)).flat();
  for (const page of [practice.slice(0, 90), practice.slice(90, 180), practice.slice(180), rounds]) {
    assert.equal((await player.request("/api/player/sync", { attempts: page })).result.accepted.length, page.length);
  }
  const first = ordinaryBoards(child.id, activity, 1, 1, terminal - 901_600);
  assert.equal((await player.request("/api/player/sync", { attempts: first })).result.accepted.length, 3);
  assert.equal(store.pilot.reports(householdId).length, 0, "large replay yields before reaching the later rounds");
  const regular = [...ordinaryBoards(sibling.id, activity, 1, 1, terminal - 9000), paint(sibling.id, terminal)];
  const otherSync = await independent.request("/api/player/sync", { attempts: regular });
  assert.equal(otherSync.result.accepted.length, 4);
  const otherState = await independent.request("/api/player/state");
  assert.equal(otherState.result.progress.paint.counts.one, 1);
  assert.equal(store.pilot.reports(householdId).length, 0);
  // Newest acceptance at qualification lies outside the retained evidence sample.
  time += 1000;
  const [omitted] = ordinaryBoards(child.id, activity, 1, 1, terminal - 650_000, 1);
  omitted.evidence.boardType = "practice";
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [omitted] })).result.accepted, [omitted.id]);
  assert.equal((await independent.request("/api/player/state")).result.progress[activity].nextRequired, 2);
  assert.equal(store.pilot.reports(householdId).length, 0, "a large snapshot finishes in later bounded pages");
  store.pilot.advanceProgress(origin);
  const resumed = openStore(file, () => time, options);
  try {
    const progress = resumed.pilot.progress(child.id)[activity];
    assert.equal(progress.finished, true);
    assert.equal(progress.nextRequired, null);
    // The background job retains the qualification-time view across restart and an intervening upload.
    time += 1000;
    const [later] = ordinaryBoards(child.id, activity, 1, 1, terminal - 640_000, 1);
    later.evidence.boardType = "practice";
    assert.deepEqual((await player.request("/api/player/sync", { attempts: [later] })).result.accepted, [later.id]);
    for (let page = 0; page < 8; page++) resumed.pilot.advanceProgress(origin);
    const [report] = resumed.pilot.reports(householdId);
    const saved = resumed.pilot.savedReport(householdId, report.id).snapshot;
    assert.equal(saved.observationsTruncated, true);
    assert.equal(saved.activities[0].visits, 279);
    assert.equal(saved.activities[0].completed, 279);
    assert.equal(saved.updatedAt, terminal + 1000);
    assert.equal(report.generatedAt, terminal + 1000);
    assert.ok(!saved.activities[0].observations.some(row => row.id === omitted.id || row.id === later.id));
    assert.equal(saved.activities[0].observations.length, 256);
    assert.equal(saved.activities[0].observations.at(-1).id, rounds.at(-1).id);
    resumed.pilot.advanceProgress(origin);
    assert.equal(resumed.pilot.reports(householdId).length, 1);
  } finally { resumed.close(); }
});

test("locked sessions expose only approved child picker fields and deny consent uploads before parsing", async t => {
  const { family, client } = await fixture(t);
  const guest = client();
  const example = Buffer.from("synthetic malformed upload");
  assert.equal((await guest.request("/api/parent/consent", example)).status, 401);
  const { caregiver, profiles: [approved], tablet } = await family("picker@example.test", ["Harbor"]);
  assert.equal((await caregiver.request("/api/children", { icon: "shell", nickname: "Too early", ageConfirmed: true })).status, 400);
  const pending = await caregiver.request("/api/children", { icon: "shell", nickname: "", ageConfirmed: true });
  assert.equal(pending.status, 201);
  const player = await tablet(approved);
  assert.equal((await player.request("/api/parent/consent", example)).status, 403);
  assert.equal((await caregiver.request("/api/parent/consent", example)).status, 415);
  for (const path of ["/api/session", "/api/player/state"]) {
    const { result, status } = await player.request(path);
    assert.equal(status, 200);
    assert.deepEqual(result.children.map(child => child.id), [approved.id]);
    const allowed = ["id", "nickname", "icon", "eligible"];
    if (path === "/api/player/state") allowed.push("drawingPublicKey");
    assert.deepEqual(Object.keys(result.children[0]).sort(), allowed.sort());
  }
  const { result: unlocked } = await caregiver.request("/api/session");
  assert.equal(unlocked.children.find(child => child.id === pending.result.id).coreConsent, "not-submitted");
});

test("pending profiles and consent storage have transactional household quotas, replacement and expiry", async t => {
  let clock = terminal;
  const { family, store } = await fixture(t, { now: () => clock });
  const { caregiver, householdId } = await family("forms@example.test", []);
  const { householdId: otherHousehold } = await family("other-forms@example.test", []);
  const ids = [];
  for (let i = 0; i < 8; i++) {
    const { status, result } = await caregiver.request("/api/children", { icon: "shell", nickname: "", ageConfirmed: true });
    assert.equal(status, 201);
    assert.equal(result.nickname, "");
    ids.push(result.id);
  }
  assert.equal((await caregiver.request("/api/children", { icon: "sun", nickname: "", ageConfirmed: true })).status, 409);
  const other = store.addChild(otherHousehold, "", "sun");
  const full = Buffer.alloc(5 * 1024 * 1024);
  full.write("%PDF-");
  const small = Buffer.from("%PDF-synthetic");
  for (const id of ids.slice(0, 4)) assert.match(store.pilot.submitConsent(id, "core", full), /^[0-9a-f-]{36}$/);
  assert.equal(store.pilot.submitConsent(ids[4], "photo", small), "quota");
  assert.match(store.pilot.submitConsent(other.id, "core", full), /^[0-9a-f-]{36}$/);
  const prior = store.pilot.pendingConsentForm(ids[0], "core");
  const replacement = store.pilot.submitConsent(ids[0], "core", small);
  assert.notEqual(prior.submissionId, replacement);
  assert.equal(store.pilot.approveConsent(ids[0], "core", prior.submissionId), false);
  assert.match(store.pilot.submitConsent(ids[4], "photo", small), /^[0-9a-f-]{36}$/);
  assert.ok(store.pilot.approveConsent(ids[0], "core", replacement));
  assert.ok(store.addChild(householdId, "", "sun"));
  const privacy = await caregiver.request("/api/parent/privacy", { scope: "child", childId: ids[7], action: "review" });
  assert.equal(privacy.status, 201);
  clock += 31 * DAY;
  store.pilot.expire(origin);
  assert.deepEqual(store.children(householdId).map(child => child.id).sort(), [ids[0], ids[7]].sort());
  assert.equal(store.children(otherHousehold).length, 0);
});

test("A long Crab Path round syncs every move once within the normal wire budget", async t => {
  const Crab = require("../crab-pilot");
  const { family, file } = await fixture(t);
  const db = new DatabaseSync(file, { readOnly: true });
  t.after(() => db.close());
  const { profiles: [child], tablet } = await family("long-board@example.test");
  const player = await tablet(child);
  let board = Crab.createSessionAt(0);
  const events = [];
  const move = target => {
    const { x, y } = Crab.point(target);
    const result = Crab.step(board, x, y);
    assert.ok(result.ok);
    events.push({ id: uid(), action: "move", origin: result.origin, target, targetId: String(target),
      targetKind: result.targetKind, adjacent: true, outcome: "moved", mode: "regular", revisit: result.revisit });
    board = result.session;
  };
  const path = Crab.route(board.current, board.opening.goal, board.mask);
  for (let loop = 0; loop < 400; loop++) {
    move(path[1]);
    move(path[0]);
  }
  path.slice(1).forEach(move);
  const attempt = { id: uid(), childId: child.id, activity: "path", runId: uid(), contentId: "path-open",
    contentVersion: 2, startedAt: terminal - 900_000, endedAt: terminal, outcome: "completed",
    evidence: Crab.evidence(board), events };
  const payload = { attempts: [attempt] };
  assert.ok(Buffer.byteLength(JSON.stringify(payload)) < 512 * 1024);
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [attempt.id]);
  assert.deepEqual((await player.request("/api/player/sync", payload)).result.accepted, [attempt.id]);
  const stored = db.prepare("SELECT COUNT(*) AS total FROM pilot_events WHERE attempt_id = ?").get(attempt.id);
  assert.equal(stored.total, 805);
  const duplicate = { ...attempt, id: uid(), events: [...events, events[0]] };
  assert.deepEqual((await player.request("/api/player/sync", { attempts: [duplicate] })).result.rejected, [duplicate.id]);
});

test("Incremental scoring accepts out-of-order Crab rounds and staged Tidy groups through sync", async t => {
  const { family, store } = await fixture(t);
  const { profiles: [child], householdId, tablet } = await family("staged-rounds@example.test", ["May"]);
  const player = await tablet(child);
  let endedAt = terminal - 90_000;
  function board(activity, runId, evidence) {
    endedAt += 300;
    return { activity, id: uid(), runId, childId: child.id, evidence, outcome: "completed", contentId: "board",
      contentVersion: 1, startedAt: endedAt - 200, endedAt, events: [] };
  }
  const pathRun = uid();
  const crab = Array.from({ length: 9 }, (_, i) => board("path", pathRun, { round: 9 - i }));
  const tidy = [];
  const finalBoard = new Map();
  for (const group of [2, 1]) {
    for (const circuit of [1, 2, 3]) {
      const run = uid();
      for (const round of [4, 3, 2, 1]) {
        const row = board("tidy", run, { group, circuit, round });
        tidy.push(row);
        if (round === 4 && circuit === 3) finalBoard.set(group, row.id);
      }
    }
  }
  const delayed = tidy.pop();
  const first = await player.request("/api/player/sync", { attempts: [...crab, ...tidy] });
  assert.equal(first.result.accepted.length, 32);
  assert.deepEqual(first.result.progress.tidy.creditedSlots, [1, 2]);
  const reportsBefore = store.pilot.reports(householdId);
  assert.deepEqual(reportsBefore.map(row => row.activity), ["path"]);
  const crabSnapshot = store.pilot.savedReport(householdId, reportsBefore[0].id).snapshot;
  assert.equal(crabSnapshot.activities[0].observations.at(-1).id, crab[0].id);
  const finished = await player.request("/api/player/sync", { attempts: [delayed] });
  assert.equal(finished.result.progress.tidy.group, 3);
  const groups = store.pilot.reports(householdId).filter(row => row.activity === "tidy");
  assert.equal(groups.length, 2);
  const terminals = groups.map(row => store.pilot.savedReport(householdId, row.id).snapshot.activities[0].observations.at(-1).id);
  assert.deepEqual(terminals.sort(), [...finalBoard.values()].sort());
});

test("An enrolled tablet receives a scoped decision, syncs independent and assisted checks, and replays each fact once", async t => {
  const engine = require("../lesson-engine");
  let time = terminal,
    calls = 0;
  const chooseLesson = async input => {
    calls++;
    assert.equal(
      input.options.some(o => o.id === "compare-marks"),
      true
    );
    assert.equal(JSON.stringify(input).includes("Sunny"), false);
    assert.doesNotMatch(JSON.stringify(input), /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}/);
    return { strategyId: "compare-marks", reason: "repeated_contrast" };
  };
  const { family, file, store } = await fixture(t, { now: () => time, chooseLesson });
  const {
    caregiver,
    profiles: [child, sibling],
    tablet,
    householdId
  } = await family("lesson-player@example.test");
  const first = await tablet(child),
    second = await tablet(child);
  const cells = Paint.layout(0),
    repeated = cells.filter(cell => cell.color === cells[0].color);
  assert.ok(repeated.length >= 2);
  const build = (sequence, at, events) => {
    const record = paint(child.id, at, { complete: false });
    return {
      ...record,
      deviceSequence: sequence,
      versions: engine.VERSIONS,
      events: events.map(([cell, correct, action = "response"], i) => ({
        id: uid(),
        action,
        regionId: cell.id,
        potId: correct ? cell.color : (cell.color % 8) + 1,
        occurredAt: at - 100 + i,
        ...(action === "hint" ? { shown: true } : {})
      }))
    };
  };
  const firstBoard = build(2, time - 500, [
    [repeated[0], false],
    [repeated[0], true],
    [repeated[1], false]
  ]);
  const sync = (player, attempts, extra = {}) => player.request("/api/player/sync", { attempts, ...extra });
  const sent = await sync(first, [firstBoard]);
  assert.deepEqual(sent.result.accepted, [firstBoard.id]);
  assert.equal(sent.result.acknowledgedOpportunities.length, 2);
  const before = sent.result.lesson;
  const target = firstBoard.evidence.labels[repeated[0].color - 1].id;
  const body = {
    childId: child.id,
    attemptId: firstBoard.id,
    activity: "paint",
    stage: firstBoard.evidence.stage,
    format: "match-mark",
    target,
    boundary: "hint-request",
    versions: engine.VERSIONS,
    revision: before.revision,
    available: ["compare-marks"]
  };
  const route = "/api/player/lesson-decision";
  assert.equal((await second.request(route, body)).result.decision, null);
  assert.equal((await first.request(route, { ...body, childId: sibling.id })).status, 403);
  const reply = (await first.request(route, body)).result.decision;
  assert.equal(reply.strategyId, "compare-marks");
  assert.equal((await first.request(route, body)).result.decision.id, reply.id);
  assert.equal(calls, 1);
  const expose = ["offered", "accepted", "delivered"].map((status, i) => ({
    id: uid(),
    decisionId: reply.id,
    status,
    childId: child.id,
    at: time + i
  }));
  time += 500;
  assert.equal((await sync(first, [], { exposures: expose })).result.acceptedExposures.length, 3);
  const old = build(1, time - 60000, [
    [cells[1], true, "hint"],
    [cells[1], true]
  ]);
  const evidence = (await sync(second, [old])).result;
  assert.deepEqual(evidence.accepted, [old.id]);
  const retry = (await sync(first, [firstBoard], { since: old.startedAt })).result;
  assert.deepEqual(retry.lesson.skills, evidence.lesson.skills);
  assert.equal(retry.lesson.revision, evidence.lesson.revision);
  const expected = engine.replay([
    ...engine.deriveOpportunities(firstBoard, { playDate: "2026-11-29" }),
    ...engine.deriveOpportunities(old, { playDate: "2026-11-29" })
  ]);
  assert.deepEqual(evidence.lesson.skills, expected.skills);
  assert.equal(retry.lesson.tail.length, 3);
  time += DAY;
  const next = build(3, time - 1000, [[repeated[0], true]]);
  await sync(first, [next]);
  await caregiver.request("/api/parent/unlock", { pin });
  const report = await caregiver.request("/api/parent/live/" + child.id + "?from=2026-11-29&to=2026-11-30");
  assert.equal(report.status, 200);
  const activity = report.result.activities.find(a => a.activity === "paint");
  assert.equal(activity.teaching[0].status, "delivered");
  assert.equal(activity.teaching[0].later.outcome, "success");
  const [health] = store.pilot.lessonMetrics(terminal - DAY, time);
  assert.equal(health.activity, "paint");
  assert.equal(health.modelDecisions, 1);
  assert.equal(health.delivered, 1);
  assert.equal(health.later.attempted, 1);
  assert.equal(health.later.success, 1);
  assert.equal(
    activity.firstResponses.some(row => row.assisted === 1),
    true
  );
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  assert.equal(store.pilot.setAccess(uid(), child.id, "free", false), false);
  assert.equal(store.pilot.setAccess(householdId, child.id, "free", true), false);
  assert.equal(store.pilot.setAccess(householdId, child.id, "free", false), true);
  assert.equal((await first.request(route, body)).status, 403);
  assert.equal((await first.request("/api/player/state")).result.lesson, null);
  assert.deepEqual((await sync(first, [next])).result.rejected, [next.id]);
  time += 91 * DAY;
  store.pilot.expire(origin);
  assert.equal(db.prepare("SELECT count(*) AS n FROM lesson_facts").get().n, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM lesson_decisions").get().n, 0);
  assert.ok(
    Object.keys(
      JSON.parse(db.prepare("SELECT checkpoint FROM lesson_models WHERE child=?").get(child.id).checkpoint).skills
    ).length
  );
});

test("A response before midnight appears on its play date when the board ends the next day", async t => {
  const midnight = Date.parse("2026-11-30T00:00:00-05:00");
  const { family, store } = await fixture(t, { now: () => midnight + 1000 });
  const {
    householdId,
    profiles: [child],
    tablet
  } = await family("overnight-lesson@example.test");
  const player = await tablet(child);
  const board = paint(child.id, midnight + 500, { complete: false });
  board.versions = require("../lesson-engine").VERSIONS;
  board.deviceSequence = 1;
  board.events.forEach((event, index) => {
    event.occurredAt = midnight - 300 + index * 500;
  });
  const response = await player.request("/api/player/sync", { attempts: [board] });
  assert.deepEqual(response.result.accepted, [board.id]);
  const [sunday] = store.pilot.live(householdId, child.id, "2026-11-29", "2026-11-29").activities;
  assert.equal(sunday.activity, "paint");
  assert.equal(sunday.visits, 0);
  assert.equal(sunday.completed, 0);
  assert.equal(
    sunday.firstResponses.reduce((sum, row) => sum + row.success, 0),
    1
  );
  const [monday] = store.pilot.live(householdId, child.id, "2026-11-30", "2026-11-30").activities;
  assert.equal(monday.visits, 1);
  assert.equal(
    monday.firstResponses.reduce((sum, row) => sum + row.success, 0),
    1
  );
});

test("Sound Hunt teaching follows two households' distinct histories and handles continued play, invalid output and timeout", async t => {
  const versions = require("../lesson-engine").VERSIONS;
  let observed = [],
    mode = "fixed",
    continueModel,
    time = terminal;
  const chooser = async (input, signal) => {
    observed.push(input);
    if (mode === "wait")
      return new Promise(resolve => {
        continueModel = resolve;
        signal.addEventListener("abort", () => resolve(null), { once: true });
      });
    if (mode === "bad") return { strategyId: "model-example", reason: "related_sound_independent" };
    if (mode === "throttled") throw Object.assign(new Error("Synthetic capacity limit"), { name: "ThrottlingException" });
    if (mode === "continue") return { strategyId: "continue", reason: "ordinary_practice" };
    const preferContrast = input.prior.some(p => p.strategyId === "picture-letter-bridge" && p.immediate === "error");
    const selected =
      input.options.find(o => o.id === (preferContrast ? "compare-sounds" : "picture-letter-bridge")) ||
      input.options.find(o => o.id === "compare-sounds");
    return { strategyId: selected.id, reason: selected.reason };
  };
  const { family } = await fixture(t, { chooseLesson: chooser, now: () => time });
  async function tutor(recipient, bridge, extra = false) {
    const {
      profiles: [child],
      tablet
    } = await family(recipient, ["Synthetic"]);
    const player = await tablet(child);
    if (!bridge) {
      time = terminal - 3600000;
      await prepareEarlierBridge(player, child, time);
      time = terminal;
    }
    const attempts = bridge
      ? [
          soundLessonBoard(child, "sound-picture", terminal - 2 * DAY, "sun", "bed", true),
          soundLessonBoard(child, "sound-picture", terminal - DAY, "seal", "cat", true)
        ]
      : [];
    attempts.push(
      soundLessonBoard(child, "sound-letter", terminal - 3000, "mat", "bed", false),
      soundLessonBoard(child, "sound-letter", terminal - 1000, bridge ? "dog" : "milk", "cat", false)
    );
    const synced = await player.request("/api/player/sync", { attempts });
    assert.deepEqual(
      synced.result.accepted,
      attempts.map(a => a.id)
    );
    const body = {
      activity: "sound-letter",
      format: "tap-3",
      target: "S",
      stage: "2",
      versions,
      boundary: "board-end",
      available: ["picture-letter-bridge", "compare-sounds", "model-example"],
      revision: synced.result.lesson.revision,
      childId: child.id,
      attemptId: attempts.at(-1).id
    };
    const post = () => player.request("/api/player/lesson-decision", body);
    if (extra) return { post, child, player, body };
    return (await post()).result.decision;
  }
  assert.equal((await tutor("bridge@household.test", true)).strategyId, "picture-letter-bridge");
  assert.equal((await tutor("contrast@household.test", false)).strategyId, "compare-sounds");
  assert.deepEqual(
    observed[0].options.map(o => o.id),
    ["picture-letter-bridge", "model-example"]
  );
  assert.ok(observed[2].options.some(o => o.id === "compare-sounds"));
  assert.ok(
    observed[2].prior.some(prior => prior.strategyId === "picture-letter-bridge" && prior.immediate === "error")
  );
  mode = "continue";
  assert.equal((await tutor("continue@household.test", true)).source, "model");
  mode = "bad";
  assert.equal((await tutor("invalid@household.test", true)).fallback, "invalid");
  mode = "throttled";
  assert.equal((await tutor("capacity@household.test", true)).fallback, "throttled");
  mode = "wait";
  assert.equal((await tutor("slow@household.test", true)).fallback, "timeout");
  const next = await tutor("switch@household.test", true, true);
  continueModel = undefined;
  const pending = next.post();
  while (!continueModel) await wait(10);
  await next.player.request("/api/logout", {});
  continueModel({ strategyId: "picture-letter-bridge", reason: "related_sound_independent" });
  assert.equal((await pending).status, 403);
});

function soundLessonBoard(child, activity, at, choice, other, success) {
  const versions = require("../lesson-engine").VERSIONS;
  const id = uid(),
    letter = activity === "sound-letter",
    target = letter ? "S" : "sock";
  const options = [
    { id: success ? choice : "soap", target: 0 },
    { id: success ? "mat" : choice, target: -1 },
    { id: other, target: -1 }
  ];
  return {
    id,
    childId: child.id,
    activity,
    runId: runId(child.id, activity, 1),
    contentId: "board",
    outcome: "left",
    contentVersion: 2,
    deviceSequence: 1,
    versions,
    startedAt: at - 500,
    endedAt: at,
    evidence: {
      round: 2,
      runNumber: 1,
      visitId: uid(),
      boardInVisit: 1,
      boardType: "ordinary",
      opportunities: 1,
      accepted: success ? 1 : 0,
      independent: success ? 1 : 0,
      mistakes: success ? 0 : 1,
      targets: [target],
      choices: options
    },
    events: [
      {
        id: uid(),
        action: "answer",
        itemId: choice,
        targetId: target,
        outcome: success ? "correct" : "incorrect",
        response: 1,
        occurredAt: at
      }
    ]
  };
}

async function prepareEarlierBridge(player, child, time) {
  const attempts = [
    soundLessonBoard(child, "sound-picture", time - 2 * DAY, "sun", "bed", true),
    soundLessonBoard(child, "sound-picture", time - DAY, "seal", "cat", true),
    soundLessonBoard(child, "sound-letter", time - 3000, "mat", "bed", false),
    soundLessonBoard(child, "sound-letter", time - 1000, "dog", "cat", false)
  ];
  const sync = (await player.request("/api/player/sync", { attempts })).result;
  assert.deepEqual(
    sync.accepted,
    attempts.map(a => a.id)
  );
  const {
    result: { decision }
  } = await player.request("/api/player/lesson-decision", {
    activity: "sound-letter",
    format: "tap-3",
    target: "S",
    stage: "2",
    versions: attempts[0].versions,
    boundary: "board-end",
    available: ["picture-letter-bridge"],
    revision: sync.lesson.revision,
    childId: child.id,
    attemptId: attempts.at(-1).id
  });
  assert.equal(decision.strategyId, "picture-letter-bridge");
  const exposures = ["offered", "accepted", "delivered"].map(status => ({
    id: uid(),
    decisionId: decision.id,
    status,
    childId: child.id,
    at: time
  }));
  const delivery = await player.request("/api/player/sync", { attempts: [], exposures });
  assert.equal(delivery.result.acceptedExposures.length, 3);
}

if (process.env.SNAPDLY_LIVE_LESSON_TEST === "1") {
  test("Live Bedrock strategy selection for synthetic Paint and two Sound Hunt histories", async t => {
    const versions = require("../lesson-engine").VERSIONS;
    const chooseLesson = require("../services/lesson-bedrock").lessonBedrock(process.env);
    assert.ok(chooseLesson, "Configure the named Snapdly Bedrock project and regional model.");
    let time = terminal,
      preparingHistory = false;
    const select = (input, signal) =>
      preparingHistory
        ? { strategyId: "picture-letter-bridge", reason: "related_sound_independent" }
        : chooseLesson(input, signal);
    select.model = chooseLesson.model;
    const { family } = await fixture(t, { chooseLesson: select, now: () => time });
    for (const scenario of ["paint", "bridge", "contrast"]) {
      await t.test(scenario, async () => {
        const {
          profiles: [child],
          tablet
        } = await family("live-" + scenario + "@snapdly.test", ["Synthetic"]);
        const player = await tablet(child);
        if (scenario === "contrast") {
          time = terminal - 3600000;
          preparingHistory = true;
          try {
            await prepareEarlierBridge(player, child, time);
          } finally {
            preparingHistory = false;
            time = terminal;
          }
        }
        let attempts = [],
          context;
        if (scenario === "paint") {
          const board = paint(child.id, terminal, { complete: false });
          board.versions = versions;
          board.deviceSequence = 1;
          const regions = Paint.layout(0).filter(r => r.color === 3);
          board.events = regions.map(r => ({ action: "response", id: uid(), regionId: r.id, potId: 4 }));
          attempts = [board];
          context = {
            activity: "paint",
            format: "match-mark",
            stage: board.evidence.stage,
            target: board.evidence.labels[2].id,
            boundary: "hint-request",
            available: ["match-mark", "compare-marks"]
          };
        } else {
          if (scenario === "bridge")
            attempts.push(
              soundLessonBoard(child, "sound-picture", terminal - 2 * DAY, "sun", "bed", true),
              soundLessonBoard(child, "sound-picture", terminal - DAY, "seal", "cat", true)
            );
          attempts.push(
            soundLessonBoard(child, "sound-letter", terminal - 3000, "mat", "bed", false),
            soundLessonBoard(
              child,
              "sound-letter",
              terminal - 1000,
              scenario === "bridge" ? "dog" : "milk",
              "cat",
              false
            )
          );
          context = {
            activity: "sound-letter",
            format: "tap-3",
            target: "S",
            stage: "2",
            boundary: "board-end",
            available: [scenario === "bridge" ? "picture-letter-bridge" : "compare-sounds", "model-example"]
          };
        }
        const { result: sync } = await player.request("/api/player/sync", { attempts });
        assert.deepEqual(
          sync.accepted,
          attempts.map(a => a.id)
        );
        const body = {
          ...context,
          versions,
          revision: sync.lesson.revision,
          childId: child.id,
          attemptId: attempts.at(-1).id
        };
        const { result } = await player.request("/api/player/lesson-decision", body);
        const d = result.decision;
        assert.ok(d, "No eligible decision");
        t.diagnostic(
          scenario +
            " " +
            JSON.stringify({
              source: d.source,
              strategy: d.strategyId,
              reason: d.reason,
              fallback: d.fallback,
              latencyMs: d.latencyMs
            })
        );
        assert.equal(d.source, "model");
        assert.ok(context.available.includes(d.strategyId) || d.strategyId === "continue");
      });
    }
  });
}
