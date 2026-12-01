"use strict";

const { randomUUID } = require("node:crypto");
const { access, link, mkdir, unlink, writeFile } = require("node:fs/promises");
const { join } = require("node:path");

function previewProvider(directory) {
  const target = id => join(directory, `${id}.eml`);
  return {
    async lookup(id) {
      try { await access(target(id)); return true; } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return false;
      }
    },
    async send(message) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temporary = join(directory, `.${randomUUID()}.tmp`);
      const preview = [
        `To: ${message.recipient}`, `Subject: ${message.subject}`, `Message-ID: <snapdly-${message.id}@example.test>`,
        "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", message.message, ""
      ].join("\r\n");
      await writeFile(temporary, preview, { mode: 0o600, flag: "wx", flush: true });
      try {
        await link(temporary, target(message.id));
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      } finally {
        await unlink(temporary);
      }
    }
  };
}

async function acceptedDelivery(pilot, provider, id) {
  for (const candidate of pilot.deliveryIds(id)) {
    if (await provider.lookup(candidate)) return true;
  }
  return false;
}

function createDeliveryWorker(pilot, provider) {
  return {
    async sendOne({ afterProviderAccept } = {}) {
      await pilot.reconcile();
      const delivery = pilot.claimDelivery();
      if (!delivery) return false;
      try {
        if (!await acceptedDelivery(pilot, provider, delivery.id)) {
          await pilot.reconcile();
          if (delivery.lookup_until !== null) {
            pilot.discardLegacyDelivery(delivery.id);
            return true;
          }
          const payload = pilot.deliveryForSend(delivery.id);
          if (!payload) return true;
          await provider.send(payload);
        }
      } catch {
        pilot.finishDelivery(delivery.id, false);
        return true;
      }
      await afterProviderAccept?.(delivery);
      pilot.finishDelivery(delivery.id, true);
      return true;
    },
    async drain(limit = 20) {
      for (let n = 0; n < limit; n++) if (!await this.sendOne()) break;
    }
  };
}

function localMailProvider(origin, token) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  function request(id, method, body) {
    return fetch(`${origin}/v1/mail/${id}`, {
      method, headers, body, redirect: "error", signal: AbortSignal.timeout(10_000)
    });
  }
  return {
    async lookup(id) {
      const response = await request(id, "GET");
      await response.body?.cancel();
      if (response.status === 404) return false;
      if (!response.ok) throw new Error("Delivery reconciliation failed.");
      return true;
    },
    async send({ id, recipient, subject, message }) {
      const response = await request(id, "PUT", JSON.stringify({ recipient, subject, message }));
      await response.body?.cancel();
      if (!response.ok) throw new Error("Relay did not accept delivery.");
    }
  };
}

module.exports = { acceptedDelivery, createDeliveryWorker, localMailProvider, previewProvider };
