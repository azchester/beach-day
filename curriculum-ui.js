(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const labels = { available: "Available", played: "Played", practiced: "Practiced", completed: "Completed", planned: "Planned" };
  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function lesson(activity, expanded) {
    const item = document.createElement("li");
    const details = document.createElement("details");
    details.dataset.activity = activity.id;
    details.open = expanded.includes(activity.id);
    const summary = document.createElement("summary");
    const label = element("span", labels[activity.status]);
    label.className = "curriculum-state";
    summary.append(element("strong", activity.skill), label);
    const title = element("p", activity.title);
    title.className = "curriculum-game";
    details.append(summary, title, element("p", activity.objective));
    if (activity.attempts) {
      let evidence;
      if (activity.id === "crayon") {
        const minutes = activity.foregroundMs / 60_000;
        const duration = minutes > 0 && minutes < 1 ? "under 1 minute" : `${Math.round(minutes)} min`;
        evidence = `${activity.attempts} visit${activity.attempts === 1 ? "" : "s"} · ${duration} in the foreground`;
      } else {
        evidence = `${activity.attempts} recorded attempt${activity.attempts === 1 ? "" : "s"}`;
        if (activity.completions) evidence += ` · ${activity.completions} activity completion${activity.completions === 1 ? "" : "s"}`;
      }
      details.append(element("p", evidence + " · Last played " + activity.lastPlayed));
    }
    if (activity.challenge) details.append(element("p", activity.challenge));
    if (activity.lastSync) {
      const synced = new Intl.DateTimeFormat(undefined,{dateStyle:"medium",timeStyle:"short"}).format(activity.lastSync);
      details.append(element("p","Last synced " + synced));
    }
    if (activity.letters?.length) {
      const list = document.createElement("ul");
      for (const item of activity.letters) list.append(element("li", item.letter + " · " + item.observation + " (" + item.date + "). " + item.next));
      details.append(list);
    }
    if (activity.homeActivity) details.append(element("p", "At home · " + activity.homeActivity));
    item.dataset.state = activity.status;
    item.append(details);
    return item;
  }

  window.SnapdlyCurriculumView = function createCurriculumView() {
    let map, areaId, serialized;
    function clear() {
      map = null;
      serialized = null;
      areaId = null;
      byId("curriculum-content").hidden = true;
      for (const id of ["curriculum-areas", "curriculum-lessons", "curriculum-suggestion", "curriculum-area-title"]) byId(id).replaceChildren();
    }
    function showArea(id, expanded = []) {
      const area = map.areas.find(item => item.id === id);
      areaId = area.id;
      for (const button of byId("curriculum-areas").children) {
        button.setAttribute("aria-pressed", String(button.dataset.area === id));
      }
      byId("curriculum-area-title").textContent = area.title;
      byId("curriculum-lessons").replaceChildren(...area.activities.map(activity => lesson(activity, expanded)));
    }
    function render(next) {
      const json = JSON.stringify(next);
      if (serialized === json) return;
      const sameChild = map?.childId === next.childId;
      const expanded = sameChild ? [...byId("curriculum-lessons").querySelectorAll("details[open]")].map(node => node.dataset.activity) : [];
      const focus = document.activeElement;
      const focusedArea = focus?.dataset.area;
      const focusedLesson = focus?.closest("details")?.dataset.activity;
      map = next;
      serialized = json;
      const area = next.areas.find(item => item.activities.some(activity => activity.id === next.suggested));
      const suggestion = area.activities.find(activity => activity.id === next.suggested);
      const button = element("button", suggestion.title);
      button.type = "button";
      button.className = "family-link";
      button.addEventListener("click", () => {
        showArea(area.id, [suggestion.id]);
        byId("curriculum-lessons").querySelector("details[open] summary")?.focus();
      });
      byId("curriculum-suggestion").replaceChildren(element("strong", "Suggested next activity"), button);
      byId("curriculum-areas").replaceChildren(...next.areas.map(entry => {
        const branch = element("button", entry.title);
        branch.type = "button";
        branch.dataset.area = entry.id;
        branch.addEventListener("click", () => showArea(entry.id));
        return branch;
      }));
      showArea(sameChild && areaId ? areaId : area.id, expanded);
      byId("curriculum-future-note").textContent = next.plannedCount
        ? next.areas.flatMap(branch => branch.activities.filter(item => item.status === "planned").map(item => branch.title + " · " + item.title)).join(" / ")
        : "New topics and age groups will be considered after pilot feedback. No additional lessons have been approved yet.";
      byId("curriculum-content").hidden = false;
      if (focusedArea) byId("curriculum-areas").querySelector(`[data-area="${CSS.escape(focusedArea)}"]`)?.focus({preventScroll: true});
      if (focusedLesson) byId("curriculum-lessons").querySelector(`[data-activity="${CSS.escape(focusedLesson)}"] summary`)?.focus({preventScroll: true});
    }
    return { render, clear };
  };
})();
