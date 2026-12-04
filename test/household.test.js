"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { makeServer } = require("../server/index");
const { openStore } = require("../server/store");
const { deletionMailer } = require("../server/mail");
const { avatarRenderer } = require("../server/avatars");
const { settings } = require("../server/settings");
const sharp = require("sharp");

const origin = "http://127.0.0.1:8766";
const { pin } = require("./sso-fixture.cjs");
const ssoProviders = Object.fromEntries(["google", "microsoft", "facebook"].map(provider => [
  provider, { clientId: `synthetic-${provider}`, secret: "synthetic-secret" }
]));

async function ssoRequest(url, request) {
  if (!request.headers?.Authorization) {
    const fields = request.body || new URL(url).searchParams;
    assert.equal(fields.get("grant_type"), "authorization_code");
    assert.equal(fields.get("client_secret"), "synthetic-secret");
    if (!url.includes("facebook.com")) assert.match(fields.get("code_verifier"), /^[\w-]{43}$/);
    return Response.json({ access_token: fields.get("code") });
  }
  const [email, subject = email] = request.headers.Authorization.slice(7).split("|");
  return Response.json({ sub: subject, id: subject, email });
}


async function fixture(t, options = {}) {
  const store = openStore(":memory:", options.now);
  const server = makeServer({ store, origin, ssoProviders, ssoRequest, ...options });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    store.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  function client(initialCookie) {
    let cookie = initialCookie;
    return {
      cookie: () => cookie,
      async request(path, body, requestOrigin = origin) {
        const headers = cookie ? { Cookie: cookie } : {};
        const image = Buffer.isBuffer(body);
        if (body) Object.assign(headers, { Origin: requestOrigin, "Content-Type": image ? "image/png" : "application/json" });
        const response = await fetch(base + path, {
          redirect: "manual", method: body ? "POST" : "GET", headers,
          body: image ? body : body ? JSON.stringify(body) : undefined
        });
        const setCookie = response.headers.get("set-cookie");
        if (setCookie) cookie = setCookie.split(";")[0];
        const type = response.headers.get("content-type");
        const result = type?.includes("application/json") ? await response.json()
          : type === "image/png" ? Buffer.from(await response.arrayBuffer()) : await response.text();
        return { status: response.status, headers: response.headers, result };
      }
    };
  }

  async function signIn(caregiver, email, { invite, provider = "google", pairing, returnTo, subject } = {}) {
    const start = await caregiver.request("/api/auth/start", { provider, invite, pairing, returnTo });
    assert.equal(start.status, 200);
    const username = subject ? email + "|" + subject : email;
    const url = new URL(start.result.url);
    const state = url.searchParams.get("state");
    return caregiver.request(`/api/auth/${provider}/callback?state=${state}&code=${encodeURIComponent(username)}`);
  }

  async function register(email) {
    const caregiver = client();
    const invite = store.issueInvite(email);
    const reply = await signIn(caregiver, email, { invite });
    assert.equal(reply.headers.get("location"), "/");
    assert.equal((await caregiver.request("/api/session")).result.parent, false);
    assert.equal((await caregiver.request("/api/session")).result.pinSetup, true);
    assert.equal((await caregiver.request("/api/parent/pin", { pin, confirm: pin })).status, 200);
    return { caregiver, invite };
  }

  return { client, register, signIn, store };
}

function playerSettings(html) {
  return JSON.parse(html.match(/id="player-settings">([^<]+)<\/script>/)[1]);
}

test("SSO callbacks require the initiating browser and link each provider by its account ID", async t => {
  const { client, signIn, store } = await fixture(t);
  const names = (await client().request("/api/auth/providers")).result.providers.map(provider => provider.label);
  assert.deepEqual(names, ["Google", "Microsoft", "Facebook"]);
  const caregiver = client();
  const invite = store.issueInvite("caregiver@example.test");
  const start = await caregiver.request("/api/auth/start", { provider: "google", invite, returnTo: "/?view=account" });
  const authUrl = new URL(start.result.url);
  assert.equal(authUrl.origin, "https://accounts.google.com");
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  const callback = `/api/auth/google/callback?state=${authUrl.searchParams.get("state")}&code=caregiver@example.test`;
  assert.equal((await client().request(callback)).headers.get("location"), "/?auth=expired");
  assert.equal((await caregiver.request(callback)).headers.get("location"), "/?view=account");
  assert.equal((await caregiver.request(callback)).headers.get("location"), "/?auth=expired");
  assert.match((await signIn(client(), "caregiver@example.test", { invite, provider: "microsoft" })).headers.get("location"), /auth=invite/);
  assert.match((await signIn(client(), "caregiver@example.test", { provider: "google", subject: "another-account" })).headers.get("location"), /auth=invite/);

  for (const provider of ["microsoft", "facebook"]) {
    const address = `${provider}@example.test`;
    const account = client();
    const onboarding = await signIn(account, address, { provider, invite: store.issueInvite(address), subject: "account-id" });
    assert.equal(onboarding.headers.get("location"), "/");
    assert.equal((await account.request("/api/session")).result.pinSetup, true);
    assert.equal((await signIn(client(), "new-address@example.test", { provider, subject: "account-id" })).headers.get("location"), "/");
  }
  assert.equal((await client().request("/api/login", { email: "caregiver@example.test", password: "legacy" })).status, 404);
});

