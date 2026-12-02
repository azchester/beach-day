"use strict";

const { setTimeout: delay } = require("node:timers/promises");
const { InvokeEndpointCommand, SageMakerRuntimeClient } = require("@aws-sdk/client-sagemaker-runtime");

const probeType = "application/vnd.snapdly.avatar-probe";
const pngType = "image/png";
const outputLimit = 8 * 1024 * 1024;

function needsCapacity(error, endpoint) {
  if (error.name === "ModelNotReadyException") return true;
  if (error.name !== "ValidationError") return false;
  const startingEndpoint = /^Endpoint ([a-z0-9-]+) of account [0-9]{12} not found\.?$/i.exec(error.message)?.[1];
  return startingEndpoint === endpoint ||
    /\b(?:no capacity|no (?:active |available )?copies|currently (?:has |have )?zero copies)\b/i.test(error.message);
}

function sagemakerAvatar({ endpoint, component, region = "us-east-1", send, wait = delay }) {
  const name = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
  if (!name.test(endpoint ?? "") || !name.test(component ?? "")) {
    throw new Error("Configure the SageMaker avatar endpoint and inference component.");
  }
  if (!send) {
    const client = new SageMakerRuntimeClient({ region, maxAttempts: 1 });
    send = (input, signal) => client.send(new InvokeEndpointCommand(input), { abortSignal: signal });
  }

  function invoke(body, contentType, accept, signal) {
    return send({ EndpointName: endpoint, InferenceComponentName: component, Body: body,
      ContentType: contentType, Accept: accept }, signal);
  }

  return async (photo, signal) => {
    for (;;) {
      signal.throwIfAborted();
      try {
        // Trigger capacity with a fixed payload while the photo stays in the app and gateway.
        const probe = await invoke(Buffer.from("ping"), probeType, "text/plain", signal);
        if (probe.ContentType !== "text/plain" || Buffer.from(probe.Body || []).toString() !== "ready") {
          throw new Error("SageMaker avatar readiness check failed.");
        }
        break;
      } catch (error) {
        if (!needsCapacity(error, endpoint)) throw error;
        await wait(10_000, undefined, { signal });
      }
    }
    signal.throwIfAborted();
    const response = await invoke(photo, "image/jpeg", pngType, signal);
    const body = response.Body;
    if (response.ContentType !== pngType || !body?.length || body.length > outputLimit) {
      body?.fill(0);
      throw new Error("SageMaker returned an invalid avatar response.");
    }
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  };
}

module.exports = { sagemakerAvatar };
