(function (root) {
  "use strict";

  const MAX_BATCH = 12;
  const retryDelay = 8000;
  const idleLimit = 30000;
  const queueLifetime = 90 * 86400000;

  function laterPreference(next, previous) {
    if (!next) return false;
    if (!previous) return true;
    if (next.changedAt !== previous.changedAt) return next.changedAt > previous.changedAt;
    if (next.deviceId !== previous.deviceId) return next.deviceId > previous.deviceId;
    return next.sequence > previous.sequence;
  }

  function openQueue() {
    return new Promise((resolve, reject) => {
      // Version 2 prevents older tabs from continuing to write queue-key-encrypted drawings.
      const request = indexedDB.open("snapdly-play-queue", 2);
      let blocked = false;
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains("records")) {
          request.result.createObjectStore("records", { keyPath: "id" });
        }
      };
      request.onblocked = () => {
        blocked = true;
        reject(new Error("Close other snapdly tabs to upgrade protected tablet storage."));
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) { db.close(); return; }
        db.onversionchange = () => db.close();
        resolve(db);
      };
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

  async function storageKey(db, create = true) {
    const readKey = () => queueRequest(db, "readonly", store => store.get("storage-key"));
    const existing = await readKey();
    if (existing || !create) return existing?.key;
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    try {
      await queueRequest(db, "readwrite", store => store.add({ id: "storage-key", key }));
      return key;
    } catch (error) {
      const winningKey = await readKey();
      if (!winningKey) throw error;
      return winningKey.key;
    }
  }

  const drawingCurve = { name: "ECDH", namedCurve: "P-256" };
  const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const unbase64 = text => Uint8Array.from(atob(text), byte => byte.charCodeAt(0));
  function drawingContext({ deviceId, childId, id, createdAt }) {
    return new TextEncoder().encode(JSON.stringify(["snapdly-drawing-v1", deviceId, childId, id.slice(8), createdAt]));
  }

  async function sealDrawing(record, publicKey) {
    const { id, deviceId, childId, createdAt, png } = record;
    const recipient = await crypto.subtle.importKey("raw", unbase64(publicKey), drawingCurve, false, []);
    const pair = await crypto.subtle.generateKey(drawingCurve, false, ["deriveBits"]);
    const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: recipient }, pair.privateKey, 256));
    let material;
    try { material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]); }
    finally { secret.fill(0); }
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const info = drawingContext(record);
    const key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: nonce, info }, material,
      { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: info }, key,
      new TextEncoder().encode(png));
    const ephemeral = base64(await crypto.subtle.exportKey("raw", pair.publicKey));
    return { id, deviceId, childId, createdAt, ephemeral, nonce: base64(nonce), ciphertext };
  }

  function storeDrawing(db, envelope, migrating = false) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("records", "readwrite");
      const store = tx.objectStore("records");
      const lookup = store.get(envelope.id);
      lookup.onsuccess = () => {
        if (!lookup.result) store.add(envelope);
        else if (migrating && !lookup.result.ciphertext) store.put(envelope);
        // A retried save leaves an existing completed drawing untouched.
      };
      tx.oncomplete = resolve;
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }

  const api = {
    device: null,
    profile: null,
    db: null,
    pending: new Map(),
    active: new Map(),
    writingPreferences: new Map(),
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
      if (api.key || api.nativeCipher) return;
      if (root.Capacitor?.getPlatform() === "ios") {
        const cipher = root.Capacitor.Plugins.SnapdlyQueueCipher;
        await cipher.prepare();
        api.key = await storageKey(api.db, false);
        api.nativeCipher = cipher;
      } else {
        api.key = await storageKey(api.db);
      }
    },
    async clearStorage() {
      if (!api.db) api.db = await openQueue();
      await Promise.allSettled(api.writeChains.values());
      await queueRequest(api.db, "readwrite", store => store.clear());
      const nativeCipher = api.nativeCipher || (root.Capacitor?.getPlatform() === "ios" && root.Capacitor.Plugins.SnapdlyQueueCipher);
      if (nativeCipher) await nativeCipher.clear();
      api.nativeCipher = null;
      api.key = null;
      api.device = null;
      api.loadedDevice = null;
      api.profile = null;
      api.serverProgress = {};
      api.eligibility = null;
      api.drawingRecipients = null;
      api.sequence = 0;
      api.pending.clear();
      api.active.clear();
      api.writingPreferences.clear();
    },
    async requestState(receiptIds = []) {
      const query = receiptIds.map(id => "receipt=" + encodeURIComponent(id)).join("&");
      return fetch("/api/player/state" + (query ? "?" + query : ""), { cache: "no-store", signal: AbortSignal.timeout(5000) });
    },
    async invalidate() {
      api.blocked = true;
      try {
        await api.clearStorage();
      } finally {
        location.replace("/?tablet=1");
      }
    },
    async loadDevice(state) {
      const eligible = new Set(state.children.filter(child => child.eligible).map(child => child.id));
      const recipients = new Map(state.children.filter(child => child.eligible).map(child => [child.id, child.drawingPublicKey]));
      api.drawingRecipients = recipients;
      if (api.loadedDevice === state.deviceId) {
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
      api.loadedDevice = null;
      api.device = state.deviceId;
      api.eligibility = [...eligible].sort().join(",");
      api.pending.clear();
      api.active.clear();
      api.writingPreferences.clear();
      const records = await queueRequest(api.db, "readonly", store => store.getAll());
      for (const encrypted of records) {
        if (encrypted.id === "storage-key") continue;
        if (encrypted.id.startsWith("drawing:") && encrypted.ciphertext) {
          if (encrypted.deviceId !== api.device || !eligible.has(encrypted.childId)) {
            await queueRequest(api.db, "readwrite", store => store.delete(encrypted.id));
          }
          continue;
        }
        const record = await api.readRecord(encrypted);
        if (api.blocked) return;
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
        if (record.outcome === "drawing") {
          // Replace legacy queue-key encryption atomically before handing off play.
          const migrate = (async () => {
            const envelope = await sealDrawing(record, recipients.get(record.childId));
            if (api.blocked || api.device !== record.deviceId || !api.drawingRecipients?.has(record.childId)) {
              throw new Error("The tablet session changed during drawing migration.");
            }
            await storeDrawing(api.db, envelope, true);
          })();
          api.writeChains.set(record.id, migrate);
          try { await migrate; }
          finally { if (api.writeChains.get(record.id) === migrate) api.writeChains.delete(record.id); }
          continue;
        }
        api.pending.set(record.id, record);
      }
      api.loadedDevice = state.deviceId;
    },
    async probe() {
      if (api.blocked) return false;
      if (!api.profile) return true;
      if (!api.key && !api.nativeCipher) return false;
      try {
        const response = await api.requestState();
        if (api.blocked) return false;
        if (response.status === 401 || response.status === 403) {
          await api.invalidate();
          return false;
        }
        if (!response.ok) throw new Error("Session check failed");
        const state = await response.json();
        if (!state.deviceId) throw new Error("Device enrollment missing");
        if (api.blocked) return false;
        await api.loadDevice(state);
        if (api.blocked) return false;
        if (state.childId !== api.profile.childId || !state.children.some(
          child => child.id === api.profile.childId && child.eligible
        )) {
          api.blocked = true;
          location.replace("/?tablet=1");
          return false;
        }
        // Most retries are in the recent receipt window. Query older queued IDs in bounded
        // pages when this installation has accumulated more accepted play since a lost reply.
        const recent = new Set([...(state.progress?.paint?.acceptedAttemptIds || []), ...(state.progress?.puzzle?.acceptedAttemptIds || [])]);
        const pending = [...api.pending.values()].filter(record => record.childId === state.childId &&
          ["paint", "puzzle"].includes(record.activity) && record.outcome === "completed" && !recent.has(record.id));
        api.applyServerProgress(state.progress);
        for (let i = 0; i < pending.length; i += 100) {
          const receipts = await api.requestState(pending.slice(i, i + 100).map(record => record.id));
          if (api.blocked) return false;
          if (receipts.status === 401 || receipts.status === 403) {
            await api.invalidate();
            return false;
          }
          if (!receipts.ok) throw new Error("Receipt check failed");
          const latest = await receipts.json();
          if (api.blocked) return false;
          if (latest.deviceId !== state.deviceId || latest.childId !== state.childId) {
            api.blocked = true;
            location.replace("/?tablet=1");
            return false;
          }
          api.applyServerProgress(latest.progress);
        }
        state.progress = api.serverProgress;
        document.dispatchEvent(new CustomEvent("pilot-player-state", { detail: state }));
        return true;
      } catch {
        api.status("Reconnect to open a game.");
        return false;
      }
    },
    async persist(record) {
      if (!api.db || api.blocked || record.deviceId !== api.device) return false;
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
        if (record.id.startsWith("drawing:") || record.outcome === "drawing") {
          if (!record.id.startsWith("drawing:") || record.outcome !== "drawing") throw new Error("Invalid drawing record.");
          const publicKey = api.drawingRecipients?.get(record.childId);
          if (!publicKey || record.deviceId !== api.device) throw new Error("Drawing setup is unavailable.");
          const envelope = await sealDrawing(record, publicKey);
          if (api.blocked || api.device !== record.deviceId || !api.drawingRecipients?.has(record.childId)) {
            throw new Error("Drawing access has ended.");
          }
          await storeDrawing(api.db, envelope);
          return;
        }
        if (api.nativeCipher) {
          const { sealed } = await api.nativeCipher.seal({ text: JSON.stringify(record) });
          await queueRequest(api.db, "readwrite", store => store.put({ id: record.id, nativeSealed: sealed }));
          return;
        }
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
      if (stored.ciphertext) throw new Error("Caregiver access is required for drawings.");
      if (stored.nativeSealed) {
        const { text } = await api.nativeCipher.open({ sealed: stored.nativeSealed });
        return JSON.parse(text);
      }
      if (!stored.sealed) return stored;
      const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: stored.nonce }, api.key, stored.sealed);
      return JSON.parse(new TextDecoder().decode(bytes));
    },
    async drawingEnvelopes() {
      if (!api.db) return [];
      const records = await queueRequest(api.db, "readonly", store => store.getAll());
      return records.filter(record => record.id.startsWith("drawing:") && record.ciphertext);
    },
    async purgeDrawings(eligible) {
      for (const drawing of await api.drawingEnvelopes()) {
        if (!eligible.has(drawing.childId) || drawing.deviceId !== api.device) {
          await queueRequest(api.db, "readwrite", store => store.delete(drawing.id));
        }
      }
    },
    async saveDrawing(attempt, png) {
      return api.persist({
        id: "drawing:" + attempt.id, outcome: "drawing", childId: attempt.childId, deviceId: attempt.deviceId,
        createdAt: attempt.endedAt, png
      });
    },
    async discard(record) {
      if (!api.db || record.id.startsWith("drawing:")) return;
      await api.writeChains.get(record.id)?.catch(() => {});
      await queueRequest(api.db, "readwrite", store => store.delete(record.id));
      api.pending.delete(record.id);
      api.active.delete(record.id);
    },
    applyServerProgress(progress) {
      if (!progress) return;
      const current = api.serverProgress;
      const next = { ...progress };
      for (const activity of ["paint", "puzzle", "tidy"]) {
        if (next[activity]?.evidenceRevision < current[activity]?.evidenceRevision) next[activity] = current[activity];
      }
      for (const activity of ["paint", "puzzle"]) {
        if (!next[activity] || !current[activity]?.acceptedAttemptIds) continue;
        const pendingReceipts = current[activity].acceptedAttemptIds.filter(id => api.pending.has(id));
        next[activity] = { ...next[activity], acceptedAttemptIds: [...new Set([...pendingReceipts, ...(next[activity].acceptedAttemptIds || [])])] };
      }
      for (const activity of Object.keys(next)) {
        if (laterPreference(current[activity]?.roundPreference, next[activity]?.roundPreference)) {
          const { roundPreference, selectedRound } = current[activity];
          next[activity] = { ...next[activity], roundPreference, selectedRound };
        }
      }
      if (next.path && laterPreference(current.path?.readinessPreference, next.path.readinessPreference)) {
        const { readiness, readinessPreference } = current.path;
        next.path = { ...next.path, readiness, readinessPreference };
      }
      api.serverProgress = next;
    },
    progress(activity) {
      const server = api.serverProgress[activity] || {};
      const accepted = new Set(server.acceptedAttemptIds);
      const oldestUpload = Date.now() - queueLifetime;
      const pending = [...api.pending.values()].filter(record =>
        record.childId === api.profile?.childId && record.activity === activity &&
        (record.startedAt ?? record.changedAt) >= oldestUpload && !accepted.has(record.id)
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
      if (activity === "tidy") {
        let group = server.group || 1;
        const slotsByGroup = new Map([[group, new Set(server.creditedSlots)]]);
        for (const { outcome, evidence } of pending) {
          // A clean final round is only dealt after this tablet saves the earlier clears.
          if (outcome !== "completed" || evidence.practice || evidence.mistakes || evidence.round !== 4
            || evidence.group < group) continue;
          if (!slotsByGroup.has(evidence.group)) slotsByGroup.set(evidence.group, new Set());
          slotsByGroup.get(evidence.group).add(evidence.circuit);
        }
        while (slotsByGroup.get(group)?.size === 3) group++;
        return { ...server, group, creditedSlots: [...(slotsByGroup.get(group) || [])].sort((a, b) => a - b) };
      }
      if (activity === "path" || activity.startsWith("picnic-") || activity.startsWith("sound-")) {
        const field = activity === "path" ? "readiness" : "round";
        const preferenceKey = field + "Preference";
        const valueKey = activity === "path" ? "readiness" : "selectedRound";
        let preference = server[preferenceKey];
        let value = server[valueKey];
        for (const record of [...pending, ...api.writingPreferences.values()]) {
          if (record.activity !== activity || record.childId !== api.profile?.childId || record.field !== field) continue;
          if (laterPreference(record, preference)) {
            value = record.value;
            preference = record;
          }
        }
        return { ...server, [valueKey]: value, [preferenceKey]: preference };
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
        api.clocks.set(record, { startedAt: Date.now(), monotonicStart: performance.now() });
      }
    },
    pause(record, checkpoint = true) {
      if (!record || !api.clocks.has(record)) return;
      const clock = api.clocks.get(record);
      const elapsed = performance.now() - clock.monotonicStart;
      const now = Date.now();
      if (record.activity === "crayon" && record.contentId === "visit") {
        const ranges = record.evidence.foregroundRanges ||= [];
        const last = ranges.at(-1);
        const start = Math.max(record.startedAt, clock.startedAt, last?.[1] || 0);
        const end = Math.min(now, clock.startedAt + Math.floor(elapsed));
        if (end > start) {
          if (last?.[1] === start) last[1] = end;
          else ranges.push([start, end]);
          record.evidence.activeMs += end - start;
        }
      } else {
        const foreground = record.activity === "puzzle" || record.activity === "crayon";
        record.evidence.activeMs += foreground ? elapsed : Math.min(elapsed, idleLimit);
      }
      api.clocks.delete(record);
      record.lastAt = now;
      if (checkpoint) void api.persist(record);
    },
    touch(record, checkpoint = false) {
      api.pause(record, checkpoint);
      api.resume(record);
    },
    event(record, event, terminal = false) {
      if (!record || record.outcome !== "open") return;
      api.touch(record);
      const id = crypto.randomUUID();
      record.events.push({ ...event, id });
      if (!terminal) void api.persist(record);
      return id;
    },
    async finish(record, outcome, evidence = {}, completionKey) {
      if (!record) return false;
      if (record.outcome === "open") {
        api.pause(record, false);
        record.outcome = outcome;
        record.endedAt = Math.max(Date.now(), record.startedAt);
        record.evidence = { ...record.evidence, ...evidence };
        if (record.activity === "puzzle") {
          // Whole milliseconds rounded up preserve the exact timed eligibility boundary.
          record.evidence.activeMs = Math.min(Math.ceil(record.evidence.activeMs), 86_400_000);
          record.endedAt = Math.max(record.endedAt, record.startedAt + record.evidence.activeMs);
        } else {
          record.evidence.activeMs = Math.min(Math.floor(record.evidence.activeMs), record.endedAt - record.startedAt);
        }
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
      if (!api.device || !api.profile || api.blocked) return false;
      const record = {
        id: crypto.randomUUID(), deviceId: api.device, childId: api.profile.childId,
        activity, field, value, changedAt: Date.now(), sequence: ++api.sequence, outcome: "preference"
      };
      api.writingPreferences.set(record.id, record);
      try {
        await api.writeRecord({ id: "__sequence__", deviceId: record.deviceId, sequence: record.sequence });
        const saved = await api.persist(record);
        if (saved) void api.flush();
        return saved;
      } catch {
        api.status("This tablet could not save the round choice. Try again.");
        return false;
      } finally {
        api.writingPreferences.delete(record.id);
      }
    },
    sequence: 0,
    async drain() {
      if (!api.profile || !api.db || !await api.probe()) return;
      while (api.pending.size && !api.blocked) {
        const records = [...api.pending.values()].sort((a, b) => (a.startedAt ?? a.changedAt) - (b.startedAt ?? b.changedAt))
          .slice(0, MAX_BATCH);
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
        api.applyServerProgress(result.progress);
        const sent = new Set(records.map(record => record.id));
        const settled = [
          ...result.accepted, ...(result.rejected || []),
          ...(result.acceptedPreferences || []), ...(result.rejectedPreferences || [])
        ].map(entry => typeof entry === "string" ? entry : entry.id).filter(id => sent.has(id));
        for (const id of settled) {
          await queueRequest(api.db, "readwrite", store => store.delete(id));
          api.pending.delete(id);
        }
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
