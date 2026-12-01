(function () {
  "use strict";
  const Model = window.BeachPicnic;
  const { SET, SERVE } = Model;
  const activityName = { [SET]: "Set a Place", [SERVE]: "Serve the Guests" };
  const pictures = {
    crab: "assets/crab.png",
    shell: "assets/shell-scallop-peach.png",
    castle: "assets/sandcastle-bucket-orange.png",
    starfish: "assets/puzzles/12-starfish.jpg"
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
    const drawing = svg("svg", { viewBox: "-40 -26 80 52", "aria-hidden": "true" });
    drawing.append(svg("rect", { x: -39, y: -25, width: 78, height: 50, rx: 8, fill: "#fff0be" }));
    const layout = activity === SET ? [["plate", 0, 0], ["cup", 29, -10], ["fork", -27, 0]] :
      [["plate", -24, 1], ["plate", 0, 1], ["plate", 24, 1]];
    for (const [item, x, y] of layout) {
      const shape = itemShape(item, x, y);
      shape.setAttribute("transform", `translate(${x} ${y}) scale(${activity === SET ? 0.75 : 0.48})`);
      drawing.append(shape);
    }
    card.append(drawing, el("span", activityName[activity]));
    return card;
  }

  function itemShape(item, x, y, style) {
    const shape = svg("g", { transform: `translate(${x} ${y})`, class: style || "" });
    shape.append(svg("polygon", {
      points: Model.SILHOUETTES[item].map(point => point.join(",")).join(" "),
      fill: Model.PALETTE[item], stroke: "#27475a", "stroke-width": 1.5, "stroke-linejoin": "round"
    }));
    if (item === "plate") shape.append(svg("circle", { r: 13, fill: "none", stroke: "#9b6535", "stroke-width": 1.25 }));
    if (item === "napkin") shape.append(svg("path", { d: "M -9 13 L 9 13 M 7 -15 L 7 15", stroke: "#517762", fill: "none" }));
    if (item === "cup") shape.append(svg("path", { d: "M -11 -12 H 10 M -6 10 H 5", stroke: "#466c8d", fill: "none" }));
    return shape;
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
    submitBoard(game, "left");
    game.visit = null;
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
    submitBoard(game, "left");
    game.run.selected = round;
    game.pilot?.preference?.(game.activity, "round", round);
    game.visit = { id: crypto.randomUUID(), clean: 0, boardNumber: 0, round, recent: [], previousOrder: null, bag: [] };
    newBoard(game, round, "ordinary");
  }

  async function selectActivity(game, activity) {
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
    clearTimeout(game.hintTimer);
    const visit = game.visit;
    const board = Model.createBoard(game.activity, round, {
      mode, bag: visit.bag, lastOrder: visit.previousOrder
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
      visit.previousOrder = board.order;
      visit.bag = board.nextBag;
    }
    const evidence = {
      runNumber: game.run.number, predecessorRunId: game.run.predecessor,
      visitId: visit.id, boardInVisit: ++visit.boardNumber, boardType: mode, round,
      ...Model.boardEvidence(board)
    };
    if (offer) Object.assign(evidence, { adaptiveFrom: offer.from, adaptiveTo: offer.to });
    game.attempt = game.pilot?.begin(game.activity, {
      runId: game.run.id, contentId: `round-${round}`, contentVersion: 1, evidence
    });
    game.clock = { total: 0, since: performance.now(), paused: document.hidden };
    game.openingGuide = game.activity === SERVE && round === 1 && mode === "ordinary";
    renderControls(game);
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
      action, itemId: item, seatId, slotId: zoneId?.replace(":", "-"),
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
    const rounds = el("nav", "", "picnic-rounds");
    rounds.setAttribute("aria-label", "Picnic rounds");
    for (const round of [...game.run.unlocked].sort((a, b) => a - b)) {
      const control = button(String(round), () => selectRound(game, round));
      control.setAttribute("aria-label", `Round ${round}`);
      if (game.board?.round === round) control.setAttribute("aria-current", "step");
      rounds.append(control);
    }
    game.screen.replaceChildren(heading, rounds);
    if (returning) {
      const finish = el("div", "", "picnic-actions");
      finish.append(el("p", "You finished this picnic!"), button("↻ Play again from Round 1", () => playAgain(game)));
      finish.append(pictureButton(game.activity === SET ? SERVE : SET, () => selectActivity(game, game.activity === SET ? SERVE : SET)));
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
    content.append(svg("rect", { x: -132, y: 22, width: 124, height: game.board.seats.length > 2 ? 249 : 130, rx: 20, class: "picnic-basket" }));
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
      mat.append(svg("rect", { x: seat.x, y: seat.y, width: Model.MAT.width, height: Model.MAT.height, rx: 14, class: "picnic-mat" }));
      if (seat.character) {
        const isHost = seat.character === "host";
        const href = isHost ? game.avatar || defaultAvatar : pictures[seat.character];
        const image = svg("image", { href, x: seat.x + 65, y: seat.y - 33, width: 50, height: 48 });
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
    if (!game.pointer || game.pointer.id !== event.pointerId) return;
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
    activityClock(game);
    game.selected = game.selected === item ? null : item;
    renderBoard(game);
  }

  function showHint(game) {
    if (game.board.complete) return;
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

  function finishBoard(game) {
    const { board, visit, run } = game;
    const credit = Model.applyBoard(run, visit, board);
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
    if (board.mode === "ordinary") {
      const evidence = Model.boardEvidence(board);
      const errors = board.events.flatMap(event => {
        if (game.activity === SET) {
          const wrongItem = event.result === "wrong-item" ||
            (event.result === "occupied" && !event.zoneId.endsWith(`:${event.item}`));
          return wrongItem ? [`${event.item}/${event.zoneId}`] : [];
        }
        return event.completeSeat ? ["complete-seat"] : [];
      });
      visit.recent.push({ ...evidence, errors });
    }
    submitBoard(game, "completed", { roundCleared: credit.cleared, adaptivePassed: passed }, credit.finished ? run.id : undefined);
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
    const candidate = !credit.cleared && !run.finished && board.mode === "ordinary" && candidateOffer(game);
    if (candidate && game.recommend) {
      Promise.resolve(game.recommend(game.activity, candidate, visit.recent.slice(-2))).then(result => {
        if (result !== candidate.kind || current !== game || game.board !== board) return;
        game.offer = candidate;
        game.actions.append(button(candidate.kind === "practice" ? "Try an example" : `Try Round ${candidate.to}`, () => {
          visit.recent = [];
          newBoard(game, candidate.to, candidate.kind, candidate);
        }));
      }).catch(() => {});
    }
    const other = game.activity === SET ? SERVE : SET;
    game.actions.append(button(activityName[other], () => selectActivity(game, other)));
  }

  function open(screen, { onExit, pilot, avatar, childId, recommend } = {}) {
    close();
    const game = { screen, onExit, pilot, avatar, childId: childId || "guest", recommend };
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
