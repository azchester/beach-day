"use strict";

const { createServer } = require("node:http");
const { promisify } = require("node:util");
const { createHmac, randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { readFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { settings } = require("./settings");
const { forwardedClient, socketPeer } = require("./client-address");
const { openStore, CHILD_ICONS, SESSION_LIFETIME } = require("./store");
const { deletionMailer } = require("./mail");
const { AvatarError, MAX_PHOTO_BYTES, PHOTO_TYPES, normalizePhoto, avatarRenderer, createAvatarDrafts } = require("./avatars");
const { validZone } = require("./pilot-store");
const { UUID } = require("./pilot-evidence");
const { makePilotApi, deviceMetadata } = require("./pilot-http");
const { previewProvider, localMailProvider, createDeliveryWorker } = require("./pilot-mail");
const { createResendProvider } = require("../services/resend-mail");
const { localBriefInterpreter, localGameRecommender } = require("./pilot-inference");

const root = resolve(__dirname, "..");
const cookieName = "snapdly_session";
const previousCookieName = "beach_day_session";
const sessionCookiePattern = name => new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9_-]{43})(?:;|$)`);
const currentSessionPattern = sessionCookiePattern(cookieName);
const previousSessionPattern = sessionCookiePattern(previousCookieName);
const unlockLifetime = 15 * 60 * 1000;
const scryptAsync = promisify(scrypt);
const scryptOptions = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const dummyPasswordHash = `${"00".repeat(16)}:${"00".repeat(32)}`;
const gameIds = ["tidy", "puzzle", "path"];
const levels = ["easy", "medium", "hard"];
const staticFiles = new Set([
  "lesson-engine.js","lesson-client.js","activity-teaching.js","sand-letters.js","sand-letters-ui.js","sand-letters-worker.js","sand-letters-content.js","sand-letters-model.js","sand-letters.css",
  "brand.css", "themes.css", "themes.js",
  "curriculum-ui.js",
  "family-picnic.js", "family-picnic.css", "styles.css", "family.css", "report.css", "report-template.js", "family.js", "app.js", "game.js", "path.js", "puzzle.js",
  "puzzle-art.js", "puzzle-layout.js", "menu.js", "paint-layouts.js", "paint.js", "crayon.js", "kid.js", "sound.js", "favicon.ico",
  "pilot.js", "paint-progress.js", "portal.js", "picnic.js", "picnic-ui.js", "picnic.css", "sound-hunt.js",
  "sound-hunt-ui.js", "sound-hunt-approvals.js", "sound-hunt-content.js", "sound-hunt.css", "pilot-games.js", "crayon-downloads.js",
  "crab-boards.js", "crab-pilot.js", "tidy-pilot.js"
]);
const contentTypes = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon",
  m4a: "audio/mp4", wav: "audio/wav", mp3: "audio/mpeg", woff2: "font/woff2"
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function passwordHash(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await scryptAsync(password, salt, 32, scryptOptions);
  return `${salt}:${key.toString("hex")}`;
}

async function passwordMatches(password, stored) {
  const [salt, hex] = (stored || dummyPasswordHash).split(":");
  const key = await scryptAsync(password, salt, 32, scryptOptions);
  return timingSafeEqual(key, Buffer.from(hex, "hex")) && Boolean(stored);
}

function credentialPassword(value, creating = false) {
  if (typeof value !== "string" || !value || Buffer.byteLength(value) > 256) {
    throw new HttpError(400, "Enter a valid caregiver password.");
  }
  if (creating && [...value].length < 12) throw new HttpError(400, "Use at least 12 characters for your password.");
  return value;
}

function emailAddress(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[A-Z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(email)) {
    throw new HttpError(400, "Enter your caregiver email address.");
  }
  return email;
}

function sessionToken(req) {
  const cookies = req.headers.cookie || "";
  return cookies.match(currentSessionPattern)?.[1] ?? cookies.match(previousSessionPattern)?.[1];
}

function writeSession(res, token, secure) {
  const maxAge = token ? SESSION_LIFETIME / 1000 : 0;
  const attributes = `Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
  const cookies = [`${cookieName}=${token || ""}; ${attributes}; Max-Age=${maxAge}`];
  if (previousSessionPattern.test(res.req.headers.cookie || "")) {
    cookies.push(`${previousCookieName}=; ${attributes}; Max-Age=0`);
  }
  res.setHeader("Set-Cookie", cookies);
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function jsonBody(req, limit = 4096) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
    throw new HttpError(415, "Use a JSON request.");
  }
  let body;
  const bytes = await readBody(req, limit);
  try { body = JSON.parse(bytes.toString("utf8")); } catch {
    throw new HttpError(400, "Request is not valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Request must be a JSON object.");
  return body;
}

