(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const activityTitles = {
    paint: "Paint by Number",
    "picnic-set": "Beach Picnic · Set a Place",
    "picnic-serve": "Beach Picnic · Serve the Guests",
    "sound-picture": "Beach Sound Hunt · Pictures",
    "sound-letter": "Beach Sound Hunt · Letters",
    tidy: "Tide Pool Tidy",
    path: "Crab Path",
    puzzle: "Beach Puzzle",
    crayon: "Crayon"
  };
  const privacyActions = {
    review: "Request access or review",
    remove: "Request removal",
    "withdraw-core": "Withdraw core play consent",
    "withdraw-photo": "Withdraw photo consent"
  };
  const consentLabels = {
    confirmed: "Confirmed",
    approved: "Confirmed",
    pending: "Awaiting confirmation",
    failed: "Needs a new submission",
    rejected: "Needs correction",
    "needs-correction": "Needs correction",
    withdrawn: "Withdrawn"
  };
  const reportPath = () => location.pathname.match(/^\/reports\/([\da-f-]{36})$/i)?.[1];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function labelAndValue(parent, label, value) {
    const line = element("p", "", "evidence-detail");
    line.append(element("strong", label), document.createTextNode(value));
    parent.append(line);
  }

  function dateLabel(date) {
    if (!date) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
  }

  function timeLabel(time, timeZone) {
    if (!time) return "";
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(time));
  }

  function periodLabel(from, to) {
    return from === to ? dateLabel(from) : dateLabel(from) + " – " + dateLabel(to);
  }

  function recentDates(timeZone) {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const civil = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const to = [civil.year, civil.month, civil.day].join("-");
    const from = new Date(Date.parse(to) - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { from, to };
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
    if (labelTypes.length) parts.push("The picture used " + new Intl.ListFormat(undefined, { type: "conjunction" }).format(labelTypes) + " as labels.");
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

  function evidenceNodes(report, savedActivity) {
    const nodes = [];
    if (report.summary) nodes.push(element("p", report.summary));
    const activities = report.activities || [];
    if (!activities.length && !nodes.length) nodes.push(element("p", "No activity for these dates.", "portal-empty"));
    for (const activity of activities) {
      const card = element("article", "", "activity-card");
      card.append(element("h4", activity.title || activityTitles[activity.activity] || "Activity"));
      const observations = activity.observations || [];
      if (activity.activity === "crayon") {
        const minutes = (activity.activeMs ?? observations.reduce((total, item) => total + (item.evidence?.foregroundMs || item.evidence?.activeMs || 0), 0)) / 60_000;
        const totalVisits = activity.visits ?? observations.length;
        const duration = minutes > 0 && minutes < 1 ? "under 1 minute" : count(Math.round(minutes), "minute");
        const finished = activity.finishedPage || (savedActivity === "crayon" && activity.completed > 0);
        if (!finished || totalVisits || minutes) card.append(element("p", count(totalVisits, "visit") + " · " + duration + " of foreground time"));
        if (finished) card.append(element("p", "Finished a page."));
      } else {
        if (activity.skill || activity.activity === "paint") labelAndValue(card, "Practiced", activity.skill || "Visually matching identical marks");
        const history = element("ul", "", "observations");
        for (const observation of observations) {
          const item = element("li");
          const status = { completed: "Completed", left: "Left in progress", restarted: "Restarted", interrupted: "Interrupted" };
          item.append(element("strong", dateLabel(observation.playDate) + " · " + (status[observation.outcome] || "Played")));
          const detail = observationText(activity.activity, observation);
          if (detail) item.append(element("p", detail));
          if (observation.progression) labelAndValue(item, "Challenge change", observation.progression);
          history.append(item);
        }
        card.append(history);
        const trend = Object.hasOwn(activity, "trend") ? activity.trend : activity.activity === "paint" && paintTrend(observations);
        if (observations.length) card.append(element("p", trend || "More practice needed to show a trend.", "family-note"));
      }
      if (activity.nextStep) labelAndValue(card, "Try together", activity.nextStep);
      nodes.push(card);
    }
    if (report.nextStep) {
      const nextStep = element("div");
      labelAndValue(nextStep, "Try together", report.nextStep);
      nodes.push(nextStep);
    }
    return nodes;
  }

  function createPortal({ api, run, refresh, message, childName, action }) {
    const nav = byId("portal-nav");
    const viewNames = ["reports", "children", "devices", "account"];
    let state = null;
    let activeView = null;
    let currentReport = null;
    let dates = null;
    let liveRequest = 0;
    let archiveRequest = 0;
    let savedRequest = 0;
    let sectionRequest = 0;
    let poll;
    let confirmation;
    let consentTarget;
    let archiveProfiles = [];
    let currentArchive = null;
    let currentLive = null;
    let requestedTarget = "";
    const selectedChild = byId("report-child");

    function permit(view) {
      return Boolean(state?.parent && state.pilot && activeView === view);
    }

    function stopPolling() {
      window.clearTimeout(poll);
      ++liveRequest;
      ++archiveRequest;
      ++savedRequest;
      ++sectionRequest;
    }

    function regroupOptions(select, values, emptyLabel) {
      const previous = select.value;
      const options = Array.from(values);
      if (emptyLabel) options.unshift({ label: emptyLabel, id: "" });
      if (options.length === select.options.length && options.every(({ label, id }, index) =>
        select.options[index].label === label && select.options[index].value === id
      )) return;
      select.replaceChildren();
      for (const item of options) select.add(new Option(item.label, item.id));
      if ([...select.options].some(option => option.value === previous)) select.value = previous;
    }

    function syncChildren() {
      const children = state.children.map(child => ({ id: child.id, label: childName(child) }));
      regroupOptions(selectedChild, children.filter(child => state.children.find(profile => profile.id === child.id)?.eligible));
      const profiles = new Map(children.map(child => [child.id, child]));
      for (const child of archiveProfiles) if (!profiles.has(child.id)) profiles.set(child.id, child);
      regroupOptions(byId("archive-child"), profiles.values(), "All children");
      regroupOptions(byId("privacy-scope"), profiles.values(), "Household account");
    }

    function reportSessionProblem(error) {
      if (error.status === 401 || error.status === 403) {
        api("session").then(session => {
          if (!session.signedIn || !session.parent) return refresh();
        }).catch(() => {});
      }
    }

    async function updateLive() {
      if (!permit("reports") || currentReport) return;
      const childId = selectedChild.value;
      const request = ++liveRequest;
      if (!childId) {
        byId("report-filters").hidden = true;
        byId("live-evidence").replaceChildren(element("p", "No active profiles are available for a live brief.", "portal-empty"));
        message("", byId("report-status"));
        return;
      }
      byId("report-filters").hidden = false;
      const query = new URLSearchParams(dates);
      try {
        const report = await api("parent/live/" + encodeURIComponent(childId) + "?" + query);
        if (request !== liveRequest || !permit("reports")) return;
        const content = JSON.stringify(report);
        if (content === currentLive) return;
        currentLive = content;
        const zone = report.timeZone || state.timeZone || "UTC";
        byId("report-period").textContent = periodLabel(report.from || dates.from, report.to || dates.to) + " · " + zone;
        message(report.updatedAt ? "Last updated " + timeLabel(report.updatedAt, zone) : "No activity accepted for this period yet.", byId("report-updated"));
        const status = {
          pending: "AI interpretation is pending. The recorded observations are available below.",
          unavailable: "AI interpretation is unavailable. The recorded observations are available below."
        };
        message(report.activities?.length ? status[report.interpretation] || "" : "", byId("report-status"));
        byId("live-evidence").replaceChildren(...evidenceNodes(report));
      } catch (error) {
        if (request !== liveRequest || !permit("reports")) return;
        if (error.status === 401 || error.status === 403) clearReports();
        currentLive = null;
        message(error.message, byId("report-status"));
        reportSessionProblem(error);
      }
    }

    async function updateArchive() {
      const request = ++archiveRequest;
      const query = new URLSearchParams();
      const selected = byId("archive-child").value;
      if (selected) query.set("childId", selected);
      try {
        const { reports } = await api("parent/reports" + (selected ? "?" + query : ""));
        if (request !== archiveRequest || !permit("reports") || currentReport) return;
        const content = JSON.stringify(reports);
        if (content === currentArchive) return;
        currentArchive = content;
        for (const report of reports) {
          if (!archiveProfiles.some(child => child.id === report.childId)) {
            archiveProfiles.push({ id: report.childId, label: report.childName || "Archived child" });
          }
        }
        syncChildren();
        const rows = reports.map(report => {
          const row = element("li");
          const label = state.children.find(child => child.id === report.childId);
          const link = element("a", reportTitle(report), "family-link");
          link.href = "/reports/" + encodeURIComponent(report.id);
          link.addEventListener("click", event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
            event.preventDefault();
            history.pushState(null, "", link.href);
            showView("reports");
            byId("saved-report-title").focus();
          });
          const timeZone = report.timeZone || state.timeZone;
          row.append(link, element("p", (label ? childName(label) : report.childName || "Archived child") + " · " + periodLabel(report.from, report.to), "family-note"),
            element("p", "Generated " + timeLabel(report.generatedAt, timeZone), "family-note"));
          if (report.deliveryState === "failed") row.append(element("p", "Email delivery will retry.", "family-note"));
          return row;
        });
        byId("archive-list").replaceChildren(...rows);
        message(rows.length ? "" : "No saved reports yet.", byId("archive-status"));
      } catch (error) {
        if (request !== archiveRequest || !permit("reports")) return;
        if (error.status === 401 || error.status === 403) clearReports();
        currentArchive = null;
        message(error.message, byId("archive-status"));
        reportSessionProblem(error);
      }
    }

    function clearReports() {
      currentLive = null;
      currentArchive = null;
      for (const id of ["live-evidence", "saved-evidence", "archive-list", "saved-report-meta", "report-period", "report-updated"]) {
        byId(id).replaceChildren();
      }
      byId("archive-privacy").hidden = true;
      byId("saved-report-title").textContent = "Saved report";
    }

    async function updateSaved(id, recheck = false) {
      const request = ++savedRequest;
      if (!recheck) {
        byId("saved-report-title").textContent = "Saved report";
        message("Loading saved report…", byId("saved-report-status"));
      }
      try {
        const report = await api("parent/reports/" + encodeURIComponent(id));
        if (request !== savedRequest || !permit("reports") || currentReport !== id) return;
        const snapshot = report.snapshot;
        const name = snapshot.childName || report.childName;
        if (recheck && !byId("saved-evidence").hidden && byId("saved-evidence").childElementCount) return;
        byId("saved-report-title").textContent = reportTitle(report) + (name ? " · " + name : "");
        byId("saved-report-meta").textContent = periodLabel(report.from, report.to) + " · Generated " + timeLabel(report.generatedAt, snapshot.timeZone);
        byId("saved-evidence").replaceChildren(...evidenceNodes(snapshot, report.kind === "activity" && report.activity));
        message("", byId("saved-report-status"));
        if (!archiveProfiles.some(child => child.id === report.childId)) {
          archiveProfiles.push({ id: report.childId, label: name || "Archived child" });
          syncChildren();
        }
        byId("archive-privacy").dataset.childId = report.childId;
        byId("archive-privacy").hidden = false;
      } catch (error) {
        if (request !== savedRequest || !permit("reports")) return;
        if (recheck && ![401, 403, 404].includes(error.status)) return;
        clearReports();
        message(error.status === 404 ? "This saved report is unavailable." : error.message, byId("saved-report-status"));
        reportSessionProblem(error);
      }
    }

    function refreshReports() {
      if (document.hidden || !permit("reports")) return;
      if (currentReport) {
        updateSaved(currentReport, true);
        return;
      }
      updateLive();
      updateArchive();
    }

    function openReports() {
      currentReport = reportPath();
      byId("live-reports").hidden = Boolean(currentReport);
      byId("saved-report").hidden = !currentReport;
      clearReports();
      if (currentReport) {
        updateSaved(currentReport);
      } else {
        dates ||= recentDates(state.timeZone || "UTC");
        byId("report-from").value = dates.from;
        byId("report-to").value = dates.to;
        message("Loading the learning brief…", byId("report-status"));
        refreshReports();
      }
      function scheduleRefresh() {
        poll = window.setTimeout(() => {
          if (!permit("reports")) return;
          refreshReports();
          scheduleRefresh();
        }, 15_000);
      }
      scheduleRefresh();
    }

    function buildConfirmation({ title, detail, label, work }) {
      confirmation = work;
      const dialog = byId("portal-confirm");
      byId("portal-confirm-title").textContent = title;
      byId("portal-confirm-detail").textContent = detail;
      byId("portal-confirm-submit").textContent = label;
      message("", byId("portal-confirm-status"));
      dialog.showModal();
      byId("portal-confirm-title").focus();
    }

    function revoke(device) {
      const params = device ? { deviceId: device.id } : { all: true };
      buildConfirmation({
        title: device ? "Sign out this device?" : "Sign out all devices?",
        detail: device
          ? "The device will need the caregiver password to sign in again. If it is offline, unsent play will be cleared when it reconnects."
          : "This includes the device you’re using now. Offline devices will sign out and clear unsent play when they reconnect.",
        label: device ? "Sign out device" : "Sign out all devices",
        work: async () => {
          await api("parent/devices/revoke", params);
          if (!device || device.current) await refresh();
          else await updateDevices();
          message("Signed out.");
        }
      });
    }

    async function updateDevices() {
      const request = ++sectionRequest;
      try {
        const { devices } = await api("parent/devices");
        if (request !== sectionRequest || !permit("devices")) return;
        const rows = devices.map(device => {
          const row = element("li");
          const label = device.label || (device.kind === "tablet" ? "snapdly tablet" : "Web browser");
          const name = label + (device.current ? " · This device" : "");
          row.append(element("strong", name));
          const meta = [device.platform, "Last active " + timeLabel(device.lastSeen, state.timeZone)].filter(Boolean);
          row.append(element("p", meta.join(" · "), "family-note"));
          const signOut = action("Sign out", "family-link", () => revoke(device));
          signOut.setAttribute("aria-label", "Sign out " + name);
          row.append(signOut);
          return row;
        });
        byId("devices-list").replaceChildren(...rows);
        byId("revoke-all").hidden = !rows.length;
        message(rows.length ? "" : "No signed-in devices found.", byId("devices-status"));
      } catch (error) {
        if (request !== sectionRequest || !permit("devices")) return;
        message(error.message, byId("devices-status"));
        reportSessionProblem(error);
      }
    }

    function adaptPrivacyOptions() {
      const target = byId("privacy-scope").value;
      const actions = Object.entries(privacyActions)
        .filter(([id]) => target || !id.startsWith("withdraw-"))
        .map(([id, label]) => ({ id, label }));
      regroupOptions(byId("privacy-action"), actions);
    }

    function privacyStatus(request) {
      const states = { new: "Received", pending: "Awaiting verification", verified: "Verified", closed: "Completed", completed: "Completed" };
      return states[request.state] || states[request.status] || "Received";
    }

    async function updatePrivacy() {
      const requestId = ++sectionRequest;
      try {
        const { requests } = await api("parent/privacy");
        if (requestId !== sectionRequest || !permit("account")) return;
        const rows = requests.map(request => {
          const row = element("li");
          row.append(element("strong", privacyActions[request.action] || "Privacy request"));
          const target = [...byId("privacy-scope").options].find(option => option.value === (request.childId || ""))?.textContent;
          row.append(element("p", (target || "Child profile") + " · " + privacyStatus(request)));
          const when = request.closedAt
            ? " · Closed " + timeLabel(request.closedAt, state.timeZone)
            : request.expectedBy ? " · Expected by " + timeLabel(request.expectedBy, state.timeZone) : "";
          row.append(element("p", "Reference " + request.id + when, "family-note"));
          return row;
        });
        byId("privacy-list").replaceChildren(...rows);
        message(rows.length ? "" : "No privacy requests yet.", byId("privacy-status"));
      } catch (error) {
        if (requestId !== sectionRequest || !permit("account")) return;
        message(error.message, byId("privacy-status"));
        reportSessionProblem(error);
      }
    }

    function requestPrivacy(target, privacyAction) {
      if (!permit("account")) {
        requestedTarget = target;
        showView("account");
      }
      const selected = [...byId("privacy-scope").options].find(option => option.value === target);
      if (!selected) return;
      const scope = target ? "child" : "household";
      const requestId = crypto.randomUUID();
      buildConfirmation({
        title: privacyActions[privacyAction] + "?",
        detail: "This request applies to " + selected.textContent + ". The pilot operator will verify the request before fulfilling it.",
        label: "Send request",
        work: async () => {
          const result = await api("parent/privacy", { requestId, scope, childId: target || undefined, action: privacyAction });
          const request = result.request || result;
          const timing = request.expectedBy ? " Expected by " + timeLabel(request.expectedBy, state.timeZone) + "." : " The operator will confirm the timing after verification.";
          message("Request received. Reference " + request.id + "." + timing);
          await updatePrivacy();
        }
      });
    }

    function openConsent(child, scope) {
      const method = child[scope + "ConsentMethod"] || "signed-form";
      const byEmail = method === "email-plus";
      consentTarget = { childId: child.id, scope, method };
      byId("consent-title").textContent = (scope === "core" ? "Core play consent" : "Optional photo consent") + " for " + childName(child);
      byId("consent-purpose").textContent = scope === "core"
        ? "Allow snapdly to record play for this profile, remember progress, and share learning reports with your caregiver account."
        : "Allow snapdly to use a supplied photo to create an illustrated avatar. With confirmed core consent, your child can play with the default character.";
      byId("consent-form").reset();
      byId("consent-file").required = !byEmail;
      byId("consent-file").hidden = byEmail;
      byId("consent-file-label").hidden = byEmail;
      byId("consent-email-note").hidden = !byEmail;
      byId("consent-submit").textContent = byEmail ? "Give permission" : "Submit for review";
      message("", byId("consent-status"));
      byId("consent-dialog").showModal();
    }

    function consentSummary(child) {
      const label = status => consentLabels[status] || "Not yet submitted";
      return "Core play · " + label(child.coreConsent) + " · Photo · " + label(child.photoConsent);
    }

    function showView(view) {
      if (!state?.pilot || !state.parent) return;
      stopPolling();
      activeView = view;
      for (const name of viewNames) {
        byId("portal-" + name).hidden = name !== view;
        const tab = nav.querySelector("[data-view=" + name + "]");
        if (name === view) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
      }
      if (view === "reports") openReports();
      if (view === "devices") {
        byId("devices-list").replaceChildren();
        byId("revoke-all").hidden = true;
        message("Loading devices…", byId("devices-status"));
        updateDevices();
      }
      if (view === "account") {
        byId("account-consents").hidden = !state.children.length;
        byId("account-consent-list").replaceChildren(...state.children.map(child => {
          const row = element("li");
          row.append(element("strong", childName(child)), element("p", consentSummary(child)));
          return row;
        }));
        byId("household-zone").value = state.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        byId("privacy-scope").value = requestedTarget;
        requestedTarget = "";
        adaptPrivacyOptions();
        updatePrivacy();
      }
    }

    function navigate(view) {
      if (reportPath() || location.search.includes("view=")) history.pushState(null, "", "/");
      showView(view);
    }

    function update(nextState, tablet) {
      state = nextState;
      const parent = state.signedIn && state.parent;
      nav.hidden = !state.pilot || !parent;
      for (const view of ["reports", "devices"]) nav.querySelector("[data-view=" + view + "]").hidden = tablet || !state.emailVerified;
      nav.querySelector("[data-view=account]").hidden = !state.emailVerified;
      byId("lock-caregiver").hidden = state.pilot && !tablet;
      byId("remove-household").hidden = Boolean(state.pilot && (!tablet || !state.emailVerified));
      if (!parent) {
        activeView = null;
        dates = null;
        archiveProfiles = [];
        stopPolling();
        clearReports();
        selectedChild.replaceChildren();
        byId("archive-child").replaceChildren();
        byId("privacy-scope").replaceChildren();
        byId("privacy-action").replaceChildren();
        byId("devices-list").replaceChildren();
        byId("privacy-list").replaceChildren();
        byId("account-consent-list").replaceChildren();
        if (byId("portal-confirm").open) byId("portal-confirm").close();
        if (byId("consent-dialog").open) byId("consent-dialog").close();
        byId("consent-form").reset();
        consentTarget = null;
        confirmation = null;
        return;
      }
      if (!state.pilot) {
        stopPolling();
        byId("portal-children").hidden = false;
        for (const name of viewNames.filter(name => name !== "children")) byId("portal-" + name).hidden = true;
        return;
      }
      syncChildren();
      const defaultView = state.children.some(child => child.eligible) ? "reports" : "children";
      const query = new URLSearchParams(location.search);
      const initial = viewNames.includes(query.get("view")) ? query.get("view") : defaultView;
      showView(tablet || !state.emailVerified ? "children" : reportPath() ? "reports" : activeView || initial);
    }

    nav.querySelectorAll("button").forEach(tab => tab.addEventListener("click", () => {
      message("");
      navigate(tab.dataset.view);
    }));
    byId("report-filters").addEventListener("submit", event => {
      event.preventDefault();
      const from = byId("report-from").value;
      const to = byId("report-to").value;
      if (from > to) {
        message("The start date must be on or before the last date.", byId("report-status"));
        return;
      }
      dates = { from, to };
      currentLive = null;
      byId("live-evidence").replaceChildren();
      updateLive();
    });
    selectedChild.addEventListener("change", () => {
      currentLive = null;
      byId("live-evidence").replaceChildren();
      updateLive();
    });
    byId("archive-child").addEventListener("change", updateArchive);
    byId("report-back").addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      navigate("reports");
      selectedChild.focus();
    });
    window.addEventListener("popstate", () => {
      if (state?.parent && state.pilot) showView("reports");
    });
    document.addEventListener("visibilitychange", refreshReports);
    byId("archive-privacy").addEventListener("click", event => {
      requestedTarget = event.currentTarget.dataset.childId;
      navigate("account");
      byId("privacy-scope").focus();
    });
    byId("revoke-all").addEventListener("click", () => revoke(null));
    byId("zone-form").addEventListener("submit", event => {
      event.preventDefault();
      const { timeZone } = Object.fromEntries(new FormData(event.currentTarget));
      run(event.submitter, async () => {
        await api("parent/time-zone", { timeZone: timeZone.trim() });
        dates = null;
        await refresh();
        message("Household time zone saved.");
      });
    });
    byId("privacy-scope").addEventListener("change", adaptPrivacyOptions);
    byId("privacy-form").addEventListener("submit", event => {
      event.preventDefault();
      const { target, action: privacyAction } = Object.fromEntries(new FormData(event.currentTarget));
      requestPrivacy(target, privacyAction);
    });
    const confirmDialog = byId("portal-confirm");
    byId("portal-confirm-cancel").addEventListener("click", () => confirmDialog.close());
    confirmDialog.addEventListener("cancel", event => {
      if (byId("portal-confirm-submit").disabled) event.preventDefault();
    });
    byId("portal-confirm-form").addEventListener("submit", async event => {
      event.preventDefault();
      const buttons = confirmDialog.querySelectorAll("button");
      buttons.forEach(button => { button.disabled = true; });
      try {
        await confirmation();
        confirmDialog.close();
      } catch (error) {
        message(error.message, byId("portal-confirm-status"));
        reportSessionProblem(error);
      } finally {
        buttons.forEach(button => { button.disabled = false; });
      }
    });
    const consentDialog = byId("consent-dialog");
    byId("consent-cancel").addEventListener("click", () => consentDialog.close());
    byId("consent-form").addEventListener("submit", async event => {
      event.preventDefault();
      const target = consentTarget;
      const byEmail = target?.method === "email-plus";
      const file = byId("consent-file").files[0];
      if (!target || (!byEmail && !file)) return;
      if (!byEmail && file.size > 5 * 1024 * 1024) {
        message("Choose a signed PDF smaller than 5 MB.", byId("consent-status"));
        return;
      }
      const button = event.submitter;
      button.disabled = true;
      message(byEmail ? "Submitting permission…" : "Submitting signed form…", byId("consent-status"));
      try {
        const form = byEmail ? undefined : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.addEventListener("load", () => resolve(reader.result.split(",")[1]), { once: true });
          reader.addEventListener("error", () => reject(new Error("The selected file couldn’t be read.")), { once: true });
          reader.readAsDataURL(file);
        });
        await api("parent/consent", { ...target, form, attested: true });
        consentDialog.close();
        await refresh();
        message(byEmail ? "Permission submitted. Check setup status after the confirmation email is sent."
          : "Signed form submitted. Check setup status after the pilot operator reviews it.");
      } catch (error) {
        message(error.message, byId("consent-status"));
        reportSessionProblem(error);
      } finally {
        button.disabled = false;
      }
    });
    const timeZones = Intl.supportedValuesOf?.("timeZone") || [];
    for (const zone of timeZones) byId("time-zones").append(new Option(zone, zone));

    return { update, openConsent, consentSummary, requestPrivacy, navigate };
  }

  window.SnapdlyPortal = { createPortal, reportPath };
})();
