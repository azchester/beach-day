(function (root) {
  "use strict";

  const MAX_BATCH = 12;
  const retryDelay = 8000;
  const idleLimit = 30000;

  function openQueue() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("snapdly-play-queue", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function queueRequest(db, mode, action) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("records", mode);
      const request = action(transaction.objectStore("records"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async function storageKey(db) {
    const existing = await queueRequest(db, "readonly", store => store.get("storage-key"));
    if (existing) return existing.key;
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    try {
      await queueRequest(db, "readwrite", store => store.add({ id: "storage-key", key }));
      return key;
    } catch {
      const winningKey = await queueRequest(db, "readonly", store => store.get("storage-key"));
      if (!winningKey) throw new Error("Local queue key could not be created");
      return winningKey.key;
    }
  }

  const api = {
    device: null,
    profile: null,
    db: null,
    pending: new Map(),
    active: new Map(),
    serverProgress: {},
    operation: null,
    blocked: false,
    writeChains: new Map(),
    status(message) {
      document.dispatchEvent(new CustomEvent("pilot-status", { detail: message }));
    },
    async init(profile) {
      if (!profile?.pilot) return;
      api.profile = profile;
      await api.openStorage();
      await api.flush();
      window.addEventListener("online", () => { void api.flush(); });
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) void api.flush();
      });
      window.setInterval(() => {
        if (!document.hidden) void api.flush();
      }, retryDelay);
    },
    async openStorage() {
      if (!api.db) api.db = await openQueue();
      if (!api.key) api.key = await storageKey(api.db);
    },
    async clearStorage() {
      await api.openStorage();
      await Promise.allSettled(api.writeChains.values());
      await queueRequest(api.db, "readwrite", store => store.clear());
      api.key = null;
      api.device = null;
      api.pending.clear();
      api.active.clear();
    },
    async requestState() {
      return fetch("/api/player/state", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    },
    async invalidate() {
      api.blocked = true;
      await api.clearStorage();
      location.replace("/?tablet=1");
    },
    async loadDevice(state) {
      const eligible = new Set(state.children.filter(child => child.eligible).map(child => child.id));
      if (api.device === state.deviceId) {
        for (const record of api.pending.values()) {
          if (!eligible.has(record.childId)) await api.discard(record);
        }
        for (const record of api.active.values()) {
          if (!eligible.has(record.childId)) await api.discard(record);
        }
        const eligibility = [...eligible].sort().join(",");
        if (eligibility !== api.eligibility) await api.purgeDrawings(eligible);
        api.eligibility = eligibility;
        return;
      }
      api.device = state.deviceId;
      const records = await queueRequest(api.db, "readonly", store => store.getAll());
      for (const encrypted of records) {
        if (encrypted.id === "storage-key") continue;
        const record = await api.readRecord(encrypted);
        if (record.id === "__sequence__") {
          api.sequence = record.deviceId === api.device ? record.sequence : 0;
          continue;
        }
        if (record.deviceId !== api.device || !eligible.has(record.childId)) {
          await queueRequest(api.db, "readwrite", store => store.delete(record.id));
          continue;
        }
        if (record.outcome === "open") {
          record.outcome = "interrupted";
          record.endedAt = Math.max(record.startedAt, record.lastAt);
          record.evidence.activeMs = Math.min(Math.floor(record.evidence.activeMs), record.endedAt - record.startedAt);
          await api.writeRecord(record);
        }
        if (record.outcome === "drawing") continue;
        api.pending.set(record.id, record);
      }
    },
    async probe() {
      if (!api.profile) return true;
      if (api.blocked || !api.key) return false;
      try {
        const response = await api.requestState();
        if (response.status === 401 || response.status === 403) {
          await api.invalidate();
          return false;
        }
        if (!response.ok) throw new Error("Session check failed");
        const state = await response.json();
        if (!state.deviceId) throw new Error("Device enrollment missing");
        await api.loadDevice(state);
        if (state.childId !== api.profile.childId || !state.children.some(
          child => child.id === api.profile.childId && child.eligible
        )) {
          api.blocked = true;
          location.replace("/?tablet=1");
          return false;
        }
        api.serverProgress = state.progress || {};
        return true;
      } catch {
        api.status("Reconnect to open a game.");
        return false;
      }
    },
    async persist(record) {
      if (!api.db || api.blocked) return false;
      try {
        const snapshot = structuredClone(record);
        await api.writeRecord(snapshot);
        if (!api.blocked && snapshot.outcome !== "open" && snapshot.outcome !== "drawing") api.pending.set(snapshot.id, snapshot);
        return true;
      } catch {
        api.status("This tablet could not save the play record. Try again.");
        return false;
      }
    },
    async writeRecord(record) {
      const previous = api.writeChains.get(record.id);
      const write = (async () => {
        await previous?.catch(() => {});
        const nonce = crypto.getRandomValues(new Uint8Array(12));
        const bytes = new TextEncoder().encode(JSON.stringify(record));
        const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, api.key, bytes);
        await queueRequest(api.db, "readwrite", store => store.put({ id: record.id, nonce, sealed }));
      })();
      api.writeChains.set(record.id, write);
      try { await write; }
      finally {
        if (api.writeChains.get(record.id) === write) api.writeChains.delete(record.id);
      }
    },
    async readRecord(stored) {
      if (!stored.sealed) return stored;
      const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: stored.nonce }, api.key, stored.sealed);
      return JSON.parse(new TextDecoder().decode(bytes));
    },
    async drawings() {
      if (!api.db) return [];
      const records = await queueRequest(api.db, "readonly", store => store.getAll());
      return (await Promise.all(records.filter(record => record.id.startsWith("drawing:")).map(api.readRecord)));
    },
    async purgeDrawings(eligible) {
      for (const drawing of await api.drawings()) {
        if (!eligible.has(drawing.childId) || drawing.deviceId !== api.device) await api.discard(drawing);
      }
    },
    async saveDrawing(attempt, png) {
      return api.persist({
        id: "drawing:" + attempt.id, outcome: "drawing", childId: attempt.childId, deviceId: attempt.deviceId,
        createdAt: attempt.endedAt, png
      });
    },
    async discard(record) {
      if (!api.db) return;
      await api.writeChains.get(record.id)?.catch(() => {});
      await queueRequest(api.db, "readwrite", store => store.delete(record.id));
      api.pending.delete(record.id);
      api.active.delete(record.id);
    },
    progress(activity) {
      const server = api.serverProgress[activity] || {};
      const pending = [...api.pending.values()].filter(record =>
        record.childId === api.profile?.childId && record.activity === activity
      );
      if (activity === "paint") {
        const counts = { one: 0, two: 0, random: 0, ...server.counts };
        for (const record of pending) {
          if (record.outcome === "completed") counts[record.evidence.stage]++;
        }
        return { ...server, counts, stage: PaintProgress.stageFor(counts) };
      }
      if (activity === "puzzle") {
        const counts = { 9: 0, 16: 0, ...server.counts };
        let pieces = server.pieces || 9;
        for (const { outcome, evidence } of pending) {
          if (outcome !== "completed" || evidence.hints || evidence.pieces === 25) continue;
          const played = evidence.pieces;
          counts[played]++;
          if (counts[played] >= 3 || evidence.activeMs <= (played === 9 ? 300000 : 600000)) {
            pieces = Math.max(pieces, played === 9 ? 16 : 25);
          }
        }
        return { ...server, counts, pieces };
      }
      return server;
    },
    begin(activity, { runId, contentId, contentVersion = 1, evidence = {}, durable = true }) {
      if (!api.device || !api.profile || api.blocked) return null;
      const id = crypto.randomUUID();
      const startedAt = Date.now();
      const record = {
        id, childId: api.profile.childId, deviceId: api.device, activity, runId: runId || id,
        contentId, contentVersion, startedAt, lastAt: startedAt, outcome: "open", events: [], evidence
      };
      record.evidence.activeMs = 0;
      api.resume(record);
      if (durable) void api.persist(record);
      api.active.set(record.id, record);
      return record;
    },
    clocks: new WeakMap(),
    resume(record) {
      if (record?.outcome === "open" && !api.clocks.has(record) && !document.hidden) {
        api.clocks.set(record, performance.now());
      }
    },
    pause(record, checkpoint = true) {
      if (!record || !api.clocks.has(record)) return;
      const elapsed = performance.now() - api.clocks.get(record);
      const foreground = record.activity === "puzzle" || record.activity === "crayon";
      record.evidence.activeMs += foreground ? elapsed : Math.min(elapsed, idleLimit);
      api.clocks.delete(record);
      record.lastAt = Date.now();
      if (checkpoint) void api.persist(record);
    },
    touch(record, checkpoint = false) {
      api.pause(record, checkpoint);
      api.resume(record);
    },
    event(record, event, terminal = false) {
      if (!record || record.outcome !== "open") return;
      api.touch(record);
      record.events.push({ ...event, id: crypto.randomUUID() });
      if (!terminal) void api.persist(record);
    },
    async finish(record, outcome, evidence = {}, completionKey) {
      if (!record) return false;
      if (record.outcome === "open") {
        api.pause(record, false);
        record.outcome = outcome;
        record.endedAt = Math.max(Date.now(), record.startedAt);
        record.evidence = { ...record.evidence, ...evidence };
        record.evidence.activeMs = Math.min(Math.floor(record.evidence.activeMs), record.endedAt - record.startedAt);
        if (completionKey) record.completionKey = completionKey;
      }
      const saved = await api.persist(record);
      if (saved) {
        api.active.delete(record.id);
        void api.flush();
      }
      return saved;
    },
    async preference(activity, field, value) {
      if (!api.device || !api.profile) return false;
      const record = {
        id: crypto.randomUUID(), deviceId: api.device, childId: api.profile.childId,
        activity, field, value, changedAt: Date.now(), sequence: ++api.sequence, outcome: "preference"
      };
      await api.writeRecord({
        id: "__sequence__", deviceId: api.device, sequence: api.sequence
      });
      const saved = await api.persist(record);
      if (saved) void api.flush();
      return saved;
    },
    sequence: 0,
    async drain() {
      if (!api.profile || !api.db || !await api.probe()) return;
      while (api.pending.size && !api.blocked) {
        const records = [...api.pending.values()].slice(0, MAX_BATCH);
        const attempts = records.filter(record => record.outcome !== "preference").map(
          ({ deviceId, lastAt, ...attempt }) => attempt
        );
        const preferences = records.filter(record => record.outcome === "preference").map(
          ({ deviceId, outcome, ...preference }) => preference
        );
        const response = await fetch("/api/player/sync", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attempts, preferences }), signal: AbortSignal.timeout(5000)
        });
        if (response.status === 401 || response.status === 403) {
          await api.invalidate();
          return;
        }
        if (!response.ok) throw new Error("Sync failed");
        const result = await response.json();
        const sent = new Set(records.map(record => record.id));
        const settled = [
          ...result.accepted, ...(result.rejected || []),
          ...(result.acceptedPreferences || []), ...(result.rejectedPreferences || [])
        ].map(entry => typeof entry === "string" ? entry : entry.id).filter(id => sent.has(id));
        for (const id of settled) {
          await queueRequest(api.db, "readwrite", store => store.delete(id));
          api.pending.delete(id);
        }
        api.serverProgress = result.progress || api.serverProgress;
        if (!settled.length) return;
      }
      api.status("");
    },
    flush() {
      if (!api.operation) {
        api.operation = api.drain().catch(() => {
          api.status("Play is saved on this tablet. It will sync when you reconnect.");
        }).finally(() => { api.operation = null; });
      }
      return api.operation;
    }
  };

  root.BeachPilot = api;
})(window);
