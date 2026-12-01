(function () {
  "use strict";

  const owned = { child: ["plate", "cup"], guest: ["fork", "napkin"] };
  const names = { plate: "Plate", cup: "Cup", fork: "Fork", napkin: "Napkin" };
  const items = ["napkin", "fork", "plate", "cup"];
  function el(tag, text, style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    return node;
  }
  function button(label, work) {
    const node = el("button", label);
    node.type = "button";
    node.addEventListener("click", work);
    return node;
  }
  function itemArt(id) {
    const ns = "http://www.w3.org/2000/svg";
    const image = document.createElementNS(ns, "svg");
    image.setAttribute("viewBox", "-30 -32 60 64");
    image.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(ns, "polygon");
    shape.setAttribute("points", BeachPicnic.SILHOUETTES[id].map(point => point.join(",")).join(" "));
    shape.setAttribute("fill", BeachPicnic.PALETTE[id]);
    image.append(shape);
    return image;
  }

  async function request(action, body, guest) {
    const headers = { "Content-Type": "application/json" };
    if (guest) headers.Authorization = "Bearer " + guest;
    const response = await fetch("/api/family-picnic/" + action, { method: "POST", headers,
      body: JSON.stringify(body), credentials: guest || action === "join" ? "omit" : "same-origin",
      signal: AbortSignal.timeout(5000) });
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error || "The picnic could not open."), { status: response.status });
    return data;
  }

  async function player(surface, state, role, guest, finishView) {
    let finished = false, selected, pending, posting = false, polling = false, sequence = 0, timer, lastRender;
    const own = owned[role];
    const offered = own.filter(item => !state.placed.includes(item));
    let attempt;
    const evidence = { boardType: "practice", round: 1, boardInVisit: 1, visitId: crypto.randomUUID(),
      opportunities: offered.length, accepted: 0, independent: 0, mistakes: 0, hints: 0, guidance: "family",
      clean: false, requiredZones: offered.map(id => "seat-0:" + id), seatsCompleted: [],
      seats: [{ id: "seat-0", character: "host", startsComplete: false, arrival: false }] };
    const responses = new Map();
    const cue = el("p", "", "coop-status");
    cue.setAttribute("role", "status");
    const mat = el("div", "", "coop-mat");
    const basket = el("div", "", "coop-basket");
    const leave = button("End picnic", async () => {
      if (finished) return;
      leave.disabled = true;
      try { await request("leave", { room: state.room }, guest); stop("The family picnic has ended."); }
      catch (error) { problem(error); leave.disabled = false; }
    });
    const again = button("Retry move", () => sendMove());
    again.hidden = true;

    function endAttempt(outcome) {
      if (!attempt) return;
      BeachPilot.finish(attempt, outcome, { ...evidence });
      attempt = null;
    }
    function stop(message) {
      if (finished) return;
      finished = true;
      sequence++;
      clearInterval(timer);
      endAttempt("left");
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hiddenPage);
      finishView(message);
    }
    function hiddenPage() {
      if (role === "child") stop("Picnic closed on this device.");
    }
    function visibility() {
      if (document.hidden) { if (attempt) BeachPilot.pause(attempt); }
      else { if (attempt) BeachPilot.resume(attempt); poll(); }
    }
    function problem(error) {
      if ([401, 403, 404, 410].includes(error.status)) stop("The family picnic has ended.");
      else {
        cue.textContent = error.status ? error.message : "Reconnect to continue this picnic.";
        lastRender = null;
      }
    }
    function render() {
      const ready = state.joined && state.childReady;
      const key = [ready, ...state.placed, selected, Boolean(pending)].join("|");
      if (lastRender === key) return;
      lastRender = key;
      if (state.complete) cue.textContent = "You set the table together!";
      else if (!ready) cue.textContent = "Waiting for your picnic partner…";
      else if (own.every(id => state.placed.includes(id))) cue.textContent = "Your items are in place. Your partner is setting the rest.";
      else cue.textContent = selected ? "Tap the matching place on the mat." : "Choose an item from your basket.";
      mat.replaceChildren();
      for (const id of items) {
        const placed = state.placed.includes(id);
        const slot = button("", () => {
          if (!selected || pending || finished) return;
          pending = { item: selected, slot: id, move: crypto.randomUUID() };
          sendMove();
        });
        slot.dataset.slot = id;
        slot.className = "coop-slot" + (placed ? " is-filled" : "");
        slot.disabled = !ready || !selected || Boolean(pending) || placed;
        slot.setAttribute("aria-label", names[id] + (placed ? " in place" : " place"));
        slot.append(itemArt(id));
        mat.append(slot);
      }
      basket.replaceChildren();
      for (const id of own) {
        const pick = button("", () => { selected = selected === id ? null : id; render(); });
        pick.dataset.item = id;
        pick.append(itemArt(id), el("span", names[id]));
        pick.disabled = !ready || state.placed.includes(id) || Boolean(pending);
        pick.setAttribute("aria-pressed", String(selected === id));
        basket.append(pick);
      }
    }
    async function sendMove() {
      if (!pending || finished || posting) return;
      posting = true;
      again.hidden = true;
      const move = pending;
      sequence++;
      render();
      try {
        const result = await request("place", { ...move, room: state.room }, guest);
        if (finished) return;
        state = result;
        pending = selected = null;
        if (attempt && result.result !== "already-placed") {
          const correct = result.result === "accepted";
          const response = (responses.get(move.slot) || 0) + 1;
          responses.set(move.slot, response);
          if (correct) evidence.accepted++; else evidence.mistakes++;
          evidence.clean = evidence.accepted === evidence.opportunities && !evidence.mistakes;
          Object.assign(attempt.evidence, evidence);
          BeachPilot.event(attempt, { action: "placement", itemId: move.item, slotId: "seat-0-" + move.slot,
            seatId: "seat-0", gesture: "tap", outcome: result.result, response, corrected: correct && response > 1 },
            evidence.accepted === evidence.opportunities);
          if (evidence.accepted === evidence.opportunities) endAttempt("completed");
        }
        render();
        if (result.result === "wrong-item") cue.textContent = "Try matching the shape on the mat.";
      } catch (error) {
        problem(error);
        if (!finished) again.hidden = false;
      } finally { posting = false; }
    }
    async function poll() {
      if (finished || posting || polling || document.hidden) return;
      polling = true;
      const order = sequence;
      try {
        const update = await request("state", { room: state.room }, guest);
        if (!finished && !posting && order === sequence) { state = update; render(); }
      } catch (error) { if (!finished && order === sequence) problem(error); }
      finally { polling = false; }
    }
    if (role === "child" && offered.length) {
      const progress = BeachPilot.progress("picnic-set");
      evidence.runNumber = progress.runNumber || 1;
      evidence.predecessorRunId = progress.previousRunId || undefined;
      const runId = await BeachPicnic.runId(BeachPilot.profile.childId, "picnic-set", evidence.runNumber);
      attempt = BeachPilot.begin("picnic-set", { runId, contentId: "family-picnic", contentVersion: 2, evidence: { ...evidence } });
    }
    surface.replaceChildren(el("h2", "Family picnic"), cue, mat, basket, again, leave);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hiddenPage);
    render();
    timer = setInterval(poll, 1250);
  }

  const open = document.getElementById("family-picnic-open");
  if (open) {
    let offered;
    document.addEventListener("pilot-player-state", event => {
      offered = event.detail.familyPicnic;
      open.hidden = !offered;
    });
    open.addEventListener("click", async () => {
      const dialog = document.getElementById("family-picnic-play");
      if (dialog.open || !offered) return;
      open.disabled = true;
      try {
        const state = await request("open", { room: offered });
        dialog.showModal();
        await player(dialog, state, "child", null, message => {
          dialog.close();
          open.hidden = true;
          BeachPilot.status(message);
        });
      } catch (error) { if (dialog.open) dialog.close(); BeachPilot.status(error.message); }
      finally { open.disabled = false; }
    });
    document.getElementById("family-picnic-play").addEventListener("cancel", event => event.preventDefault());
  }

  const guestPage = document.getElementById("family-picnic-guest");
  if (guestPage) {
    const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
    const join = document.getElementById("family-picnic-join");
    join.disabled = !invite;
    function closed(message) { guestPage.replaceChildren(el("h1", "Family picnic"), el("p", message)); }
    async function resume(room, guest) {
      const state = await request("state", { room }, guest);
      await player(guestPage, state, "guest", guest, message => { sessionStorage.removeItem("family-picnic-guest"); closed(message); });
    }
    if (!invite) {
      try {
        const saved = JSON.parse(sessionStorage.getItem("family-picnic-guest"));
        if (saved) resume(saved.room, saved.guest).catch(() => closed("This family picnic has ended."));
        else closed("Open the invitation from your family to join their picnic.");
      } catch { closed("Open the invitation from your family to join their picnic."); }
    }
    join.addEventListener("click", async () => {
      join.disabled = true;
      try {
        let pendingJoin = JSON.parse(sessionStorage.getItem("family-picnic-join"));
        if (!pendingJoin || pendingJoin.invite !== invite) {
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const joinKey = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
          pendingJoin = { invite, joinKey };
          sessionStorage.setItem("family-picnic-join", JSON.stringify(pendingJoin));
        }
        const state = await request("join", pendingJoin);
        sessionStorage.setItem("family-picnic-guest", JSON.stringify({ room: state.room, guest: state.guest }));
        sessionStorage.removeItem("family-picnic-join");
        history.replaceState(null, "", location.pathname);
        await player(guestPage, state, "guest", state.guest, message => { sessionStorage.removeItem("family-picnic-guest"); closed(message); });
      } catch (error) {
        if (error.status === 410) {
          history.replaceState(null, "", location.pathname);
          sessionStorage.removeItem("family-picnic-join");
          closed(error.message);
        } else {
          join.disabled = false;
          join.textContent = "Retry joining picnic";
        }
      }
    });
  }
})();
