"use strict";

const { resolve } = require("node:path");

function settings(env = process.env) {
  const port = Number(env.PORT || 8766);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid port.");
  const host = env.HOST || "127.0.0.1";
  const origin = new URL(env.BEACH_DAY_ORIGIN || `http://127.0.0.1:${port}`);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && loopback && env.NODE_ENV !== "production")) {
    throw new Error("BEACH_DAY_ORIGIN must use HTTPS outside local development.");
  }
  if (origin.href !== `${origin.origin}/`) throw new Error("BEACH_DAY_ORIGIN must contain only the site origin.");
  if (env.MAIL_PREVIEW_DIR && (!loopback || env.NODE_ENV === "production" || env.SMTP_URL)) {
    throw new Error("MAIL_PREVIEW_DIR is for local development without an SMTP relay.");
  }
  const avatarMode = env.BEACH_DAY_AVATARS || "off";
  if (!["off", "sample", "openai"].includes(avatarMode)) throw new Error("BEACH_DAY_AVATARS must be off, sample, or openai.");
  if (avatarMode === "sample" && (!loopback || env.NODE_ENV === "production")) {
    throw new Error("Sample avatar generation is for local development.");
  }
  if (avatarMode === "openai" && (!env.OPENAI_API_KEY || env.BEACH_DAY_AVATAR_ZDR_CONFIRMED !== "1")) {
    throw new Error("Live avatar generation requires an OpenAI key from a Zero Data Retention project and BEACH_DAY_AVATAR_ZDR_CONFIRMED=1.");
  }
  return {
    host,
    port,
    origin: origin.origin,
    database: resolve(env.BEACH_DAY_DB || ".beachday/households.sqlite"),
    avatar: { mode: avatarMode, apiKey: avatarMode === "openai" ? env.OPENAI_API_KEY : undefined },
    mail: {
      url: env.SMTP_URL,
      from: env.MAIL_FROM,
      to: env.DELETION_REQUEST_TO,
      previewDir: env.MAIL_PREVIEW_DIR && resolve(env.MAIL_PREVIEW_DIR)
    }
  };
}

module.exports = { settings };
