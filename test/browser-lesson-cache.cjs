"use strict";

const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium, webkit } = require("playwright");

async function verifyNativeRestart(context) {
  // Serve the tablet's packaged entry points and change only the network replies.
  const root = require("node:path").resolve(__dirname, "..");
  const { join } = require("node:path");
  const state = { deviceId: "test-device", childId: "sunny", children: [{id: "sunny", eligible: true}],
    access: {plan: "pilot", tutor: true, remoteTeaching: true}, difficulty: {}, progress: {},
    offlinePlayUntil: Date.now() + 60000 };
  let offline = false, rejected = false;
  await context.addInitScript(() => {
    window.SnapdlyNative = true;
    localStorage.setItem("snapdly-tablet-authorized", "1");
  });
  await context.route("https://tablet.test/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith("/api/")) {
      if (offline) return route.abort("internetdisconnected");
      if (rejected) return route.fulfill({status: 401, json: {error: "Sign in"}});
      return route.fulfill({json: state});
    }
    if (path === "/games.html") {
      const body = (await readFile(join(root, "index.html"), "utf8")).replace('src="app.js"', 'src="native-play.js"');
      return route.fulfill({body, contentType: "text/html"});
    }
    if (path === "/") return route.fulfill({path: join(root, "family.html"), contentType: "text/html"});
    if (path === "/native-play.js") return route.fulfill({path: join(root, "mobile/native-play.js")});
    if (/^\/[a-z0-9-]+\.(js|css)$/.test(path)) return route.fulfill({path: join(root, path.slice(1))});
    return route.fulfill({status: 404, body: ""});
  });
  const online = await context.newPage();
  await online.goto("https://tablet.test/games.html");
  await online.locator('[data-game="paint"]').waitFor({state: "visible"});
  await online.getByRole("button", {name: "Play Beach Day", exact: true}).click();
  assert.equal(await online.evaluate(async () => (await BeachPilot.offlinePlayer())?.childId), "sunny");
  await online.close();
  offline = true;
  const cold = await context.newPage();
  await cold.goto("https://tablet.test/");
  await cold.waitForURL("**/games.html");
  await cold.locator('[data-game="paint"]').click();
  await cold.getByRole("button", {name: "Sun", exact: true}).waitFor();
  assert.equal(await cold.evaluate(() => BeachPilot.access.remoteTeaching), false);
  offline = false;
  rejected = true;
  await cold.reload();
  await cold.waitForURL("**/?tablet=1");
  assert.equal(await cold.evaluate(() => BeachPilot.offlinePlayer()), null, "an explicit rejection clears offline play");
  await cold.close();
}

