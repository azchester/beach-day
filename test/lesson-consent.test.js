"use strict";

const { inviteHousehold } = require("./sso-fixture.cjs");

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const engine = require("../lesson-engine");
const content = require("../sand-letters-content");
const { openStore } = require("../server/store");
const { makePilotApi } = require("../server/pilot-http");

const origin = "https://snapdly.example.test";
const currentVersion = "snapdly-pilot-2";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "snapdly-lesson-consent-"));
  const file = join(dir, "pilot.sqlite");
  const now = Date.now();
  const store = openStore(file, () => now, { synthetic: true, ledgerPath: join(dir, "removals.sqlite"), emailPlusDelayMs: 1000 });
  const db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const email = "notice@example.test";
  const household = inviteHousehold(store, email, store.issueInvite(email));
  db.prepare("UPDATE pilot_accounts SET verified_at = ? WHERE household_id = ?").run(now, household);
  return { store, db, household, now };
}

test("a signed form or email permission submitted from an old portal retains the uses the caregiver saw", async t => {
  const { store, db, household } = fixture(t);
  const token = store.startSession(household, 0, null, { kind: "web", platform: "browser" });
  const api = makePilotApi({
    store, origin, verifiedParent(session) { assert(session); return session; },
    HttpError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
    jsonBody: req => req.body, json: (res, status) => { res.status = status; }
  });
  const form = Buffer.from("%PDF-1.4 synthetic").toString("base64");
  for (const method of ["signed-form", "email-plus"]) {
    for (const noticeVersion of [undefined, "snapdly-pilot-1", currentVersion, "unknown-notice"]) {
      const { id: child } = store.addChild(household, "", "shell");
      const body = { childId: child, attested: true, method, scope: "core", form };
      if (noticeVersion !== undefined) body.noticeVersion = noticeVersion;
      const res = {};
      const post = () => api({ method: "POST", headers: { origin }, body }, res, "/api/parent/consent", token);
      const read = () => db.prepare("SELECT * FROM pilot_consents WHERE child_id=? AND scope='core'").get(child);
      if (noticeVersion === "unknown-notice") {
        await assert.rejects(post, { status: 409, message: /Refresh setup/ });
        assert.equal(read(), undefined);
        continue;
      }
      await post();
      assert.equal(res.status, 201);
      const grant = read();
      assert.equal(grant.notice, noticeVersion ?? "snapdly-pilot-1");
      assert.equal(grant.authorized_uses.includes("Amazon Bedrock"), noticeVersion === currentVersion);
      if (method === "email-plus") {
        const { message } = db.prepare("SELECT message FROM pilot_deliveries WHERE id=?").get(grant.delivery_id);
        assert(message.includes(grant.authorized_uses));
        assert.equal(message.includes("Amazon Bedrock"), noticeVersion === currentVersion);
        body.noticeVersion = currentVersion;
        await post();
        assert.deepEqual(read(), grant);
      } else {
        assert.equal(store.pilot.approveConsent(child, "core", grant.submission_id).notice, grant.notice);
        const session = { household_id: household, device_id: store.sessionFor(token).device_id, child_id: child };
        store.pilot.selectChild(session.device_id, child);
        assert.equal(store.pilot.access(session).tutor, true);
        assert.equal(store.pilot.access(session).remoteTeaching, noticeVersion === currentVersion);
      }
    }
  }
});

test("historical core approvals keep play and BKT while remote teaching requires the recorded current notice throughout", async t => {
  const { store, db, household, now } = fixture(t);
  const { id: child } = store.addChild(household, "", "shell");
  const submission = store.pilot.submitConsent(child, "core", Buffer.from("%PDF-1.4 synthetic consent"), currentVersion);
  assert(store.pilot.approveConsent(child, "core", submission));
  const login = store.startSession(household, 0, null, { kind: "tablet", platform: "iPad" });
  const token = store.switchSession(store.sessionFor(login), child, 0);
  const session = store.sessionFor(token);
  const current = db.prepare("SELECT notice, authorized_uses FROM pilot_consents WHERE child_id=? AND scope='core'").get(child);
  const update = db.prepare("UPDATE pilot_consents SET notice=?, authorized_uses=? WHERE child_id=? AND scope='core'");

  let calls = 0;
  let changeWhilePending = false;
  const api = makePilotApi({
    store, origin, sessionRequired(session) { assert(session); return session; }, throttle() {},
    HttpError: class extends Error { constructor(status, message) { super(message); this.status = status; } },
    jsonBody: req => req.body,
    json: (res, status, body) => Object.assign(res, { status, body }),
    chooseLesson: async input => {
      calls++;
      if (changeWhilePending) update.run("snapdly-pilot-1", null, child);
      return require("./lesson-fixture.cjs").answer(input,"fade-copy");
    }
  });
  const visit = randomUUID();
  function trace(sequence) {
    const id = randomUUID();
    const endedAt = now - (3 - sequence) * 1000;
    return {
      id, childId: child, runId: id, activity: "sand-letters", contentId: "R", contentVersion: 1,
      versions: engine.VERSIONS, deviceSequence: sequence, startedAt: endedAt - 100, endedAt, outcome: "completed",
      evidence: { letter: "R", stage: "trace", role: "regular", visitId: visit, ...content.versions },
      events: [{ id: randomUUID(), action: "submit", revision: 1, occurredAt: endedAt, outcome: "match",
        confidence: "high", feature: null, inputMode: "finger" }]
    };
  }
  const boards = [trace(1), trace(2)];
  update.run("snapdly-pilot-1", null, child);
  assert(store.pilot.pickerChildren(household).some(profile => profile.id === child));
  const sync = store.pilot.sync(session, boards, [], origin);
  assert.deepEqual(sync.accepted, boards.map(board => board.id));
  assert.equal(sync.acknowledgedOpportunities.length, 2);
  assert.equal(sync.lesson.revision, 2);
  assert.equal(Object.values(sync.lesson.skills)[0].count, 2);
  const body = {
    childId: child, activity: "sand-letters", stage: "trace", format: "submit-letter", target: "R",
    boundary: "letter-boundary", available: ["fade-copy"], attemptId: boards[1].id, ...require("./lesson-fixture.cjs").binding(boards[1]),
    revision: sync.lesson.revision, versions: engine.VERSIONS
  };
  const request = async () => {
    const res = {};
    await api({ method: "POST", headers: { origin }, body }, res, "/api/player/lesson-decision", token);
    return res;
  };
  assert.match(current.authorized_uses, /Amazon Bedrock/);
  for (const [notice, uses] of [
    ["snapdly-pilot-1", current.authorized_uses], ["", current.authorized_uses],
    [current.notice, null], [current.notice, "Use game actions locally."]
  ]) {
    update.run(notice, uses, child);
    assert.deepEqual(store.pilot.access(session), { plan: "pilot", tutor: true, remoteTeaching: false });
    assert.equal(store.pilot.beginLesson(session, body), false);
    await assert.rejects(request, { status: 403 });
  }
  assert.equal(calls, 0);
  assert.equal(db.prepare("SELECT count(*) AS n FROM lesson_decisions").get().n, 0);

  update.run(current.notice, current.authorized_uses, child);
  assert.equal(store.pilot.access(session).remoteTeaching, true);
  changeWhilePending = true;
  await assert.rejects(request, { status: 403 });
  assert.equal(calls, 1);
  assert.equal(db.prepare("SELECT result FROM lesson_decisions").get().result, null);
  assert.equal(store.pilot.access(session).tutor, true);
  assert.equal(store.pilot.access(session).remoteTeaching, false);
});
