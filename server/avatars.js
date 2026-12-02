"use strict";

const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const sharp = require("sharp");

const assets = join(__dirname, "..", "assets");
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const PHOTO_FORMATS = new Set(["jpeg", "png", "webp"]);
const DRAFT_LIFETIME = 20 * 60 * 1000;

class AvatarError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function normalizePhoto(bytes) {
  try {
    const input = sharp(bytes, { limitInputPixels: 40_000_000 });
    const { format, pages } = await input.metadata();
    if (!PHOTO_FORMATS.has(format) || pages > 1) throw new Error("Unsupported photo format");
    // Re-encoding without metadata removes EXIF, including location and device data.
    return await input.rotate().resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff8ee" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    throw new AvatarError(400, "Choose a still JPEG, PNG, or WebP photo under 10 MB.");
  } finally {
    bytes.fill(0);
  }
}

async function normalizeAvatar(bytes) {
  const input = sharp(bytes, { limitInputPixels: 4_000_000 });
  const { format, hasAlpha } = await input.metadata();
  if (format !== "png" || !hasAlpha) throw new Error("The illustrator did not return a transparent PNG.");
  return input.resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).png().toBuffer();
}

function avatarRenderer({ mode, localOrigin, localToken }, fetchImage = fetch) {
  if (mode === "sample") {
    const samples = ["kid-look.png", "kid-cele-1.png", "kid-think.png", "kid-cele-3.png"];
    let index = 0;
    return () => readFile(join(assets, samples[index++ % samples.length]));
  }
  if (mode === "local") {
    return async function renderLocal(photo, signal) {
      const response = await fetchImage(`${localOrigin}/v1/avatar`, {
        method: "POST", redirect: "error", headers: { "Content-Type": "image/jpeg", Accept: "image/png",
          ...(localToken ? { Authorization: `Bearer ${localToken}` } : {}) }, body: photo, signal
      });
      const maxBytes = 8 * 1024 * 1024;
      if (!response.ok || !response.body || response.headers.get("content-type") !== "image/png") {
        await response.body?.cancel();
        throw new Error("The local illustrator is unavailable.");
      }
      const chunks = [];
      let length = 0;
      try {
        for await (const chunk of response.body) {
          chunks.push(chunk);
          length += chunk.length;
          if (length > maxBytes) throw new Error("The local illustration is too large.");
        }
        return Buffer.concat(chunks);
      } finally {
        for (const chunk of chunks) chunk.fill(0);
      }
    };
  }
  return null;
}

function createAvatarDrafts({ render, now = Date.now, draftLifetime = DRAFT_LIFETIME, renderTimeout = 180_000, canUse }) {
  const drafts = new Map();
  const expired = new Map();

  function discard(childId) {
    const draft = drafts.get(childId);
    if (!draft) return;
    drafts.delete(childId);
    draft.controller?.abort();
    draft.source?.fill(0);
    draft.preview?.fill(0);
  }

  function expire() {
    for (const [childId, draft] of drafts) if (draft.expiresAt <= now()) {
      discard(childId);
      expired.set(childId, now() + draftLifetime);
    }
    for (const [childId, until] of expired) if (until <= now()) expired.delete(childId);
  }

  const sweep = setInterval(expire, 30_000);
  sweep.unref();

  function get(childId) {
    expire();
    return drafts.get(childId);
  }

  function current(childId, id) {
    const draft = get(childId);
    if (draft?.id !== id || !draft) throw new AvatarError(409, "This draft has changed or expired. Check the current avatar and try again.");
    return draft;
  }

  function reserve(childId) {
    const previous = get(childId);
    if (previous?.status === "pending") throw new AvatarError(409, "Wait for the current illustration or discard the draft to start over.");
    if (!previous && drafts.size >= 8) throw new AvatarError(503, "The illustrator is busy. Please try again shortly.");
    discard(childId);
    expired.delete(childId);
    const draft = { id: randomUUID(), childId, expiresAt: now() + draftLifetime, status: "pending" };
    drafts.set(childId, draft);
    return draft.id;
  }

  function generate(draft) {
    draft.preview?.fill(0);
    draft.preview = null;
    draft.previewId = null;
    draft.status = "pending";
    draft.controller = new AbortController();
    const signal = AbortSignal.any([draft.controller.signal, AbortSignal.timeout(renderTimeout)]);
    void (async () => {
      try {
        const output = await render(draft.source, signal);
        if ((canUse && !await canUse(draft.childId)) || get(draft.childId) !== draft) return;
        const preview = await normalizeAvatar(output);
        if ((canUse && !await canUse(draft.childId)) || get(draft.childId) !== draft) {
          preview.fill(0);
          return;
        }
        draft.preview = preview;
        draft.previewId = randomUUID();
        draft.status = "ready";
      } catch {
        if (get(draft.childId) === draft) draft.status = "failed";
      } finally {
        draft.controller = null;
      }
    })();
  }

  function start(childId, draftId, source) {
    const draft = current(childId, draftId);
    draft.source = source;
    generate(draft);
  }

  function regenerate(childId, draftId) {
    const draft = current(childId, draftId);
    if (!draft.source || draft.status === "pending") throw new AvatarError(409, "Wait for the current illustration before trying again.");
    generate(draft);
  }

  function cancel(childId, draftId) {
    if (get(childId)?.id === draftId) discard(childId);
  }

  function preview(childId, previewId) {
    const draft = get(childId);
    return draft?.status === "ready" && draft.previewId === previewId ? draft.preview : null;
  }

  return {
    get, reserve, start, regenerate, cancel, preview, isExpired: childId => expired.has(childId),
    discard(childId) { discard(childId); expired.delete(childId); },
    discardWhere(predicate) {
      for (const childId of drafts.keys()) if (predicate(childId)) discard(childId);
      for (const childId of expired.keys()) if (predicate(childId)) expired.delete(childId);
    },
    close() {
      clearInterval(sweep);
      for (const childId of drafts.keys()) discard(childId);
    }
  };
}

module.exports = { AvatarError, MAX_PHOTO_BYTES, PHOTO_TYPES, normalizePhoto, avatarRenderer, createAvatarDrafts };