async function verify(engine, source) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext();
    await context.route("https://lesson-cache.test/**", route => route.fulfill(route.request().url().endsWith("/pilot.js") ?
      { contentType: "text/javascript", body: source } : { contentType: "text/html", body: '<script src="/pilot.js"></script>' }));
    const [a, b] = await Promise.all([context.newPage(), context.newPage()]);
    for (const page of [a, b]) {
      await page.goto("https://lesson-cache.test/");
      await page.evaluate(async () => {
        const api = window.BeachPilot;
        api.profile = { childId: "child-a" };
        api.device = "device-a";
        api.access = { plan: "pilot", tutor: true };
        api.eligibleChildren = new Set([api.profile.childId]);
        await api.openStorage();
        window.lessonKeys = () => new Promise(resolve => {
          const query = api.db.transaction("records").objectStore("records").getAllKeys();
          query.onsuccess = () => resolve(query.result.filter(key => key.startsWith("lesson-")));
        });
      });
    }
    const entitledUntil = Date.now() + 3600000;
    const base = { revision: 4, childId: "child-a", entitledUntil };
    const save = (page, snapshot) => page.evaluate(value => BeachPilot.saveLessonCache(value), snapshot);
    const read = page => page.evaluate(() => BeachPilot.readLessonCache());
    async function pauseSave(page, snapshot) {
      await page.evaluate(async value => {
        const subtle = crypto.subtle;
        const encrypt = subtle.encrypt.bind(subtle);
        let notify;
        const started = new Promise(resolve => { notify = resolve; });
        const resume = new Promise(resolve => { window.resumeEncryption = resolve; });
        Object.defineProperty(subtle, "encrypt", { configurable: true, value: async (...args) => {
          notify();
          await resume;
          return encrypt(...args);
        } });
        window.pendingSave = BeachPilot.saveLessonCache(value);
        await started;
      }, snapshot);
    }
    const resumeSave = page => page.evaluate(async () => {
      window.resumeEncryption();
      await window.pendingSave;
      delete crypto.subtle.encrypt;
    });

    await save(a, { ...base, revision: 1 });
    await a.evaluate(async () => {
      const descriptor = Object.getOwnPropertyDescriptor(IDBCursorWithValue.prototype, "value");
      Object.defineProperty(IDBCursorWithValue.prototype, "value", { ...descriptor, get() {
        if (this.key === "lesson-key:device-a:child-a") throw new DOMException("Cannot inject key into script value", "UnknownError");
        return descriptor.get.call(this);
      } });
      try { await BeachPilot.pruneExpiredLessons(); }
      finally { Object.defineProperty(IDBCursorWithValue.prototype, "value", descriptor); }
    });
    assert.deepEqual(await a.evaluate(() => window.lessonKeys()), [], "an unreadable scoped key drops only its tutor cache");

    const brief = { ...base, revision: 1, entitledUntil: Date.now() + 1200 };
    await save(a, brief);
    assert.deepEqual(await read(b), brief);
    const limit = Date.now() + 6000;
    while (Date.now() < limit && (await b.evaluate(() => window.lessonKeys())).length) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.deepEqual(await b.evaluate(() => window.lessonKeys()), []);
    assert.equal(await read(b), null, "untouched expired ciphertext and key are both cleared");

    const renewable = { ...brief, entitledUntil: Date.now() + 1200 };
    await save(a, renewable);
    await save(a, { ...renewable, entitledUntil });
    await b.waitForFunction(end => Date.now() > end, renewable.entitledUntil);
    assert.equal((await read(b)).entitledUntil, entitledUntil, "renewal survives the previous timer");

    await save(a, base);
    const rebased = { ...base, rebasedFrom: 1500, checkpoint: { count: 2 }, tail: [{ id: "recent-fact" }] };
    await save(a, rebased);
    assert.deepEqual(await read(b), rebased, "a new rebase suffix must survive at the same revision");

    await pauseSave(a, { ...base, revision: 5 });
    const latest = { ...base, revision: 6 };
    await save(b, latest);
    await resumeSave(a);
    await save(a, { ...base, revision: 5 });
    assert.deepEqual(await read(a), latest, "older writes must never overwrite newer revisions across tabs");

    // Previously stored encrypted snapshots have no revision metadata on their scoped key.
    await b.evaluate(() => new Promise(resolve => {
      const tx = BeachPilot.db.transaction("records", "readwrite");
      const store = tx.objectStore("records");
      const req = store.get("lesson-key:device-a:child-a");
      req.onsuccess = () => {
        const { id, deviceId, childId, key } = req.result;
        store.put({ id, deviceId, childId, key });
      };
      tx.oncomplete = resolve;
    }));
    await save(b, base);
    assert.deepEqual(await read(b), latest);

    await pauseSave(a, { ...base, revision: 7 });
    await b.evaluate(async () => {
      BeachPilot.access = { plan: "free", tutor: false };
      await BeachPilot.saveLessonCache(null);
    });
    await resumeSave(a);
    assert.deepEqual(await b.evaluate(() => window.lessonKeys()), [], "downgrade must remove even a pending key");
    assert.equal(await read(a), null);

    await pauseSave(a, { ...base, revision: 8 });
    await a.evaluate(() => BeachPilot.clearStorage());
    await resumeSave(a);
    assert.deepEqual(await a.evaluate(() => window.lessonKeys()), [], "logout cannot resurrect a key or ciphertext");

    await save(b, base);
    assert.deepEqual(await b.evaluate(() => window.lessonKeys()), [], "free clients cannot start a new cache write");
    await verifyNativeRestart(await browser.newContext());
  } finally {
    await browser.close();
  }
}

(async () => {
  const source = await readFile(require.resolve("../pilot"), "utf8");
  const results = await Promise.allSettled([chromium, webkit].map(engine => verify(engine, source)));
  for (const result of results) if (result.status === "rejected") throw result.reason;
  console.log("Chromium and WebKit verified cache ordering, expiry, renewal, offline cold launch, downgrade and sign-out.");
})().catch(error => { console.error(error); process.exitCode = 1; });
