"use strict";

const { createServer } = require("node:http");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { once } = require("node:events");
const { address, authorize, expectType, readJson, reply, ServiceError, fail } = require("../../services/local-http");

const pages = new Map([
  ["/", ["index.html", "text/html"]], ["/staff.js", ["client.js", "text/javascript"]],
  ["/staff.css", ["dashboard.css", "text/css"]]
]);
const actions = new Map([
  ["household", 2], ["invite", 2], ["sign-out-device", 3],
  ["consent-queue", 0], ["export-form", 3], ["approve", 4], ["needs-correction", 4],
  ["privacy-queue", 0], ["export-data", 1], ["fulfill", 1]
]);
const jsonActions = new Set(["household", "consent-queue", "privacy-queue"]);
const token = () => randomBytes(32).toString("base64url");

function dashboard(operator, now = Date.now) {
  let loginCode = token();
  const bootstrapUntil = now() + 5 * 60_000;
  let session = null;
  const code = loginCode;
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    try {
      if (req.headers.host !== host) throw new ServiceError(403, "Open the staff address printed in the terminal.");
      if (req.method === "GET" && pages.has(req.url)) {
        const [file, type] = pages.get(req.url);
        res.setHeader("Content-Type", type + "; charset=utf-8");
        return res.end(readFileSync(join(__dirname, file)));
      }
      if (req.method !== "POST" || !["/session", "/action", "/logout"].includes(req.url)) {
        throw new ServiceError(404, "Page not found.");
      }
      if (req.headers.origin !== "http://" + host) throw new ServiceError(403, "Open the dashboard in its own window.");
      expectType(req, "application/json");
      if (req.url === "/session" && loginCode && now() < bootstrapUntil) {
        authorize(req, loginCode);
        const identity = operator.identity();
        loginCode = null;
        session = { key: token(), started: now(), lastUsed: now() };
        res.setHeader("X-Staff-Session-TTL", 15 * 60_000);
        return reply(res, 200, { ...identity, key: session.key });
      }
      if (!session || now() - session.started >= 60 * 60_000 || now() - session.lastUsed >= 15 * 60_000) {
        session = null;
        throw new ServiceError(401, "Start a new dashboard session from your staff terminal.");
      }
      authorize(req, session.key);
      session.lastUsed = now();
      res.setHeader("X-Staff-Session-TTL", Math.min(15 * 60_000, session.started + 60 * 60_000 - session.lastUsed));
      if (req.url === "/logout") {
        session = null;
        return reply(res, 200, {});
      }
      if (req.url === "/session") return reply(res, 200, operator.identity());
      const authenticated = session;
      const { action, args, confirmed } = await readJson(req, 4096);
      if (session !== authenticated || now() - authenticated.started >= 60 * 60_000) {
        throw new ServiceError(401, "Start a new dashboard session from your staff terminal.");
      }
      if (!actions.has(action) || !Array.isArray(args) || args.length !== actions.get(action) ||
        args.some(value => typeof value !== "string" || value.length > 320)) throw new ServiceError(400, "Check the action and fields.");
      if (["export-data", "fulfill", "sign-out-device", "approve", "needs-correction"].includes(action) && confirmed !== true) {
        throw new ServiceError(400, "Confirm the selected case and action.");
      }
      let value;
      let exportedRevision;
      try {
        exportedRevision = await operator.run(action, args, { write(data, callback) {
          value = Buffer.isBuffer(data) ? Buffer.from(data) : data;
          callback?.();
        } });
      } catch (error) {
        if (error.message.includes("operator role")) throw new ServiceError(403, "Your staff role does not grant this action.");
        if (error.message.startsWith("The reviewed submission is no longer pending.")) throw new ServiceError(409, error.message);
        if (/^(No |Provide |Verified )/.test(error.message)) throw new ServiceError(400, error.message);
        throw error;
      }
      if (action === "export-form" || action === "export-data") {
        if (action === "export-form") res.setHeader("X-Reviewed-Submission", exportedRevision);
        res.setHeader("Content-Type", action === "export-form" ? "application/pdf" : "application/json");
        res.setHeader("Content-Disposition", 'attachment; filename="' + (action === "export-form" ? "consent-form.pdf" : "verified-review.json") + '"');
        if (Buffer.isBuffer(value)) res.once("close", () => value.fill(0));
        return res.end(value);
      }
      reply(res, 200, { result: jsonActions.has(action) ? JSON.parse(value) : value.trim() });
    } catch (error) {
      fail(res, error);
    }
  });
  server.requestTimeout = 15_000;
  return { server, code };
}

async function startDashboard(config, openOperator) {
  if (!config.pilot.synthetic && !process.stdout.isTTY) throw new Error("Start the dashboard from a private interactive staff terminal.");
  const { port } = address("127.0.0.1", process.env.SNAPDLY_STAFF_PORT, 8773);
  const operator = openOperator(config);
  const { server, code } = dashboard(operator);
  server.once("close", () => operator.close());
  server.listen(port, "127.0.0.1");
  try {
    await once(server, "listening");
  } catch (error) {
    operator.close();
    throw error;
  }
  console.log("Open http://127.0.0.1:" + port + "/ in your staff browser.\nOne-time staff code (valid for five minutes): " + code);
}

module.exports = { dashboard, startDashboard };
