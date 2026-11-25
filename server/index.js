"use strict";

const { createServer } = require("node:http");
const { promisify } = require("node:util");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { settings } = require("./settings");
const { openStore, CHILD_ICONS, SESSION_LIFETIME } = require("./store");
const { deletionMailer } = require("./mail");
const { AvatarError, MAX_PHOTO_BYTES, PHOTO_TYPES, normalizePhoto, avatarRenderer, createAvatarDrafts } = require("./avatars");

const root = resolve(__dirname, "..");
const cookieName = "beach_day_session";
const unlockLifetime = 15 * 60 * 1000;
const scryptAsync = promisify(scrypt);
const scryptOptions = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const dummyPasswordHash = `${"00".repeat(16)}:${"00".repeat(32)}`;
const gameIds = ["tidy", "puzzle", "path"];
const levels = ["easy", "medium", "hard"];
const staticFiles = new Set([
  "styles.css", "family.css", "family.js", "app.js", "game.js", "path.js", "puzzle.js",
  "puzzle-layout.js", "menu.js", "paint-layouts.js", "paint.js", "crayon.js", "kid.js", "sound.js", "favicon.ico"
]);
const contentTypes = {
  html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", ico: "image/x-icon"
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
  return (req.headers.cookie || "").match(/(?:^|;\s*)beach_day_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
}

function writeSession(res, token, secure) {
  const maxAge = token ? SESSION_LIFETIME / 1000 : 0;
  res.setHeader("Set-Cookie", `${cookieName}=${token || ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`);
}

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function jsonBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")) {
    throw new HttpError(415, "Use a JSON request.");
  }
  let body;
  const bytes = await readBody(req, 4096);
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