test("A tablet claims its SSO connection once and uses the same caregiver PIN", async t => {
  const { client, register, signIn } = await fixture(t);
  await register("tablet@example.test");
  const tablet = client();
  const { result: pairing } = await tablet.request("/api/auth/pair", { timeZone: "UTC" });
  assert.match(pairing.code, /^[A-F\d]{4}(?:-[A-F\d]{4}){2}$/);
  assert.equal((await tablet.request("/api/auth/claim", pairing)).result.pending, true);
  const browser = client();
  assert.equal((await signIn(browser, "tablet@example.test", { pairing: pairing.code })).headers.get("location"), "/?connect=1&auth=connected");
  assert.equal((await browser.request("/api/session")).result.signedIn, false);
  assert.equal((await client().request("/api/auth/claim", { ...pairing, secret: "x".repeat(43) })).status, 400);
  assert.equal((await tablet.request("/api/auth/claim", pairing)).status, 200);
  assert.equal((await tablet.request("/api/auth/claim", pairing)).status, 400);
  assert.equal((await tablet.request("/api/session")).result.parent, false);
  assert.equal((await tablet.request("/api/parent/pin", { pin: "111111", confirm: "111111" })).status, 403);
  assert.equal((await tablet.request("/api/parent/unlock", { pin })).status, 200);
});

test("invite-only household access, caregiver lock, and separate saved difficulties", async t => {
  let time = Date.now();
  const { client, register, signIn, store } = await fixture(t, { now: () => time });
  const guest = client();
  assert.equal((await guest.request("/games")).status, 302);
  assert.equal((await guest.request("/server/store.js")).status, 404);
  const expired = store.issueInvite("guest@example.test");
  time += 8 * 24 * 60 * 60 * 1000;
  assert.match((await signIn(guest, "guest@example.test", { invite: expired })).headers.get("location"), /auth=invite/);

  const { caregiver: registeredCaregiver, invite } = await register("grownup@example.test");
  const elevated = registeredCaregiver.cookie();
  assert.match(elevated, /^snapdly_session=/);
  const caregiver = client(elevated.replace(/^snapdly_session=/, "beach_day_session="));
  assert.match((await signIn(guest, "other@example.test", { invite })).headers.get("location"), /auth=invite/);
  assert.equal((await caregiver.request("/api/session")).result.parent, true);
  const originDenied = await caregiver.request("/api/children", { nickname: "Kai", icon: "crab" }, "https://other.example.test");
  assert.equal(originDenied.status, 403);

  const first = await caregiver.request("/api/children", { nickname: "Kai", icon: "crab" });
  const second = await caregiver.request("/api/children", { nickname: "June", icon: "shell" });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const kai = first.result.id;
  const june = second.result.id;
  const selected = await caregiver.request("/api/player/select", { childId: kai });
  assert.equal(selected.status, 200);
  assert.match(caregiver.cookie(), /^snapdly_session=/);
  assert.match(selected.headers.getSetCookie()[1], /^beach_day_session=; .*Max-Age=0$/);
  assert.equal((await client(elevated).request("/api/children", { nickname: "Another", icon: "hut" })).status, 401);
  assert.equal((await caregiver.request("/api/session")).result.parent, false);
  assert.equal((await caregiver.request("/api/children", { nickname: "Another", icon: "hut" })).status, 403);
  assert.equal((await caregiver.request("/api/player/difficulty", { childId: kai, game: "puzzle", level: "hard" })).status, 200);
  assert.equal((await caregiver.request("/api/player/difficulty", { childId: june, game: "puzzle", level: "easy" })).status, 409);
  const initialPage = await caregiver.request("/games");
  assert.equal(initialPage.headers.get("cache-control"), "no-store");
  assert.deepEqual(playerSettings(initialPage.result), { childId: kai, difficulty: { puzzle: "hard" } });

  assert.equal((await caregiver.request("/api/player/select", { childId: june })).status, 200);
  assert.deepEqual(playerSettings((await caregiver.request("/games")).result), { childId: june, difficulty: {} });
  assert.equal((await caregiver.request("/api/player/difficulty", { childId: june, game: "puzzle", level: "easy" })).status, 200);
  assert.equal((await caregiver.request("/api/parent/unlock", { pin: "111111" })).status, 403);
  assert.equal((await caregiver.request("/api/parent/unlock", { pin })).status, 200);
  time += 16 * 60 * 1000;
  assert.equal((await caregiver.request("/api/children", { nickname: "Another", icon: "hut" })).status, 403);

  assert.equal((await caregiver.request("/api/logout", {})).status, 200);
  assert.equal((await signIn(caregiver, "grownup@example.test")).headers.get("location"), "/");
  assert.equal((await caregiver.request("/api/session")).result.parent, false);
  assert.equal((await caregiver.request("/api/session")).result.children.length, 2);
  await caregiver.request("/api/player/select", { childId: kai });
  assert.deepEqual(playerSettings((await caregiver.request("/games")).result).difficulty, { puzzle: "hard" });
  await caregiver.request("/api/player/select", { childId: june });
  assert.deepEqual(playerSettings((await caregiver.request("/games")).result).difficulty, { puzzle: "easy" });

  const { caregiver: other } = await register("another.household@example.test");
  assert.deepEqual((await other.request("/api/session")).result.children, []);
  assert.equal((await other.request("/api/player/select", { childId: kai })).status, 404);
  assert.equal((await other.request("/api/deletion-requests", { scope: "child", childId: kai })).status, 404);
});

