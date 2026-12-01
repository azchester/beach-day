"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, readdir, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const { performance } = require("node:perf_hooks");
const { setTimeout: wait } = require("node:timers/promises");
const sharp = require("sharp");

const { createInferenceServer, imageProcess, ollamaModel, syntheticModels } = require("../services/inference");
const { createMailRelay } = require("../services/mail-relay");
const { makeServer } = require("../server/index");
const { avatarRenderer, normalizePhoto } = require("../server/avatars");
const { localBriefInterpreter, localGameRecommender } = require("../server/pilot-inference");
const { createDeliveryWorker, localMailProvider, previewProvider } = require("../server/pilot-mail");
const { DAY } = require("../server/pilot-evidence");
const { openStore } = require("../server/store");

const secret = "test-pilot-service-0000000000000000000001";
const headers = { Authorization: `Bearer ${secret}` };
const when = Date.parse("2026-11-29T23:50:00-05:00");

async function run(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

async function stop(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

async function eventually(read, description) {
  for (let i = 0; i < 120; i++) {
    const result = await read();
    if (result) return result;
    await wait(10);
  }
  assert.fail(description);
}

async function fixtureImage() {
  // Two contrasting fields make mask/transparency and source derivation testable.
  return sharp({ create: { width: 42, height: 72, channels: 3, background: "#8866bb" } })
    .composite([{ input: Buffer.from('<svg width="42" height="72"><circle cx="21" cy="24" r="12" fill="#fbd287"/></svg>') }])
    .png().toBuffer();
}

function syntheticReport() {
  return {
    childName: "excluded from model",
    activities: [{ activity: "paint", title: "Paint by Number", visits: 1, completed: 1,
      observations: [{ evidence: { firstIndependent: 16, hints: 1, corrections: 2 } }] }]
  };
}

test("Controlled inference isolates private inputs, continues text work while illustrating, validates choices and cancels HTTP work", async t => {
  const synthetic = syntheticModels();
  let imageStarted, releaseImage, canceled = false, acceptedText;
  const started = new Promise(resolve => { imageStarted = resolve; });
  const avatarGate = new Promise(resolve => { releaseImage = resolve; });
  const service = createInferenceServer({
    secret,
    chooseText(kind, input, signal) {
      acceptedText = input;
      return synthetic.chooseText(kind, input, signal);
    },
    async renderImage(jpeg, signal) {
      imageStarted();
      signal.addEventListener("abort", () => { canceled = true; }, { once: true });
      await avatarGate;
      signal.throwIfAborted();
      return synthetic.renderImage(jpeg);
    }
  });
  const location = await run(service);
  t.after(() => { releaseImage(); return stop(service); });
  assert.equal((await fetch(location + "/health")).status, 401);
  assert.deepEqual(await (await fetch(location + "/health", { headers })).json(),
    { text: true, image: true, textInFlight: 0, imageInFlight: 0 });

  const photo = await normalizePhoto(await fixtureImage());
  const render = avatarRenderer({ mode: "local", localOrigin: location, localToken: secret });
  const controller = new AbortController();
  const image = render(photo, controller.signal);
  const failure = assert.rejects(image, /abort/i);
  await started;

  const begin = performance.now();
  const interpret = localBriefInterpreter(location, fetch, secret);
  const parentReport = syntheticReport();
  assert.equal(interpret(parentReport).interpretation, "pending");
  const ready = await eventually(() => {
    const result = interpret(parentReport);
    return result.interpretation === "ready" && result;
  }, "factual selector finishes while an image job is held");
  assert.match(ready.summary, /1 hint and 2 corrections/);
  assert.deepEqual(acceptedText.observations[0], {
    activity: "paint", visits: 1, completed: 1, firstResponses: 16, hints: 1, corrections: 2,
    options: ["attempts", "first-response", "assistance"]
  });
  const reportMs = performance.now() - begin;

  const recommend = localGameRecommender(location, fetch, secret);
  assert.equal(await recommend({ activity: "picnic-set", round: 1, options: ["readiness"],
    evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 0 }, childId: "reject-me" }), "readiness");
  assert.deepEqual(acceptedText, { activity: "picnic-set", round: 1, options: ["readiness"],
    evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 0 } });
  await assert.rejects(render(photo, new AbortController().signal), /unavailable/);
  controller.abort();
  await failure;
  await eventually(() => canceled, "the browser backend cancellation reaches the renderer");
  releaseImage();
  await eventually(async () => !(await (await fetch(location + "/health", { headers })).json()).imageInFlight,
    "capacity should be released");
  const rendered = await render(photo, new AbortController().signal);
  const normalized = await sharp(rendered).metadata();
  assert.equal(normalized.hasAlpha, true);
  assert.equal(normalized.format, "png");
  t.diagnostic(`Synthetic end-to-end factual interpretation while image slot was occupied: ${reportMs.toFixed(1)} ms.`);
});

