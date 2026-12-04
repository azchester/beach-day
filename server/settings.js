"use strict";
const { trustedProxyAddresses } = require("./client-address");

const { resolve } = require("node:path");
const { localDataPath } = require("./local-data");
const { isUuid } = require("./pilot-evidence");
const { accountMailKey } = require("./account-mail");
const { token } = require("../services/local-http");
const { ssoSettings } = require("./sso");

function localOrigin(value, variable) {
  if (!value) return undefined;
  const url = new URL(value);
  if (!["127.0.0.1", "[::1]"].includes(url.hostname) || url.href !== `${url.origin}/`
    || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${variable} must be an origin bound to a numeric loopback address.`);
  }
  return url.origin;
}

function settings(env = process.env) {
  const port = Number(env.PORT || 8766);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid port.");
  const host = env.HOST || "127.0.0.1";
  const origin = new URL(env.SNAPDLY_ORIGIN || env.BEACH_DAY_ORIGIN || `http://127.0.0.1:${port}`);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  const enabled = env.SNAPDLY_PILOT === "1";
  const synthetic = env.SNAPDLY_SYNTHETIC === "1";
  const localRemovals = enabled && env.SNAPDLY_LOCAL_REMOVALS === "1";
  const syntheticHttps = enabled && synthetic && origin.protocol === "https:" &&
    env.SNAPDLY_SYNTHETIC_HTTPS_ORIGIN === origin.origin && ["127.0.0.1", "::1"].includes(host);
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && loopback && env.NODE_ENV !== "production")) {
    throw new Error("SNAPDLY_ORIGIN must use HTTPS outside local development.");
  }
  if (origin.href !== `${origin.origin}/`) throw new Error("SNAPDLY_ORIGIN must contain only the site origin.");
  if (env.MAIL_PREVIEW_DIR && ((!loopback && !syntheticHttps) || env.NODE_ENV === "production" || env.SMTP_URL)) {
    throw new Error("MAIL_PREVIEW_DIR is for local development without an SMTP relay.");
  }
  const avatarMode = env.SNAPDLY_AVATARS || env.BEACH_DAY_AVATARS || "off";
  if (!["off", "sample", "local"].includes(avatarMode)) throw new Error("SNAPDLY_AVATARS must be off, sample, or local.");
  if (enabled && avatarMode === "sample" && !synthetic) throw new Error("Sample avatars require a synthetic pilot.");
  let remoteLedger;
  let mailKey;
  let emailPlusDelayMs;
  if (enabled) {
    const method = env.SNAPDLY_CONSENT_METHOD || "signed-form";
    if (!["signed-form", "email-plus"].includes(method)) throw new Error("Choose signed-form or email-plus for SNAPDLY_CONSENT_METHOD.");
    if (method === "email-plus") {
      const hours = Number(env.SNAPDLY_EMAIL_PLUS_DELAY_HOURS);
      if (!Number.isFinite(hours) || hours <= 0 || hours >= 30 * 24) {
        throw new Error("Set SNAPDLY_EMAIL_PLUS_DELAY_HOURS to the approved positive delay within the 30-day submission lifetime.");
      }
      emailPlusDelayMs = Math.ceil(hours * 3_600_000);
    }
    if (!synthetic || env.SNAPDLY_ACCOUNT_MAIL_KEY) mailKey = accountMailKey(env.SNAPDLY_ACCOUNT_MAIL_KEY);
    if (env.SNAPDLY_ACCOUNT_MAIL_KEY && env.SNAPDLY_BACKUP_KEY &&
      env.SNAPDLY_ACCOUNT_MAIL_KEY.toLowerCase() === env.SNAPDLY_BACKUP_KEY.toLowerCase()) {
      throw new Error("Use different keys for account mail and backups.");
    }
    if (localRemovals && (env.SNAPDLY_REMOVAL_ORIGIN || method !== "signed-form" ||
        !["127.0.0.1", "::1"].includes(host))) {
      throw new Error("Local removal records require a loopback pilot with signed-form consent and no remote authority.");
    }
    if ((!synthetic && !localRemovals) || env.SNAPDLY_REMOVAL_ORIGIN) {
      const removalOrigin = localOrigin(env.SNAPDLY_REMOVAL_ORIGIN, "SNAPDLY_REMOVAL_ORIGIN");
      if (!removalOrigin || !isUuid(env.SNAPDLY_REMOVAL_ID)) {
        throw new Error("Set SNAPDLY_REMOVAL_ORIGIN and SNAPDLY_REMOVAL_ID for the off-host removal authority.");
      }
      remoteLedger = {
        origin: removalOrigin, id: env.SNAPDLY_REMOVAL_ID,
        readToken: token(env.SNAPDLY_REMOVAL_READ_TOKEN, "SNAPDLY_REMOVAL_READ_TOKEN"),
        writeToken: env.SNAPDLY_REMOVAL_WRITE_TOKEN && token(env.SNAPDLY_REMOVAL_WRITE_TOKEN, "SNAPDLY_REMOVAL_WRITE_TOKEN")
      };
      if (remoteLedger.readToken === remoteLedger.writeToken) throw new Error("Use separate removal read and write credentials.");
    }
  }
  if (synthetic && ((!loopback && !syntheticHttps) || env.NODE_ENV === "production" || env.SMTP_URL)) {
    throw new Error("Synthetic pilot mode requires loopback or an explicitly configured HTTPS test origin without an SMTP relay.");
  }
  const inferenceOrigin = localOrigin(env.SNAPDLY_INFERENCE_ORIGIN, "SNAPDLY_INFERENCE_ORIGIN");
  const inferenceToken = env.SNAPDLY_INFERENCE_TOKEN;
  const avatarOrigin = localOrigin(env.SNAPDLY_AVATAR_ORIGIN, "SNAPDLY_AVATAR_ORIGIN") || inferenceOrigin;
  if ((inferenceOrigin || avatarOrigin) && (typeof inferenceToken !== "string" || !/^[\x21-\x7e]{32,}$/.test(inferenceToken))) {
    throw new Error("Set SNAPDLY_INFERENCE_TOKEN to an ASCII token of at least 32 characters.");
  }
  if (avatarMode === "local" && !avatarOrigin) throw new Error("Local avatars require SNAPDLY_INFERENCE_ORIGIN or SNAPDLY_AVATAR_ORIGIN.");
  const avatarTimeout = env.SNAPDLY_AVATAR_RENDER_TIMEOUT_MS && Number(env.SNAPDLY_AVATAR_RENDER_TIMEOUT_MS);
  const maxAvatarMinutes = enabled ? 40 : 19;
  if (env.SNAPDLY_AVATAR_RENDER_TIMEOUT_MS && (!Number.isInteger(avatarTimeout) || avatarTimeout < 1 || avatarTimeout > maxAvatarMinutes * 60_000)) {
    throw new Error(`SNAPDLY_AVATAR_RENDER_TIMEOUT_MS must be a positive integer of at most ${maxAvatarMinutes} minutes.`);
  }
  const mailOrigin = localOrigin(env.SNAPDLY_MAIL_ORIGIN, "SNAPDLY_MAIL_ORIGIN");
  if (mailOrigin && !env.SNAPDLY_MAIL_TOKEN) throw new Error("Local mail requires SNAPDLY_MAIL_TOKEN.");
  const relayPreview = env.SNAPDLY_SYNTHETIC_MAIL_RELAY === "1";
  if (relayPreview && (!synthetic || !mailOrigin || env.MAIL_PREVIEW_DIR)) {
    throw new Error("Use the synthetic mail relay with a loopback relay origin and no in-process preview directory.");
  }
  if (synthetic && mailOrigin && !relayPreview) throw new Error("Synthetic mode uses preview mail.");
  const databasePath = env.SNAPDLY_DB || env.BEACH_DAY_DB;
  const database = databasePath ? resolve(databasePath) : localDataPath("households.sqlite");
  const ledgerPath = env.SNAPDLY_REMOVAL_LEDGER ? resolve(env.SNAPDLY_REMOVAL_LEDGER)
    : localRemovals ? `${database}.removals` : undefined;
  if (ledgerPath === database) throw new Error("The removal ledger must be a separate file from the application database.");
  const resend = enabled && env.SNAPDLY_RESEND_FROM ? {
    from: env.SNAPDLY_RESEND_FROM,
    apiKey: token(env.RESEND_API_KEY, "RESEND_API_KEY"),
    database: resolve(env.SNAPDLY_RESEND_DATABASE || `${database}.mail`)
  } : null;
  if (resend && (synthetic || mailOrigin || env.MAIL_PREVIEW_DIR || env.SMTP_URL)) {
    throw new Error("Direct Resend sending requires the live pilot and replaces other mail transport settings.");
  }
  if (resend && [database, ledgerPath].includes(resend.database)) {
    throw new Error("Use a separate Resend receipt database.");
  }
  if (avatarMode === "sample" && ((!loopback && !syntheticHttps) || env.NODE_ENV === "production")) {
    throw new Error("Sample avatar generation is for local development.");
  }
  return {
    host,
    trustedProxies: trustedProxyAddresses(env.SNAPDLY_TRUSTED_PROXY_IPS),
    port,
    origin: origin.origin,
    database,
    familyPicnic: enabled && env.SNAPDLY_FAMILY_PICNIC === "1",
    ssoProviders: ssoSettings(env),
    pilot: enabled ? {
      synthetic,
      ledgerPath, remoteLedger, localRemovals, mailKey, inferenceOrigin, inferenceToken, emailPlusDelayMs
    } : null,
    avatar: {
      mode: avatarMode, localOrigin: avatarOrigin, localToken: inferenceToken, timeout: avatarTimeout || undefined
    },
    mail: {
      url: env.SMTP_URL,
      from: env.MAIL_FROM,
      to: env.DELETION_REQUEST_TO,
      previewDir: env.MAIL_PREVIEW_DIR && resolve(env.MAIL_PREVIEW_DIR),
      localOrigin: mailOrigin,
      localToken: mailOrigin ? env.SNAPDLY_MAIL_TOKEN : undefined,
      resend
    }
  };
}

module.exports = { settings };
