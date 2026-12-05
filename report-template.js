(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReportTemplate = factory();
})(globalThis, function () {
  "use strict";

  const activityTitles = {
    paint: "Paint by Number",
    "picnic-set": "Beach Picnic · Set a Place",
    "picnic-serve": "Beach Picnic · Serve the Guests",
    "sound-picture": "Beach Sound Hunt · Pictures",
    "sound-letter": "Beach Sound Hunt · Letters",
    tidy: "Tide Pool Tidy",
    path: "Crab Path",
    puzzle: "Beach Puzzle",
    "sand-letters": "Sand Letters",
    crayon: "Crayon"
  };
  function dateLabel(date) {
    if (!date) return "";
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
  }

  function timeLabel(time, timeZone) {
    if (!time) return "";
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(time));
  }

  function periodLabel(from, to) {
    return from === to ? dateLabel(from) : dateLabel(from) + " – " + dateLabel(to);
  }

  function reportTitle(report) {
    return report.kind === "weekly" ? "Weekly report" : (activityTitles[report.activity] || "Activity") + " completion";
  }

  function count(number, singular, plural = singular + "s") {
    return number + " " + (number === 1 ? singular : plural);
  }

  function paintObservation(evidence) {
    const { attempted = 0, offered = 0, filled = 0, firstIndependent = 0, firstAssisted = 0,
      mistakes = 0, corrections = 0, assistedCorrections = 0, hints = 0, labelTypes = [], matchedLabels = [] } = evidence;
    const parts = [
      "Filled " + filled + " of " + offered + " regions.",
      "Matched " + firstIndependent + " of " + attempted + " attempted regions on the first try without a hint."
    ];
    if (labelTypes.length) parts.push("The picture used " + new Intl.ListFormat("en-US", { type: "conjunction" }).format(labelTypes) + " as labels.");
    if (firstAssisted) parts.push("Matched " + count(firstAssisted, "region") + " on the first try with a hint.");
    if (mistakes) parts.push("Made " + count(mistakes, "mismatch", "mismatches") + " and corrected " + count(corrections, "region") + ".");
    if (assistedCorrections) parts.push("Used a hint before correcting " + count(assistedCorrections, "region") + ".");
    if (hints) parts.push("Used " + count(hints, "hint") + ".");
    const labels = Array.isArray(matchedLabels) ? matchedLabels.map(label => (label.id || label).replaceAll("-", " ")).filter(Boolean) : [];
    if (labels.length) parts.push("Matching labels included " + [...new Set(labels)].join(", ") + ".");
    return parts.join(" ");
  }

  function observationText(activity, observation) {
    if (observation.summary) return observation.summary;
    if (activity === "paint") return paintObservation(observation.evidence || {});
    const evidence = observation.evidence || {};
    const observations = [];
    if (activity === "puzzle" && Number.isFinite(evidence.pieces)) {
      observations.push(count(evidence.pieces, "piece") + " on this board");
      if (observation.outcome !== "completed" && evidence.largestGroup) {
        observations.push(count(evidence.largestGroup, "piece") + " in the largest connected group");
      }
      if (evidence.credit) {
        const seconds = Math.floor(evidence.activeMs / 1000);
        observations.push(count(seconds, "second") + " with the puzzle open in the foreground");
        observations.push(count(evidence.credit.targetMs / 60_000, "minute") + " target for a hint-free finish");
        observations.push(Math.min(3, evidence.credit.after) + " of 3 hint-free finishes at this level");
      }
      if (evidence.previews) observations.push("Chose to look at the reference picture");
      if (evidence.tidyUses) observations.push("Chose to organize pieces with Tidy");
    }
    if (activity === "path" && Number.isFinite(evidence.moves)) observations.push(count(evidence.moves, "move"));
    if (Number.isFinite(evidence.accepted) && Number.isFinite(evidence.opportunities)) observations.push(evidence.accepted + " of " + evidence.opportunities + " placements or matches");
    if (Number.isFinite(evidence.round)) observations.push("Round " + evidence.round);
    if (Number.isFinite(evidence.firstIndependent)) observations.push(count(evidence.firstIndependent, "independent first response"));
    if (Number.isFinite(evidence.firstAssisted)) observations.push(count(evidence.firstAssisted, "assisted first response"));
    if (Number.isFinite(evidence.mistakes)) observations.push(count(evidence.mistakes, "mismatch", "mismatches"));
    if (Number.isFinite(evidence.corrections)) observations.push(count(evidence.corrections, "correction"));
    if (Number.isFinite(evidence.hints)) observations.push(count(evidence.hints, "hint"));
    return observations.length ? observations.join(" · ") : "";
  }

  function paintTrend(observations) {
    const completed = observations.filter(item => item.outcome === "completed" && item.evidence?.attempted > 0);
    const latest = completed.at(-1);
    if (!latest) return null;
    const types = item => [...(item.evidence.labelTypes || [])].sort().join(",");
    const earlier = completed.find(item => item !== latest && item.contentId === latest.contentId &&
      item.evidence.stage === latest.evidence.stage && item.evidence.offered === latest.evidence.offered &&
      item.evidence.hints === latest.evidence.hints && types(item) === types(latest));
    if (!earlier) return null;
    const firstResponses = ({ evidence }) => evidence.firstIndependent + " of " + evidence.attempted;
    return "On two finishes of the same scene with comparable labels and hint use, first-try unassisted matches went from " +
      firstResponses(earlier) + " to " + firstResponses(latest) + ".";
  }

  function practiceNotes(activity) {
    const notes = [];
    if (activity.activity === "sand-letters") {
      const boards = activity.observations || [];
      for (const [stage, name] of [["trace","Trace"],["copy","Copy"],["recall","Write from memory"],["later-recall","Later-day recall"]]) {
        const selected = boards.map(row=>row.evidence).filter(e=>e?.stage === stage);
        if (!selected.length) continue;
        const submitted = selected.flatMap(e=>e.first ? [e.first] : []);
        const independent = submitted.filter(first=>!first.assisted);
        const matched = independent.filter(first=>first.outcome === "match").length;
        const uncertain = independent.filter(first=>first.outcome === "uncertain").length;
        const missed = independent.length-matched-uncertain;
        const assisted = submitted.length-independent.length;
        const skipped = selected.length-submitted.length;
        const details = [];
        if (independent.length) details.push(matched + " of " + independent.length + " first submissions matched with the stage’s usual support");
        if (missed) details.push(count(missed,"clear mismatch","clear mismatches"));
        if (uncertain) details.push(count(uncertain,"uncertain result"));
        if (assisted) details.push(count(assisted,"first submission") + " with extra help");
        if (skipped) details.push(count(skipped,"board") + " without a submission");
        notes.push(name + " · " + details.join(". ") + ".");
      }
    }
    const sandBoardDates = new Set(activity.activity === "sand-letters" ? activity.observations?.map(o => o.playDate) : []);
    for (const row of activity.firstResponses || []) {
      if (sandBoardDates.has(row.playDate)) continue;
      const independent = row.success + row.error;
      const outcomes = [];
      if (independent) outcomes.push(row.success + " of " + independent + " first responses were correct without a cue");
      if (row.assisted) outcomes.push(count(row.assisted,"response") + " followed a cue");
      if (row.uncertain) outcomes.push(count(row.uncertain,"response") + " could not be scored confidently");
      if (outcomes.length) notes.push(dateLabel(row.playDate) + " · " + targetLabel(activity.activity,row.target) + " · " + outcomes.join(". ") + ".");
    }
    for (const row of activity.teaching || []) {
      const strategy = row.strategyId.replaceAll("-", " ");
      const status = {delivered:"Tried",accepted:"Chose",offered:"Was offered",declined:"Skipped",interrupted:"Left before trying"}[row.status];
      if (status) notes.push(dateLabel(row.playDate) + " · " + status + " the " + strategy + " example.");
      for (const check of row.checkHistory || []) {
        notes.push(dateLabel(check.day) + (check.status === "skipped" ? " · Skipped the independent check." : " · Left the independent check in progress."));
      }
      if (row.status === "delivered" && !row.immediate && !row.later)
        notes.push("Awaiting an independent check for " + targetLabel(activity.activity,row.target) + ".");
      for (const [check,label] of [[row.immediate,"Fresh check"],[row.later,"Later check"]]) {
        if (!check) continue;
        const result = {success:"correct on the first response without a cue",error:"an independent first response that did not match",
          assisted:"a response after help",uncertain:"an uncertain result"}[check.outcome];
        if (result) notes.push(dateLabel(check.playDate) + " · " + label + " for " + targetLabel(activity.activity,check.target || row.target) + " · " + result + "." +
          (check.mixed ? " Another teaching example was shown before this check." : check.interveningHelp ? " Additional help appeared before this check." : ""));
      }
    }
    return notes;
  }

  function targetLabel(activity,target) {
    if (activity === "sound-picture" && /^sound-(?:[a-f0-9]+-)*[a-f0-9]+$/.test(target)) {
      return "the /" + target.slice(6).split("-").map(hex => String.fromCodePoint(parseInt(hex,16))).join("") + "/ sound";
    }
    return String(target).replaceAll("-"," ");
  }

  function activities(snapshot, savedActivity) {
    const statuses = { completed: "Completed", left: "Left in progress", restarted: "Restarted", interrupted: "Interrupted" };
    return (snapshot.activities || []).map(activity => {
      const title = activity.title || activityTitles[activity.activity] || "Activity";
      const observations = activity.observations || [];
      if (activity.activity === "crayon") {
        const minutes = (activity.activeMs ?? observations.reduce((sum, item) =>
          sum + (item.evidence?.foregroundMs || item.evidence?.activeMs || 0), 0)) / 60_000;
        const visits = activity.visits ?? observations.length;
        const duration = minutes > 0 && minutes < 1 ? "under 1 minute" : count(Math.round(minutes), "minute");
        const finished = activity.finishedPage || (savedActivity === "crayon" && activity.completed > 0);
        const notes = [];
        if (!finished || visits || minutes) notes.push(count(visits, "visit") + " · " + duration + " of foreground time");
        if (finished) notes.push("Finished a page.");
        return { activity: activity.activity, title, notes, observations: [], nextStep: activity.nextStep };
      }
      const trend = Object.hasOwn(activity, "trend") ? activity.trend : activity.activity === "paint" && paintTrend(observations);
      return {
        activity: activity.activity, title, notes: practiceNotes(activity), skill: activity.skill || (activity.activity === "paint" ? "Visually matching identical marks" : null),
        observations: observations.map(row => ({
          title: dateLabel(row.playDate) + " · " + (statuses[row.outcome] || "Played"),
          detail: observationText(activity.activity, row), progression: row.progression
        })),
        trend: observations.length ? trend || "More practice needed to show a trend." : null, nextStep: activity.nextStep
      };
    });
  }

  function saved(report) {
    const snapshot = report.snapshot;
    const name = snapshot.childName || report.childName;
    const weekly = report.kind === "weekly";
    const sections = activities(snapshot, weekly ? null : report.activity);
    const summary = snapshot.summary || (!sections.length ? weekly ? "No play was recorded for this week." : "No activity for these dates." : null);
    const bounded = "This saved report shows a selection of completed boards. View the live report for all activity in this period.";
    return {
      title: reportTitle(report) + (name ? " · " + name : ""),
      period: (weekly ? "Week of " : "Completed ") + (weekly ? periodLabel(report.from, report.to) : dateLabel(report.to)),
      generated: "Generated " + timeLabel(report.generatedAt, snapshot.timeZone || "UTC") + " (" + (snapshot.timeZone || "UTC") + ")",
      summary: snapshot.observationsTruncated ? [summary, bounded].filter(Boolean).join(" ") : summary,
      sections, nextStep: snapshot.nextStep
    };
  }
  return { dateLabel, timeLabel, periodLabel, reportTitle, activities, saved };
});
