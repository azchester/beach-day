"use strict";

const { ACTIVITY } = require("./pilot-evidence");
const { gameProgress } = require("./pilot-progress");
const plannedCatalog = require("./curriculum-planned.json");

// The approved age-four curriculum. Each activity has one primary branch.
const areas = [
  { id: "practical", title: "Practical Life", activities: [
    ["picnic-set", "Set a place", "Choose a plate, cup, fork and napkin for one guest."]
  ] },
  { id: "sensorial", title: "Sensorial", activities: [
    ["tidy", "Sort by a rule", "Sort the same pieces by kind, color, size and pairs of attributes."],
    ["paint", "Match printed symbols", "Find regions with the same printed mark as the paint pot."]
  ] },
  { id: "mathematics", title: "Mathematics", activities: [
    ["picnic-serve", "One setting per person", "Give each guest one complete place setting."],
    ["puzzle", "Connect parts of a whole", "Use matching edges and picture details to join puzzle pieces."],
    ["path", "Plan a route", "Choose connected squares and find a new way around an obstacle."]
  ] },
  { id: "language", title: "Language", activities: [
    ["sand-letters", "Early writing · Form capital letters", "Trace, copy and write capitals from their spoken names."],
    ["sound-picture", "Match beginning sounds", "Listen for words that start with the same sound."],
    ["sound-letter", "Connect sounds to letters", "Choose pictures whose names begin with the target letter’s sound."]
  ] },
  { id: "cultural", title: "Cultural Studies and the arts", activities: [
    ["crayon", "Observe and draw", "Explore a shell reference or choose a picture for free drawing."]
  ] }
];

function challenge(activity, state) {
  if (activity === "sand-letters") return state.memoryCount + " of 26 written from memory";
  if (activity === "paint") return { one: "Pictures with one label type", two: "Pictures with two label types", random: "Pictures with mixed label types" }[state.stage];
  if (activity === "puzzle") return `${state.pieces}-piece pictures`;
  if (activity === "tidy") return `${state.creditedSlots.length} of 3 circuits finished in the current group`;
  if (state.unlockedRounds) {
    const unit = activity.startsWith("sound") ? "Level" : "Round";
    return `${unit} ${Math.max(...state.unlockedRounds)} available`;
  }
  return null;
}

function curriculumMap(childId, history, savedReports, planned = plannedCatalog) {
  const courses = areas.map(area => ({
    id: area.id,
    title: area.title,
    activities: area.activities.map(([id, skill, objective]) => {
      const crayon = id === "crayon";
      const attempts = history.filter(row => row.activity === id && (!crayon || row.contentId === "visit"));
      const completions = crayon ? 0 : savedReports.filter(report => report.activity === id).length;
      const last = attempts.at(-1);
      const state = gameProgress(childId, id, attempts);
      return {
        id, title: ACTIVITY[id][0], skill, objective, homeActivity: ACTIVITY[id][1],
        status: completions ? "completed" : attempts.length ? "practiced" : "available",
        attempts: attempts.length, completions,
        lastPlayed: last?.playDate || null,
        ...(id === "sand-letters" && attempts.length && { lastSync: attempts.reduce((latest,row)=>Math.max(latest,row.acceptedAt || 0),0) }),
        challenge: challenge(id, state),
        ...(id === "sand-letters" && { letters: Object.entries(state.letters).sort(([a], [b]) => a.localeCompare(b)).flatMap(([letter, info]) => {
          const observation = require("../sand-letters").describe(info);
          return observation ? [{ letter, observation: observation[0], date: observation[1], next: observation[2] }] : [];
        }) }),
        ...(crayon && { foregroundMs: attempts.reduce((total, row) => total + (row.evidence.activeMs || 0), 0) })
      };
    })
  }));
  const activities = courses.flatMap(area => area.activities);
  const recentPractice = activities.filter(node => node.status === "practiced" && node.id !== "crayon")
    .sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed));
  const latest = activities.filter(node => node.lastPlayed).sort((a, b) => b.lastPlayed.localeCompare(a.lastPlayed))[0];
  const recentArea = latest && courses.find(area => area.activities.includes(latest));
  const suggested = recentPractice[0] || recentArea?.activities.find(node => node.status === "available")
    || activities.find(node => node.status === "available") || latest || activities[0];
  const ids = new Set(activities.map(node => node.id));
  let plannedCount = 0;
  for (const entry of planned) {
    if (entry?.approved !== true || typeof entry.id !== "string" || !/^[a-z][a-z0-9-]*$/.test(entry.id) || ids.has(entry.id)) continue;
    const area = courses.find(item => item.id === entry.area);
    if (!area || ![entry.title, entry.skill, entry.objective].every(value => typeof value === "string" && value.trim())) continue;
    area.activities.push({ id: entry.id, title: entry.title, skill: entry.skill, objective: entry.objective, status: "planned" });
    ids.add(entry.id);
    plannedCount++;
  }
  return { childId, areas: courses, suggested: suggested.id, plannedCount };
}

module.exports = { curriculumMap };
