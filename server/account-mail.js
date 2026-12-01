"use strict";

const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");

function accountMailKey(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error("Set SNAPDLY_ACCOUNT_MAIL_KEY to a separate 32-byte key encoded as 64 hexadecimal characters.");
  }
  return Buffer.from(value, "hex");
}

function seal(body, key, id, tokenHash) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(id + tokenHash));
  return Buffer.concat([nonce, cipher.update(body, "utf8"), cipher.final(), cipher.getAuthTag()]);
}

function unseal(value, key, id, tokenHash) {
  const bytes = Buffer.from(value);
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(id + tokenHash));
  decipher.setAuthTag(bytes.subarray(-16));
  const decrypted = decipher.update(bytes.subarray(12, -16));
  try {
    decipher.final();
    return decrypted.toString("utf8");
  } finally {
    decrypted.fill(0);
  }
}

module.exports = { accountMailKey, seal, unseal };