test("The controllable image process handles binary stdout and cancellation", async () => {
  const command = imageProcess([process.execPath, "-e", "process.stdin.pipe(process.stdout)"]);
  const source = Buffer.from([255, 216, 160, 0, 255, 217]);
  assert.deepEqual(await command(source, new AbortController().signal), source);
  const long = imageProcess([process.execPath, "-e", "setInterval(() => {}, 1000)"]);
  const controller = new AbortController();
  const job = long(source, controller.signal);
  const failure = assert.rejects(job, /abort|did not complete/i);
  controller.abort();
  await failure;
});

test("Ollama driver uses JSON mode over loopback and invalid model output falls back", async t => {
  let seen;
  const ollama = require("node:http").createServer(async (req, res) => {
    assert.equal(req.url, "/api/generate");
    const buffers = [];
    for await (const chunk of req) buffers.push(chunk);
    seen = JSON.parse(Buffer.concat(buffers).toString());
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ response: JSON.stringify({ recommendation: "unavailable-choice" }) }));
  });
  const endpoint = await run(ollama);
  t.after(() => stop(ollama));
  const gateway = createInferenceServer({ secret, chooseText: ollamaModel({ endpoint, model: "local-test-a" }) });
  const location = await run(gateway);
  t.after(() => stop(gateway));
  const recommend = localGameRecommender(location, fetch, secret);
  assert.equal(await recommend({ activity: "picnic-set", round: 1, options: ["readiness"],
    evidence: { cleanBoards: 2, hints: 0, mistakes: 0, distinctTargets: 0 } }), null);
  assert.equal(seen.model, "local-test-a");
  assert.equal(seen.stream, false);
  assert.deepEqual(seen.format, { type: "object", properties: { recommendation: { enum: ["readiness", null] } },
    required: ["recommendation"], additionalProperties: false });
  assert.throws(() => ollamaModel({ endpoint, model: "example:cloud" }), /installed local/);
  assert.throws(() => ollamaModel({ endpoint: "https://provider.example", model: "a" }), /loopback/);
});

