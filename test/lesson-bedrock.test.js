"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lessonBedrock } = require("../services/lesson-bedrock");
const env = {
  SNAPDLY_BEDROCK_PROJECT_ID: "proj_test",
  SNAPDLY_BEDROCK_REGION: "us-east-1",
  SNAPDLY_BEDROCK_MODEL: "amazon.nova-micro-v1:0"
};
const input = {
  activity: "paint",
  stage: "one",
  format: "match-mark",
  target: "2",
  options: [{ id: "compare-marks", reason: "repeated_contrast", requiredRefs:["e1","e2"] }],
  observations: { independentError: 2 },
  prior: []
};
const answer = { strategyId: "compare-marks", reason: "repeated_contrast", evidenceRefs:["e1","e2"] };

test("Bedrock validates the configured project and disabled logging on every call and sends only the structured selection", async () => {
  const commands = [];
  let retention = "none",
    active = true,
    loggingConfig;
  const control = {
    async send(cmd) {
      commands.push(cmd);
      return cmd.constructor.name === "GetProjectCommand"
        ? { id: "proj_test", status: active ? "active" : "archived", dataRetention: { mode: retention } }
        : { $metadata: { httpStatusCode: 200 }, loggingConfig };
    }
  };
  const runtime = {
    async send(cmd) {
      commands.push(cmd);
      return { stopReason: "end_turn", output: { message: { content: [{ text: JSON.stringify(answer) }] } } };
    }
  };
  const select = lessonBedrock(env, { control, runtime });
  const signal = new AbortController().signal;
  assert.deepEqual(await select(input, signal), answer);
  const call = commands.at(-1).input;
  assert.equal(call.projectIdentifier, env.SNAPDLY_BEDROCK_PROJECT_ID);
  assert.equal(call.modelId, env.SNAPDLY_BEDROCK_MODEL);
  assert.deepEqual(JSON.parse(call.messages[0].content[0].text), input);
  retention = "inherit";
  await assert.rejects(select(input, signal));
  retention = "none";
  loggingConfig = { textDataDeliveryEnabled: true };
  await assert.rejects(select(input, signal));
  loggingConfig = undefined;
  active = false;
  await assert.rejects(select(input, signal));
  assert.equal(commands.filter(c => c.constructor.name === "ConverseCommand").length, 1);
  assert.equal(lessonBedrock({ ...env, SNAPDLY_TUTOR_REMOTE: "off" }), null);
});

test("US Ergo verifies the active profile and every routing destination before invoking", async () => {
  const model = "us.amazon.ergo-1.0";
  let profile = {
    inferenceProfileId: model,
    status: "ACTIVE",
    type: "SYSTEM_DEFINED",
    models: [{ modelArn: "arn:aws:bedrock:us-west-2::foundation-model/amazon.ergo-1.0" }]
  };
  let calls = 0;
  const control = {
    async send(command) {
      if (command.constructor.name === "GetInferenceProfileCommand") return profile;
      if (command.constructor.name === "GetProjectCommand")
        return { id: env.SNAPDLY_BEDROCK_PROJECT_ID, status: "active", dataRetention: { mode: "none" } };
      return { $metadata: { httpStatusCode: 200 } };
    }
  };
  const runtime = {
    async send(command) {
      calls++;
      assert.equal(command.input.modelId, model);
      assert.equal(command.input.projectIdentifier, env.SNAPDLY_BEDROCK_PROJECT_ID);
      return { stopReason: "end_turn", output: { message: { content: [{ text: JSON.stringify(answer) }] } } };
    }
  };
  const select = lessonBedrock({ ...env, SNAPDLY_BEDROCK_MODEL: model }, { control, runtime });
  const signal = new AbortController().signal;
  assert.deepEqual(await select(input, signal), answer);
  profile = { ...profile, status: "INACTIVE" };
  await assert.rejects(select(input, signal));
  profile = {
    ...profile,
    status: "ACTIVE",
    models: [...profile.models, { modelArn: "arn:aws:bedrock:eu-west-1::foundation-model/amazon.ergo-1.0" }]
  };
  await assert.rejects(select(input, signal));
  assert.equal(calls, 1);
  assert.equal(lessonBedrock({ ...env, SNAPDLY_BEDROCK_MODEL: "global.unreviewed-1" }), null);
});

test("a choice must cite every supporting fact from its own option exactly once", () => {
  const { permittedChoice } = require("../server/lesson-packet");
  const options = [...input.options, { id: "continue", reason: "ordinary_practice", requiredRefs: [] }];
  assert.ok(permittedChoice(answer, options));
  assert.ok(permittedChoice({ strategyId:"continue", reason:"ordinary_practice", evidenceRefs:[] }, options));
  for (const invalid of [
    null, {}, { strategyId:answer.strategyId, reason:answer.reason },
    { ...answer, text:"Look here" }, { ...answer, evidenceRefs:["e1"] }, { ...answer, evidenceRefs:["e1","e1"] },
    { ...answer, evidenceRefs:["e2","e3"] }, { ...answer, evidenceRefs:["e1","e2","e3"] },
    { ...answer, evidenceRefs:"e1" }, { ...answer, reason:"ordinary_practice" }, { ...answer, strategyId:"unlock" },
    { strategyId:"continue",reason:"ordinary_practice",evidenceRefs:["e1"] }
  ]) assert.equal(permittedChoice(invalid, options), false);
});