async function readBody(req, limit) {
  if (Number(req.headers["content-length"]) > limit) throw new HttpError(413, "Request is too large.");
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new HttpError(413, "Request is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function sendFile(res, filename, method, gameState) {
  let contents;
  try { contents = await readFile(join(root, filename)); } catch (error) {
    if (error.code === "ENOENT" || error.code === "EISDIR") throw new HttpError(404, "Page not found.");
    throw error;
  }
  if (gameState) {
    const data = JSON.stringify(gameState).replaceAll("<", "\\u003c");
    contents = contents.toString("utf8").replace(
      '<script type="application/json" id="player-settings">null</script>',
      `<script type="application/json" id="player-settings">${data}</script>`
    );
  }
  res.writeHead(200, { "Content-Type": contentTypes[filename.split(".").pop()], "Content-Length": Buffer.byteLength(contents) });
  res.end(method === "HEAD" ? undefined : contents);
}

function sendPng(res, image) {
  if (!image) throw new HttpError(404, "Avatar image not found.");
  res.writeHead(200, { "Content-Type": "image/png", "Content-Length": image.length });
  res.end(Buffer.from(image));
}

function makeServer({ store, origin, trustedProxies = new Set(), sendDeletionRequest, mailPreview = false, avatarMode = "off", renderAvatar, avatarTimeout,
  now = Date.now, familyPicnic = false, pilotProvider, interpretBrief, recommendGame, chooseLesson, runPilotJobs = true }) {
  const secure = origin.startsWith("https:");
  const pilot = store.pilot;
  if (pilot && !pilot.allowSoundFixtures) require("../scripts/check-sound-approvals").checkSoundApprovals();
  const avatars = renderAvatar ? createAvatarDrafts({
    render: renderAvatar, now, renderTimeout: avatarTimeout, draftLifetime: pilot ? 24 * 60 * 60 * 1000 : undefined,
    canUse: pilot && (async childId => {
      await reconcileRemovals();
      return store.childExists(childId) && pilot.consent(childId, "photo") === "confirmed" && pilot.consent(childId, "core") === "confirmed";
    })
  }) : null;
  const worker = pilot && pilotProvider && createDeliveryWorker(pilot, pilotProvider);
  const attempts = new Map();
  const counterSecret = randomBytes(32);
  let nextCleanup = 0;
  let passwordJobs = 0;
  let verificationTime = 300;

  async function checkPasswordCapacity(operation, ...args) {
    if (passwordJobs >= 4) throw new HttpError(429, "Sign-in is busy. Try again shortly.");
    passwordJobs++;
    try { return await operation(...args); } finally { passwordJobs--; }
  }

  function throttleClient(req, operation, limit) {
    const client = forwardedClient(req, trustedProxies);
    if (client) throttle(`client:${operation}:${client}`, limit);
  }

  function takeAttempt(key, limit) {
    const time = now();
    if (time >= nextCleanup) {
      for (const [id, entry] of attempts) if (entry.expires <= time) attempts.delete(id);
      nextCleanup = time + 15 * 60 * 1000;
    }
    let entry = attempts.get(key);
    if (!entry || entry.expires <= time) {
      entry = { count: 0, expires: time + 15 * 60 * 1000 };
      attempts.set(key, entry);
    }
    return ++entry.count <= limit;
  }

  function throttle(key, limit) {
    if (!takeAttempt(key, limit)) throw new HttpError(429, "Too many attempts. Try again in a few minutes.");
  }

  function sessionRequired(session) {
    if (!session) throw new HttpError(401, "Sign in to continue.");
    return session;
  }

  // Limit the number of anonymous counters and prevent clients from choosing colliding addresses.
  function counterKey(operation, address) {
    const bucket = createHmac("sha256", counterSecret).update(address).digest().readUInt16BE();
    return `${operation}:${bucket}`;
  }

  async function verifyLogin(req, email, password, household) {
    if (passwordJobs >= 4) throw new HttpError(429, "Sign-in is busy. Try again shortly.");
    const key = household ? `login:household:${household.id}` : counterKey("login:missing", email);
    const accountAllowed = takeAttempt(key, 12);
    const client = forwardedClient(req, trustedProxies);
    const peer = socketPeer(req) || "unknown";
    // A shared ingress has no reliable client identity. Budget dummy work on the actual
    // connection peer, while preserving access for households behind that same ingress.
    const withinBudget = client || takeAttempt(counterKey("direct-login", peer), 12);
    const allowDummy = withinBudget && passwordJobs < 2;
    const start = performance.now();
    const minimumTime = verificationTime;
    let matches = false;
    if (accountAllowed && (household?.password_hash || allowDummy)) {
      matches = await checkPasswordCapacity(passwordMatches, password, household?.password_hash);
      verificationTime = Math.min(1000, Math.ceil(performance.now() - start));
    }
    if (matches) return key;
    // Keep rejected credentials on a comparable response schedule when dummy work is shed.
    const remaining = minimumTime - (performance.now() - start);
    if (remaining > 0) await delay(remaining);
    throw new HttpError(401, "Email or password is incorrect.");
  }

  function parentRequired(session) {
    sessionRequired(session);
    if (session.parent_until <= now()) throw new HttpError(403, "Enter the caregiver password to continue.");
    return session;
  }

  function verifiedParent(session) {
    parentRequired(session);
    if (pilot && !pilot.account(session.household_id).emailVerified) throw new HttpError(403, "Verify your caregiver email to continue.");
    return session;
  }

  const coPlay = pilot && familyPicnic && require("./family-picnic").familyPicnics({
    store, origin, now, HttpError, json, jsonBody, verifiedParent, throttle, reconcileRemovals
  });
  const pilotApi = pilot && makePilotApi({
    familyPicnicOffer: coPlay ? coPlay.offer : undefined,
    store, origin, HttpError, json, jsonBody, sessionRequired, parentRequired, verifiedParent, throttle,
    passwordHash: password => checkPasswordCapacity(passwordHash, password), credentialPassword, emailAddress,
    throttleClient, allowRecovery: householdId => takeAttempt(`recovery:${householdId}`, 4),
    reconcileRemovals, interpretBrief, recommendGame, chooseLesson
  });

  pilot?.onRemovals(rows => {
    for (const row of rows) {
      if (row.child_id) avatars?.discard(row.child_id);
      else avatars?.discardWhere(childId => !store.childExists(childId));
    }
  });

  async function reconcileRemovals() {
    try {
      await pilot?.reconcile();
    } catch {
      throw new HttpError(503, "Pilot data is temporarily unavailable.");
    }
  }

  function photoAllowed(session, childId) {
    if (pilot && (pilot.consent(childId, "photo") !== "confirmed" || pilot.consent(childId, "core") !== "confirmed")) {
      throw new HttpError(403, "Confirm both core and photo consent before creating an avatar.");
    }
  }

  function avatarStatus(childId) {
    const version = store.avatarVersion(childId);
    const draft = avatars?.get(childId);
    const base = `/api/avatars/${childId}`;
    return {
      mode: avatarMode,
      savedVersion: version,
      savedUrl: version ? `${base}/saved/${version}` : null,
      draftId: draft?.id || null,
      status: draft?.status || (pilot && avatars?.isExpired(childId) ? "expired" : "empty"),
      previewId: draft?.previewId || null,
      previewUrl: draft?.previewId ? `${base}/preview/${draft.previewId}` : null
    };
  }

  async function handleAvatar(req, res, [, childId, action, version], token) {
    const session = verifiedParent(store.sessionFor(token));
    if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
    if (req.method === "GET") {
      if (!action) return json(res, 200, avatarStatus(childId));
      if (action === "preview" && version) return sendPng(res, avatars?.preview(childId, version));
      if (action === "saved" && version) return sendPng(res, store.avatarImage(childId, version));
    }
    if (req.method !== "POST" || version) throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from snapdly.");

    if (action === "photo") {
      photoAllowed(session, childId);
      if (!avatars) throw new HttpError(503, "Avatar generation is unavailable.");
      if (!PHOTO_TYPES.has(req.headers["content-type"])) throw new HttpError(415, "Choose a JPEG, PNG, or WebP photo.");
      if (Number(req.headers["content-length"]) > MAX_PHOTO_BYTES) throw new HttpError(413, "Choose a photo under 10 MB.");
      throttle(`avatars:${session.household_id}`, 12);
      const id = avatars.reserve(childId);
      let source;
      try {
        source = await normalizePhoto(await readBody(req, MAX_PHOTO_BYTES));
        parentRequired(store.sessionFor(token));
        await reconcileRemovals();
        verifiedParent(store.sessionFor(token));
        if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
        photoAllowed(session, childId);
        avatars.start(childId, id, source);
      } catch (error) {
        source?.fill(0);
        avatars.cancel(childId, id);
        throw error;
      }
      return json(res, 202, avatarStatus(childId));
    }

    const body = await jsonBody(req);
    await reconcileRemovals();
    verifiedParent(store.sessionFor(token));
    if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
    switch (action) {
      case "regenerate":
        photoAllowed(session, childId);
        if (!avatars) throw new HttpError(503, "Avatar generation is unavailable.");
        throttle(`avatars:${session.household_id}`, 12);
        avatars.regenerate(childId, body.draftId);
        return json(res, 202, avatarStatus(childId));
      case "approve": {
        photoAllowed(session, childId);
        const preview = avatars?.preview(childId, body.previewId);
        if (!preview) throw new HttpError(409, "Choose the current preview before saving.");
        store.saveAvatar(childId, body.previewId, preview);
        avatars.discard(childId);
        return json(res, 200, avatarStatus(childId));
      }
      case "discard":
        avatars?.cancel(childId, body.draftId);
        return json(res, 200, avatarStatus(childId));
      case "delete": {
        const saved = store.avatarVersion(childId);
        if (!saved || body.savedVersion !== saved) throw new HttpError(409, "The saved avatar has changed. Review it before deleting.");
        store.deleteAvatar(childId);
        avatars?.discard(childId);
        return json(res, 200, avatarStatus(childId));
      }
      default:
        throw new HttpError(404, "Page not found.");
    }
  }

  async function handleApi(req, res, pathname) {
    const token = sessionToken(req);
    if (pathname.startsWith("/api/family-picnic/")) {
      if (!coPlay) throw new HttpError(404, "Family picnic is unavailable.");
      return coPlay.request(req, res, pathname, token);
    }
    if (pilotApi && await pilotApi(req, res, pathname, token)) return;
    const avatarRoute = pathname.match(/^\/api\/avatars\/([a-f0-9-]{36})(?:\/(photo|regenerate|approve|discard|delete|preview|saved)(?:\/([a-f0-9-]{36}))?)?$/);
    if (avatarRoute) return await handleAvatar(req, res, avatarRoute, token);
    const playerAvatar = pathname.match(/^\/api\/player\/avatar\/([a-f0-9-]{36})$/);
    if (req.method === "GET" && playerAvatar) {
      const session = sessionRequired(store.sessionFor(token));
      if (pilot && (pilot.consent(session.child_id, "core") !== "confirmed" || pilot.consent(session.child_id, "photo") !== "confirmed")) {
        throw new HttpError(404, "Avatar image not found.");
      }
      return sendPng(res, session.child_id && store.avatarImage(session.child_id, playerAvatar[1]));
    }
    if (req.method === "GET" && pathname === "/api/session") {
      const session = store.sessionFor(token);
      if (!session) {
        if (token) writeSession(res, null, secure);
        return json(res, 200, pilot ? { signedIn: false, pilot: true } : { signedIn: false });
      }
      const parent = session.parent_until > now();
      const children = pilot && !parent ? pilot.pickerChildren(session.household_id)
        : store.children(session.household_id).map(({ avatar_version, ...child }) => ({ ...child, hasAvatar: Boolean(avatar_version) }));
      if (pilot) return json(res, 200, {
        signedIn: true, pilot: true, parent, familyPicnic: Boolean(coPlay),
        ...(parent ? { parentUntil: session.parent_until, serverTime: now() } : {}), avatarMode: parent ? avatarMode : "off",
        childId: session.child_id, deviceId: session.device_id, kind: session.device_kind,
        ...pilot.account(session.household_id),
        children: parent ? children.map(pilot.describeChild) : children
      });
      return json(res, 200, { signedIn: true, parent, avatarMode: parent ? avatarMode : "off", children });
    }

    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from snapdly.");
    const body = await jsonBody(req);
    await reconcileRemovals();
    const session = store.sessionFor(token);

    switch (pathname) {
      case "/api/register": {
        throttleClient(req, "register", 12);
        const email = emailAddress(body.email);
        const password = credentialPassword(body.password, true);
        if (!store.inviteAvailable(body.invite, pilot ? email : undefined)) throw new HttpError(400, "This invitation is invalid, expired, or already used. Sign in if you have an account, or ask the organizer for a fresh invitation.");
        throttle(`register:${email}`, 12);
        if (pilot && body.timeZone && !validZone(body.timeZone)) throw new HttpError(400, "Choose a valid time zone.");
        const householdId = store.redeemInvite(body.invite, email, await checkPasswordCapacity(passwordHash, password), pilot ? email : undefined);
        if (!householdId) throw new HttpError(409, "This invite could not be used. If you already have an account, sign in.");
        if (pilot) {
          pilot.registerHousehold(householdId, body.timeZone || "UTC");
          pilot.issueAccountLink(householdId, email, "verify", origin);
        }
        writeSession(res, store.startSession(householdId, now() + unlockLifetime, token, deviceMetadata(req, body)), secure);
        return json(res, 201, { ok: true });
      }
      case "/api/login": {
        throttleClient(req, "login", 30);
        const email = emailAddress(body.email);
        const password = credentialPassword(body.password);
        const household = store.householdByEmail(email);
        const key = await verifyLogin(req, email, password, household);
        if (pilot) await reconcileRemovals();
        const current = store.householdByEmail(email);
        if (!current || current.id !== household.id || current.password_hash !== household.password_hash
          || pilot?.recoveryRequired(current.id)) throw new HttpError(401, "Email or password is incorrect.");
        if (pilot) pilot.registerHousehold(household.id, "UTC");
        const newToken = store.startSession(household.id, pilot ? now() + unlockLifetime : 0, token, deviceMetadata(req, body), household.password_hash);
        if (!newToken) throw new HttpError(401, "Email or password is incorrect.");
        attempts.delete(key);
        writeSession(res, newToken, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/logout": {
        store.endSession(token);
        writeSession(res, null, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/parent/unlock": {
        sessionRequired(session);
        const key = `unlock:${session.household_id}`;
        throttle(key, 12);
        const password = credentialPassword(body.password);
        const household = store.householdByEmail(session.email);
        if (!await checkPasswordCapacity(passwordMatches, password, household?.password_hash)) throw new HttpError(403, "The caregiver password is incorrect.");
        await reconcileRemovals();
        const newToken = store.switchSession(session, null, now() + unlockLifetime);
        if (!newToken) throw new HttpError(401, "Sign in to continue.");
        attempts.delete(key);
        writeSession(res, newToken, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/parent/lock": {
        sessionRequired(session);
        const newToken = store.switchSession(session, null, 0);
        if (!newToken) throw new HttpError(401, "Sign in to continue.");
        writeSession(res, newToken, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/children": {
        verifiedParent(session);
        if (typeof body.nickname !== "string" || [...body.nickname.trim()].length > 32 || !CHILD_ICONS.includes(body.icon)) {
          throw new HttpError(400, "Choose a picture and enter a nickname of up to 32 characters.");
        }
        if (pilot && body.ageConfirmed !== true) throw new HttpError(400, "Confirm the child is four at enrollment.");
        if (pilot && body.nickname.trim()) throw new HttpError(400, "Start with a profile picture. Add the child's nickname after core consent is confirmed.");
        const child = store.addChild(session.household_id, body.nickname.trim(), body.icon);
        if (!child) throw new HttpError(409, "Finish or remove an existing child setup before starting another.");
        return json(res, 201, child);
      }
      case "/api/player/select": {
        sessionRequired(session);
        const child = typeof body.childId === "string" && store.child(session.household_id, body.childId);
        if (!child) throw new HttpError(404, "Child profile not found.");
        if (pilot) {
          if (pilot.consent(child.id, "core") !== "confirmed") throw new HttpError(403, "Core consent is awaiting confirmation.");
        }
        const newToken = store.switchSession(session, child.id, 0);
        if (!newToken) throw new HttpError(401, "Sign in to continue.");
        writeSession(res, newToken, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/player/difficulty": {
        sessionRequired(session);
        if (!session.child_id || session.child_id !== body.childId) throw new HttpError(409, "Choose your child profile again.");
        if (pilot && pilot.consent(session.child_id, "core") !== "confirmed") throw new HttpError(403, "Core consent is awaiting confirmation.");
        if (pilot?.access(session).plan === "free") throw new HttpError(403, "Free play uses fixed difficulty.");
        if (!gameIds.includes(body.game) || !levels.includes(body.level)) throw new HttpError(400, "Choose a valid difficulty.");
        store.saveDifficulty(session.child_id, body.game, body.level);
        return json(res, 200, { ok: true });
      }
      case "/api/deletion-requests": {
        if (pilot) throw new HttpError(404, "Open Account to submit a privacy request.");
        parentRequired(session);
        if (body.scope !== "child" && body.scope !== "household") throw new HttpError(400, "Choose what you want to remove.");
        let childId = null;
        if (body.scope === "child") {
          const child = typeof body.childId === "string" && store.child(session.household_id, body.childId);
          if (!child) throw new HttpError(404, "Child profile not found.");
          childId = child.id;
        }
        if (!sendDeletionRequest) throw new HttpError(503, "Email delivery is unavailable. Check with the pilot organizer or try again later.");
        const target = `${mailPreview ? "preview:" : ""}${childId || "household"}`;
        const { id, state } = store.beginDeletionRequest(session.household_id, target);
        if (state === "pending") throw new HttpError(409, "This request is being sent. Check again in a moment.");
        if (state === "sent") return json(res, 200, { ok: true, alreadySent: true, preview: mailPreview });
        try {
          await sendDeletionRequest({ id, caregiverEmail: session.email, householdId: session.household_id, childId });
        } catch {
          store.finishDeletionRequest(id, "failed");
          throw new HttpError(502, "The email could not be sent. Please try again.");
        }
        store.finishDeletionRequest(id, "sent");
        return json(res, 201, { ok: true, preview: mailPreview });
      }
      default:
        throw new HttpError(404, "Page not found.");
    }
  }

  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", [
      "default-src 'self'", "style-src 'self' 'unsafe-inline'",
      "media-src 'self' blob:", "font-src 'self'", "img-src 'self' data: blob:",
      "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"
    ].join("; "));
    try {
      const pathname = new URL(req.url, origin).pathname;
      if (pathname.startsWith("/api/")) {
        await reconcileRemovals();
        return await handleApi(req, res, pathname);
      }
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(404, "Page not found.");
      if (pathname === "/discover") return await sendFile(res, "public/discover.html", req.method);
      if (pathname === "/discover.css" || pathname === "/discover.js") {
        return await sendFile(res, "public" + pathname, req.method);
      }
      if (pathname === "/join") return await sendFile(res, "family.html", req.method);
      if (coPlay && pathname === "/family-picnic") return await sendFile(res, "family-picnic.html", req.method);
      if (pathname === "/" || (pilot && ["/privacy", "/account-deletion"].includes(pathname))
        || (pilot && pathname.startsWith("/reports/") && UUID.test(pathname.slice(9)))) {
        return await sendFile(res, "family.html", req.method);
      }
      if (pathname === "/games" || pathname === "/index.html") {
        await reconcileRemovals();
        const session = store.sessionFor(sessionToken(req));
        const player = session?.child_id && store.child(session.household_id, session.child_id);
        if (!player || (pilot && pilot.consent(player.id, "core") !== "confirmed")) {
          res.writeHead(302, { Location: pilot ? "/?tablet=1" : "/" });
          return res.end();
        }
        const version = store.avatarVersion(player.id);
        const free = pilot?.access(session).plan === "free";
        const gameState = { childId: player.id, difficulty: free ? {} : store.preferences(player.id) };
        if (pilot) gameState.pilot = !free;
        if (free) gameState.allowSoundFixtures = pilot.allowSoundFixtures === true;
        if (version && (!pilot || pilot.consent(player.id, "photo") === "confirmed")) gameState.avatar = `/api/player/avatar/${version}`;
        return await sendFile(res, "index.html", req.method, gameState);
      }
      const file = pathname.slice(1);
      if (staticFiles.has(file) || /^assets\/[a-zA-Z0-9/_-]+\.(?:png|jpg|webp|svg|ico|wav|m4a|mp3|woff2)$/.test(file)) {
        res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
        return await sendFile(res, file, req.method);
      }
      throw new HttpError(404, "Page not found.");
    } catch (error) {
      if (error instanceof HttpError || error instanceof AvatarError) return json(res, error.status, { error: error.message });
      console.error("snapdly request failed", error.code || error.name);
      return json(res, 500, { error: "Something went wrong. Try again." });
    }
  });
  let pilotTimer;
  if (pilot && runPilotJobs) {
    let nextMaintenance = 0;
    let active = false;
    pilotTimer = setInterval(async () => {
      if (active) return;
      active = true;
      try {
        await reconcileRemovals();
        pilot.advanceProgress(origin);
        if (now() >= nextMaintenance) {
          pilot.closeWeeks(origin);
          pilot.expire(origin);
          nextMaintenance = now() + 30_000;
        }
        await worker?.drain();
      } catch (error) {
        console.error("snapdly pilot worker failed", error.code || error.name);
      } finally {
        active = false;
      }
    }, 1_000);
    pilotTimer.unref();
  }
  server.once("close", () => { clearInterval(pilotTimer); if (coPlay) coPlay.close(); avatars?.close(); });
  return server;
}

async function main() {
  process.umask(0o077);
  const config = settings();
  const resend = config.mail.resend && createResendProvider(config.mail.resend);
  const store = openStore(config.database, Date.now, config.pilot);
  try {
    await store.pilot?.reconcile();
  } catch (error) {
    store.close();
    resend?.close();
    throw error;
  }
  const server = makeServer({
    store, familyPicnic: config.familyPicnic,
    origin: config.origin,
    trustedProxies: config.trustedProxies,
    sendDeletionRequest: deletionMailer(config.mail),
    mailPreview: Boolean(config.mail.previewDir),
    avatarMode: config.avatar.mode,
    renderAvatar: avatarRenderer(config.avatar),
    avatarTimeout: config.avatar.timeout,
    interpretBrief: localBriefInterpreter(config.pilot?.inferenceOrigin, fetch, config.pilot?.inferenceToken),
    chooseLesson: config.pilot && require("../services/lesson-bedrock").lessonBedrock(process.env),
    recommendGame: localGameRecommender(config.pilot?.inferenceOrigin, fetch, config.pilot?.inferenceToken),
    pilotProvider: config.pilot && (resend || (
      config.mail.previewDir ? previewProvider(config.mail.previewDir)
        : config.mail.localOrigin && localMailProvider(config.mail.localOrigin, config.mail.localToken)
    ))
  });
  server.listen(config.port, config.host, () => console.log(`snapdly is ready at ${config.origin}`));
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close(() => {
    store.close();
    resend?.close();
  }));
}

if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = { makeServer };