test("Authenticated relay recovers an accepted delivery after restart through the normal app provider interface", async t => {
  const home = await mkdtemp(join(tmpdir(), "snapdly-relay-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const database = join(home, "receipts.sqlite");
  const inbox = join(home, "inbox");
  const provider = previewProvider(inbox);
  const message = {
    id: randomUUID(), recipient: "caregiver@example.test", subject: "Your snapdly report",
    message: "Open your report at https://snapdly.example.test/reports/123."
  };
  let deliveries = 0;
  const counted = { lookup: provider.lookup, async send(payload) { await provider.send(payload); deliveries++; } };
  const relay = createMailRelay({ secret, database, provider: counted, synthetic: true,
    afterProviderAccept() { throw new Error("Process stopped after upstream accepted"); } });
  let location = await run(relay);
  t.after(() => stop(relay));
  const app = localMailProvider(location, secret);
  await assert.rejects(app.send(message), /did not accept/);
  assert.equal(deliveries, 1);
  assert.equal((await fetch(`${location}/v1/mail/${message.id}`)).status, 401);
  await stop(relay);

  const restarted = createMailRelay({ secret, database, provider: counted, synthetic: true });
  location = await run(restarted);
  t.after(() => stop(restarted));
  const after = localMailProvider(location, secret);
  assert.equal(await after.lookup(message.id), true);
  await Promise.all([after.send(message), after.send(message)]);
  await assert.rejects(after.send({ ...message, message: "Rejected changed payload" }), /did not accept/);
  await assert.rejects(after.send({ ...message, id: randomUUID(), recipient: "external@example.org" }), /did not accept/);
  assert.equal(deliveries, 1);
  assert.deepEqual(await readdir(inbox), [`${message.id}.eml`]);
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const receipt = db.prepare("SELECT * FROM receipts").get();
    assert(receipt.accepted_at);
    assert.deepEqual(Object.keys(receipt), ["id", "digest", "accepted_at"]);
    assert(!JSON.stringify(receipt).includes(message.recipient));
  } finally { db.close(); }

  const replacement = createMailRelay({ secret, database: join(home, "new-receipts.sqlite"), provider: counted, synthetic: true });
  const replacementOrigin = await run(replacement);
  t.after(() => stop(replacement));
  assert.equal(await localMailProvider(replacementOrigin, secret).lookup(message.id), true);
  assert.equal(deliveries, 1);
});

test("Approved avatar survives an unsuccessful replacement and an expiring draft through the authenticated local service", async t => {
  const home = await mkdtemp(join(tmpdir(), "snapdly-avatar-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  let time = when;
  const db = openStore(join(home, "pilot.sqlite"), () => time, { synthetic: true, ledgerPath: join(home, "removals.sqlite") });
  let shouldFail = false;
  const synthetic = syntheticModels();
  const gateway = createInferenceServer({ secret, async renderImage(jpeg, signal) {
    if (shouldFail) throw new Error("Synthetic model unavailable");
    return synthetic.renderImage(jpeg, signal);
  } });
  const inferenceOrigin = await run(gateway);
  const previewDir = join(home, "outbox");
  const worker = createDeliveryWorker(db.pilot, previewProvider(previewDir));
  const appOrigin = "http://snapdly.example.test";
  const app = makeServer({ store: db, origin: appOrigin, now: () => time, runPilotJobs: false, avatarMode: "local",
    renderAvatar: avatarRenderer({ mode: "local", localOrigin: inferenceOrigin, localToken: secret }) });
  const location = await run(app);
  t.after(async () => { await stop(app); await stop(gateway); db.close(); });

  let cookie;
  async function request(path, data) {
    const isPhoto = Buffer.isBuffer(data);
    const response = await fetch(location + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { Origin: appOrigin, ...(cookie ? { Cookie: cookie } : {}),
        ...(data ? { "Content-Type": isPhoto ? "image/png" : "application/json" } : {}) },
      body: isPhoto ? data : data ? JSON.stringify(data) : undefined
    });
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    const result = response.headers.get("content-type")?.startsWith("image/")
      ? Buffer.from(await response.arrayBuffer()) : await response.json();
    return { status: response.status, result };
  }

  const email = "avatar-check@example.test";
  const invite = db.issueInvite(email);
  const register = await request("register", { invite, email, password: "synthetic-avatar-test-pw", timeZone: "America/New_York" });
  assert.equal(register.status, 201);
  await worker.drain();
  const messages = await Promise.all((await readdir(previewDir)).map(name => readFile(join(previewDir, name), "utf8")));
  const verification = messages.map(message => message.match(/#verify=([A-Za-z0-9_-]{43})/)?.[1]).find(Boolean);
  assert.equal((await request("account/verify", { token: verification })).status, 200);
  const { result: child, status } = await request("children", { nickname: "", icon: "shell", ageConfirmed: true });
  assert.equal(status, 201);
  const coreRevision = db.pilot.submitConsent(child.id, "core", Buffer.from("%PDF-core fixture"));
  assert(db.pilot.approveConsent(child.id, "core", coreRevision));
  const path = `avatars/${child.id}`;
  assert.equal((await request(path + "/photo", await fixtureImage())).status, 403);
  const photoRevision = db.pilot.submitConsent(child.id, "photo", Buffer.from("%PDF-photo fixture"));
  assert(db.pilot.approveConsent(child.id, "photo", photoRevision));

  const startedAt = performance.now();
  assert.equal((await request(path + "/photo", await fixtureImage())).status, 202);
  const ready = await eventually(async () => {
    const { result } = await request(path);
    return result.status === "ready" && result;
  }, "an authenticated draft should become ready");
  const generationMs = performance.now() - startedAt;
  const { result: saved } = await request(path + "/approve", { previewId: ready.previewId });
  const version = saved.savedVersion;
  const first = (await request(path + "/saved/" + version)).result;
  assert.equal((await sharp(first).metadata()).hasAlpha, true);
  assert.equal((await request(path + "/preview/" + ready.previewId)).status, 404);

  shouldFail = true;
  assert.equal((await request(path + "/photo", await fixtureImage())).status, 202);
  const failed = await eventually(async () => {
    const { result } = await request(path);
    return result.status === "failed" && result;
  }, "the synthetic replacement must report its failure");
  assert.equal(failed.savedVersion, version);
  assert.deepEqual((await request(path + "/saved/" + version)).result, first);
  time += DAY + 1;
  assert.equal((await request("login", { email, password: "synthetic-avatar-test-pw", kind: "web" })).status, 200);
  assert.equal((await request(path)).result.status, "expired");
  assert.equal(db.avatarVersion(child.id), version);
  t.diagnostic(`Synthetic authenticated avatar preview available in ${generationMs.toFixed(1)} ms.`);
});
