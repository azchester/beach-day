(function () {
  "use strict";
  const Model = window.BeachPicnic;
  const { SET, SERVE } = Model;
  const activityName = { [SET]: "Set a Place", [SERVE]: "Serve the Guests" };
  const activityArt = { [SET]: "set-place", [SERVE]: "serve-guests" };
  const pictures = {
    crab: "assets/crab.png",
    shell: "assets/picnic/guest-shell.png",
    castle: "assets/picnic/guest-castle.png",
    starfish: "assets/picnic/guest-starfish.png"
  };
  const itemDetails = {
    plate: [
      { d: "M -17 5 C -8 23 14 22 19 2 C 13 12 -6 15 -17 5 Z", fill: "#e59e49" },
      { d: "M 13 0 C 12 18 -14 17 -13 -1 C -13 -17 14 -19 13 0 Z", fill: "#fff0a2", stroke: "#a2633b" },
      { d: "M -10 -3 Q -9 -9 -3 -10", stroke: "#fff8d2" }
    ],
    cup: [
      { d: "M 5 -12 L 12 -14 11 -9 17 -9 17 2 8 6 7 15 1 15 Z", fill: "#218391" },
      { d: "M 11 -6 L 16 -6 16 0 10 3 Z", fill: "#fff0cc", stroke: "#2a2438" },
      { d: "M -12 -15 Q 0 -10 12 -15 M -8 -7 L -5 10", stroke: "#b7f0df" }
    ],
    fork: [
      { d: "M -2 -6 Q 0 -8 2 -6 L 2 27 Q 0 29 -2 27 Z", fill: "#f9c34e", stroke: "#2a2438" },
      { d: "M -5 -12 Q 0 -10 4 -12 M 0 2 L 0 18", stroke: "#fff5cf" }
    ],
    napkin: [
      { d: "M 5 -19 H 12 V 19 H -12 V 14 H 5 Z", fill: "#ce6056" },
      { d: "M -9 -15 H 8 V 15 H -9 Z", stroke: "#ffca9b", "stroke-dasharray": "2.4 2" },
      { d: "M -10 9 L 6 -8 M -4 14 L 8 2", stroke: "#fca391" }
    ]
  };
  const svgNs = "http://www.w3.org/2000/svg";
  const defaultAvatar = "assets/kid.png";
  const localRuns = new Map();
  let current;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function svg(tag, properties) {
    const node = document.createElementNS(svgNs, tag);
    for (const [key, value] of Object.entries(properties || {})) node.setAttribute(key, value);
    return node;
  }

  function button(label, action, className) {
    const node = el("button", label, className || "picnic-button");
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function pictureButton(activity, action) {
    const card = button("", action, "picnic-card");
    const drawing = el("img");
    drawing.src = `assets/picnic/${activityArt[activity]}.png`;
    drawing.alt = "";
    card.append(drawing, el("span", activityName[activity]));
    return card;
  }

  function itemShape(item, x, y, style) {
    const shape = svg("g", { transform: `translate(${x} ${y})`, class: style || "" });
    shape.append(svg("polygon", {
      points: Model.SILHOUETTES[item].map(point => point.join(",")).join(" "),
      fill: Model.PALETTE[item], stroke: "#2a2438", "stroke-width": 1.8, "stroke-linejoin": "round"
    }));
    for (const detail of itemDetails[item]) {
      shape.append(svg("path", { fill: "none", "stroke-linecap": "round", "stroke-width": 1.25, ...detail }));
    }
    return shape;
  }

  function boardPatterns() {
    const defs = svg("defs");
    const gingham = svg("pattern", { id: "picnic-gingham", width: 16, height: 16, patternUnits: "userSpaceOnUse" });
    gingham.append(
      svg("path", { d: "M 0 0 H 16 V 16 H 0 Z", fill: "#ffe5b9" }),
      svg("path", { d: "M 0 0 H 8 V 16 H 0 Z M 8 0 H 16 V 8 H 8 Z", fill: "#ef8a72" }),
      svg("path", { d: "M 0 0 H 8 V 8 H 0 Z", fill: "#ca594e" })
    );
    const wicker = svg("pattern", { id: "picnic-wicker", width: 24, height: 16, patternUnits: "userSpaceOnUse" });
    wicker.append(
      svg("path", { d: "M 0 0 H 24 V 16 H 0 Z", fill: "#e8a754" }),
      svg("path", { d: "M 0 0 H 24 M 0 8 H 24 M 9 1 Q 12 4 10 8 M 21 9 Q 24 12 22 16", fill: "none", stroke: "#bf7f3d" }),
      svg("path", { d: "M 2 3 Q 7 2 9 3 M 13 11 Q 18 10 20 11", fill: "none", stroke: "#f8c97f" })
    );
    defs.append(gingham, wicker);
    return defs;
  }

  function visibleTime(game) {
    const clock = game.clock;
    if (!clock || clock.paused) return clock?.total || 0;
    return clock.total + Math.min(performance.now() - clock.since, 30000);
  }

  function activityClock(game) {
    if (!game.clock || document.hidden) return;
    game.clock = { total: visibleTime(game), since: performance.now(), paused: false };
  }

  function visibility() {
    if (!current?.clock) return;
    if (document.hidden) cancelGesture(current);
    current.clock = { total: visibleTime(current), since: performance.now(), paused: document.hidden };
  }

  function submitBoard(game, outcome, additions, completionKey) {
    if (!game.attempt) return;
    game.pilot?.finish(game.attempt, outcome, {
      ...Model.boardEvidence(game.board),
      activeMs: Math.round(visibleTime(game)),
      ...additions
    }, completionKey);
    game.attempt = null;
  }

  function close() {
    if (!current) return;
    ActivityTeaching.cancel();
    cancelGesture(current);
    submitBoard(current, "left");
    clearTimeout(current.hintTimer);
    document.removeEventListener("visibilitychange", visibility);
    current.screen.replaceChildren();
    current = null;
  }

  function games(game) {
    const exit = game.onExit;
    close();
    exit();
  }

  function picker(game) {
    ActivityTeaching.cancel();
    cancelGesture(game);
    submitBoard(game, "left");
    game.visit = null;
    game.activity = null;
    game.board = null;
    game.clock = null;
    const layout = el("div", "", "picnic-picker");
    layout.append(el("h2", "Beach Picnic"), el("p", "Pick a picnic"));
    const choices = el("div", "", "picnic-choices");
    choices.append(pictureButton(SET, () => selectActivity(game, SET)), pictureButton(SERVE, () => selectActivity(game, SERVE)));
    layout.append(choices, button("‹ Games", () => games(game), "picnic-button picnic-back games-home"));
    game.screen.replaceChildren(layout);
  }

  async function loadRun(game, activity) {
    if (game.fixedPlay) return { selected: 1, unlocked: new Set([1]) };
    const remote = game.pilot?.progress(activity) || {};
    const key = `${game.childId}:${activity}`;
    const local = localRuns.get(key);
    if (local && local.number >= (remote.runNumber || 1)) {
      if (local.number === remote.runNumber) {
        for (const round of remote.clearedRounds || []) local.cleared.add(round);
        for (const round of remote.unlockedRounds || []) local.unlocked.add(round);
        if (remote.roundPreference && local.unlocked.has(remote.selectedRound)) local.selected = remote.selectedRound;
        local.finished ||= Boolean(remote.finished);
      }
      return local;
    }
    const number = remote.runNumber || 1;
    const run = {
      id: remote.runId || await Model.runId(game.childId, activity, number),
      predecessor: remote.previousRunId || undefined, number,
      selected: remote.selectedRound || 1, finished: Boolean(remote.finished),
      cleared: new Set(remote.clearedRounds || []), unlocked: new Set(remote.unlockedRounds || [1])
    };
    localRuns.set(key, run);
    return run;
  }

  function selectRound(game, round) {
    cancelGesture(game);
    submitBoard(game, "left");
    game.run.selected = round;
    game.pilot?.preference?.(game.activity, "round", round);
    game.visit = { id: crypto.randomUUID(), clean: 0, boardNumber: 0, round, recent: [], previousOrder: null, bag: [] };
    newBoard(game, round, "ordinary");
  }

  async function selectActivity(game, activity) {
    cancelGesture(game);
    submitBoard(game, "left");
    game.activity = activity;
    try {
      const run = await loadRun(game, activity);
      if (current !== game || game.activity !== activity) return;
      game.run = run;
      if (game.run.finished) {
        game.visit = null;
        game.board = null;
        renderControls(game, true);
      } else selectRound(game, game.run.selected);
    } catch {
      if (current === game) game.screen.append(el("p", "The picnic could not open. Try again.", "picnic-status"));
    }
  }

  async function playAgain(game) {
    const previous = game.run;
    const activity = game.activity;
    const number = previous.number + 1;
    const id = await Model.runId(game.childId, activity, number);
    if (current !== game || game.activity !== activity || game.run !== previous) return;
    const run = {
      id, number, predecessor: previous.id, selected: 1, finished: false,
      cleared: new Set(), unlocked: new Set(previous.unlocked)
    };
    game.run = run;
    localRuns.set(`${game.childId}:${activity}`, run);
    selectRound(game, 1);
  }

  function newBoard(game, round, mode, offer) {
    ActivityTeaching.cancel();
    clearTimeout(game.hintTimer);
    const visit = game.visit;
    const board = Model.createBoard(game.activity, round, {
      mode, bag: visit.bag, lastOrder: visit.previousOrder,
      previousGuests: mode === "ordinary" ? visit.taughtGuests : undefined
    });
    board.adaptive = offer;
    game.board = board;
    game.selected = null;
    game.hint = null;
    game.drag = null;
    game.pointer = null;
    game.status = "";
    game.offer = null;
    if (mode === "ordinary") {
      delete visit.taughtGuests;
      visit.previousOrder = board.order;
      visit.bag = board.nextBag;
    }
    const evidence = {
      runNumber: game.run.number, predecessorRunId: game.run.predecessor,
      visitId: visit.id, boardInVisit: ++visit.boardNumber, boardType: mode, round,
      ...Model.boardEvidence(board)
    };
    if (offer) Object.assign(evidence, { adaptiveFrom: offer.from, adaptiveTo: offer.to });
    if (offer?.decisionId) evidence.decisionId = offer.decisionId;
    game.attempt = game.pilot?.begin(game.activity, {
      runId: game.run.id, contentId: `round-${round}`, contentVersion: 2, evidence
    });
    game.pilot?.checkpointRun?.(game.attempt, game.run);
    game.clock = { total: 0, since: performance.now(), paused: document.hidden };
    game.openingGuide = game.activity === SERVE && round === 1 && mode === "ordinary";
    renderControls(game);
    if (mode === "readiness") offer?.received?.("shown");
    const arrival = board.seats.find(seat => seat.arrival);
    if (arrival) record(game, { action: "arrival", seatId: arrival.id });
    if (game.openingGuide) {
      record(game, { action: "guide", guide: "opening-example" });
      setTimeout(() => {
        if (current === game && game.board === board) {
          game.openingGuide = false;
          game.svg.querySelector(".picnic-opening-guide")?.classList.remove("picnic-opening-guide");
        }
      }, 700);
    }
  }

  function record(game, event) {
    if (!event) return;
    if (!game.attempt) return;
    Object.assign(game.attempt.evidence, Model.boardEvidence(game.board));
    const { action, item, seatId, zoneId, input, result, response, corrected, assisted, shown } = event;
    const outcome = result || (shown === undefined ? undefined : shown ? "shown" : "unavailable");
    game.pilot.event(game.attempt, {
      action, ...(event.ambiguous && {ambiguous:true}), itemId: item, seatId, slotId: zoneId?.replace(":", "-"),
      gesture: input, outcome, response, corrected, assisted
    }, game.board.complete);
  }

  function renderControls(game, returning) {
    const heading = el("header", "", "picnic-heading");
    heading.append(button("‹ Picnic", () => picker(game)));
    heading.append(el("h2", activityName[game.activity]));
    heading.append(button("‹ Games", () => games(game), "picnic-button games-home"));
    if (game.board) {
      const hint = button("", () => showHint(game), "picnic-host");
      hint.setAttribute("aria-label", "Show a picnic hint");
      const image = el("img");
      image.src = game.avatar || defaultAvatar;
      image.alt = "";
      image.dataset.profileAvatar = "true";
      image.addEventListener("error", () => {
        if (image.getAttribute("src") !== defaultAvatar) image.src = defaultAvatar;
      });
      hint.append(image);
      heading.append(hint);
    }
    const other = game.activity === SET ? SERVE : SET;
    const switchActivity = pictureButton(other, () => selectActivity(game, other));
    switchActivity.classList.add("picnic-switch");
    heading.append(switchActivity);
    const rounds = el("nav", "", "picnic-rounds");
    rounds.setAttribute("aria-label", "Picnic rounds");
    for (const round of [...game.run.unlocked].sort((a, b) => a - b)) {
      const control = button(String(round), () => selectRound(game, round));
      const dots = el("span", "", "picnic-round-dots");
      dots.setAttribute("aria-hidden", "true");
      for (let i = 0; i < round; i++) dots.append(el("i"));
      control.prepend(dots);
      control.setAttribute("aria-label", `Round ${round}`);
      if (game.board?.round === round) control.setAttribute("aria-current", "step");
      rounds.append(control);
    }
    game.screen.replaceChildren(heading);
    if (!game.fixedPlay) game.screen.append(rounds);
    if (returning) {
      const finish = el("div", "", "picnic-actions");
      finish.append(el("p", "You finished this picnic!"), button("↻ Play again from Round 1", () => playAgain(game)));
      game.screen.append(finish);
      return;
    }
    const board = svg("svg", {
      class: "picnic-board", viewBox: `-135 0 525 ${game.board.seats.length > 2 ? 288 : 166}`,
      "aria-label": "Picnic basket and place settings"
    });
    const status = el("p", "", "picnic-status");
    status.setAttribute("role", "status");
    const actions = el("div", "", "picnic-actions");
    game.screen.append(board, status, actions);
    game.svg = board;
    game.statusNode = status;
    game.actions = actions;
    const listeners = { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerUp,
      pointercancel: cancelPointer, lostpointercapture: cancelPointer, keydown: keyboard };
    for (const [name, listener] of Object.entries(listeners)) {
      board.addEventListener(name, event => {
        if (current === game && game.svg === board && board.isConnected) listener(game, event);
      });
    }
    renderBoard(game);
  }

  function accessibleItem(node, name, selected = false) {
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", name);
    if (selected) node.setAttribute("aria-pressed", "true");
  }

  function renderBoard(game) {
    const { board } = game;
    const content = document.createDocumentFragment();
    const basketStyle = game.board.seats.length > 2 ? { columns: 1, vertical: 56, offset: 6 } : { columns: 2, vertical: 54, offset: 19 };
    const basketHeight = board.seats.length > 2 ? 249 : 130;
    content.append(
      boardPatterns(),
      svg("rect", { x: -132, y: 22, width: 124, height: basketHeight, rx: 20, class: "picnic-basket" }),
      svg("rect", { x: -124, y: 30, width: 108, height: basketHeight - 16, rx: 14, class: "picnic-basket-lining" })
    );
    board.order.forEach((item, index) => {
      const x = basketStyle.columns === 1 ? -70 : -102 + (index % 2) * 56;
      const y = 38 + basketStyle.offset + Math.floor(index / basketStyle.columns) * basketStyle.vertical;
      const part = svg("g", { "data-item": item, class: "picnic-part" });
      part.append(svg("rect", {
        x: x - 26, y: y - 26, width: 52, height: 52, rx: 13,
        class: `picnic-target ${game.selected === item || game.hint?.item === item ? "picnic-highlight" : ""}`
      }));
      const art = itemShape(item, x, y);
      if (item === "fork") art.setAttribute("transform", `translate(${x} ${y}) scale(0.86)`);
      part.append(art);
      accessibleItem(part, `Pick ${item}`, game.selected === item);
      content.append(part);
    });
    for (const seat of board.seats) {
      const className = seat.arrival && !board.revealed ? "picnic-arrival" :
        game.openingGuide && seat.reference ? "picnic-opening-guide" : "";
      const mat = svg("g", { class: className, "data-seat": seat.id });
      mat.append(
        svg("rect", { x: seat.x, y: seat.y, width: Model.MAT.width, height: Model.MAT.height, rx: 12, class: "picnic-mat" }),
        svg("rect", { x: seat.x + 7, y: seat.y + 7, width: Model.MAT.width - 14, height: Model.MAT.height - 14, rx: 6, class: "picnic-mat-lining" })
      );
      if (seat.character) {
        const isHost = seat.character === "host";
        const href = isHost ? game.avatar || defaultAvatar : pictures[seat.character];
        const image = svg("image", { href, x: seat.x + 62, y: seat.y - 32, width: 56, height: 49 });
        if (isHost) {
          image.dataset.profileAvatar = "true";
          image.addEventListener("error", () => {
            if (image.getAttribute("href") !== defaultAvatar) image.setAttribute("href", defaultAvatar);
          });
        }
        if (isHost && !board.complete) {
          image.dataset.picnicHost = "true";
          image.classList.add("picnic-part");
          accessibleItem(image, "Ask the picnic host for a hint");
          image.addEventListener("click", () => {
            if (!game.pointer) showHint(game);
          });
        } else image.setAttribute("aria-hidden", "true");
        mat.append(image);
      }
      for (const zone of seat.zones) {
        const target = svg("g", { "data-zone": zone.id, class: "picnic-part" });
        const showTarget = game.hint?.zoneId === zone.id;
        target.append(svg("rect", {
          x: zone.x - zone.width / 2, y: zone.y - zone.height / 2, width: zone.width, height: zone.height,
          rx: 4, class: `picnic-target ${showTarget ? "picnic-highlight" : ""}`
        }));
        const guide = zone.occupied ? "" : board.guidance === "dimmed" ? "picnic-dimmed" : board.guidance === "outline" ? "picnic-outline" : null;
        if (guide !== null) target.append(itemShape(zone.item, zone.x, zone.y, guide));
        if (!board.complete) accessibleItem(target, `${seat.character || "Practice mat"}, ${zone.item}${zone.occupied ? ", occupied" : ""}`);
        mat.append(target);
      }
      content.append(mat);
    }
    game.svg.replaceChildren(content);
    board.revealed = true;
    game.statusNode.textContent = game.status;
    if (game.drag?.moved) {
      game.ghost = itemShape(game.drag.item, game.drag.point.x, game.drag.point.y, "picnic-ghost");
      game.svg.append(game.ghost);
    }
  }

  function location(board, event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(board.getScreenCTM().inverse());
  }

  function pointerDown(game, event) {
    if (game.board.complete || game.pointer || !event.isPrimary || event.button !== 0) return;
    if (event.target.closest("[data-picnic-host]")) return;
    const point = location(game.svg, event);
    const item = event.target.closest("[data-item]")?.dataset.item;
    game.pointer = { id: event.pointerId, point, item };
    game.svg.setPointerCapture(event.pointerId);
  }

  function pointerMove(game, event) {
    const pointer = game.pointer;
    if (!pointer?.item || pointer.id !== event.pointerId) return;
    const point = location(game.svg, event);
    if (!game.drag && Math.hypot(point.x - pointer.point.x, point.y - pointer.point.y) < 6) return;
    if (!game.drag) {
      game.drag = { item: pointer.item, point, moved: true };
      renderBoard(game);
    } else {
      game.drag.point = point;
      game.ghost.setAttribute("transform", `translate(${point.x} ${point.y})`);
    }
  }

  function pointerUp(game, event) {
    const pointer = game.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const point = location(game.svg, event);
    const drag = game.drag;
    game.drag = null;
    game.pointer = null;
    if (drag) perform(game, drag.item, point, "drag", pointer.point);
    else if (pointer.item) selectItem(game, pointer.item);
    else if (game.selected) perform(game, game.selected, point, "tap");
  }

  function cancelPointer(game, event) {
    if (game.pointer?.id === event.pointerId) cancelGesture(game);
  }

  function cancelGesture(game) {
    const item = game.drag?.item;
    game.pointer = null;
    game.drag = null;
    if (item) perform(game, item, null, "cancel");
  }

  function keyboard(game, event) {
    if (!["Enter", " "].includes(event.key) || game.board.complete) return;
    if (event.target.closest("[data-picnic-host]")) {
      event.preventDefault();
      showHint(game);
      game.svg.querySelector("[data-picnic-host]")?.focus();
      return;
    }
    const item = event.target.closest("[data-item]")?.dataset.item;
    const zone = Model.zones(game.board).find(zone => zone.id === event.target.closest("[data-zone]")?.dataset.zone);
    if (item) selectItem(game, item);
    if (zone && game.selected) perform(game, game.selected, zone, "tap");
    event.preventDefault();
    const reference = item ? `[data-item="${item}"]` : zone && `[data-zone="${zone.id}"]`;
    if (reference) game.svg.querySelector(reference)?.focus();
  }

  function selectItem(game, item) {
    ActivityTeaching.cancel();
    activityClock(game);
    game.selected = game.selected === item ? null : item;
    renderBoard(game);
  }

  function showHint(game, standardOnly = false) {
    if (game.board.complete || game.pointer) return;
    if (!standardOnly) {
      const empty = Model.zones(game.board).filter(zone => !zone.occupied);
      const zone = empty.find(z => z.item === game.selected) || empty[0];
      if (!zone) return;
      return ActivityTeaching.requestHelp(game.attempt, { itemId: zone.item, slotId: zone.id.replace(":", "-") },
        () => offerTeaching(game, game.attempt, game.board, "play-help"), () => showHint(game, true));
    }
    activityClock(game);
    const event = Model.hint(game.board, game.selected);
    record(game, event);
    game.hint = event;
    game.status = "Match the highlighted item and place.";
    renderBoard(game);
    clearTimeout(game.hintTimer);
    game.hintTimer = setTimeout(() => {
      game.hint = null;
      if (current === game && game.board) renderBoard(game);
    }, 5500);
  }

  function perform(game, item, point, input, origin) {
    activityClock(game);
    const event = Model.place(game.board, item, point, input);
    if (!event) return;
    record(game, event);
    if (game.hint?.zoneId === event.zoneId && event.result === "accepted") game.hint = null;
    if (event.result !== "canceled") game.selected = null;
    const accepted = event.result === "accepted";
    game.status = accepted ? "In place!" : event.result === "canceled" ? "" : "Try another place.";
    if (event.result !== "canceled") window.BeachSound?.play(accepted ? "snap" : "retry");
    renderBoard(game);
    if (!accepted && event.result !== "canceled") {
      const from = origin || point;
      const rejected = itemShape(item, point.x, point.y, "picnic-ghost");
      game.svg.append(rejected);
      const dx = from.x - point.x;
      const dy = from.y - point.y;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        rejected.remove();
        game.svg.querySelector(`[data-item="${item}"]`)?.classList.add("picnic-rejected");
      } else {
        rejected.animate([{ translate: "0 0", opacity: 0.72 }, { translate: "3px 0" }, { translate: `${dx}px ${dy}px`, opacity: 0 }], { duration: 350 })
          .finished.then(() => rejected.remove(), () => rejected.remove());
      }
    }
    if (game.board.complete) finishBoard(game);
    else if (event.result!=="canceled") offerTeaching(game,game.attempt,game.board,"play-response");
  }

  function candidateOffer(game) {
    const { recent, round } = game.visit;
    if (recent.length < 2) return null;
    const [previous, last] = recent.slice(-2);
    const independent = [previous, last].every(board => board.clean && !board.hints && board.independent === 4);
    const changed = key => Boolean(previous[key] && last[key] && previous[key] !== last[key]);
    const varied = game.activity === SET ? previous.basketOrder.join() !== last.basketOrder.join() :
      changed("guestExemplar") || changed("guestSeatId");
    const allowedRound = round === 1 || (round === 2 && game.activity === SET);
    const nextRequired = Array.from({ length: Model.LAST[game.activity] }, (_, index) => index + 1).find(value => !game.run.cleared.has(value));
    if (independent && varied && allowedRound && round === nextRequired) return { kind: "readiness", from: round, to: round + 2 };
    const repeatedError = previous.errors.some(error => last.errors.includes(error));
    if (round > 1 && repeatedError) return { kind: "practice", from: round, to: 1 };
    return null;
  }

  function teachingSetting(missing) {
    const mat = svg("svg", { viewBox: "0 0 160 90", role: "img",
      "aria-label": missing ? "A place missing its " + missing : "A complete place" });
    mat.append(svg("rect", { x: 1, y: 1, width: 158, height: 88, rx: 14, fill: "#ffdf9e", stroke: "#995e37" }));
    for (const [index, item] of Model.ITEMS.entries()) {
      const [x, y] = [[85, 49], [137, 28], [45, 47], [19, 46]][index];
      if (item !== missing) mat.append(itemShape(item, x, y));
      else mat.append(svg("circle", { cx: x, cy: y, r: 14, fill: "none", stroke: "#8b6842", "stroke-dasharray": "4 3" }));
    }
    return mat;
  }

  function teachingItem(item) {
    const drawing = svg("svg", { viewBox: "0 0 60 75", "aria-hidden": true });
    drawing.append(itemShape(item, 30, 38));
    return drawing;
  }

  function offerTeaching(game, attempt, board, boundary = "play-finish") {
    const fact = ActivityTeaching.observation(attempt, boundary);
    if (!fact) return;
    const set = game.activity === SET;
    const pair = ["fork","napkin"];
    const available = set ? ["reference-setting"] : ["scan-seats", "model-missing-item"];
    if (set && pair.includes(fact.target)) available.push("contrast-items");
    const isCurrent = () => current === game && game.board === board && !game.pointer;
    ActivityTeaching.offer(attempt, fact, boundary, available, isCurrent, (strategy, decisionId, received) => {
      if (!isCurrent() || !available.includes(strategy)) return;
      const row = ActivityTeaching.row();
      let heading, instruction;
      const item = set ? fact.target : board.seats.flatMap(seat=>seat.zones).find(zone=>zone.required && !zone.occupied)?.item || attempt.evidence.requiredZones?.[0]?.split(":")[1];
      if (!Model.ITEMS.includes(item)) return;
      if (strategy === "contrast-items") {
        heading = "Fork and napkin";
        instruction = "Look for the fork’s points and the napkin’s folded edge.";
        for (const item of pair) row.append(ActivityTeaching.figure(teachingItem(item), item));
      } else if (strategy === "reference-setting") {
        heading = "Set a place";
        instruction = "Find the same place for this item on the empty mat.";
        row.append(ActivityTeaching.figure(teachingSetting(), "A ready place"),
          ActivityTeaching.figure(teachingItem(item), item));
      } else if (strategy === "scan-seats") {
        heading = "Look at each place";
        instruction = "Start at one seat and look across. Which guest still needs something?";
        row.append(ActivityTeaching.figure(teachingSetting(), "Ready"),
          ActivityTeaching.figure(teachingSetting(item), "Still setting up"));
      } else {
        heading = "One thing is missing";
        instruction = "Look at the empty spot, then find what goes there.";
        row.append(ActivityTeaching.figure(teachingSetting(item), "Find the empty place"),
          ActivityTeaching.figure(teachingItem(item), item));
      }
      if (boundary==="play-finish") game.visit.taughtGuests = board.seats.map(seat => seat.character);
      ActivityTeaching.show(heading, instruction, row, { received(kind) {
        received(kind);
        if (attempt.outcome !== "open" || strategy === "scan-seats" || strategy === "contrast-items") return;
        const zone = board.seats.flatMap(seat => seat.zones).find(z => z.item === item && z.required && !z.occupied);
        if (!zone || board.hinted.has(zone.id)) return;
        board.hinted.add(zone.id);
        const cue = { action: "hint", shown: true, item, zoneId: zone.id, seatId: zone.seatId };
        board.events.push(cue);
        record(game, cue);
      }, onContinue: boundary!=="play-finish" ? undefined : () => {
        if (current === game && game.board === board) newBoard(game, 1, "practice", { from: board.round, to: 1 });
      } });
    }, () => {
      if (boundary==="play-finish") game.offer = { kind: "practice" };
    });
  }

  function finishBoard(game) {
    const { board, visit, run } = game;
    const record = game.attempt;
    const cleanBefore = visit.clean;
    const credit = game.fixedPlay ? { cleared: false, finished: false } : Model.applyBoard(run, visit, board);
    let passed = false;
    if (board.mode === "readiness") {
      const evidence = Model.boardEvidence(board);
      passed = evidence.clean && !evidence.hints && evidence.independent === evidence.opportunities;
      if (passed) {
        run.cleared.add(board.adaptive.from);
        run.cleared.add(board.adaptive.from + 1);
        run.unlocked.add(board.adaptive.from + 1);
        run.unlocked.add(board.adaptive.to);
      }
    }
    if (!game.fixedPlay && board.mode === "ordinary") {
      const evidence = Model.boardEvidence(board);
      const errors = board.events.flatMap(event => {
        if (game.activity === SET) {
          const wrongItem = event.result === "wrong-item" ||
            (event.result === "occupied" && !event.zoneId.endsWith(`:${event.item}`));
          return wrongItem ? [`${event.item}/${event.zoneId}`] : [];
        }
        return event.completeSeat ? ["complete-seat"] : [];
      });
      const lessonErrors = ActivityTeaching.facts(record).filter(f => f.outcome === "error");
      visit.recent.push({ ...evidence, errors, lessonErrors });
      if (visit.recent.length > 2) visit.recent.shift();
    }
    game.pilot?.checkpointRun?.(game.attempt, run);
    submitBoard(game, "completed", { cleanBefore, cleanAfter: visit.clean, roundCleared: credit.cleared,
      ...(board.mode === "readiness" ? { adaptivePassed: passed } : {}) }, credit.finished ? run.id : undefined);
    renderControls(game);
    game.statusNode.textContent = credit.finished ? "Picnic complete!" : "Every place is ready!";
    game.screen.classList.add("picnic-celebrate");
    window.BeachSound?.play("celebrate");
    setTimeout(() => game.screen.classList.remove("picnic-celebrate"), 900);
    const terminal = Model.LAST[game.activity];
    const next = passed ? board.adaptive.to : credit.cleared && board.round < terminal ? board.round + 1 : visit.round;
    if (credit.finished) game.actions.append(button("↻ Play again from Round 1", () => playAgain(game)));
    else game.actions.append(button(next !== visit.round ? `→ Round ${next}` : "↻ Another turn", () => {
      if (game.offer) visit.recent = [];
      if (next !== visit.round || credit.cleared) selectRound(game, next);
      else newBoard(game, next, "ordinary");
    }));
    const candidate = !game.fixedPlay && !credit.cleared && !run.finished && board.mode === "ordinary" && candidateOffer(game);
    if (!credit.cleared && !run.finished && board.mode === "ordinary" && window.SnapdlyLessonClient?.enabled()) {
      if (candidate?.kind === "readiness") {
        const success = ActivityTeaching.facts(record).find(f => f.outcome === "success");
        ActivityTeaching.offer(record, success, "board-end", ["readiness-check"],
          () => current === game && game.board === board, (_, decisionId, received) => newBoard(game, candidate.to, candidate.kind, { ...candidate, decisionId, received }),
          () => { game.offer = candidate; visit.recent = []; }, "Try Round " + candidate.to);
      } else offerTeaching(game, record, board);
    }
    const nextTurn = game.actions.querySelector("button");
    if (nextTurn) {
      const arrow = el("img");
      arrow.src = "assets/icon-replay-arrow.png";
      arrow.alt = "";
      nextTurn.prepend(arrow);
    }
  }

  function open(screen, { onExit, pilot, avatar, childId, fixedPlay = false } = {}) {
    close();
    const game = { screen, onExit, pilot, avatar, childId: childId || "guest", fixedPlay };
    current = game;
    document.addEventListener("visibilitychange", visibility);
    picker(game);
  }

  function setAvatar(src) {
    if (!current) return;
    current.avatar = src;
    for (const image of current.screen.querySelectorAll("[data-profile-avatar]")) {
      const attr = image.namespaceURI === svgNs ? "href" : "src";
      if (image.getAttribute(attr) !== (src || defaultAvatar)) image.setAttribute(attr, src || defaultAvatar);
    }
  }

  window.PicnicUI = { open, close, setAvatar };
})();
