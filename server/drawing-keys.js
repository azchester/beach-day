"use strict";

const { createECDH, hkdfSync } = require("node:crypto");
const { isUuid } = require("./pilot-evidence");

// Artwork stays on the tablet. The child receives a public encryption key only.
// Revoking the device or removing the child deletes its decryption authority.
function drawingKeys(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS pilot_drawing_keys (
    device_id TEXT NOT NULL REFERENCES pilot_devices(id) ON DELETE CASCADE,
    child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    private_key BLOB NOT NULL,
    PRIMARY KEY (device_id, child_id)
  ) STRICT`);
  const find = db.prepare("SELECT public_key FROM pilot_drawing_keys WHERE device_id = ? AND child_id = ?");
  const insert = db.prepare("INSERT OR IGNORE INTO pilot_drawing_keys VALUES (?, ?, ?, ?)");
  const secret = db.prepare("SELECT private_key FROM pilot_drawing_keys WHERE device_id = ? AND child_id = ?");
  return {
    publicKey(device, child) {
      const existing = find.get(device, child);
      if (existing) return existing.public_key;
      const pair = createECDH("prime256v1");
      pair.generateKeys();
      const privateKey = pair.getPrivateKey();
      try { insert.run(device, child, pair.getPublicKey("base64"), privateKey); }
      finally { privateKey.fill(0); }
      return find.get(device, child).public_key;
    },
    release(device, { childId, drawingId, createdAt, ephemeral, nonce }) {
      if (!isUuid(drawingId) || !Number.isSafeInteger(createdAt) || createdAt < 0 ||
        typeof ephemeral !== "string" || !/^[A-Za-z0-9+/]{87}=$/.test(ephemeral) ||
        typeof nonce !== "string" || !/^[A-Za-z0-9+/]{16}$/.test(nonce)) return null;
      const row = secret.get(device, childId);
      if (!row) return null;
      const pair = createECDH("prime256v1");
      try {
        pair.setPrivateKey(row.private_key);
        const shared = pair.computeSecret(Buffer.from(ephemeral, "base64"));
        const info = JSON.stringify(["snapdly-drawing-v1", device, childId, drawingId, createdAt]);
        try { return Buffer.from(hkdfSync("sha256", shared, Buffer.from(nonce, "base64"), info, 32)).toString("base64"); }
        finally { shared.fill(0); }
      } catch (error) {
        if (error.code === "ERR_CRYPTO_ECDH_INVALID_PUBLIC_KEY") return null;
        throw error;
      } finally { row.private_key.fill(0); }
    }
  };
}

module.exports = { drawingKeys };
