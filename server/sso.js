"use strict";

const { createHash, randomBytes } = require("node:crypto");
const { validZone } = require("./pilot-store");
const { deviceMetadata } = require("./pilot-http");

const { createRemoteJWKSet, jwtVerify, customFetch } = require("jose");

// Public web configuration from the Snapdly Caregiver app registration.
const firebase = {
  projectId: "snapdly-446c3",
  apiKey: "AIzaSyCaPZaRm_3ILwm1o6e1xi8dDBGYzl3jqVg",
  authDomain: "snapdly-446c3.firebaseapp.com",
  appId: "1:412052199067:web:5923018f675e3c13a9583e"
};
const keyUrl = new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");

const opaque = () => randomBytes(32).toString("base64url");
const digest = value => createHash("sha256").update(value).digest("base64url");
const validToken = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const lifetime = 10 * 60_000;

function returnPath(value, kind) {
  if (kind === "tablet") return "/?tablet=1";
  if (typeof value !== "string") return "/";
  if (/^\/reports\/[a-f\d-]{36}$/i.test(value) || /^\/\?view=(?:reports|children|devices|account)$/.test(value)) return value;
  return "/";
}

function makeSso({ store, origin, now, synthetic, request = fetch,
  HttpError, json, jsonBody, throttleClient, sessionToken, reconcileRemovals, openSession }) {
  const pairings = new Map();
  const keys = createRemoteJWKSet(keyUrl, { [customFetch]: request });

  async function googleIdentity(token) {
    if (typeof token !== "string" || !token) throw new HttpError(401, "Sign in with Google to continue.");
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        algorithms: ["RS256"], issuer: `https://securetoken.google.com/${firebase.projectId}`,
        audience: firebase.projectId, currentDate: new Date(now()),
        requiredClaims: ["sub", "exp", "iat", "auth_time"]
      }));
    } catch (error) {
      if (error instanceof TypeError || ["ERR_JWKS_TIMEOUT", "ERR_JOSE_GENERIC"].includes(error.code)) {
        throw new HttpError(503, "Google sign-in is temporarily unavailable. Try again.");
      }
      throw new HttpError(401, "Google sign-in expired or could not be verified. Sign in again.");
    }
    const seconds = Math.floor(now() / 1000);
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (payload.firebase?.sign_in_provider !== "google.com" || payload.email_verified !== true ||
        !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128 ||
        !Number.isInteger(payload.auth_time) || payload.auth_time > seconds || seconds - payload.auth_time > lifetime / 1000 ||
        payload.iat > seconds) {
      throw new HttpError(401, "Choose a verified Google account and sign in again.");
    }
    return { provider: "firebase", subject: payload.sub, email };
  }

  function reserve(map, key, value) {
    for (const [id, item] of map) if (item.expires <= now()) map.delete(id);
    if (map.size >= 2048) throw new HttpError(503, "Sign-in is busy. Try again in a few minutes.");
    map.set(key, { ...value, expires: now() + lifetime });
  }

  return async function sso(req, res, path) {
    if (req.method === "GET" && path === "/api/auth/providers") {
      return json(res, 200, { providers: [{ id: "google", label: "Google", enabled: true }], firebase, origin });
    }
    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from Snapdly.");
    const body = await jsonBody(req, path === "/api/auth/start" ? 16384 : 4096);
    const previousToken = sessionToken(req);
    const timeZone = validZone(body.timeZone) ? body.timeZone : "UTC";
    const invite = validToken(body.invite) ? body.invite : undefined;

    if (path === "/api/auth/start") {
      if (body.provider !== "google") throw new HttpError(400, "Choose Google to sign in.");
      throttleClient(req, "sso", 45);
      const identity = await googleIdentity(body.idToken);
      if (body.pairing) {
        const code = typeof body.pairing === "string" && body.pairing.replace(/[\s-]/g, "").toUpperCase();
        const pairing = pairings.get(code);
        if (!pairing || pairing.expires <= now() || pairing.auth) {
          throw new HttpError(400, "This device code expired or was already used. Start again on the tablet.");
        }
        pairing.auth = { identity, invite: invite || pairing.invite };
        return json(res, 200, { url: "/?connect=1&auth=connected" });
      }
      await reconcileRemovals();
      const result = store.federatedHousehold(identity, { invite, timeZone, origin });
      if (!result.id) throw new HttpError(403, "Open your invitation and choose the Google account that received it.");
      const device = deviceMetadata(req, body);
      openSession(res, result.id, previousToken, device);
      return json(res, 200, { url: returnPath(body.returnTo, device.kind) });
    }
    if (path === "/api/auth/pair") {
      throttleClient(req, "pair", 30);
      const code = randomBytes(6).toString("hex").toUpperCase();
      const secret = opaque();
      reserve(pairings, code, { secretHash: digest(secret), previousToken, invite, timeZone, device: deviceMetadata(req, { kind: "tablet" }) });
      return json(res, 201, { code: code.match(/.{4}/g).join("-"), secret });
    }
    if (path === "/api/auth/claim") {
      const code = typeof body.code === "string" ? body.code.replaceAll("-", "") : "";
      const pairing = pairings.get(code);
      if (!pairing || pairing.expires <= now() || pairing.previousToken !== previousToken ||
          !validToken(body.secret) || digest(body.secret) !== pairing.secretHash) {
        throw new HttpError(400, "This device code has expired. Start again.");
      }
      if (!pairing.auth) return json(res, 200, { pending: true });
      pairings.delete(code);
      await reconcileRemovals();
      const result = store.federatedHousehold(pairing.auth.identity, { ...pairing, origin, invite: pairing.auth.invite });
      if (!result.id) throw new HttpError(403, result.error === "email"
        ? "Choose a sign-in account that shares its email address."
        : "Open your invitation and use the account that received it.");
      openSession(res, result.id, previousToken, pairing.device);
      return json(res, 200, { ok: true });
    }
    if (path === "/api/auth/synthetic" && synthetic) {
      throttleClient(req, "synthetic-sso", 90);
      const id = validToken(body.token) && store.identityHousehold("synthetic", digest(body.token));
      if (!id) throw new HttpError(401, "Invalid synthetic fixture.");
      openSession(res, id, previousToken, deviceMetadata(req, body));
      return json(res, 200, { ok: true });
    }
    throw new HttpError(404, "Page not found.");
  };
}

module.exports = { makeSso, firebase, fixtureSubject: digest };
