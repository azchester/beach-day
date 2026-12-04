"use strict";

const { createServer } = require("node:http");
const { execFile, spawn } = require("node:child_process");
const { isAbsolute, join } = require("node:path");
const sharp = require("sharp");
const { integer } = require("../server/pilot-evidence");
const { CATALOG } = require("../lesson-engine");
const { ServiceError, token, authorize, address, origin, expectType, readBytes, readJson, reply, fail } = require("./local-http");

const briefOptions = ["attempts", "first-response", "assistance"];
const gameOptions = ["readiness", "practice"];
const adaptiveActivities = ["picnic-set", "picnic-serve", "sound-picture", "sound-letter"];
const imageInputLimit = 2 * 1024 * 1024;
const imageOutputLimit = 8 * 1024 * 1024;
const textTimeout = 3500;
const imageTimeout = 165_000;
const sagemakerImageTimeout = 35 * 60_000;

function offered(values, allowed) {
  if (!Array.isArray(values) || !values.length || values.length > allowed.length ||
      values.some(value => !allowed.includes(value)) || new Set(values).size !== values.length) {
    throw new ServiceError(400, "Invalid model options.");
  }
  return values;
}

function counts(source, bounds) {
  return Object.fromEntries(Object.entries(bounds).map(([key, maximum]) => {
    if (!integer(source?.[key], 0, maximum)) throw new ServiceError(400, "Invalid model evidence.");
    return [key, source[key]];
  }));
}

function briefInput({ observations }) {
  if (!Array.isArray(observations) || !observations.length || observations.length > Object.keys(CATALOG).length) {
    throw new ServiceError(400, "Invalid observations.");
  }
  return {
    observations: observations.map(item => {
      if (!Object.hasOwn(CATALOG, item?.activity) || !CATALOG[item.activity].scored) throw new ServiceError(400, "Invalid activity.");
      return {
        activity: item.activity,
        ...counts(item, { visits: 10_000_000, completed: 10_000_000, firstResponses: 1_000_000_000,
          hints: 1_000_000_000, corrections: 1_000_000_000 }),
        options: offered(item.options, briefOptions)
      };
    })
  };
}

function gameInput({ activity, round, options, evidence }) {
  if (!adaptiveActivities.includes(activity) || !integer(round, 1, activity === "picnic-serve" ? 4 : 6)) {
    throw new ServiceError(400, "Invalid activity or round.");
  }
  return { activity, round, options: offered(options, gameOptions),
    evidence: counts(evidence, { cleanBoards: 2, hints: 500, mistakes: 1000, distinctTargets: 4 }) };
}

function textOutput(kind, input, result) {
  if (kind === "brief") {
    const { activityIndex, option } = result || {};
    if (!integer(activityIndex, 0, input.observations.length - 1) || !input.observations[activityIndex].options.includes(option)) {
      throw new ServiceError(422, "The interpretation was outside the offered options.");
    }
    return { activityIndex, option };
  }
  const recommendation = result?.recommendation;
  if (recommendation !== null && !input.options.includes(recommendation)) {
    throw new ServiceError(422, "The recommendation was outside the offered options.");
  }
  return { recommendation };
}

