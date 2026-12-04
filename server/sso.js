"use strict";

const { createHash, createHmac, randomBytes } = require("node:crypto");
const { validZone } = require("./pilot-store");
const { deviceMetadata } = require("./pilot-http");

const providers = {
  google: {
    label: "Google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    profile: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid email",
    prompt: "select_account"
  },
  microsoft: {
    label: "Microsoft",
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    profile: "https://graph.microsoft.com/oidc/userinfo",
    scope: "openid email",
    prompt: "select_account"
  },
  facebook: {
    label: "Facebook",
    authorize: "https://www.facebook.com/v23.0/dialog/oauth",
    token: "https://graph.facebook.com/v23.0/oauth/access_token",
    profile: "https://graph.facebook.com/v23.0/me",
    scope: "email"
  }
};

const opaque = () => randomBytes(32).toString("base64url");
const digest = value => createHash("sha256").update(value).digest("base64url");
const validToken = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const lifetime = 10 * 60_000;

function ssoSettings(env) {
  return Object.fromEntries(Object.keys(providers).flatMap(provider => {
    const prefix = `SNAPDLY_SSO_${provider.toUpperCase()}`;
    const clientId = env[`${prefix}_CLIENT_ID`];
    const secret = env[`${prefix}_CLIENT_SECRET`];
    if (Boolean(clientId) !== Boolean(secret)) throw new Error(`Set both ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET.`);
    return clientId ? [[provider, { clientId, secret }]] : [];
  }));
}

