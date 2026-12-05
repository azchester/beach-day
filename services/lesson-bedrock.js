"use strict";

const {
  BedrockClient,
  GetProjectCommand,
  GetInferenceProfileCommand,
  GetModelInvocationLoggingConfigurationCommand
} = require("@aws-sdk/client-bedrock");
const { BedrockRuntimeClient, ConverseCommand } = require("@aws-sdk/client-bedrock-runtime");

function lessonBedrock(env, clients) {
  const project = env.SNAPDLY_BEDROCK_PROJECT_ID || env.SNAPDLY_BEDROCK_PROJECT;
  if (!project || env.SNAPDLY_TUTOR_REMOTE === "off") return null;
  const region = env.SNAPDLY_BEDROCK_REGION,
    model = env.SNAPDLY_BEDROCK_MODEL;
  if (
    !/^proj_[A-Za-z0-9_-]{1,59}$/.test(project) ||
    !/^[a-z]{2}-[a-z-]+-\d$/.test(region || "") ||
    !/^[a-zA-Z0-9][a-zA-Z0-9.:-]{1,120}$/.test(model || "")
  )
    return null;
  const ergo = model === "us.amazon.ergo-1.0";
  // A new profile requires an explicit review of its model and destination Regions.
  if (region !== "us-east-1" || (!ergo && model !== "amazon.nova-micro-v1:0")) return null;
  const config = { region, maxAttempts: 1, ignoreConfiguredEndpointUrls: true, authSchemePreference: ["sigv4"] };
  if (env.SNAPDLY_BEDROCK_ROLE_ARN) {
    const { fromTemporaryCredentials } = require("@aws-sdk/credential-providers");
    config.credentials = fromTemporaryCredentials({
      clientConfig: { region, maxAttempts: 1, ignoreConfiguredEndpointUrls: true },
      params: { RoleArn: env.SNAPDLY_BEDROCK_ROLE_ARN, RoleSessionName: "snapdly-lesson", DurationSeconds: 900 }
    });
  }
  const control = clients?.control || new BedrockClient(config);
  const runtime = clients?.runtime || new BedrockRuntimeClient(config);
  const choose = async (input, signal, onUsage) => {
    const [info, logging, profile] = await Promise.all([
      control.send(new GetProjectCommand({ projectIdentifier: project }), { abortSignal: signal }),
      control.send(new GetModelInvocationLoggingConfigurationCommand({}), { abortSignal: signal }),
      ergo
        ? control.send(new GetInferenceProfileCommand({ inferenceProfileIdentifier: model }), { abortSignal: signal })
        : null
    ]);
    if (
      info.id !== project ||
      info.status !== "active" ||
      info.dataRetention?.mode !== "none" ||
      logging?.$metadata?.httpStatusCode !== 200 ||
      logging.loggingConfig != null
    )
      throw new Error("Privacy settings unavailable");
    if (ergo) {
      const approved = ["us-east-1", "us-east-2", "us-west-1", "us-west-2"].map(
        r => "arn:aws:bedrock:" + r + "::foundation-model/amazon.ergo-1.0"
      );
      if (
        profile?.inferenceProfileId !== model ||
        profile.status !== "ACTIVE" ||
        profile.type !== "SYSTEM_DEFINED" ||
        !profile.models?.length ||
        !profile.models.every(m => approved.includes(m.modelArn))
      )
        throw new Error("Inference profile unavailable");
    }
    signal.throwIfAborted();
    const reply = await runtime.send(
      new ConverseCommand({
        projectIdentifier: project,
        modelId: model,
        system: [
          {
            text: "Select the least help supported by the observations, skill estimate and earlier outcomes. Choose continue for insufficient evidence or ordinary play. Return only a JSON object with strategyId, reason and evidenceRefs. Copy the selected option’s id, reason and requiredRefs exactly."
          }
        ],
        messages: [{ role: "user", content: [{ text: JSON.stringify(input) }] }],
        ...(ergo
          ? { inferenceConfig: { maxTokens: 768 }, additionalModelRequestFields: { reasoning_effort: "low" } }
          : { inferenceConfig: { maxTokens: 128, temperature: 0 } })
      }),
      { abortSignal: signal }
    );
    if (reply.usage) onUsage?.(reply.usage);
    const parts = reply.output?.message?.content?.filter(part => typeof part.text === "string");
    if (
      reply.stopReason !== "end_turn" ||
      parts?.length !== 1 ||
      typeof parts[0].text !== "string" ||
      parts[0].text.length > 512
    )
      return null;
    return JSON.parse(parts[0].text);
  };
  choose.model = model;
  return choose;
}
module.exports = { lessonBedrock };