function createInferenceServer({ secret, chooseText, renderImage, syntheticTextOnly = false, avatarTimeout = imageTimeout }) {
  let textInFlight = 0;
  let imageInFlight = 0;
  return createServer(async (request, response) => {
    try {
      authorize(request, secret);
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      if (request.method === "GET" && path === "/health") {
        return reply(response, 200, { text: Boolean(chooseText), image: Boolean(renderImage), textInFlight, imageInFlight });
      }
      if (request.method !== "POST") throw new ServiceError(404, "Route unavailable.");
      const controller = new AbortController();
      response.once("close", () => { if (!response.writableFinished) controller.abort(); });
      if (path === "/v1/avatar") {
        expectType(request, "image/jpeg");
        if (!renderImage || imageInFlight >= 1) throw new ServiceError(503, "The local illustrator is busy or unavailable.");
        imageInFlight++;
        let source, output, preview;
        try {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(avatarTimeout)]);
          source = await readBytes(request, imageInputLimit);
          const image = sharp(source, { limitInputPixels: 1024 * 1024 });
          const metadata = await image.metadata();
          if (metadata.format !== "jpeg" || metadata.width > 1024 || metadata.height > 1024) {
            throw new ServiceError(400, "Expected a normalized JPEG.");
          }
          signal.throwIfAborted();
          output = await renderImage(source, signal);
          signal.throwIfAborted();
          if (!Buffer.isBuffer(output) || output.length > imageOutputLimit) throw new Error("Invalid illustration");
          const decoded = sharp(output, { limitInputPixels: 4_000_000 });
          const { format, hasAlpha } = await decoded.metadata();
          if (format !== "png" || !hasAlpha) throw new Error("Expected an alpha PNG");
          preview = await decoded.resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true }).png().toBuffer();
          if (response.destroyed || signal.aborted) return;
          const delivery = preview;
          response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store", "Content-Length": delivery.length });
          response.once("close", () => delivery.fill(0));
          response.end(delivery);
          preview = null;
        } finally {
          source?.fill(0);
          output?.fill(0);
          preview?.fill(0);
          imageInFlight--;
        }
        return;
      }
      if (path !== "/v1/brief" && path !== "/v1/recommendation") throw new ServiceError(404, "Route unavailable.");
      if (syntheticTextOnly && request.headers["x-snapdly-synthetic"] !== "1") {
        throw new ServiceError(403, "This text service requires a synthetic household.");
      }
      expectType(request, "application/json");
      if (!chooseText || textInFlight >= 2) throw new ServiceError(503, "The local text model is busy or unavailable.");
      textInFlight++;
      try {
        const data = await readJson(request);
        const kind = path === "/v1/brief" ? "brief" : "recommendation";
        const input = kind === "brief" ? briefInput(data) : gameInput(data);
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(textTimeout)]);
        const result = await chooseText(kind, input, signal);
        signal.throwIfAborted();
        return reply(response, 200, textOutput(kind, input, result));
      } finally {
        textInFlight--;
      }
    } catch (error) {
      if (!request.complete) request.resume();
      return fail(response, error);
    }
  });
}

function ollamaModel({ endpoint, model }, fetchModel = fetch) {
  if (typeof model !== "string" || !model.trim() || /(?:cloud|https?:)/i.test(model)) {
    throw new Error("Select an installed local Ollama model tag.");
  }
  const target = origin(endpoint, "SNAPDLY_OLLAMA_ORIGIN");
  return async (kind, input, signal) => {
    const prompt = kind === "brief"
      ? "Select the most useful factual observation. Use assistance when a hint or correction helps explain a result. Use first-response when independent responses are informative. Return activityIndex and the exact offered option."
      : "Select one offered next lesson step if useful. Readiness fits two clean boards without help. Practice fits repeated mistakes. Return null if the standard next step is better.";
    const choices = kind === "brief"
      ? {
        activityIndex: { type: "integer", enum: input.observations.map((_, index) => index) },
        option: { type: "string", enum: [...new Set(input.observations.flatMap(item => item.options))] }
      }
      : { recommendation: { enum: [...input.options, null] } };
    const format = { type: "object", properties: choices, required: Object.keys(choices), additionalProperties: false };
    const response = await fetchModel(target + "/api/generate", {
      method: "POST", redirect: "error", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt: `${prompt}\n${JSON.stringify(input)}`, stream: false,
        format, options: { temperature: 0, num_predict: 96 } })
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error("Local Ollama unavailable");
    }
    const bytes = await readBytes(response.body, 32 * 1024);
    try { return JSON.parse(JSON.parse(bytes.toString("utf8")).response); }
    finally { bytes.fill(0); }
  };
}

function imageProcess(command) {
  if (!Array.isArray(command) || !command.length || command.some(arg => typeof arg !== "string" || arg.includes("\0")) ||
      !isAbsolute(command[0])) throw new Error("Set SNAPDLY_IMAGE_COMMAND to a JSON argument array beginning with an absolute executable path.");
  return (jpeg, signal) => new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = spawn(command[0], command.slice(1), {
      signal, killSignal: "SIGKILL", stdio: ["pipe", "pipe", "ignore"],
      env: {
        PATH: process.env.PATH, HOME: process.env.HOME, PYTHONDONTWRITEBYTECODE: "1",
        HF_HUB_OFFLINE: "1", TRANSFORMERS_OFFLINE: "1", HF_DATASETS_OFFLINE: "1"
      }
    });
    const chunks = [];
    let size = 0;
    let exceeded = false;
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > imageOutputLimit) {
        chunk.fill(0);
        exceeded = true;
        child.kill("SIGKILL");
      } else chunks.push(chunk);
    });
    child.stdin.on("error", () => { /* The exit callback detects a failed runner. */ });
    child.on("error", reject);
    child.once("close", code => {
      try {
        if (code !== 0 || exceeded || signal.aborted) return reject(new Error("The local image process did not complete."));
        resolve(Buffer.concat(chunks, size));
      } finally {
        for (const chunk of chunks) chunk.fill(0);
      }
    });
    child.stdin.end(jpeg);
  });
}

