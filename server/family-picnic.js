"use strict";

const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { isUuid } = require("./pilot-evidence");

const lifetime = 30 * 60 * 1000;
const items = { child: ["plate", "cup"], guest: ["fork", "napkin"] };
const secret = () => randomBytes(32).toString("base64url");
const hash = value => createHash("sha256").update(value).digest("hex");

function familyPicnics({ store, now, origin, HttpError, json, jsonBody, verifiedParent, throttle, reconcileRemovals }) {
  const rooms = new Map();
  const unavailable = () => new HttpError(410, "This family picnic has ended or its invitation is unavailable.");
  const publicState = room => ({ room: room.id, joined: Boolean(room.guest), childReady: Boolean(room.childDevice),
    placed: [...room.placed], complete: room.placed.size === 4, expiresAt: room.expires });

  function active(room) {
    if (!room) return false;
    if (room.expires <= now() || !store.child(room.household, room.child) ||
        store.pilot.consent(room.child, "core") !== "confirmed" ||
        !store.activeDevice(room.household, room.creator) ||
        (room.childDevice && !store.activeDevice(room.household, room.childDevice, room.child))) {
      rooms.delete(room.id);
      return false;
    }
    return true;
  }

  function forChild(household, childId) {
    for (const room of rooms.values()) {
      if (room.household === household && room.child === childId && active(room)) return room;
    }
  }

  function offer(session) {
    const room = session.child_id && forChild(session.household_id, session.child_id);
    return room && (!room.childDevice || room.childDevice === session.device_id) ? room.id : null;
  }

  async function request(req, res, pathname, token) {
    if (!pathname.startsWith("/api/family-picnic/")) return false;
    if (req.method !== "POST" || req.headers.origin !== origin) throw new HttpError(403, "Open this action from snapdly.");
    const body = await jsonBody(req, 2048);
    await reconcileRemovals();
    const action = pathname.slice("/api/family-picnic/".length);
    const send = (status, value) => { json(res, status, value); return true; };
    if (action === "invite" || action === "revoke") {
      const session = verifiedParent(store.sessionFor(token));
      if (!isUuid(body.childId) || !store.child(session.household_id, body.childId) || store.pilot.consent(body.childId, "core") !== "confirmed") {
        throw new HttpError(404, "Choose an approved child.");
      }
      const existing = forChild(session.household_id, body.childId);
      if (action === "revoke") {
        if (existing) rooms.delete(existing.id);
        return send(200, { closed: true });
      }
      throttle("family-invite:" + session.household_id, 15);
      for (const room of rooms.values()) if (room.expires <= now()) rooms.delete(room.id);
      const invite = secret();
      const room = { id: randomUUID(), invite: hash(invite), guest: null, creator: session.device_id,
        childDevice: null, household: session.household_id, child: body.childId, expires: now() + lifetime,
        placed: new Set(), receipts: new Map() };
      if (existing) rooms.delete(existing.id);
      rooms.set(room.id, room);
      return send(201, { url: origin + "/family-picnic#invite=" + invite, expiresAt: room.expires });
    }
    if (action === "join") {
      throttle("family-join:" + req.socket.remoteAddress, 60);
      const validSecret = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
      if (!validSecret(body.invite) || !validSecret(body.joinKey)) throw unavailable();
      const invite = hash(body.invite);
      const room = [...rooms.values()].find(item => item.invite === invite);
      if (!active(room)) throw unavailable();
      const key = hash(body.joinKey);
      // Only the same participant can recover a join whose acknowledgement was lost.
      if (room.guest && room.guest !== key) throw unavailable();
      room.guest = key;
      return send(200, { ...publicState(room), guest: body.joinKey });
    }
    if (!["open", "state", "place", "leave"].includes(action)) throw unavailable();
    const room = rooms.get(body.room);
    if (!active(room)) throw unavailable();
    let role;
    const bearer = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.headers.authorization || "");
    if (bearer) {
      if (hash(bearer[1]) !== room.guest || action === "open") throw unavailable();
      role = "guest";
    } else {
      const session = store.sessionFor(token);
      if (!session || session.household_id !== room.household || session.child_id !== room.child ||
          session.device_kind !== "tablet" || (room.childDevice && room.childDevice !== session.device_id)) throw unavailable();
      if (action === "open") room.childDevice = session.device_id;
      if (room.childDevice !== session.device_id) throw unavailable();
      role = "child";
    }
    if (action === "leave") {
      rooms.delete(room.id);
      return send(200, { closed: true });
    }
    if (action === "place") {
      if (!room.guest || !room.childDevice) throw new HttpError(409, "Wait for both players to join.");
      if (!items[role].includes(body.item) || ![...items.child, ...items.guest].includes(body.slot) ||
        !isUuid(body.move)) throw new HttpError(400, "Choose one of your picnic items.");
      const key = role + body.move;
      const previous = room.receipts.get(key);
      if (previous) {
        if (previous.item !== body.item || previous.slot !== body.slot) throw new HttpError(409, "This move has already been used.");
        return send(200, { ...publicState(room), result: previous.result });
      }
      throttle("family-move:" + room.id + ":" + role, 120);
      const result = room.placed.has(body.item) ? "already-placed" : body.item !== body.slot ? "wrong-item" : "accepted";
      if (result === "accepted") room.placed.add(body.item);
      room.receipts.set(key, { item: body.item, slot: body.slot, result });
      return send(200, { ...publicState(room), result });
    }
    return send(200, publicState(room));
  }

  const cleanup = setInterval(() => {
    for (const room of rooms.values()) if (room.expires <= now()) rooms.delete(room.id);
  }, 60_000);
  cleanup.unref();
  return { offer, request, close() { clearInterval(cleanup); rooms.clear(); } };
}

module.exports = { familyPicnics };
