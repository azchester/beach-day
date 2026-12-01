"use strict";

const { isIP } = require("node:net");

function canonicalAddress(value) {
  const family = isIP(value);
  if (family === 4) return value;
  if (family !== 6 || value.includes("%")) return null;
  const address = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(address);
  if (!mapped) return address;
  const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

function trustedProxyAddresses(setting = "") {
  return new Set(setting.split(",").filter(value => value.trim()).map(value => {
    const address = canonicalAddress(value.trim());
    if (!address) throw new Error("SNAPDLY_TRUSTED_PROXY_IPS must list literal proxy IP addresses.");
    return address;
  }));
}

function socketPeer(request) {
  return canonicalAddress(request.socket.remoteAddress || "");
}

function forwardedClient(request, trusted) {
  let peer = socketPeer(request);
  if (!trusted.has(peer)) return null;
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded !== "string") return null;
  for (const hop of forwarded.split(",").reverse()) {
    peer = canonicalAddress(hop.trim());
    if (!peer) return null;
    if (!trusted.has(peer)) return peer;
  }
  return null;
}

module.exports = { trustedProxyAddresses, forwardedClient, socketPeer };