function syntheticModels() {
  return {
    chooseText: async (kind, input) => kind === "brief"
      ? { activityIndex: 0, option: input.observations[0].options.at(-1) }
      : { recommendation: input.options[0] },
    renderImage: async jpeg => sharp(jpeg).resize({ width: 384, height: 384, fit: "contain", background: "#00000000" })
      .ensureAlpha().png({ palette: true, colours: 24 }).toBuffer()
  };
}

function bedrockModel(python, run = execFile) {
  const worker = join(__dirname, "../scripts/bedrock_pilot.py");
  return (kind, input, signal) => new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = run(python, [worker, kind], { signal, killSignal: "SIGKILL", maxBuffer: 2048 },
      (error, stdout, stderr) => {
        if (error) {
          // Keep worker output out of HTTP responses and expose only sanitized SDK diagnostics to the test.
          const diagnostic = stderr?.match(/^Bedrock Converse failed \([A-Za-z0-9, -]{1,165}\)\.$/m)?.[0];
          return reject(new Error(diagnostic || "Bedrock pilot inference is unavailable."));
        }
        try { resolve(JSON.parse(stdout)); }
        catch { reject(new Error("Bedrock pilot inference returned invalid JSON.")); }
      });
    child.stdin.on("error", reject);
    child.stdin.end(JSON.stringify(input));
  });
}

if (require.main === module) {
  process.umask(0o077);
  const env = process.env;
  const secret = token(env.SNAPDLY_INFERENCE_TOKEN, "SNAPDLY_INFERENCE_TOKEN");
  const bind = address(env.SNAPDLY_INFERENCE_HOST, env.SNAPDLY_INFERENCE_PORT, 8769);
  const synthetic = env.SNAPDLY_INFERENCE_MODE === "synthetic";
  const bedrock = env.SNAPDLY_INFERENCE_MODE === "bedrock";
  if ((synthetic || bedrock) && (env.SNAPDLY_SYNTHETIC !== "1" || env.NODE_ENV === "production")) {
    throw new Error("Synthetic inference requires a synthetic pilot.");
  }
  const models = synthetic || bedrock ? syntheticModels() : {
    chooseText: env.SNAPDLY_OLLAMA_MODEL && ollamaModel({
      endpoint: env.SNAPDLY_OLLAMA_ORIGIN || "http://127.0.0.1:11434", model: env.SNAPDLY_OLLAMA_MODEL
    }),
    renderImage: env.SNAPDLY_IMAGE_COMMAND && imageProcess(JSON.parse(env.SNAPDLY_IMAGE_COMMAND))
  };
  if (bedrock) models.chooseText = bedrockModel(env.SNAPDLY_BEDROCK_PYTHON || "python3");
  const sagemaker = env.SNAPDLY_IMAGE_BACKEND === "sagemaker";
  if (sagemaker) {
    if (synthetic || bedrock || models.renderImage) throw new Error("Choose one avatar renderer.");
    models.renderImage = require("./sagemaker-avatar").sagemakerAvatar({
      endpoint: env.SNAPDLY_SAGEMAKER_ENDPOINT, component: env.SNAPDLY_SAGEMAKER_COMPONENT, region: env.AWS_REGION
    });
  }
  if (!models.chooseText && !models.renderImage) throw new Error("Configure at least one local model.");
  createInferenceServer({ secret, ...models, syntheticTextOnly: bedrock,
    avatarTimeout: sagemaker ? sagemakerImageTimeout : imageTimeout
  }).listen(bind, () => console.log("Inference gateway is ready."));
}

module.exports = { bedrockModel, createInferenceServer, imageProcess, ollamaModel, syntheticModels };
