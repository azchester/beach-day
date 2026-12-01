"use strict";

const { timingSafeEqual } = require("node:crypto");

class ServiceError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function token(value, variable) {
  if (typeof value !== "string" || value.length < 32 || !/^[\x21-\x7e]+$/.test(value)) {
    throw new Error(`${variable} must be an ASCII token of at least 32 characters.`);
  }
  return value;
}

function authorize(request, secret) {
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.authorization || "");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new ServiceError(401, "Authentication required.");
  }
}

function address(host, port, defaultPort) {
  const hostname = host || "127.0.0.1";
  const portNumber = Number(port || defaultPort);
  if (!["127.0.0.1", "::1"].includes(hostname) ||
      !Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
    throw new Error("A local service requires a numeric loopback address and a valid port.");
  }
  return { host: hostname, port: portNumber };
}

function origin(value, variable) {
  const url = new URL(value);
  if (!["127.0.0.1", "[::1]"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol) || url.href !== url.origin + "/") {
    throw new Error(`${variable} must be a numeric loopback HTTP origin.`);
  }
  return url.origin;
}

function expectType(request, wanted) {
  if ((request.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== wanted) {
    throw new ServiceError(415, "Unsupported content type.");
  }
}

async function readBytes(stream, limit) {
  let size = 0;
  const chunks = [];
  try {
    for await (const chunk of stream.iterator?.({ destroyOnReturn: false }) || stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(bytes);
      size += bytes.length;
      if (size > limit) {
        stream.resume?.();
        throw new ServiceError(413, "Body exceeds the permitted size.");
      }
    }
    return Buffer.concat(chunks, size);
  } finally {
    for (const chunk of chunks) chunk.fill(0);
  }
}

async function readJson(request, limit = 12 * 1024) {
  const bytes = await readBytes(request, limit);
  try {
    const result = JSON.parse(bytes.toString("utf8"));
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Expected an object");
    return result;
  } catch {
    throw new ServiceError(400, "Invalid JSON body.");
  } finally {
    bytes.fill(0);
  }
}

function reply(response, status, body) {
  if (response.destroyed) return;
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function fail(response, error) {
  if (error instanceof ServiceError) return reply(response, error.status, { error: error.message });
  return reply(response, 503, { error: "The local service is unavailable." });
}

module.exports = { ServiceError, token, authorize, address, origin, expectType, readBytes, readJson, reply, fail };
