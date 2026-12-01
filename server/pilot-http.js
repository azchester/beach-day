"use strict";

const { setTimeout: delay } = require("node:timers/promises");
const { isUuid } = require("./pilot-evidence");
const { validDate, validZone } = require("./pilot-store");

function deviceMetadata(req, body) {
  const kind = body.kind === "tablet" ? "tablet" : "web";
  const ua = req.headers["user-agent"] || "";
  const platform = /Android/i.test(ua) ? "Android" : /iPad/i.test(ua) || (kind === "tablet" && /Macintosh/i.test(ua)) ? "iPad"
    : /Macintosh/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : /iPhone/i.test(ua) ? "iPhone" : "Browser";
  return { kind, platform };
}

function makePilotApi({ store, origin, HttpError, json, jsonBody, sessionRequired, parentRequired, verifiedParent, throttle,
  passwordHash, credentialPassword, emailAddress, throttleClient, allowRecovery, reconcileRemovals, interpretBrief, recommendGame }) {
  const pilot = store.pilot;
  const uploadingHouseholds = new Set();
  function reply(res, status, data) {
    json(res, status, data);
    return true;
  }
  function playable(childId) {
    return childId && pilot.consent(childId, "core") === "confirmed";
  }
  function scopedChild(session, childId) {
    if (!isUuid(childId) || !store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
    return childId;
  }

  async function uploadConsent(req, res, token) {
    const { household_id: household } = verifiedParent(store.sessionFor(token));
    if (uploadingHouseholds.has(household) || uploadingHouseholds.size >= 4) {
      throw new HttpError(429, "A consent upload is in progress. Try again shortly.");
    }
    uploadingHouseholds.add(household);
    try {
      const body = await jsonBody(req, 8 * 1024 * 1024);
      await reconcileRemovals?.();
      const session = verifiedParent(store.sessionFor(token));
      const childId = scopedChild(session, body.childId);
      if (body.attested !== true || !["core", "photo"].includes(body.scope) || typeof body.form !== "string") {
        throw new HttpError(400, "Confirm you are the caregiver, choose a permission, and attach a signed PDF.");
      }
      const form = Buffer.from(body.form, "base64");
      if (form.length > 5 * 1024 * 1024 || !form.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new HttpError(400, "Attach a PDF smaller than 5 MB.");
      const result = pilot.submitConsent(childId, body.scope, form);
      if (result === "quota") throw new HttpError(409, "Finish an existing consent review before uploading more forms.");
      if (!result) throw new HttpError(409, "This permission is already confirmed.");
      return reply(res, 201, { ok: true, state: "pending" });
    } finally {
      uploadingHouseholds.delete(household);
    }
  }

  return async function pilotApi(req, res, path, token) {
    const isParent = path.startsWith("/api/parent/") && !["/api/parent/unlock", "/api/parent/lock"].includes(path);
    const isPlayer = ["/api/player/state", "/api/player/sync", "/api/player/recommendation"].includes(path);
    const isAccount = path.startsWith("/api/account/");
    if (!isParent && !isPlayer && !isAccount) return false;

    if (req.method === "GET") {
      const session = isParent ? verifiedParent(store.sessionFor(token)) : sessionRequired(store.sessionFor(token));
      const query = new URL(req.url, origin).searchParams;
      const childId = query.get("childId");
      if (path === "/api/player/state") {
        const receipts = query.getAll("receipt");
        if (receipts.length > 100 || receipts.some(id => !isUuid(id))) throw new HttpError(400, "Invalid receipt list.");
        const activeChild = playable(session.child_id) ? session.child_id : null;
        const version = activeChild && pilot.consent(activeChild, "photo") === "confirmed" && store.avatarVersion(activeChild);
        return reply(res, 200, {
          deviceId: session.device_id, childId: activeChild, pilot: true,
          children: pilot.pickerChildren(session.household_id).map(child => ({
            ...child, drawingPublicKey: pilot.drawings.publicKey(session.device_id, child.id)
          })),
          avatar: version ? `/api/player/avatar/${version}` : null,
          difficulty: activeChild ? store.preferences(activeChild) : {},
          timeZone: pilot.account(session.household_id).timeZone,
          progress: pilot.progress(activeChild, session.device_id, receipts)
        });
      }
      if (path === "/api/parent/devices") return reply(res, 200, { devices: pilot.devices(session) });
      if (path === "/api/parent/privacy") return reply(res, 200, { requests: pilot.privacyRequests(session.household_id) });
      if (path === "/api/parent/reports") {
        if (childId && !isUuid(childId)) throw new HttpError(400, "Choose a valid child profile.");
        return reply(res, 200, { reports: pilot.reports(session.household_id, childId) });
      }
      const live = path.match(/^\/api\/parent\/live\/([a-f\d-]{36})$/);
      if (live) {
        scopedChild(session, live[1]);
        const from = query.get("from"), to = query.get("to");
        if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) {
          throw new HttpError(400, "Choose a valid date range.");
        }
        const report = pilot.live(session.household_id, live[1], from, to);
        if (!report) throw new HttpError(404, "No active report for this child.");
        return reply(res, 200, interpretBrief ? interpretBrief(report) : report);
      }
      const saved = path.match(/^\/api\/parent\/reports\/([a-f\d-]{36})$/);
      if (saved) {
        const report = pilot.savedReport(session.household_id, saved[1]);
        if (!report) throw new HttpError(404, "Report not found.");
        return reply(res, 200, report);
      }
      throw new HttpError(404, "Page not found.");
    }

    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from snapdly.");
    if (path === "/api/parent/consent") return uploadConsent(req, res, token);
    let body;
    if (path === "/api/player/sync") {
      const player = sessionRequired(store.sessionFor(token));
      throttle(`sync-device:${player.device_id}`, 300);
      throttle(`sync-household:${player.household_id}`, 1200);
      body = await jsonBody(req, 512 * 1024);
    } else {
      if (isParent) verifiedParent(store.sessionFor(token));
      body = await jsonBody(req);
    }
    await reconcileRemovals?.();
    const session = store.sessionFor(token);

    if (path === "/api/player/sync") {
      sessionRequired(session);
      const attempts = body.attempts, preferences = body.preferences ?? [];
      if (!Array.isArray(attempts) || attempts.length > 100 || !Array.isArray(preferences) || preferences.length > 100) {
        throw new HttpError(400, "Send up to 100 attempts and 100 preferences per request.");
      }
      return reply(res, 200, pilot.sync(session, attempts, preferences, origin));
    }
    if (path === "/api/player/recommendation") {
      sessionRequired(session);
      if (!playable(session.child_id)) throw new HttpError(403, "Choose an approved child to continue.");
      throttle(`recommend:${session.device_id}`, 120);
      const recommendation = await recommendGame?.(body) || null;
      await reconcileRemovals?.();
      const active = store.sessionFor(token);
      if (!active) throw new HttpError(401, "Sign in to continue.");
      if (active.child_id !== session.child_id || !playable(active.child_id)) throw new HttpError(403, "Choose an approved child to continue.");
      return reply(res, 200, { recommendation });
    }
    if (path === "/api/account/verification") {
      parentRequired(session);
      throttle(`verify:${session.household_id}`, 4);
      pilot.issueAccountLink(session.household_id, session.email, "verify", origin);
      return reply(res, 200, { ok: true });
    }
    if (path === "/api/account/verify") {
      throttleClient(req, "verify", 20);
      if (!pilot.consumeAccountLink(body.token, "verify")) throw new HttpError(400, "This verification link has expired or already been used.");
      return reply(res, 200, { ok: true });
    }
    if (path === "/api/account/recovery") {
      throttleClient(req, "recovery", 10);
      const address = emailAddress(body.email);
      const started = performance.now();
      const household = store.householdByEmail(address);
      if (household && allowRecovery(household.id) && pilot.account(household.id).emailVerified) {
        pilot.issueAccountLink(household.id, address, "reset", origin);
      }
      // Give a mailbox lookup and a durable reset-mail enqueue the same minimum response time.
      const remaining = 100 - (performance.now() - started);
      if (remaining > 0) await delay(remaining);
      return reply(res, 200, { ok: true });
    }
    if (path === "/api/account/reset") {
      throttleClient(req, "reset", 10);
      if (!pilot.accountLink(body.token, "reset")) throw new HttpError(400, "This reset link has expired or already been used.");
      const hash = await passwordHash(credentialPassword(body.password, true));
      await reconcileRemovals?.();
      if (!pilot.consumeAccountLink(body.token, "reset", hash)) throw new HttpError(400, "This reset link has expired or already been used.");
      return reply(res, 200, { ok: true });
    }

    verifiedParent(session);
    if (path === "/api/parent/drawing-key") {
      const child = scopedChild(session, body.childId);
      if (session.device_id !== body.deviceId || !playable(child)) throw new HttpError(403, "Drawing access has ended.");
      const key = pilot.drawings.release(session.device_id, body);
      if (!key) throw new HttpError(400, "Invalid drawing record.");
      return reply(res, 200, { key });
    }
    if (path === "/api/parent/devices/revoke") {
      if (body.all !== true && !isUuid(body.deviceId)) throw new HttpError(400, "Choose a valid device.");
      pilot.revokeDevice(session.household_id, body.deviceId, body.all === true);
      return reply(res, 200, { ok: true, signedOut: body.all === true || body.deviceId === session.device_id });
    }
    if (path === "/api/parent/time-zone") {
      if (!validZone(body.timeZone)) throw new HttpError(400, "Choose a valid IANA time zone.");
      pilot.setZone(session.household_id, body.timeZone);
      return reply(res, 200, { ok: true, timeZone: body.timeZone });
    }
    if (path === "/api/parent/child") {
      const childId = scopedChild(session, body.childId);
      if (typeof body.nickname !== "string" || [...body.nickname.trim()].length > 32) throw new HttpError(400, "Enter up to 32 characters.");
      if (!store.renameChild(session.household_id, childId, body.nickname.trim())) {
        throw new HttpError(403, "Confirm core consent before naming this child.");
      }
      return reply(res, 200, { ok: true });
    }
    if (path === "/api/parent/privacy") {
      if (!["household", "child"].includes(body.scope) || !["remove", "review", "withdraw-core", "withdraw-photo"].includes(body.action)) {
        throw new HttpError(400, "Choose which information you want reviewed or removed.");
      }
      const childId = body.scope === "child" ? body.childId : null;
      if (body.scope === "child" && (!isUuid(childId) || (!store.child(session.household_id, childId)
        && !pilot.reports(session.household_id, childId).length))) throw new HttpError(404, "Child profile not found.");
      if (!childId && body.action.startsWith("withdraw")) throw new HttpError(400, "Choose a child to withdraw consent.");
      return reply(res, 201, pilot.createPrivacy(session, childId, body.action));
    }
    throw new HttpError(404, "Page not found.");
  };
}

module.exports = { makePilotApi, deviceMetadata };