function returnPath(value, kind) {
  if (kind === "tablet") return "/?tablet=1";
  if (typeof value !== "string") return "/";
  if (/^\/reports\/[a-f\d-]{36}$/i.test(value) || /^\/\?view=(?:reports|children|devices|account)$/.test(value)) return value;
  return "/";
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

async function readIdentity(provider, config, attempt, code, request) {
  const info = providers[provider];
  const form = new URLSearchParams({
    grant_type: "authorization_code", client_id: config.clientId, client_secret: config.secret,
    code, redirect_uri: attempt.callback
  });
  if (attempt.verifier) form.set("code_verifier", attempt.verifier);
  const facebook = provider === "facebook";
  const token = await request(info.token, {
    method: "POST", body: form,
    redirect: "error", signal: AbortSignal.timeout(8000)
  });
  if (!token.ok) throw new Error("Token request failed");
  const { access_token: accessToken } = await token.json();
  if (typeof accessToken !== "string" || !accessToken) throw new Error("Missing access token");
  const profile = new URL(info.profile);
  if (facebook) {
    profile.searchParams.set("fields", "id,email");
    profile.searchParams.set("appsecret_proof", createHmac("sha256", config.secret).update(accessToken).digest("hex"));
  }
  const response = await request(profile.href, {
    headers: { Authorization: `Bearer ${accessToken}` }, redirect: "error", signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("Profile request failed");
  const data = await response.json();
  const subject = facebook ? data.id : data.sub;
  if (typeof subject !== "string" || !subject || subject.length > 255) throw new Error("Missing provider identity");
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  return { provider, subject, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null };
}

function makeSso({ store, origin, now, configurations = {}, synthetic, request = fetch,
  HttpError, json, jsonBody, throttleClient, sessionToken, reconcileRemovals, openSession }) {
  const attempts = new Map();
  const pairings = new Map();
  const available = Object.entries(providers).filter(([id]) => Object.hasOwn(configurations, id));
  const browserCookie = "snapdly_sso";
  const cookie = req => (req.headers.cookie || "").match(/(?:^|;\s*)snapdly_sso=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  const secure = origin.startsWith("https:") ? "; Secure" : "";

  function reserve(map, key, value) {
    for (const [id, item] of map) if (item.expires <= now()) map.delete(id);
    if (map.size >= 2048) throw new HttpError(503, "Sign-in is busy. Try again in a few minutes.");
    map.set(key, { ...value, expires: now() + lifetime });
  }

  return async function sso(req, res, path) {
    if (req.method === "GET" && path === "/api/auth/providers") {
      return json(res, 200, {
        providers: (available.length ? available : Object.entries(providers)).map(([id, { label }]) => ({
          id, label, enabled: Object.hasOwn(configurations, id)
        })),
        origin
      });
    }
    const match = path.match(/^\/api\/auth\/([a-z]+)\/callback$/);
    if (req.method === "GET" && match) {
      const query = new URL(req.url, origin).searchParams;
      const state = query.get("state");
      const attempt = attempts.get(state);
      if (!attempt || attempt.provider !== match[1] || attempt.browser !== cookie(req)) return redirect(res, "/?auth=expired");
      attempts.delete(state);
      const errorPath = attempt.pairing ? "/?connect=1" : attempt.returnTo;
      const finish = error => redirect(res, `${errorPath}${errorPath.includes("?") ? "&" : "?"}auth=${error}` + (attempt.invite ? `#invite=${attempt.invite}` : ""));
      const code = query.get("code");
      if (now() >= attempt.expires) return finish("expired");
      if (!code || query.has("error")) return finish("failed");
      let identity;
      try {
        identity = await readIdentity(attempt.provider, configurations[attempt.provider], attempt, code, request);
      } catch {
        return finish("failed");
      }
      if (attempt.pairing) {
        const current = pairings.get(attempt.pairing);
        if (!current || current.expires <= now() || current.auth) return finish("expired");
        current.auth = { identity, invite: attempt.invite || current.invite };
        return redirect(res, "/?connect=1&auth=connected");
      }
      await reconcileRemovals();
      const result = store.federatedHousehold(identity, { ...attempt, origin });
      if (!result.id) return finish(result.error);
      openSession(res, result.id, attempt.previousToken, attempt.device);
      return redirect(res, attempt.returnTo);
    }

    if (req.method !== "POST") throw new HttpError(404, "Page not found.");
    if (req.headers.origin !== origin) throw new HttpError(403, "Open this request from Snapdly.");
    const body = await jsonBody(req);
    const previousToken = sessionToken(req);
    const timeZone = validZone(body.timeZone) ? body.timeZone : "UTC";
    const invite = validToken(body.invite) ? body.invite : undefined;

    if (path === "/api/auth/start") {
      const provider = body.provider;
      if (typeof provider !== "string" || !Object.hasOwn(configurations, provider) || !Object.hasOwn(providers, provider)) {
        throw new HttpError(400, "Choose an available sign-in provider.");
      }
      throttleClient(req, "sso", 45);
      const pairing = typeof body.pairing === "string" ? body.pairing.replace(/[\s-]/g, "").toUpperCase() : null;
      if (pairing) {
        const current = pairings.get(pairing);
        if (!current || current.expires <= now() || current.auth) throw new HttpError(400, "This device code expired or was already used. Start again on the tablet.");
      }
      const info = providers[provider];
      const state = opaque();
      const browser = cookie(req) || opaque();
      const callback = `${origin}/api/auth/${provider}/callback`;
      const device = deviceMetadata(req, body);
      const verifier = provider === "facebook" ? undefined : opaque();
      reserve(attempts, state, {
        provider, browser, verifier, callback, previousToken, invite, timeZone, device, pairing,
        returnTo: returnPath(body.returnTo, device.kind)
      });
      const url = new URL(info.authorize);
      url.search = new URLSearchParams({
        response_type: "code", client_id: configurations[provider].clientId, redirect_uri: callback, scope: info.scope, state,
        ...(info.prompt && { prompt: info.prompt }),
        ...(verifier && { code_challenge: digest(verifier), code_challenge_method: "S256" })
      });
      res.setHeader("Set-Cookie", `${browserCookie}=${browser}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secure}`);
      return json(res, 200, { url: url.href });
    }
    if (path === "/api/auth/pair" && available.length) {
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

module.exports = { makeSso, ssoSettings, fixtureSubject: digest };