test("deletion requests are private, retryable, and emailed once per target", async t => {
  const outbox = await mkdtemp(join(tmpdir(), "snapdly-mail-"));
  t.after(() => rm(outbox, { recursive: true, force: true }));
  const deliver = deletionMailer({ previewDir: outbox });
  const attempts = [];
  const { caregiver } = await (await fixture(t, {
    mailPreview: true,
    async sendDeletionRequest(request) {
      attempts.push(request);
      if (attempts.length === 1) throw new Error("test delivery unavailable");
      return deliver(request);
    }
  })).register("caregiver@example.test");
  const { result: child } = await caregiver.request("/api/children", { nickname: "Private nickname", icon: "sun" });
  const request = { scope: "child", childId: child.id };
  assert.equal((await caregiver.request("/api/deletion-requests", request)).status, 502);
  assert.equal((await caregiver.request("/api/deletion-requests", request)).status, 201);
  assert.equal(attempts[0].id, attempts[1].id);
  const receipt = await caregiver.request("/api/deletion-requests", request);
  assert.deepEqual(receipt.result, { ok: true, alreadySent: true, preview: true });
  assert.equal(attempts.length, 2);
  const email = await readFile(join(outbox, `${attempts[1].id}.eml`), "utf8");
  assert.match(email, /To: pilot@example.test/);
  assert.match(email, /Reply-To: caregiver@example.test/);
  assert(email.includes(child.id));
  assert(!email.includes("Private nickname"));
  assert.equal((await caregiver.request("/api/deletion-requests", { scope: "household" })).status, 201);
  const accountEmail = await readFile(join(outbox, `${attempts[2].id}.eml`), "utf8");
  assert.match(accountEmail, /Scope: entire household account/);
  assert.equal((await caregiver.request("/api/session")).result.children.length, 1);
  await caregiver.request("/api/player/select", { childId: child.id });
  assert.equal((await caregiver.request("/api/deletion-requests", request)).status, 403);
});

