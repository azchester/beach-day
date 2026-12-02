"use strict";

const { createHash } = require("node:crypto");
const { integer } = require("./pilot-evidence");
const options = ["attempts", "first-response", "assistance"];
const readinessRounds = {
  "picnic-set": [1, 2], "picnic-serve": [1], "sound-picture": [2, 3, 4], "sound-letter": [2, 3, 4]
};

async function postJson(fetchModel, url, input, token, synthetic) {
  const response = await fetchModel(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
    headers: { "Content-Type": "application/json", Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(synthetic ? { "X-Snapdly-Synthetic": "1" } : {}) },
    body: JSON.stringify(input)
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Inference unavailable");
  }
  let output = "";
  for await (const chunk of response.body) {
    output += Buffer.from(chunk).toString("utf8");
    if (output.length > 2048) throw new Error("Inference output is too large");
  }
  return JSON.parse(output);
}

function factsFor(activity) {
  const evidence = activity.observations.map(observation => observation.evidence);
  const sum = (field) => evidence.reduce((total, facts) => total + (facts[field] || 0), 0);
  return {
    activity: activity.activity, visits: activity.visits, completed: activity.completed,
    firstResponses: sum("firstIndependent"), hints: sum("hints"), corrections: sum("corrections")
  };
}

function sentences(title, facts) {
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const choices = {
    attempts: `${title} recorded ${plural(facts.visits, "visit")} and ${plural(facts.completed, "completion")} in this period.`
  };
  if (facts.firstResponses) choices["first-response"] =
    `In ${title}, play included ${plural(facts.firstResponses, "independent first response")}.`;
  if (facts.hints || facts.corrections) choices.assistance =
    `In ${title}, play included ${plural(facts.hints, "hint")} and ${plural(facts.corrections, "correction")}.`;
  return choices;
}

function localBriefInterpreter(origin, fetchModel = fetch, token) {
  if (!origin) return null;
  const cache = new Map();
  return function interpret(report, synthetic = false) {
    const assessed = report.activities.filter(activity => activity.activity !== "crayon");
    if (!assessed.length) return report;
    const facts = assessed.map(factsFor);
    const choices = assessed.map((activity, i) => sentences(activity.title, facts[i]));
    const input = facts.map((item, i) => ({ ...item, options: Object.keys(choices[i]) }));
    const key = createHash("sha256").update(JSON.stringify([synthetic, input])).digest("hex");
    const existing = cache.get(key);
    if (existing?.expires > Date.now()) return { ...report, interpretation: existing.state, ...(existing.summary ? { summary: existing.summary } : {}) };
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    const entry = { state: "pending", expires: Date.now() + 60_000 };
    cache.set(key, entry);
    void (async () => {
      try {
        const { activityIndex, option } = await postJson(fetchModel, `${origin}/v1/brief`, { observations: input }, token, synthetic);
        if (!Number.isInteger(activityIndex) || !options.includes(option) || !choices[activityIndex]?.[option]) {
          throw new Error("Unsupported interpretation");
        }
        entry.summary = choices[activityIndex][option];
        entry.state = "ready";
      } catch {
        entry.state = "unavailable";
      }
    })();
    return { ...report, interpretation: "pending" };
  };
}

function localGameRecommender(origin, fetchModel = fetch, token) {
  return async function suggest(body, synthetic = false) {
    const { activity, round, options: offered, evidence } = body;
    if (!origin || typeof activity !== "string" || !Object.hasOwn(readinessRounds, activity) ||
      !integer(round, 1, activity === "picnic-serve" ? 4 : 6) || !Array.isArray(offered) ||
      offered.length > 2 || !evidence || typeof evidence !== "object") return null;
    const { cleanBoards, hints, mistakes, distinctTargets } = evidence;
    if (!integer(cleanBoards, 0, 2) || !integer(hints, 0, 500) || !integer(mistakes, 0, 1000)
      || !integer(distinctTargets, 0, 4)) return null;
    const sound = activity.startsWith("sound-");
    const permitted = new Set();
    if (offered.includes("readiness") && readinessRounds[activity].includes(round) &&
      cleanBoards === 2 && hints === 0 && mistakes === 0 && (!sound || distinctTargets >= 2)) permitted.add("readiness");
    if (offered.includes("practice") && (sound || round > 1) && mistakes >= 2) permitted.add("practice");
    if (!permitted.size) return null;
    try {
      const result = await postJson(fetchModel, `${origin}/v1/recommendation`, {
        activity, round, options: [...permitted], evidence: { cleanBoards, hints, mistakes, distinctTargets }
      }, token, synthetic);
      return permitted.has(result.recommendation) ? result.recommendation : null;
    } catch {
      return null;
    }
  };
}

module.exports = { localBriefInterpreter, localGameRecommender };
