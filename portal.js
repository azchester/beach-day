(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const { timeLabel, periodLabel, reportTitle, dateLabel } = window.ReportTemplate;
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

  function recentDates(timeZone) {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date());
    const civil = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const to = [civil.year, civil.month, civil.day].join("-");
    const from = new Date(Date.parse(to) - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { from, to };
  }

  const activityArt = new Map([
    ["paint", "marketing/paint.jpg"], ["puzzle", "marketing/puzzle.jpg"],
    ["tidy", "marketing/tidy.jpg"], ["path", "marketing/path.jpg"],
    ["crayon", "marketing/crayon.jpg"], ["sand-letters", "shell-scallop-peach.png"],
    ["picnic-set", "marketing/picnic.jpg"], ["picnic-serve", "marketing/picnic.jpg"],
    ["sound-picture", "marketing/sound-hunt.jpg"], ["sound-letter", "marketing/sound-hunt.jpg"]
  ]);

  function sectionNodes(sections, summary, nextStep, live = false) {
    const nodes = [];
    if (summary) nodes.push(element("p", summary, "report-summary"));
    for (const section of sections) {
      const card = element("article", "", "activity-card");
      const heading = element("header", "", "activity-heading");
      const art = live && activityArt.get(section.activity);
      if (art) {
        const image = element("img");
        image.alt = "";
        image.src = "/assets/" + art;
        image.width = 78;
        image.height = 58;
        heading.append(image);
      }
      const label = element("div");
      label.append(element("h4", section.title));
      if (section.skill) labelAndValue(label, "Practiced", section.skill);
      heading.append(label);
      card.append(heading);
      for (const note of section.notes || []) card.append(element("p", note));
      if (section.observations.length) {
        const history = element("ul", "", "observations");
        for (const row of section.observations) {
          const item = element("li");
          item.append(element("strong", row.title));
          if (row.detail) item.append(element("p", row.detail));
          if (row.progression) labelAndValue(item, "Challenge change", row.progression);
          history.append(item);
        }
        card.append(history);
      }
      if (section.trend) card.append(element("p", section.trend, "family-note"));
      if (section.nextStep) labelAndValue(card, "Try together", section.nextStep);
      nodes.push(card);
    }
    if (nextStep) {
      const invitation = element("div");
      labelAndValue(invitation, "Try together", nextStep);
      nodes.push(invitation);
    }
    return nodes;
  }

  function evidenceNodes(snapshot) {
    const sections = ReportTemplate.activities(snapshot);
    return sectionNodes(sections, snapshot.summary || (!sections.length && "No activity for these dates."), snapshot.nextStep, true);
  }

  function createPortal({ api, run, refresh, message, childName, action }) {
    const nav = byId("portal-nav");
    const viewNames = ["reports", "curriculum", "children", "devices", "account"];
    const curriculumView = window.SnapdlyCurriculumView();
    const curriculumChild = byId("curriculum-child");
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
      regroupOptions(curriculumChild, state.children.filter(child => child.eligible).map(child => ({ id: child.id, label: childName(child) })));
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
        const updated = report.updatedAt ? "Last updated " + timeLabel(report.updatedAt, zone) :
          report.activities.length ? "Showing play from the selected dates." : "No activity accepted for this period yet.";
        message(updated, byId("report-updated"));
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
      byId("saved-report-actions").hidden = true;
      byId("saved-report-document").hidden = true;
      byId("download-report").removeAttribute("href");
      byId("archive-privacy").hidden = true;
      delete byId("archive-privacy").dataset.childId;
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
        const template = ReportTemplate.saved(report);
        byId("saved-report-title").textContent = template.title;
        byId("saved-report-meta").replaceChildren(element("span", template.period), element("span", template.generated));
        byId("saved-evidence").replaceChildren(...sectionNodes(template.sections, template.summary, template.nextStep));
        byId("saved-report-document").hidden = false;
        if (!recheck) byId("saved-report-title").focus({ preventScroll: true });
        byId("download-report").href = "/api/parent/reports/" + encodeURIComponent(id) + "/pdf";
        byId("saved-report-actions").hidden = false;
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

    async function refreshCurriculum() {
      if (document.hidden || !permit("curriculum")) return;
      const childId = curriculumChild.value;
      const request = ++sectionRequest;
      if (!childId) {
        curriculumView.clear();
        message("Confirm core permission for a child to open their curriculum map.", byId("curriculum-status"));
        return;
      }
      try {
        const map = await api("parent/curriculum/" + encodeURIComponent(childId));
        if (request !== sectionRequest || !permit("curriculum") || curriculumChild.value !== childId) return;
        curriculumView.render(map);
        message("", byId("curriculum-status"));
      } catch (error) {
        if (request !== sectionRequest || !permit("curriculum")) return;
        curriculumView.clear();
        message(error.message, byId("curriculum-status"));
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
          ? "The device will need single sign-on to reconnect. If it is offline, unsent play will be cleared when it reconnects."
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
      consentTarget = { childId: child.id, scope, method, noticeVersion: "snapdly-pilot-2" };
      byId("consent-title").textContent = (scope === "core" ? "Core play consent" : "Optional photo consent") + " for " + childName(child);
      byId("consent-purpose").textContent = scope === "core"
        ? "Allow snapdly to remember play, personalize practice and share reports with your caregiver account. Optional teaching examples use the learning target and a summary of responses with Amazon Bedrock under zero data retention."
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
      if (view === "curriculum") {
        curriculumView.clear();
        message("Loading curriculum…", byId("curriculum-status"));
        refreshCurriculum();
        poll = window.setInterval(refreshCurriculum, 15_000);
      }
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
      const sessionChanged = Boolean(state?.deviceId && state.deviceId !== nextState.deviceId);
      state = nextState;
      const parent = state.signedIn && state.parent;
      nav.hidden = !state.pilot || !parent;
      document.body.classList.toggle("portal-workspace", Boolean(state.pilot && parent && !tablet));
      for (const view of ["reports", "curriculum", "devices"]) nav.querySelector("[data-view=" + view + "]").hidden = tablet || !state.emailVerified;
      nav.querySelector("[data-view=account]").hidden = !state.emailVerified;
      byId("lock-caregiver").hidden = state.pilot && !tablet;
      byId("remove-household").hidden = Boolean(state.pilot && (!tablet || !state.emailVerified));
      if (!parent || sessionChanged) {
        activeView = null;
        requestedTarget = "";
        currentReport = null;
        dates = null;
        archiveProfiles = [];
        stopPolling();
        clearReports();
        curriculumView.clear();
        curriculumChild.replaceChildren();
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
        byId("zone-form").reset();
        byId("report-filters").reset();
        byId("consent-title").textContent = "Submit consent";
        byId("consent-purpose").replaceChildren();
        byId("portal-confirm-title").replaceChildren();
        byId("portal-confirm-detail").replaceChildren();
        byId("portal-confirm-submit").textContent = "Confirm";
        byId("consent-email-note").hidden = true;
        byId("consent-file").hidden = byId("consent-file-label").hidden = false;
        byId("consent-file").required = true;
        byId("consent-submit").textContent = "Submit for review";
        for (const id of ["portal-confirm-status", "consent-status", "privacy-status", "archive-status",
          "report-status", "saved-report-status", "devices-status", "curriculum-status"]) message("", byId(id));
        consentTarget = null;
        confirmation = null;
        if (!parent) return;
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
      curriculumChild.value = selectedChild.value;
      currentLive = null;
      byId("live-evidence").replaceChildren();
      updateLive();
    });
    curriculumChild.addEventListener("change", () => {
      selectedChild.value = curriculumChild.value;
      curriculumView.clear();
      message("Loading curriculum…", byId("curriculum-status"));
      refreshCurriculum();
    });
    document.addEventListener("visibilitychange", refreshCurriculum);
    async function exportSaved(print) {
      const id = currentReport;
      if (!id || !permit("reports")) return;
      const status = byId("saved-report-status");
      try {
        if (print) {
          await api("parent/reports/" + encodeURIComponent(id));
          if (permit("reports") && currentReport === id) window.print();
          return;
        }
        const response = await fetch("/api/parent/reports/" + encodeURIComponent(id) + "/pdf", { cache: "no-store" });
        if (!permit("reports") || currentReport !== id) return;
        if (response.status === 422) {
          message("Use Print report to save a PDF with the fonts on this device.", status);
          return;
        }
        if (!response.ok) throw Object.assign(new Error("The report could not be downloaded."), { status: response.status });
        const file = await response.blob();
        if (!permit("reports") || currentReport !== id) return;
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = response.headers.get("Content-Disposition")?.match(/filename="([a-z0-9-]+\.pdf)"/)?.[1] || "snapdly-report.pdf";
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        message("", status);
      } catch (error) {
        if (!permit("reports") || currentReport !== id) return;
        if ([401, 403, 404].includes(error.status)) clearReports();
        message(error.message, status);
        reportSessionProblem(error);
      }
    }
    byId("print-report").addEventListener("click", () => { void exportSaved(true); });
    byId("download-report").addEventListener("click", event => {
      event.preventDefault();
      void exportSaved(false);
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
        if (!target || consentTarget !== target || !consentDialog.open) return;
        await api("parent/consent", { ...target, form, attested: true });
        if (consentTarget !== target || !consentDialog.open) return;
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
