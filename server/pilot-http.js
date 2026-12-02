"use strict";

const { setTimeout: delay } = require("node:timers/promises");
const { sendReportPdf } = require("./report-pdf");
const { isUuid } = require("./pilot-evidence");
const { validDate, validZone, NOTICE_VERSION, PREVIOUS_NOTICE_VERSION } = require("./pilot-store");

function deviceMetadata(req, body) {
  const kind = body.kind === "tablet" ? "tablet" : "web";
  const ua = req.headers["user-agent"] || "";
  const platform = /Android/i.test(ua) ? "Android" : /iPad/i.test(ua) || (kind === "tablet" && /Macintosh/i.test(ua)) ? "iPad"
    : /Macintosh/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : /iPhone/i.test(ua) ? "iPhone" : "Browser";
  return { kind, platform };
}

function makePilotApi({ store, familyPicnicOffer, origin, HttpError, json, jsonBody, sessionRequired, parentRequired, verifiedParent, throttle,
  passwordHash, credentialPassword, emailAddress, throttleClient, allowRecovery, reconcileRemovals, interpretBrief, recommendGame, chooseLesson }) {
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

  async function withUploadSlot(household, work) {
    if (uploadingHouseholds.has(household) || uploadingHouseholds.size >= 4) {
      throw new HttpError(429, "An upload is in progress. Try again shortly.");
    }
    uploadingHouseholds.add(household);
    try { return await work(); }
    finally { uploadingHouseholds.delete(household); }
  }

  function throttleSync(player) {
    throttle(`sync-device:${player.device_id}`, 300);
    throttle(`sync-household:${player.household_id}`, 1200);
  }

  async function uploadAttempt(req, res, token) {
    const player = sessionRequired(store.sessionFor(token));
    throttleSync(player);
    return withUploadSlot(player.household_id, async () => {
      const attempt = await jsonBody(req, 12 * 1024 * 1024);
      await reconcileRemovals?.();
      const active = sessionRequired(store.sessionFor(token));
      if (!isUuid(attempt.id) || !Array.isArray(attempt.events)) throw new HttpError(400, "Send one play attempt.");
      const query = new URL(req.url,origin).searchParams;
      return reply(res, 200, pilot.sync(active, [attempt], [], origin, [], query.has("since") ? Number(query.get("since")) : undefined));
    });
  }

  async function uploadConsent(req, res, token) {
    const { household_id: household } = verifiedParent(store.sessionFor(token));
    return withUploadSlot(household, async () => {
      const body = await jsonBody(req, 8 * 1024 * 1024);
      await reconcileRemovals?.();
      const session = verifiedParent(store.sessionFor(token));
      const childId = scopedChild(session, body.childId);
      if (body.attested !== true || !["core", "photo"].includes(body.scope)) {
        throw new HttpError(400, "Confirm you are the parent or legal guardian and choose a permission.");
      }
      const notice = body.noticeVersion === undefined ? PREVIOUS_NOTICE_VERSION : body.noticeVersion;
      if (notice !== NOTICE_VERSION && notice !== PREVIOUS_NOTICE_VERSION) {
        throw new HttpError(409, "Refresh setup and review the current permission before submitting.");
      }
      if (body.method === "email-plus") {
        if (!pilot.submitEmailConsent(childId, body.scope, origin, notice)) throw new HttpError(409, "Refresh setup to check this permission and its confirmation method.");
        return reply(res, 201, { ok: true, state: "pending" });
      }
      if (typeof body.form !== "string") throw new HttpError(400, "Attach a signed PDF.");
      const form = Buffer.from(body.form, "base64");
      if (form.length > 5 * 1024 * 1024 || !form.subarray(0, 5).equals(Buffer.from("%PDF-"))) throw new HttpError(400, "Attach a PDF smaller than 5 MB.");
      const result = pilot.submitConsent(childId, body.scope, form, notice);
      if (result === "quota") throw new HttpError(409, "Finish an existing consent review before uploading more forms.");
      if (!result) throw new HttpError(409, "This permission is already confirmed.");
      return reply(res, 201, { ok: true, state: "pending" });
    });
  }

  return async function pilotApi(req, res, path, token) {
    const isParent = path.startsWith("/api/parent/") && !["/api/parent/unlock", "/api/parent/lock"].includes(path);
    const isPlayer = ["/api/player/state", "/api/player/sync", "/api/player/attempt", "/api/player/recommendation", "/api/player/lesson-decision"].includes(path);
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
        const access = pilot.access(session);
        const version = activeChild && pilot.consent(activeChild, "photo") === "confirmed" && store.avatarVersion(activeChild);
        return reply(res, 200, {
          familyPicnic: activeChild && session.device_kind === "tablet" && familyPicnicOffer ? familyPicnicOffer(session) : null,
          deviceId: session.device_id, childId: activeChild, pilot: true, allowSoundFixtures: pilot.allowSoundFixtures,
          children: pilot.pickerChildren(session.household_id).map(child => ({
            ...child, drawingPublicKey: pilot.drawings.publicKey(session.device_id, child.id)
          })),
          avatar: version ? `/api/player/avatar/${version}` : null,
          difficulty: activeChild && access.plan !== "free" ? store.preferences(activeChild) : {},
          timeZone: pilot.account(session.household_id).timeZone,
          access,
          lesson: activeChild ? pilot.lessonSnapshot(session,query.has("since") ? Number(query.get("since")) : undefined) : null,
          progress: pilot.progress(activeChild, session.device_id, receipts)
        });
      }
      if (path === "/api/parent/devices") return reply(res, 200, { devices: pilot.devices(session) });
      if (path === "/api/parent/privacy") return reply(res, 200, { requests: pilot.privacyRequests(session.household_id) });
      const map = path.match(/^\/api\/parent\/curriculum\/([a-f\d-]{36})$/);
      if (map) {
        const curriculum = pilot.curriculum(session.household_id, map[1]);
        if (!curriculum) throw new HttpError(404, "No curriculum map for this child.");
        return reply(res, 200, curriculum);
      }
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
        const synthetic = pilot.synthetic && /\.(?:test|invalid)$/.test(session.email);
        return reply(res, 200, interpretBrief ? interpretBrief(report, synthetic) : report);
      }
      const saved = path.match(/^\/api\/parent\/reports\/([a-f\d-]{36})(\/pdf)?$/);
      if (saved) {
        const report = pilot.savedReport(session.household_id, saved[1], true);
        if (!report) throw new HttpError(404, "Report not found.");
        if (saved[2]) {
          if (sendReportPdf(res, report)) return true;
          throw new HttpError(422, "Use Print report to save a PDF with the fonts on your device.");
        }
        return reply(res, 200, report);
      }
      throw new HttpError(404, "Page not found.");
    }

    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from snapdly.");
    if (path === "/api/parent/consent") return uploadConsent(req, res, token);
    if (path === "/api/player/attempt") return uploadAttempt(req, res, token);
    let body;
    if (path === "/api/player/sync") {
      const player = sessionRequired(store.sessionFor(token));
      throttleSync(player);
      body = await jsonBody(req, 512 * 1024);
    } else {
      if (isParent) verifiedParent(store.sessionFor(token));
      body = await jsonBody(req,path === "/api/player/lesson-decision" ? 512 * 1024 : undefined);
    }
    await reconcileRemovals?.();
    const session = store.sessionFor(token);

    if (path === "/api/player/sync") {
      sessionRequired(session);
      const attempts = body.attempts, preferences = body.preferences ?? [];
      if (!Array.isArray(attempts) || attempts.length > 100 || !Array.isArray(preferences) || preferences.length > 100) {
        throw new HttpError(400, "Send up to 100 attempts and 100 preferences per request.");
      }
      const exposures = body.exposures ?? [];
      if (!Array.isArray(exposures) || exposures.length > 100) throw new HttpError(400,"Invalid exposure batch.");
      return reply(res, 200, pilot.sync(session, attempts, preferences, origin, exposures, body.since));
    }
    if (path === "/api/player/lesson-decision") {
      sessionRequired(session);
      if (!pilot.access(session).remoteTeaching || body.childId !== session.child_id) throw new HttpError(403,"Remote teaching is unavailable for this profile.");
      throttle(`lesson:${session.device_id}`,120);
      const decision = pilot.beginLesson(session,body);
      if (!decision) return reply(res,200,{decision:null});
      const envelope = result => ({id:decision.id,childId:session.child_id,attemptId:body.attemptId,boundary:body.boundary,
        revision:body.revision,versions:body.versions,activity:body.activity,stage:body.stage,format:body.format,target:body.target,...result});
      if ("cached" in decision) return reply(res,200,{decision:decision.cached && envelope(decision.cached)});
      const started = performance.now(), controller = new AbortController();
      const timer = setTimeout(() => controller.abort(),1950);
      const result = {strategyId:"continue",reason:"ordinary_practice",source:"unavailable",promptVersion:1,
        model:chooseLesson?.model || null,fallback:"disabled"};
      try {
        if (chooseLesson) {
          const timeout = new Promise((_,reject) => controller.signal.addEventListener("abort",()=>reject(new Error("deadline")),{once:true}));
          const selected = await Promise.race([chooseLesson(decision.inputForModel,controller.signal),timeout]);
          const permitted = selected && Object.keys(selected).length === 2 && (
            selected.strategyId === "continue" && selected.reason === "ordinary_practice" ||
            decision.options.some(o => o.id === selected.strategyId && o.reason === selected.reason));
          if (permitted) Object.assign(result,{strategyId:selected.strategyId,reason:selected.reason,source:"model",fallback:null});
          else result.fallback = "invalid";
        }
      } catch (error) {
        if (controller.signal.aborted) result.fallback = "timeout";
        else if (error?.name === "ThrottlingException" || error?.$metadata?.httpStatusCode === 429) result.fallback = "throttled";
        else result.fallback = "unavailable";
      }
      finally { clearTimeout(timer); }
      await reconcileRemovals?.();
      const active = store.sessionFor(token);
      if (!active || active.device_id !== session.device_id || active.child_id !== session.child_id || !pilot.access(active).remoteTeaching) {
        throw new HttpError(403,"Tutor access has ended.");
      }
      if (pilot.lessonSnapshot(active).revision !== decision.revision) {
        Object.assign(result,{strategyId:"continue",reason:"ordinary_practice",source:"unavailable",fallback:"stale"});
      }
      result.latencyMs = Math.round(performance.now()-started);
      pilot.finishLesson(decision.id,result);
      return reply(res,200,{decision:envelope(result)});
    }
    if (path === "/api/player/recommendation") {
      sessionRequired(session);
      if (!pilot.access(session).tutor) throw new HttpError(403, "Choose an approved child to continue.");
      throttle(`recommend:${session.device_id}`, 120);
      const synthetic = pilot.synthetic && /\.(?:test|invalid)$/.test(session.email);
      const recommendation = await recommendGame?.(body, synthetic) || null;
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
      if (!pilot.consumeAccountLink(body.token, "verify", undefined, origin)) throw new HttpError(400, "This verification link has expired or already been used.");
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
      if (!playable(childId)) throw new HttpError(403, "Confirm core consent before adding a nickname.");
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
      if (body.requestId !== undefined && !isUuid(body.requestId)) throw new HttpError(400, "Use a valid request reference.");
      const request = pilot.createPrivacy(session, childId, body.action, body.requestId);
      if (!request) throw new HttpError(409, "Start a new request for this scope.");
      return reply(res, 201, request);
    }
    throw new HttpError(404, "Page not found.");
  };
}

module.exports = { makePilotApi, deviceMetadata };
