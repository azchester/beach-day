"use strict";

const { isAbsolute } = require("node:path");
const { settings } = require("../../server/settings");
const { address, token, origin } = require("../../services/local-http");

function check(role, env) {
  function required(name) {
    const value = env[name];
    if (!value?.trim()) throw new Error("Set " + name + " in the private " + role + " environment.");
    return value;
  }
  function privatePath(name) {
    if (!isAbsolute(required(name))) throw new Error(name + " must name an absolute durable path.");
  }
  if (env.NODE_ENV !== "production" || env.SNAPDLY_SYNTHETIC === "1" || env.MAIL_PREVIEW_DIR || env.SMTP_URL) {
    throw new Error("Release units require production settings and a live relay configuration.");
  }
  if (role === "app") {
    if (env.SNAPDLY_PILOT !== "1") throw new Error("Set SNAPDLY_PILOT=1 for the pilot app.");
    const config = settings(env);
    if (config.origin === "https://pilot.example.invalid" || !env.SNAPDLY_ORIGIN) throw new Error("Set the approved public SNAPDLY_ORIGIN.");
    address(config.host, config.port, 8766);
    if (!config.mail.localOrigin) throw new Error("Set SNAPDLY_MAIL_ORIGIN for the approved mail relay.");
    if (env.SNAPDLY_REMOVAL_WRITE_TOKEN || env.SNAPDLY_BACKUP_KEY || env.SNAPDLY_RELAY_UPSTREAM_TOKEN) {
      throw new Error("Keep authority writes, backups and provider credentials in their separate services.");
    }
    privatePath("SNAPDLY_DB");
  } else if (role === "mail") {
    privatePath("SNAPDLY_RELAY_DATABASE");
    if (env.SNAPDLY_RELAY_MODE !== "live") throw new Error("Set SNAPDLY_RELAY_MODE=live for the approved adapter.");
    const bind = address(env.SNAPDLY_RELAY_HOST, env.SNAPDLY_RELAY_PORT, 8770);
    const upstream = new URL(origin(required("SNAPDLY_RELAY_UPSTREAM_ORIGIN"), "SNAPDLY_RELAY_UPSTREAM_ORIGIN"));
    if (Number(upstream.port) === bind.port) throw new Error("The mail upstream must be a separate provider adapter.");
    if (token(env.SNAPDLY_MAIL_TOKEN, "SNAPDLY_MAIL_TOKEN") === token(env.SNAPDLY_RELAY_UPSTREAM_TOKEN, "SNAPDLY_RELAY_UPSTREAM_TOKEN")) {
      throw new Error("Use separate client and upstream mail tokens.");
    }
  } else if (role === "removals") {
    privatePath("SNAPDLY_REMOVAL_LEDGER");
    privatePath("SNAPDLY_REMOVAL_WITNESS");
    if (env.SNAPDLY_REMOVAL_LEDGER === env.SNAPDLY_REMOVAL_WITNESS) throw new Error("Use separate removal and witness databases.");
    address(env.SNAPDLY_REMOVAL_HOST, env.SNAPDLY_REMOVAL_PORT, 8771);
    if (token(env.SNAPDLY_REMOVAL_READ_TOKEN, "SNAPDLY_REMOVAL_READ_TOKEN") === token(env.SNAPDLY_REMOVAL_WRITE_TOKEN, "SNAPDLY_REMOVAL_WRITE_TOKEN")) {
      throw new Error("Use separate read and write tokens.");
    }
  } else throw new Error("Choose app, mail or removals.");
}

if (require.main === module) {
  try { check(process.argv[2], process.env); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { check };
