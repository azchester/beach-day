(function (root) {
  "use strict";

  let demonstration;
  function close() {
    if (!demonstration) return;
    const { dialog, cleanup } = demonstration;
    demonstration = null;
    dialog.remove();
    cleanup?.();
  }

  function cancel() {
    close();
    root.SnapdlyLessonClient?.cancel();
  }

  // This surface only displays material already supplied by an activity.
  // It never commits a response, calls finish, or mutates a child's board.
  function show(title, instruction, visual, { onContinue, cleanup, received } = {}) {
    close();
    const dialog = document.createElement("dialog");
    dialog.className = "activity-teaching";
    dialog.setAttribute("aria-label", title);
    const heading = document.createElement("h2");
    heading.textContent = title;
    const copy = document.createElement("p");
    copy.textContent = instruction;
    const next = document.createElement("button");
    next.type = "button";
    next.className = "activity-teaching-next";
    next.textContent = onContinue ? "Try a practice turn" : "Keep playing";
    next.addEventListener("click", () => { close(); onContinue?.(); });
    dialog.addEventListener("cancel", () => close());
    dialog.append(heading, visual, copy, next);
    if (onContinue) {
      const back = document.createElement("button");
      back.type = "button";
      back.className = "activity-teaching-next";
      back.textContent = "Back to my game";
      back.addEventListener("click", close);
      dialog.append(back);
    }
    document.body.append(dialog);
    demonstration = { dialog, cleanup };
    dialog.showModal();
    if (dialog.open && visual.getClientRects().length && !document.hidden) received?.("shown");
    next.focus();
  }

  function row() {
    const node = document.createElement("div");
    node.className = "teaching-examples";
    return node;
  }

  function figure(node, caption) {
    const container = document.createElement("figure");
    const label = document.createElement("figcaption");
    label.textContent = caption;
    container.append(node, label);
    return container;
  }

  function facts(record) {
    if (!record?.versions || !root.SnapdlyLessonClient?.enabled()) return [];
    return root.SnapdlyLessons.deriveOpportunities(record);
  }

  function offer(record, fact, boundary, available, isCurrent, deliver, onOffer, actionLabel, practice) {
    if (!record || !fact || !available.length || !isCurrent()) return;
    root.SnapdlyLessonClient?.boundary({ record, target: fact.target, stage: fact.stage, format: fact.format,
      boundary, available, isCurrent, deliver, onOffer, actionLabel, practice });
  }

  root.ActivityTeaching = { cancel, close, show, row, figure, facts, offer };
  root.document?.addEventListener("visibilitychange", () => { if (document.hidden) close(); });
  root.addEventListener?.("pagehide", close);
})(globalThis);