test("avatar previews, originals, and saved versions follow the caregiver approval lifecycle", async t => {
  const image = await sharp({ create: { width: 32, height: 32, channels: 4, background: "#1177aa80" } }).png().toBuffer();
  const photos = [];
  let finishPending;
  let time = Date.now();
  const { client, register, signIn, store } = await fixture(t, {
    now: () => time,
    avatarMode: "sample",
    async renderAvatar(source) {
      const metadata = await sharp(source).metadata();
      assert.equal(metadata.format, "jpeg");
      assert.equal(metadata.exif, undefined);
      photos.push(source);
      if (photos.length === 5) return new Promise(resolve => { finishPending = resolve; });
      return image;
    }
  });
  const { caregiver } = await register("avatars@example.test");
  const { result: kai } = await caregiver.request("/api/children", { nickname: "Kai", icon: "crab" });
  const { result: june } = await caregiver.request("/api/children", { nickname: "June", icon: "shell" });
  const path = `/api/avatars/${kai.id}`;
  const guest = client();
  assert.equal((await guest.request(`${path}/photo`, image)).status, 401);
  assert.equal((await caregiver.request(`${path}/photo`, Buffer.from("not an image"))).status, 400);
  assert.equal((await caregiver.request(`${path}/photo`, image, "https://other.example.test")).status, 403);

  async function ready() {
    for (let i = 0; i < 50; i++) {
      const { result } = await caregiver.request(path);
      if (result.status === "ready") return result;
      assert.notEqual(result.status, "failed");
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail("Avatar preview did not become ready");
  }

  assert.equal((await caregiver.request(`${path}/photo`, image)).status, 202);
  const first = await ready();
  const { caregiver: other } = await register("other-avatars@example.test");
  assert.equal((await other.request(first.previewUrl)).status, 404);
  const player = client();
  await signIn(player, "avatars@example.test");
  await player.request("/api/player/select", { childId: kai.id });
  assert.equal((await player.request(first.previewUrl)).status, 403);
  assert.equal(playerSettings((await player.request("/games")).result).avatar, undefined);
  assert.equal((await caregiver.request(`${path}/regenerate`, { draftId: first.draftId })).status, 202);
  const second = await ready();
  assert.notEqual(second.previewId, first.previewId);
  assert.equal(photos[0], photos[1]);
  assert.equal((await caregiver.request(first.previewUrl)).status, 404);
  assert.equal((await caregiver.request(`${path}/approve`, { previewId: first.previewId })).status, 409);
  assert.equal((await caregiver.request(`${path}/approve`, { previewId: second.previewId })).status, 200);
  assert(photos[0].every(byte => byte === 0), "source is cleared after approval");
  assert.equal((await caregiver.request(second.previewUrl)).status, 404);
  assert.equal((await caregiver.request(`${path}/regenerate`, { draftId: second.draftId })).status, 409);

  const firstAvatar = playerSettings((await player.request("/games")).result).avatar;
  const served = await player.request(firstAvatar);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("cache-control"), "no-store");
  assert.equal((await other.request(firstAvatar)).status, 404);
  await player.request("/api/player/select", { childId: june.id });
  assert.equal((await player.request(firstAvatar)).status, 404);
  await player.request("/api/player/select", { childId: kai.id });

  await caregiver.request(`${path}/photo`, image);
  const replacement = await ready();
  assert.equal(playerSettings((await player.request("/games")).result).avatar, firstAvatar);
  await caregiver.request(`${path}/approve`, { previewId: replacement.previewId });
  assert(photos[2].every(byte => byte === 0));
  assert.equal((await player.request(firstAvatar)).status, 404);
  assert.equal((await caregiver.request(`${path}/delete`, { savedVersion: second.previewId })).status, 409);

  await caregiver.request(`${path}/photo`, image);
  await ready();
  time += 21 * 60 * 1000;
  await caregiver.request("/api/parent/unlock", { pin });
  assert.equal((await caregiver.request(path)).result.status, "empty");
  assert(photos[3].every(byte => byte === 0), "abandoned source is cleared on expiry");

  await caregiver.request(`${path}/photo`, image);
  for (let i = 0; !finishPending && i < 50; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert(finishPending, "replacement render is in flight");
  assert.equal((await caregiver.request(`${path}/delete`, { savedVersion: replacement.previewId })).status, 200);
  assert(photos[4].every(byte => byte === 0));
  finishPending(image);
  assert.equal((await caregiver.request(path)).result.status, "empty");
  assert.equal(store.avatarVersion(kai.id), null);
  assert.equal(playerSettings((await player.request("/games")).result).avatar, undefined);
});

test("avatar processing rejects external providers and remote inference origins", () => {
  for (const mode of ["openai", "bedrock"]) {
    assert.throws(() => settings({ SNAPDLY_AVATARS: mode }), /off, sample, or local/);
    assert.equal(avatarRenderer({ mode }), null);
  }
  assert.throws(() => settings({
    SNAPDLY_AVATARS: "local", SNAPDLY_INFERENCE_ORIGIN: "https://illustrator.example.test"
  }), /numeric loopback/);
});