function makeServer({ store, origin, sendDeletionRequest, mailPreview = false, avatarMode = "off", renderAvatar, now = Date.now }) {
  const secure = origin.startsWith("https:");
  const avatars = renderAvatar ? createAvatarDrafts({ render: renderAvatar, now }) : null;
  const attempts = new Map();
  let nextCleanup = 0;

  function throttle(key, limit) {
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
    if (++entry.count > limit) throw new HttpError(429, "Too many attempts. Try again in a few minutes.");
  }

  function sessionRequired(session) {
    if (!session) throw new HttpError(401, "Sign in to continue.");
    return session;
  }

  function parentRequired(session) {
    sessionRequired(session);
    if (session.parent_until <= now()) throw new HttpError(403, "Enter the caregiver password to continue.");
    return session;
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
      status: draft?.status || "empty",
      previewId: draft?.previewId || null,
      previewUrl: draft?.previewId ? `${base}/preview/${draft.previewId}` : null
    };
  }

  async function handleAvatar(req, res, [, childId, action, version], token) {
    const session = parentRequired(store.sessionFor(token));
    if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
    if (req.method === "GET") {
      if (!action) return json(res, 200, avatarStatus(childId));
      if (action === "preview" && version) return sendPng(res, avatars?.preview(childId, version));
      if (action === "saved" && version) return sendPng(res, store.avatarImage(childId, version));
    }
    if (req.method !== "POST" || version) throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from Beach Day.");

    if (action === "photo") {
      if (!avatars) throw new HttpError(503, "Avatar generation is unavailable.");
      if (!PHOTO_TYPES.has(req.headers["content-type"])) throw new HttpError(415, "Choose a JPEG, PNG, or WebP photo.");
      if (Number(req.headers["content-length"]) > MAX_PHOTO_BYTES) throw new HttpError(413, "Choose a photo under 10 MB.");
      throttle(`avatars:${session.household_id}`, 12);
      const id = avatars.reserve(childId);
      let source;
      try {
        source = await normalizePhoto(await readBody(req, MAX_PHOTO_BYTES));
        parentRequired(store.sessionFor(token));
        if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
        avatars.start(childId, id, source);
      } catch (error) {
        source?.fill(0);
        avatars.cancel(childId, id);
        throw error;
      }
      return json(res, 202, avatarStatus(childId));
    }

    const body = await jsonBody(req);
    parentRequired(store.sessionFor(token));
    if (!store.child(session.household_id, childId)) throw new HttpError(404, "Child profile not found.");
    switch (action) {
      case "regenerate":
        if (!avatars) throw new HttpError(503, "Avatar generation is unavailable.");
        throttle(`avatars:${session.household_id}`, 12);
        avatars.regenerate(childId, body.draftId);
        return json(res, 202, avatarStatus(childId));
      case "approve": {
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
    const avatarRoute = pathname.match(/^\/api\/avatars\/([a-f0-9-]{36})(?:\/(photo|regenerate|approve|discard|delete|preview|saved)(?:\/([a-f0-9-]{36}))?)?$/);
    if (avatarRoute) return await handleAvatar(req, res, avatarRoute, token);
    const playerAvatar = pathname.match(/^\/api\/player\/avatar\/([a-f0-9-]{36})$/);
    if (req.method === "GET" && playerAvatar) {
      const session = sessionRequired(store.sessionFor(token));
      return sendPng(res, session.child_id && store.avatarImage(session.child_id, playerAvatar[1]));
    }
    if (req.method === "GET" && pathname === "/api/session") {
      const session = store.sessionFor(token);
      if (!session) return json(res, 200, { signedIn: false });
      const parent = session.parent_until > now();
      const children = store.children(session.household_id).map(({ avatar_version, ...child }) => ({ ...child, hasAvatar: Boolean(avatar_version) }));
      return json(res, 200, { signedIn: true, parent, avatarMode: parent ? avatarMode : "off", children });
    }

    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from Beach Day.");
    const body = await jsonBody(req);
    const session = store.sessionFor(token);
    const ip = req.socket.remoteAddress;

    switch (pathname) {
      case "/api/register": {
        throttle(`register:${ip}`, 12);
        const email = emailAddress(body.email);
        const password = credentialPassword(body.password, true);
        if (!store.inviteAvailable(body.invite)) throw new HttpError(400, "This invitation is invalid, expired, or already used.");
        const householdId = store.redeemInvite(body.invite, email, await passwordHash(password));
        if (!householdId) throw new HttpError(409, "This invite could not be used. If you already have an account, sign in.");
        writeSession(res, store.startSession(householdId, now() + unlockLifetime, token), secure);
        return json(res, 201, { ok: true });
      }
      case "/api/login": {
        throttle(`login:${ip}`, 30);
        const email = emailAddress(body.email);
        const password = credentialPassword(body.password);
        const key = `login:email:${email}`;
        throttle(key, 12);
        const household = store.householdByEmail(email);
        if (!await passwordMatches(password, household?.password_hash)) throw new HttpError(401, "Email or password is incorrect.");
        attempts.delete(key);
        writeSession(res, store.startSession(household.id, 0, token), secure);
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
        if (!await passwordMatches(password, household?.password_hash)) throw new HttpError(403, "The caregiver password is incorrect.");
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
        parentRequired(session);
        if (typeof body.nickname !== "string" || [...body.nickname.trim()].length > 32 || !CHILD_ICONS.includes(body.icon)) {
          throw new HttpError(400, "Choose a picture and enter a nickname of up to 32 characters.");
        }
        return json(res, 201, store.addChild(session.household_id, body.nickname.trim(), body.icon));
      }
      case "/api/player/select": {
        sessionRequired(session);
        const child = typeof body.childId === "string" && store.child(session.household_id, body.childId);
        if (!child) throw new HttpError(404, "Child profile not found.");
        const newToken = store.switchSession(session, child.id, 0);
        if (!newToken) throw new HttpError(401, "Sign in to continue.");
        writeSession(res, newToken, secure);
        return json(res, 200, { ok: true });
      }
      case "/api/player/difficulty": {
        sessionRequired(session);
        if (!session.child_id || session.child_id !== body.childId) throw new HttpError(409, "Choose your child profile again.");
        if (!gameIds.includes(body.game) || !levels.includes(body.level)) throw new HttpError(400, "Choose a valid difficulty.");
        store.saveDifficulty(session.child_id, body.game, body.level);
        return json(res, 200, { ok: true });
      }
      case "/api/deletion-requests": {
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
      "default-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data:",
      "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"
    ].join("; "));
    try {
      const pathname = new URL(req.url, origin).pathname;
      if (pathname.startsWith("/api/")) return await handleApi(req, res, pathname);
      if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(404, "Page not found.");
      if (pathname === "/") return await sendFile(res, "family.html", req.method);
      if (pathname === "/games" || pathname === "/index.html") {
        const session = store.sessionFor(sessionToken(req));
        const player = session?.child_id && store.child(session.household_id, session.child_id);
        if (!player) {
          res.writeHead(302, { Location: "/" });
          return res.end();
        }
        const version = store.avatarVersion(player.id);
        const gameState = { childId: player.id, difficulty: store.preferences(player.id) };
        if (version) gameState.avatar = `/api/player/avatar/${version}`;
        return await sendFile(res, "index.html", req.method, gameState);
      }
      const file = pathname.slice(1);
      if (staticFiles.has(file) || /^assets\/[a-zA-Z0-9/_-]+\.(?:png|jpg|svg|ico)$/.test(file)) {
        res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
        return await sendFile(res, file, req.method);
      }
      throw new HttpError(404, "Page not found.");
    } catch (error) {
      if (error instanceof HttpError || error instanceof AvatarError) return json(res, error.status, { error: error.message });
      console.error("Beach Day request failed", error.code || error.name);
      return json(res, 500, { error: "Something went wrong. Try again." });
    }
  });
  server.once("close", () => avatars?.close());
  return server;
}

if (require.main === module) {
  process.umask(0o077);
  const config = settings();
  const store = openStore(config.database);
  const server = makeServer({
    store,
    origin: config.origin,
    sendDeletionRequest: deletionMailer(config.mail),
    mailPreview: Boolean(config.mail.previewDir),
    avatarMode: config.avatar.mode,
    renderAvatar: avatarRenderer(config.avatar)
  });
  server.listen(config.port, config.host, () => console.log(`Beach Day is ready at ${config.origin}`));
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close(() => store.close()));
}

module.exports = { makeServer };
