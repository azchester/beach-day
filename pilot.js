(function (root) {
  "use strict";

  const MAX_BATCH = 12;
  const MAX_SYNC_BYTES = 512 * 1024;
  const retryDelay = 8000;
  const idleLimit = 30000;
  const queueLifetime = 90 * 86400000;
  const offlinePlayerId = "__native-player__";

  function laterPreference(next, previous) {
    if (!next) return false;
    if (!previous) return true;
    if (next.changedAt !== previous.changedAt) return next.changedAt > previous.changedAt;
    if (next.deviceId !== previous.deviceId) return next.deviceId > previous.deviceId;
    return next.sequence > previous.sequence;
  }

  function syncBatch(candidates,since) {
    const records = [], attempts = [], preferences = [], exposures = [];
    let bytes = '{"attempts":[],"preferences":[]}'.length;
    const encoder = new TextEncoder();
    for (const record of candidates) {
      const { deviceId, lastAt, localRun, ...wire } = record;
      const isPreference = wire.outcome === "preference";
      const isExposure = wire.outcome === "lesson-exposure";
      if (isExposure || isPreference) delete wire.outcome;
      else if (wire.outcome === "open") wire.endedAt = lastAt;
      const group = isExposure ? exposures : isPreference ? preferences : attempts;
      const json = JSON.stringify(wire);
      const size = encoder.encode(json).byteLength + (group.length ? 1 : 0);
      if (bytes + size > MAX_SYNC_BYTES) {
        if (records.length) break;
        if (!isPreference) {
          const query = Number.isSafeInteger(since) ? "?since=" + since : "";
          return { records: [record], body: json, path: "/api/player/attempt" + query };
        }
      }
      records.push(record);
      group.push(wire);
      bytes += size;
      if (records.length === MAX_BATCH) break;
    }
    return { records, body: JSON.stringify({ attempts, preferences, ...(exposures.length ? {exposures} : {}), since }), path: "/api/player/sync" };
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
      await api.pruneExpiredLessons();
    },
    async pruneExpiredLessons() {
      if (!api.db) return;
      let next = Infinity;
      await queueRequest(api.db, "readwrite", store => {
        const lookup = store.openCursor(IDBKeyRange.bound("lesson-key:", "lesson-key:\uffff"));
        lookup.onsuccess = () => {
          const cursor = lookup.result;
          if (!cursor) return;
          const cacheId = "lesson-cache:" + cursor.key.slice("lesson-key:".length);
          let key;
          try {
            key = cursor.value;
          } catch (error) {
            // WebKit can retain a row whose CryptoKey it can no longer deserialize.
            // Both handles are replaceable from the next authorized snapshot.
            if (error.name !== "UnknownError" && error.name !== "DataCloneError") throw error;
            cursor.delete();
            store.delete(cacheId);
            cursor.continue();
            return;
          }
          const now = Date.now();
          const expired = key.entitledUntil <= now;
          const pendingExpired = key.pending?.entitledUntil <= now;
          if (expired || pendingExpired) {
            if (expired || !key.key) {
              store.delete(cacheId);
              if (key.pending && !pendingExpired) {
                cursor.update({ id: key.id, deviceId: key.deviceId, childId: key.childId, pending: key.pending });
              } else cursor.delete();
            } else cursor.update({ ...key, pending: null });
          }
          for (const deadline of [key.entitledUntil, key.pending?.entitledUntil]) {
            if (deadline > now) next = Math.min(next, deadline);
          }
          cursor.continue();
        };
        return lookup;
      });
      root.clearTimeout(api.cacheExpiryTimer);
      if (Number.isFinite(next)) api.cacheExpiryTimer = root.setTimeout(() => {
        void api.pruneExpiredLessons().catch(() => api.status("Reopen snapdly to refresh local tutor access."));
      }, Math.max(0, Math.min(next - Date.now(), 2147483647)));
    },
    async clearStorage() {
      root.clearTimeout?.(api.cacheExpiryTimer);
      api.cacheRevision = { clearing: true };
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
      api.cacheRevision = null;
      root.SnapdlyLessonClient?.reset();
      api.access = null;
      api.eligibility = null;
      api.drawingRecipients = null;
      api.eligibleChildren = null;
      api.sequence = 0;
      api.pending.clear();
      api.active.clear();
      api.writingPreferences.clear();
    },
    async requestState(receiptIds = []) {
      const oldest = root.SnapdlyLessonClient?.pendingSince();
      const query = [...(oldest ? ["since=" + oldest] : []), ...receiptIds.map(id => "receipt=" + encodeURIComponent(id))].join("&");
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
    async forgetOfflinePlayer() {
      if (!root.SnapdlyNative) return;
      await api.openStorage();
      await api.writeChains.get(offlinePlayerId)?.catch(() => {});
      await queueRequest(api.db, "readwrite", store => store.delete(offlinePlayerId));
    },
    async rememberOfflinePlayer(state) {
      if (!root.SnapdlyNative) return;
      if (!state.deviceId || !(state.offlinePlayUntil > Date.now()) ||
          !state.children.some(child => child.id === state.childId && child.eligible)) {
        await api.forgetOfflinePlayer();
        return;
      }
      // Save ordinary play separately from the expiring tutor cache. Offline
      // entry is confined to the last selected child and cannot select a sibling.
      await api.writeRecord({ id: offlinePlayerId, deviceId: state.deviceId, childId: state.childId,
        offlinePlayUntil: state.offlinePlayUntil, difficulty: state.difficulty, progress: state.progress,
        timeZone: state.timeZone, allowSoundFixtures: state.allowSoundFixtures,
        children: state.children.map(({id, eligible, drawingPublicKey}) => ({id, eligible, drawingPublicKey})),
        access: { plan: state.access.plan, tutor: state.access.tutor, remoteTeaching: false } });
    },
    async offlinePlayer() {
      if (!root.SnapdlyNative || api.blocked) return null;
      await api.openStorage();
      const sealed = await queueRequest(api.db, "readonly", store => store.get(offlinePlayerId));
      if (!sealed) return null;
      const state = await api.readRecord(sealed);
      if ((sealed.nativeSealed || sealed.sealed) && state.id === offlinePlayerId &&
          state.offlinePlayUntil > Date.now()) return state;
      await api.forgetOfflinePlayer();
      return null;
    },
    async loadDevice(state) {
      const eligible = new Set(state.children.filter(child => child.eligible).map(child => child.id));
      api.eligibleChildren = eligible;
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
        if (eligibility !== api.eligibility) {
          await api.purgeDrawings(eligible);
          const records = await queueRequest(api.db,"readonly",store=>store.getAll());
          for (const r of records) if ((r.id.startsWith("lesson-key:") || r.id.startsWith("lesson-cache:")) && !eligible.has(r.childId))
            await queueRequest(api.db,"readwrite",store=>store.delete(r.id));
        }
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
        if (encrypted.id === "storage-key" || encrypted.id === offlinePlayerId) continue;
        if (encrypted.id.startsWith("lesson-cache:") || encrypted.id.startsWith("lesson-key:")) {
          if (encrypted.deviceId !== state.deviceId || !eligible.has(encrypted.childId))
            await queueRequest(api.db,"readwrite",store=>store.delete(encrypted.id));
          continue;
        }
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
      if (root.SnapdlyLessonClient && state.access?.tutor && state.childId === api.profile?.childId) {
        const cached = await api.readLessonCache().catch(()=>null);
        if (cached) root.SnapdlyLessonClient.receive(cached);
      }
    },
    async probe(allowOfflinePlay = false) {
      if (api.blocked) return false;
      if (!api.profile) return true;
      if (!api.key && !api.nativeCipher) return false;
      try {
        const requestedSince = root.SnapdlyLessonClient?.pendingSince();
        let response;
        try { response = await api.requestState(); }
        catch (error) {
          if (!allowOfflinePlay) throw error;
          const state = await api.offlinePlayer();
          if (!state || api.blocked || state.childId !== api.profile?.childId ||
              (api.device && state.deviceId !== api.device)) return false;
          api.access = state.access;
          api.timeZone = state.timeZone || "UTC";
          api.allowSoundFixtures = state.allowSoundFixtures === true;
          await api.loadDevice(state);
          api.applyServerProgress(state.progress);
          return !api.blocked;
        }
        if (api.blocked) return false;
        if (response.status === 401 || response.status === 403) {
          await api.invalidate();
          return false;
        }
        if (!response.ok) throw new Error("Session check failed");
        let state = await response.json();
        if (!state.deviceId) throw new Error("Device enrollment missing");
        if (api.blocked) return false;
        await api.rememberOfflinePlayer(state);
        await api.loadDevice(state);
        if (api.blocked) return false;
        const recoveredSince = root.SnapdlyLessonClient?.pendingSince();
        if (recoveredSince && (requestedSince == null || recoveredSince < requestedSince)) {
          const rebased = await api.requestState();
          if (rebased.status === 401 || rebased.status === 403) { await api.invalidate(); return false; }
          if (!rebased.ok) return false;
          const refreshed = await rebased.json();
          if (api.blocked || refreshed.deviceId !== state.deviceId || refreshed.childId !== state.childId) return false;
          state = refreshed;
        }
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
        api.timeZone = state.timeZone || "UTC";
        api.access = state.access;
        if (state.access?.plan === "free") {
          api.blocked = true;
          root.SnapdlyLessonClient?.reset();
          await Promise.allSettled(api.writeChains.values());
          for (const r of [...api.pending.values(),...api.active.values()]) if (r.childId === state.childId) await api.discard(r);
          await api.saveLessonCache(null);
          location.replace(root.SnapdlyNative ? "/games.html" : "/games");
          return false;
        }
        if (root.SnapdlyLessonClient) {
          root.SnapdlyLessonClient.receive(state.lesson);
          await api.saveLessonCache(state.lesson).catch(() => api.status("Offline tutor storage is unavailable."));
        }
        api.allowSoundFixtures = state.allowSoundFixtures === true;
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
        const liveVisit = snapshot.activity === "crayon" && snapshot.contentId === "visit";
        if (!api.blocked && snapshot.outcome !== "drawing" && (snapshot.outcome !== "open" || liveVisit)) {
          api.pending.set(snapshot.id, snapshot);
        }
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
    async saveLessonCache(snapshot) {
      const db = api.db, profile = api.profile, deviceId = api.device;
      const childId = profile?.childId;
      if (!db || !childId || !deviceId) return;
      const scope = deviceId + ":" + childId;
      const id = "lesson-cache:" + scope, keyId = "lesson-key:" + scope;
      if (!snapshot) {
        if (!api.cacheRevision?.clearing) api.cacheRevision = null;
        await queueRequest(db, "readwrite", store => { store.delete(keyId); return store.delete(id); });
        return;
      }
      const authorized = () => !api.blocked && !api.cacheRevision?.clearing && api.profile === profile &&
        api.device === deviceId && api.access?.tutor === true && api.eligibleChildren?.has(childId);
      if (!authorized() || snapshot.childId !== childId || !Number.isSafeInteger(snapshot.revision) ||
        snapshot.revision < 0) return;
      if (!(snapshot.entitledUntil > Date.now())) return api.pruneExpiredLessons();
      const { revision, entitledUntil, rebasedFrom } = snapshot;
      const newer = value => value && (value.revision > revision ||
        (value.revision === revision && value.entitledUntil > entitledUntil));
      async function changeKey(change) {
        let result;
        await queueRequest(db, "readwrite", store => {
          const lookup = store.get(keyId);
          lookup.onsuccess = () => { if (authorized()) result = change(store, lookup.result); };
          return lookup;
        });
        return result;
      }
      // Reserve this revision across tabs before WebCrypto yields. Clearing the key
      // or reserving a newer snapshot invalidates this write before it can commit.
      const token = crypto.randomUUID();
      const reserved = await changeKey((store, current = { id: keyId, deviceId, childId }) => {
        if (newer(current) || newer(current.pending)) return;
        const recent = api.cacheRevision;
        if (!current.pending && recent?.scope === scope && current.token === recent.token &&
          current.revision === revision && recent.rebasedFrom === rebasedFrom && Date.now() - recent.at < 900000 &&
          (current.entitledUntil === entitledUntil || current.entitledUntil > Date.now() + 900000)) return;
        store.put({ ...current, pending: { token, revision, entitledUntil } });
        return current;
      });
      if (!reserved) return;
      if (reserved.key && reserved.revision === undefined) {
        const legacy = await api.readLessonCache();
        if (newer(legacy)) {
          await changeKey((store, current) => {
            if (current?.pending?.token === token) store.put({ ...reserved, revision: legacy.revision,
              entitledUntil: legacy.entitledUntil, token, pending: null });
          });
          return;
        }
      }
      const key = reserved.key || await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: new TextEncoder().encode(scope) },
        key, new TextEncoder().encode(JSON.stringify(snapshot)));
      const committed = await changeKey((store, current) => {
        if (current?.pending?.token !== token || entitledUntil <= Date.now()) return;
        store.put({ id: keyId, key, deviceId, childId, token, revision, entitledUntil });
        store.put({ id, nonce, sealed, deviceId, childId });
        return true;
      });
      if (committed && authorized()) api.cacheRevision = { scope, token, rebasedFrom, at: Date.now() };
      await api.pruneExpiredLessons();
    },
    async readLessonCache() {
      const db = api.db, deviceId = api.device, profile = api.profile, childId = profile?.childId;
      const authorized = () => !api.blocked && !api.cacheRevision?.clearing && api.profile === profile &&
        api.device === deviceId && api.eligibleChildren?.has(childId) && api.access?.tutor !== false;
      if (!deviceId || !childId || !db || !authorized()) return null;
      const scope = deviceId + ":" + childId, keyId = "lesson-key:" + scope;
      let lookup;
      const stored = await queueRequest(db, "readonly", store => {
        lookup = store.get(keyId);
        return store.get("lesson-cache:" + scope);
      });
      const key = lookup.result;
      if (!key?.key || !stored || !authorized()) return null;
      const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: stored.nonce, additionalData: new TextEncoder().encode(scope) },
        key.key, stored.sealed);
      const value = JSON.parse(new TextDecoder().decode(bytes));
      // Older releases stored the deadline only inside the encrypted snapshot.
      if (key.entitledUntil === undefined) {
        await queueRequest(db, "readwrite", store => {
          const lookup = store.get(keyId);
          lookup.onsuccess = () => {
            const current = lookup.result;
            if (authorized() && current?.key && current.token === key.token && current.entitledUntil === undefined) {
              store.put({ ...current, entitledUntil: value.entitledUntil, revision: value.revision });
            }
          };
          return lookup;
        });
        await api.pruneExpiredLessons();
      }
      const current = await queueRequest(db, "readonly", store => store.get(keyId));
      return authorized() && current?.key && current.token === key.token && value.childId === childId &&
        value.entitledUntil > Date.now() ? value : null;
    },
    async lessonExposure(decisionId,status,step) {
      if (!api.profile || !api.device || api.blocked) return false;
      const event = {id:crypto.randomUUID(),outcome:"lesson-exposure",childId:api.profile.childId,deviceId:api.device,
        decisionId,status,step,sequence:++api.sequence,at:Date.now(),changedAt:Date.now()};
      const saved = await api.persist(event);
      if (saved) void api.flush();
      return saved;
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
      const authorized = () => !api.blocked && api.device === attempt.deviceId && api.eligibleChildren?.has(attempt.childId);
      if (!authorized()) return false;
      const drawing = {
        id: "drawing:" + attempt.id, outcome: "drawing", childId: attempt.childId, deviceId: attempt.deviceId,
        createdAt: attempt.endedAt, png
      };
      if (!await api.persist(drawing)) return false;
      if (authorized()) return true;
      // Only trusted eligibility reconciliation removes a drawing after a delayed write.
      await api.purgeDrawings(api.blocked ? new Set() : api.eligibleChildren || new Set());
      return false;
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
      for (const activity of ["paint", "puzzle"]) {
        if (!next[activity] || !current[activity]?.acceptedAttemptIds) continue;
        const pendingReceipts = current[activity].acceptedAttemptIds.filter(id => api.pending.has(id));
        next[activity] = { ...next[activity], acceptedAttemptIds: [...new Set([...pendingReceipts, ...(next[activity].acceptedAttemptIds || [])])] };
      }
      for (const activity of Object.keys(next)) {
        const incoming = next[activity];
        const previous = current[activity];
        if (previous?.evidenceRevision > incoming.evidenceRevision) {
          next[activity] = { ...previous };
        }
        // Preferences and earned transitions have independent revision orders.
        if (incoming.roundPreference || previous?.roundPreference) {
          const winner = laterPreference(previous?.roundPreference, incoming.roundPreference) ? previous : incoming;
          const chosen = winner.preferredRound ?? winner.selectedRound;
          const unlocked = next[activity].unlockedRounds;
          next[activity] = { ...next[activity], roundPreference: winner.roundPreference, preferredRound: chosen,
            selectedRound: !unlocked || unlocked.includes(chosen) ? chosen : 1 };
        }
      }
      if (next.path && laterPreference(current.path?.readinessPreference, next.path.readinessPreference)) {
        const { readiness, readinessPreference } = current.path;
        next.path = { ...next.path, readiness, readinessPreference };
      }
      api.serverProgress = next;
    },
    checkpointRun(record, run) {
      if (!record || !run) return;
      record.localRun = {
        runNumber: run.number, runId: run.id, previousRunId: run.predecessor || null,
        unlockedRounds: [...run.unlocked], clearedRounds: [...run.cleared],
        finished: Boolean(run.finished || run.done)
      };
      // begin() wrote its initial snapshot before the game attached the run.
      if (record.outcome === "open" && !record.events.length) void api.persist(record);
    },
    progress(activity) {
      const server = api.serverProgress[activity] || {};
      const accepted = new Set(server.acceptedAttemptIds);
      const oldestUpload = Date.now() - queueLifetime;
      const pending = [...api.pending.values()].filter(record =>
        record.childId === api.profile?.childId && record.activity === activity &&
        (record.startedAt ?? record.changedAt) >= oldestUpload && !accepted.has(record.id)
      );
      if (activity === "sand-letters") {
        const state = structuredClone(server.letters ? server : SandLetters.initial());
        const visits = new Map();
        for (const record of pending.sort((a, b) => a.endedAt - b.endedAt || a.id.localeCompare(b.id))) {
          const verified = SandLetters.verify(record.evidence, record);
          if (verified) SandLetters.progress(state, { ...record, evidence: verified.evidence,
            playDate: SandLetters.localDay(record.endedAt, api.timeZone) }, visits);
        }
        return state;
      }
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
        if (activity === "path") return { ...server, [valueKey]: value, [preferenceKey]: preference };
        let number = server.runNumber || 1;
        let latest = server;
        let finished = Boolean(server.finished);
        let cleared = new Set(server.clearedRounds);
        const unlocked = new Set(server.unlockedRounds || [1]);
        for (const record of pending) {
          const run = record.localRun;
          if (!run || run.runNumber < number) continue;
          if (run.runNumber > number) {
            number = run.runNumber;
            latest = run;
            finished = false;
            cleared = new Set();
          }
          for (const round of run.unlockedRounds) unlocked.add(round);
          for (const round of run.clearedRounds) cleared.add(round);
          finished ||= run.finished;
        }
        if (preference === server.roundPreference && unlocked.has(server.preferredRound)) value = server.preferredRound;
        const last = activity === "picnic-serve" ? 4 : 6;
        const nextRequired = Array.from({ length: last }, (_, i) => i + 1).find(round => !cleared.has(round)) || null;
        return { ...server, runNumber: number, runId: latest.runId, previousRunId: latest.previousRunId,
          clearedRounds: [...cleared].sort((a, b) => a - b), unlockedRounds: [...unlocked].sort((a, b) => a - b),
          finished, nextRequired, selectedRound: value, roundPreference: preference };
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
      if (root.SnapdlyLessonClient?.enabled() && activity !== "crayon") {
        record.deviceSequence = ++api.sequence;
        root.SnapdlyLessonClient.begin(record);
        void api.writeRecord({id:"__sequence__",deviceId:api.device,sequence:api.sequence}).catch(()=>{});
      }
      record.evidence.activeMs = 0;
      api.resume(record);
      if (durable) void api.persist(record);
      api.active.set(record.id, record);
      return record;
    },
    clocks: new WeakMap(),
    committedReceipts: new WeakSet(),
    resume(record) {
      if (record?.outcome === "open" && !api.clocks.has(record) && !document.hidden) {
        api.clocks.set(record, { startedAt: Date.now(), monotonicStart: performance.now(),
          remoteEligible: Boolean(record.versions && api.access?.remoteTeaching && root.SnapdlyLessonClient?.enabled()) });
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
      if (clock.remoteEligible) {
        const authorized = Math.max(0, Math.min(now, record.lessonUntil) - clock.startedAt);
        record.tutorForegroundMs = (record.tutorForegroundMs || 0) + Math.floor(Math.min(elapsed, authorized));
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
      record.events.push({ ...event, id, ...(record.versions ? {occurredAt:Date.now()} : {}) });
      if (record.versions) root.SnapdlyLessonClient?.noteResponse(record);
      if (!terminal) void api.persist(record);
      return id;
    },
    async finish(record, outcome, evidence = {}, completionKey) {
      if (!record) return false;
      const receipt = record.activity === "crayon" && record.contentId === "page" && outcome === "completed";
      if (receipt && record.outcome === "completed") {
        if (api.blocked || record.deviceId !== api.device) return false;
        if (api.committedReceipts.has(record)) return true;
        try {
          const encrypted = await queueRequest(api.db, "readonly", store => store.get(record.id));
          const saved = encrypted && await api.readRecord(encrypted);
          if (saved?.outcome === "completed" && saved.deviceId === api.device &&
            saved.childId === record.childId && saved.endedAt === record.endedAt && !api.blocked) {
            api.committedReceipts.add(record);
            api.pending.set(record.id, saved);
            api.active.delete(record.id);
            void api.flush();
            return true;
          }
        } catch {
          api.status("This tablet could not check the finished page. Try again.");
          return false;
        }
      }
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
        if (receipt) api.committedReceipts.add(record);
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
      const tried = new Set();
      while (!api.blocked) {
        const candidates = [...api.pending.values()].filter(record => !tried.has(record.id))
          .sort((a, b) => (a.startedAt ?? a.changedAt) - (b.startedAt ?? b.changedAt) || (a.deviceSequence ?? a.sequence) - (b.deviceSequence ?? b.sequence) || a.id.localeCompare(b.id));
        if (!candidates.length) break;
        const { records, body, path } = syncBatch(candidates,root.SnapdlyLessonClient?.pendingSince());
        for (const record of records) tried.add(record.id);
        const response = await fetch(path, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body, signal: AbortSignal.timeout(path.startsWith("/api/player/attempt") ? 120_000 : 5000)
        });
        if (response.status === 401 || response.status === 403) {
          await api.invalidate();
          return;
        }
        // Keep an oversized individual checkpoint and continue with the remaining queue.
        if (response.status === 413 && records.length === 1) continue;
        if (!response.ok) throw new Error("Sync failed");
        const result = await response.json();
        api.applyServerProgress(result.progress);
        if (root.SnapdlyLessonClient && Object.hasOwn(result,"lesson")) {
          root.SnapdlyLessonClient.receive(result.lesson);
          await api.saveLessonCache(result.lesson).catch(() => api.status("Offline tutor storage is unavailable."));
        }
        const sent = new Map(records.map(record => [record.id, record]));
        const settled = [
          ...result.accepted, ...(result.rejected || []),
          ...(result.acceptedExposures || []), ...(result.rejectedExposures || []), ...(result.acceptedPreferences || []), ...(result.rejectedPreferences || [])
        ].map(entry => typeof entry === "string" ? entry : entry.id).filter(id => sent.has(id));
        for (const id of settled) {
          const snapshot = sent.get(id);
          if (api.pending.get(id) !== snapshot) continue;
          api.pending.delete(id);
          // An acknowledged live visit still needs its encrypted checkpoint for crash recovery.
          if (snapshot.outcome !== "open") await queueRequest(api.db, "readwrite", store => store.delete(id));
        }
      }
      api.status(api.pending.size ? "Some play is still waiting to sync." : "");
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

  function checkCacheDeadline() {
    if (api.db && !root.document?.hidden) {
      void api.pruneExpiredLessons().catch(() => api.status("Reopen snapdly to refresh local tutor access."));
    }
  }
  root.addEventListener?.("pageshow", checkCacheDeadline);
  root.document?.addEventListener("visibilitychange", checkCacheDeadline);
  root.BeachPilot = api;
})(window);
