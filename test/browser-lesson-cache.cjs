"use strict";

const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium, webkit } = require("playwright");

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
  } finally {
    await browser.close();
  }
}

(async () => {
  const source = await readFile(require.resolve("../pilot"), "utf8");
  const results = await Promise.allSettled([chromium, webkit].map(engine => verify(engine, source)));
  for (const result of results) if (result.status === "rejected") throw result.reason;
  console.log("Chromium and WebKit verified encrypted lesson cache ordering, rebase, downgrade and logout.");
})().catch(error => { console.error(error); process.exitCode = 1; });
