"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { sagemakerAvatar } = require("../services/sagemaker-avatar");

const target = { endpoint: "snapdly-avatar", component: "snapdly-flux" };
const ready = { ContentType: "text/plain", Body: Buffer.from("ready") };

test("SageMaker wakes on a fixed probe, then sends only the normalized image", async () => {
  const photo = Buffer.from("synthetic input");
  const output = Uint8Array.from([1, 2, 3]);
  const signal = new AbortController().signal;
  const invocations = [];
  const render = sagemakerAvatar({ ...target,
    wait: async (ms, _, options) => {
      assert.equal(ms, 10_000);
      assert.equal(options.signal, signal);
    },
    async send(input, abortSignal) {
      invocations.push(input);
      assert.equal(abortSignal, signal);
      assert.equal(input.EndpointName, target.endpoint);
      assert.equal(input.InferenceComponentName, target.component);
      if (invocations.length === 1) {
        throw Object.assign(new Error(`Endpoint ${target.endpoint} of account 123456789012 not found.`), { name: "ValidationError" });
      }
      if (invocations.length === 2) {
        throw Object.assign(new Error("Inference Component has no capacity to process this request."), { name: "ValidationError" });
      }
      if (invocations.length === 3) return ready;
      return { ContentType: "image/png", Body: output };
    }
  });
  const preview = await render(photo, signal);
  assert.deepEqual(invocations.map(({ ContentType, Body }) => [ContentType, Body.toString()]), [
    ["application/vnd.snapdly.avatar-probe", "ping"], ["application/vnd.snapdly.avatar-probe", "ping"],
    ["application/vnd.snapdly.avatar-probe", "ping"], ["image/jpeg", "synthetic input"]
  ]);
  assert.equal(invocations[3].Body, photo);
  assert.deepEqual(preview, Buffer.from(output));
  preview.fill(0);
  assert.deepEqual([...output], [0, 0, 0]);
});

test("SageMaker cancellation during warm-up and access failures leave the photo local", async () => {
  const controller = new AbortController();
  const render = sagemakerAvatar({ ...target,
    wait: async () => controller.abort(),
    async send(input) {
      assert.equal(input.Body.toString(), "ping");
      throw Object.assign(new Error(), { name: "ModelNotReadyException" });
    }
  });
  await assert.rejects(render(Buffer.from("synthetic input"), controller.signal), { name: "AbortError" });

  let calls = 0;
  const denied = sagemakerAvatar({ ...target,
    async send(input) {
      calls++;
      assert.equal(input.Body.toString(), "ping");
      throw Object.assign(new Error(), { name: "AccessDeniedException" });
    }
  });
  await assert.rejects(denied(Buffer.from("synthetic input"), new AbortController().signal), { name: "AccessDeniedException" });
  assert.equal(calls, 1);
});
