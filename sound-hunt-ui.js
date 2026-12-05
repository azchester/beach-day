(function () {
  "use strict";
  const { PICTURE, LETTER } = window.SoundHunt;
  const titles = { [PICTURE]: "Match pictures", [LETTER]: "Match letters" };
  const defaultAvatar = "assets/kid.png";
  const local = new Map();
  let current;

  function make(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function button(label, callback, className) {
    const node = make("button", label, className || "hunt-button");
    node.type = "button";
    node.addEventListener("click", callback);
    return node;
  }

  function picture(entry) {
    if (entry.rule) return make("span", entry.id, "hunt-letter");
    const img = make("img", "", "hunt-picture");
    img.src = entry.art;
    img.alt = entry.name;
    img.draggable = false;
    return img;
  }

  function stopSpeech(game) {
    game.audio?.pause();
    game.audio = null;
    game.playingSpeaker?.removeAttribute("data-playing");
    game.playingSpeaker = null;
  }

  function stopDrag(game) {
    game.drag?.ghost.remove();
    game.drag = null;
  }

  function cancelDrag(game) {
    if (!game.drag) return;
    const id = game.drag.word;
    stopDrag(game);
    record(game, SoundHunt.answer(game.board, id, -1));
  }

  function muted() {
    return document.querySelector("[data-sound-toggle]")?.getAttribute("aria-pressed") === "false";
  }

  function muteObserver(event) {
    if (!current || !event.target.closest("[data-sound-toggle]")) return;
    if (muted()) stopSpeech(current);
    current.screen.querySelectorAll(".hunt-speaker").forEach(control => {
      control.dataset.soundState = muted() ? "muted" : current.failedClips?.has(control.dataset.clip) ? "retry" : "";
    });
  }

  function visibilityObserver() {
    if (!current) return;
    if (document.hidden) {
      stopSpeech(current);
      cancelDrag(current);
      current.pilot?.pause?.(current.attempt);
    } else current.pilot?.resume?.(current.attempt);
  }

  function record(game, event) {
    if (!event || !game.attempt) return;
    Object.assign(game.attempt.evidence, SoundHunt.evidence(game.board));
    game.pilot.event(game.attempt, event, game.board.complete);
  }

  function end(game, outcome, completionKey, transition) {
    if (game.attempt) game.pilot.finish(game.attempt, outcome, { ...SoundHunt.evidence(game.board), ...transition }, completionKey);
    game.attempt = null;
  }

  function close() {
    if (!current) return;
    ActivityTeaching.cancel();
    stopSpeech(current);
    cancelDrag(current);
    end(current, "left");
    current.screen.replaceChildren();
    document.removeEventListener("click", muteObserver);
    document.removeEventListener("visibilitychange", visibilityObserver);
    current = null;
  }

  function goGames(game) {
    const exit = game.onExit;
    close();
    exit();
  }

  function activityCard(activity, bank, action) {
    const card = button("", action, "hunt-card");
    const example = SoundHunt.createBoard(activity, 1, { ...bank, requested: [activity === PICTURE ? "s" : "S"], random: () => 0 })
      || SoundHunt.createBoard(activity, 1, { ...bank, random: () => 0 });
    const entries = example ? [example.targets[0], example.choices.find(choice => choice.target === 0).word] : [];
    const icon = make("div", "", "hunt-card-art");
    icon.setAttribute("aria-hidden", "true");
    if (example) icon.append(...entries.map(picture));
    else {
      const symbol = make("img");
      symbol.src = "assets/sound-hunt/menu-headphones.png";
      symbol.alt = "";
      icon.append(symbol);
    }
    card.append(icon, make("span", titles[activity]));
    return card;
  }

  function picker(game) {
    ActivityTeaching.cancel();
    cancelDrag(game);
    end(game, "left");
    stopSpeech(game);
    game.board = null;
    game.activity = null;
    game.visit = null;
    const pickerView = make("div", "", "hunt-picker");
    const choices = make("div", "", "hunt-choices");
    choices.append(activityCard(PICTURE, game.bank, () => openActivity(game, PICTURE)), activityCard(LETTER, game.bank, () => openActivity(game, LETTER)));
    pickerView.append(make("h2", "Beach Sound Hunt"), choices, button("‹ Games", () => goGames(game), "hunt-button games-home"));
    game.screen.replaceChildren(pickerView);
  }

  async function newRun(game) {
    const previous = game.run;
    const activity = game.activity;
    const number = previous.number + 1;
    const id = await SoundHunt.runId(game.childId, activity, number);
    if (game !== current || previous !== game.run || activity !== game.activity) return;
    game.run = {
      id, number, predecessor: previous.id, selected: 1, done: false,
      cleared: new Set(), unlocked: new Set(previous.unlocked)
    };
    local.set(`${game.childId}:${activity}`, game.run);
    selectLevel(game, 1);
  }

  async function openActivity(game, activity) {
    end(game, "left");
    stopSpeech(game);
    game.activity = activity;
    if (game.fixedPlay) {
      game.run = { selected: 1, cleared: new Set(), unlocked: new Set([1]) };
      selectLevel(game, 1);
      return;
    }
    try {
      const remote = game.pilot?.progress(activity) || {};
      const key = `${game.childId}:${activity}`;
      let run = local.get(key);
      if (!run || run.number < (remote.runNumber || 1)) {
        const number = remote.runNumber || 1;
        run = {
          id: remote.runId || await SoundHunt.runId(game.childId, activity, number), number,
          predecessor: remote.previousRunId || undefined, selected: remote.selectedRound || 1,
          cleared: new Set(remote.clearedRounds || []), unlocked: new Set(remote.unlockedRounds || [1]),
          done: Boolean(remote.finished)
        };
        local.set(key, run);
      } else if (run.number === remote.runNumber) {
        for (const round of remote.clearedRounds || []) run.cleared.add(round);
        for (const round of remote.unlockedRounds || []) run.unlocked.add(round);
        if (remote.roundPreference && run.unlocked.has(remote.selectedRound)) run.selected = remote.selectedRound;
        run.done ||= Boolean(remote.finished);
      }
      if (current !== game || game.activity !== activity) return;
      game.run = run;
      if (run.done) {
        game.board = null;
        render(game);
        game.actions.append(button("↻ Play activity again", () => newRun(game)));
        return;
      }
      selectLevel(game, run.selected);
    } catch {
      if (current === game) game.screen.append(make("p", "The board could not open. Try again.", "hunt-status"));
    }
  }

  function selectLevel(game, level) {
    stopSpeech(game);
    cancelDrag(game);
    end(game, "left");
    game.run.selected = level;
    game.pilot?.preference?.(game.activity, "round", level);
    game.visit = { id: crypto.randomUUID(), number: 0, level, clean: 0, recent: [] };
    nextBoard(game, level);
  }

  function practiceTarget(game, level) {
    if (!window.SnapdlyLessonClient?.enabled()) return;
    const cacheKey = game.activity + ":" + level;
    game.targetChoices ||= new Map();
    if (!game.targetChoices.has(cacheKey)) {
      const plans = SoundHunt.feasiblePlans(game.activity, level, game.bank.words, undefined, game.bank.letters);
      const ids = Array.from(new Set(plans.map(plan => plan.groups[0].id)));
      game.targetChoices.set(cacheKey, new Map(ids.map(id => [SoundHunt.targetClass(game.activity, id), id])));
    }
    const choices = game.targetChoices.get(cacheKey);
    if (!choices.size) return;
    const target = window.SnapdlyLessonClient.select({ activity: game.activity, stage: String(level),
      format: SoundHunt.formatForLevel(level), candidates: [...choices.keys()],
      seed: game.visit.id + "-" + (game.visit.number + 1) });
    return choices.has(target) ? [choices.get(target)] : undefined;
  }

  function nextBoard(game, level, offer, prepared) {
    ActivityTeaching.cancel();
    stopSpeech(game);
    stopDrag(game);
    const mode = offer?.kind || "ordinary";
    const previous = game.board?.signature;
    const due = !offer && !prepared && window.SnapdlyLessonClient?.followup?.(game.activity, level);
    let check;
    if (due) {
      const match = game.bank.words.find(w => SoundHunt.targetClass(game.activity, game.activity === LETTER ? w.letter : w.phoneme) === due.target);
      if (match) {
        const requested = [game.activity === LETTER ? match.letter : match.phoneme];
        check = SoundHunt.createBoard(game.activity, level, { ...game.bank, requested,
          words: game.bank.words.filter(w => !due.seen.includes(w.id)), previous });
        if (check && !SoundHunt.positionCheck(check, due.target, due.positions)) check = null;
      }
    }
    const board = prepared || check || SoundHunt.createBoard(game.activity, level, { ...game.bank, previous,
      requested: offer?.requested || (!offer ? practiceTarget(game, level) : undefined), contrast: offer?.contrast, avoid: offer?.avoid })
      || SoundHunt.createBoard(game.activity, level, { ...game.bank, previous });
    game.board = board;
    game.failedClips = new Set();
    game.offer = offer || null;
    game.offered = false;
    game.hint = null;
    if (!board) {
      render(game);
      game.status.textContent = "No board is available. Try another level or return to Games.";
      game.actions.append(button("↻ Try another board", () => nextBoard(game, level, offer)));
      return;
    }
    game.attempt = game.pilot?.begin(game.activity, {
      runId: game.run.id, contentId: `level-${level}`, contentVersion: SoundHuntContent.version,
      evidence: {
        runNumber: game.run.number, predecessorRunId: game.run.predecessor, visitId: game.visit.id,
        boardInVisit: ++game.visit.number, boardType: mode, round: level, adaptiveFrom: offer?.from, adaptiveTo: offer?.to,
        ...(offer?.decisionId ? { decisionId: offer.decisionId } : {}),
        ...SoundHunt.evidence(board)
      }
    });
    game.pilot?.checkpointRun?.(game.attempt, game.run);
    render(game);
    if (offer?.kind === "readiness") {
      offer.received?.("shown");
      game.actions.append(button(`‹ Back to Level ${offer.from}`, () => {
        end(game, "left");
        nextBoard(game, offer.from);
      }));
    }
  }

  async function hear(game, entry, control, role) {
    const board = game.board;
    cancelDrag(game);
    stopSpeech(game);
    const info = { action: "listen", [role === "target" ? "targetId" : "itemId"]: entry.id, soundId: entry.rule ? `letter-${entry.id}` : `word-${entry.id}` };
    if (muted()) {
      game.status.textContent = "Sound is off. Turn on Sound to listen.";
      control.dataset.soundState = "muted";
      record(game, { ...info, outcome: "muted" });
      return;
    }
    record(game, { ...info, outcome: "requested" });
    const audio = new Audio(entry.audio);
    game.audio = audio;
    game.playingSpeaker = control;
    audio.addEventListener("ended", () => {
      if (game.audio === audio) stopSpeech(game);
    }, { once: true });
    try {
      await audio.play();
      if (current !== game || game.board !== board || game.audio !== audio) return;
      game.failedClips.delete(entry.audio);
      delete control.dataset.soundState;
      control.setAttribute("data-playing", "true");
      if (game.status.dataset.audio === "failed") {
        game.status.textContent = "";
        delete game.status.dataset.audio;
        game.actions.querySelector("[data-audio-retry]")?.remove();
      }
      record(game, { ...info, outcome: "played" });
    } catch {
      if (current !== game || game.board !== board || game.audio !== audio) return;
      stopSpeech(game);
      game.failedClips.add(entry.audio);
      control.dataset.soundState = "retry";
      game.status.textContent = "Could not play the clip. Try the speaker again.";
      game.status.dataset.audio = "failed";
      record(game, { ...info, outcome: "failed" });
      if (!board.complete && !game.actions.querySelector("[data-audio-retry]")) {
        const retry = button("↻ Get another board", () => {
          end(game, "interrupted");
          nextBoard(game, board.level, game.offer);
        });
        retry.dataset.audioRetry = "true";
        game.actions.append(retry);
      }
    }
  }

  function speaker(game, entry, role = "choice") {
    const node = button("", () => hear(game, entry, node, role), "hunt-speaker");
    node.dataset.clip = entry.audio;
    node.dataset.soundState = muted() ? "muted" : game.failedClips.has(entry.audio) ? "retry" : "";
    node.setAttribute("aria-label", `Listen to ${entry.name || entry.id}`);
    const icon = make("span", "", "sound-mark");
    icon.setAttribute("aria-hidden", "true");
    icon.append(...["speaker-box", "speaker-cone", "sound-waves", "sound-slash"].map(name => make("span", "", name)));
    node.append(icon);
    return node;
  }

  function paintBoard(game) {
    const { board } = game;
    game.targets.replaceChildren();
    game.choices.replaceChildren();
    for (const [index, entry] of board.targets.entries()) {
      const target = make("div", "", "hunt-target");
      target.dataset.target = index;
      if (game.hint?.targetId === entry.id) target.classList.add("hunt-highlight");
      const placed = make("div", "", "hunt-placed");
      for (const choice of board.choices.filter(card => card.target === index && card.done === "correct" && board.targets.length === 2)) {
        const card = make("div", "", "hunt-placed-card");
        card.append(picture(choice.word), speaker(game, choice.word));
        placed.append(card);
      }
      target.append(picture(entry), speaker(game, entry, "target"), placed);
      game.targets.append(target);
    }
    for (const card of board.choices) {
      if (board.targets.length === 2 && card.done === "correct") continue;
      const wrapper = make("div", "", "hunt-choice");
      const node = button("", () => {
        if (board.targets.length === 1) commit(game, card.word.id);
      }, "hunt-answer");
      node.append(picture(card.word));
      if (game.hint?.itemId === card.word.id) node.classList.add("hunt-highlight");
      if (card.done) {
        const result = make("span", card.done === "correct" ? "✓" : "×", `hunt-result ${card.done}`);
        result.setAttribute("aria-label", card.done === "correct" ? "Match" : "Different sound");
        node.append(result);
      }
      node.disabled = Boolean(card.done) || board.complete;
      if (board.targets.length === 2) addDrag(game, node, card.word);
      wrapper.append(node, speaker(game, card.word));
      game.choices.append(wrapper);
    }
  }

  function addDrag(game, node, word) {
    const board = game.board;
    const isCurrent = () => current === game && game.board === board && node.isConnected;
    node.addEventListener("pointerdown", event => {
      if (!isCurrent() || game.drag || !event.isPrimary || event.button !== 0) return;
      ActivityTeaching.cancel();
      node.setPointerCapture(event.pointerId);
      const ghost = picture(word);
      ghost.classList.add("hunt-ghost");
      game.drag = { id: event.pointerId, word: word.id, ghost };
      ghost.style.left = `${event.clientX}px`;
      ghost.style.top = `${event.clientY}px`;
      game.screen.append(ghost);
    });
    node.addEventListener("pointermove", event => {
      if (!isCurrent() || game.drag?.id !== event.pointerId) return;
      game.drag.ghost.style.left = `${event.clientX}px`;
      game.drag.ghost.style.top = `${event.clientY}px`;
    });
    function release(event, canceled) {
      if (!isCurrent() || game.drag?.id !== event.pointerId) return;
      stopDrag(game);
      const targets = [...game.targets.children];
      const index = canceled ? -1 : targets.findIndex(target => {
        const zone = target.getBoundingClientRect();
        return event.clientX >= zone.left && event.clientX <= zone.right && event.clientY >= zone.top && event.clientY <= zone.bottom;
      });
      commit(game, word.id, index, node);
    }
    node.addEventListener("pointerup", event => release(event, false));
    node.addEventListener("pointercancel", event => release(event, true));
    node.addEventListener("lostpointercapture", event => release(event, true));
    node.addEventListener("keydown", event => {
      if (!isCurrent() || !["1", "2"].includes(event.key)) return;
      event.preventDefault();
      commit(game, word.id, Number(event.key) - 1);
    });
  }

  function render(game) {
    const heading = make("header", "", "hunt-heading");
    const avatar = button("", () => {
      if (game.drag) return;
      const board = game.board;
      const choice = board.choices.find(card => card.target >= 0 && !card.done);
      if (!choice) return;
      ActivityTeaching.requestHelp(game.attempt, { itemId: choice.word.id, targetId: board.targets[choice.target].id },
        () => offerTeaching(game, game.attempt, board, "play-help"), () => {
          const hint = SoundHunt.hint(board);
          if (!hint) return;
          game.hint = hint;
          record(game, hint);
          paintBoard(game);
        });
    }, "hunt-avatar");
    avatar.setAttribute("aria-label", "Show a sound match");
    const image = make("img");
    image.src = game.avatar || defaultAvatar;
    image.alt = "";
    image.addEventListener("error", () => {
      if (image.getAttribute("src") !== defaultAvatar) image.src = defaultAvatar;
    });
    avatar.append(image);
    heading.append(button("‹ Sound Hunt", () => picker(game)), make("h2", titles[game.activity]),
      button("‹ Games", () => goGames(game), "hunt-button games-home"));
    if (game.board) heading.append(avatar);
    const levels = make("nav", "", "hunt-levels");
    levels.setAttribute("aria-label", "Sound Hunt levels");
    for (let level = 1; level <= 6; level++) {
      const unlocked = game.run.unlocked.has(level);
      const control = button(unlocked ? String(level) : "●", () => selectLevel(game, level));
      control.disabled = !unlocked;
      control.setAttribute("aria-label", `Level ${level}${unlocked ? "" : ", locked"}`);
      if (game.board?.level === level) control.setAttribute("aria-current", "step");
      levels.append(control);
    }
    game.targets = make("div", "", "hunt-targets");
    game.choices = make("div", "", "hunt-choices");
    game.status = make("p", "", "hunt-status");
    game.status.setAttribute("role", "status");
    game.actions = make("div", "", "hunt-actions");
    game.screen.replaceChildren(heading);
    if (!game.fixedPlay) game.screen.append(levels);
    game.screen.append(game.targets, game.choices, game.status, game.actions);
    if (game.board) paintBoard(game);
  }

  function commit(game, id, target, source) {
    const event = SoundHunt.answer(game.board, id, target);
    if (!event) return;
    record(game, event);
    if (event.outcome === "canceled") return;
    if (event.outcome === "wrong-target") {
      source?.classList.add("hunt-rejected");
      if (source) setTimeout(() => source.classList.remove("hunt-rejected"), 350);
      window.BeachSound?.play("retry");
    } else {
      if (game.hint?.itemId === id) game.hint = null;
      paintBoard(game);
    }
    if (game.board.complete) onFinish(game);
    else offerTeaching(game,game.attempt,game.board,"play-response");
  }

  function getCandidate(game) {
    const { level, recent } = game.visit;
    const [first, second] = recent.slice(-2);
    if (!first || !second) return null;
    if (level >= 2 && level <= 4 && !game.run.cleared.has(level + 1) && first.clean && second.clean && !first.hints && !second.hints &&
      new Set([...first.targets, ...second.targets]).size >= 2) return { kind: "readiness", from: level, to: level + 2 };
    const sharedError = second.errors.find(error => first.errors.some(prior => prior.target === error.target));
    if (sharedError) {
      const avoid = new Set([...first.words, ...second.words]);
      return { kind: "practice", from: level, to: 1, requested: [sharedError.target], contrast: sharedError.item, avoid };
    }
    return null;
  }

  function offerTeaching(game, record, board, boundary = "play-finish") {
    const fact = ActivityTeaching.observation(record,boundary);
    if (!fact) return;
    const match = game.bank.words.find(word => word.letter === fact.target);
    const familiar = match && game.activity === LETTER
      ? window.SnapdlyLessonClient.examples(PICTURE, SoundHunt.targetClass(PICTURE, match.phoneme)) : [];
    const lessons = SoundHunt.teachingMaterial(board, fact, game.bank, familiar, Math.random, boundary === "play-finish");
    if (!lessons) return;
    const isCurrent = () => current === game && game.board === board;
    ActivityTeaching.offer(record, fact, boundary, Object.keys(lessons), isCurrent, (id, decisionId, received) => {
      if (!isCurrent() || !lessons[id]) return;
      const { entries, practice, check } = lessons[id];
      const row = ActivityTeaching.row();
      const titles = { "model-example": "Listen and match", "compare-sounds": "Listen to both sounds",
        "picture-letter-bridge": "From a picture to a letter", "x-association": "Find the letter X" };
      const text = { "model-example": "These go together. Listen, then try a new match.",
        "compare-sounds": "Listen to the first sound in each word. Which ones start alike?",
        "picture-letter-bridge": "This picture starts with the sound of this letter.",
        "x-association": "This word begins with the written letter X." };
      let clip;
      const play = index => {
        clip?.pause();
        if (muted() || !entries[index] || document.hidden) return;
        clip = new Audio(entries[index].audio);
        clip.addEventListener("ended", () => play(index + 1), { once: true });
        clip.play().then(() => { if (isCurrent() && visual.isConnected) received("played"); }).catch(() => {});
      };
      for (const entry of entries) row.append(ActivityTeaching.figure(picture(entry), entry.name || entry.id));
      if (id === "picture-letter-bridge") row.firstElementChild.classList.add("teaching-fade-picture");
      const hear = button("Listen again", () => play(0), "teaching-speaker");
      const visual = make("div");
      visual.append(row, hear);
      ActivityTeaching.show(titles[id], text[id], visual, {
        received(kind) {
          received(kind);
          if (record.outcome !== "open" || kind !== "shown") return;
          for (const choice of board.choices) {
            if (choice.target < 0 || choice.done || board.hints.has(choice.word.id) ||
                !entries.some(entry => entry.id === choice.word.id)) continue;
            board.hints.add(choice.word.id);
            Object.assign(record.evidence, SoundHunt.evidence(board));
            game.pilot.event(record, { action: "hint", itemId: choice.word.id,
              targetId: board.targets[choice.target].id, outcome: "shown" });
          }
        }, cleanup: () => clip?.pause(),
        onContinue: boundary !== "play-finish" ? undefined : () => {
          if (current !== game || game.board !== board) return;
          game.visit.teachingCheck = check;
          nextBoard(game, 1, { kind: "practice", from: board.level, to: 1 }, practice);
        }
      });
      play(0);
    }, () => {
      if (boundary === "play-finish") game.offered = true;
    });
  }

  function onFinish(game) {
    const { visit, run, board, offer } = game;
    const record = game.attempt;
    const evidence = SoundHunt.evidence(board);
    const required = Array.from({ length: 6 }, (_, index) => index + 1).find(level => !run.cleared.has(level));
    let next = visit.level;
    let complete = false;
    let resetVisit = false;
    const cleanBefore = visit.clean;
    const checkPassed = offer?.kind === "readiness" && evidence.clean && !evidence.hints &&
      evidence.independent === evidence.opportunities;
    if (!game.fixedPlay && !offer) {
      if (evidence.clean) visit.clean++;
      if (visit.clean === 3) {
        if (board.level < 6) run.unlocked.add(board.level + 1);
        if (board.level === required) {
          run.cleared.add(required);
          next = Math.min(6, required + 1);
          if (required === 6 && !run.done) {
            complete = true;
            run.done = true;
          }
          resetVisit = true;
        }
      }
      const matchingKey = target => game.activity === PICTURE ? target.phoneme : target.id;
      const errors = board.events.filter(event => event.outcome.startsWith("wrong")).map(event => ({
        target: matchingKey(board.targets.find(target => target.id === event.targetId)), item: event.itemId
      }));
      const lessonErrors = ActivityTeaching.facts(record).filter(f => f.outcome === "error");
      visit.recent.push({ ...evidence, targets: board.targets.map(matchingKey), errors, lessonErrors,
        words: [...board.targets.filter(target => !target.rule).map(word => word.id), ...board.choices.map(choice => choice.word.id)] });
      if (visit.recent.length > 3) visit.recent.shift();
    } else if (checkPassed) {
      for (let level = offer.from; level <= offer.to; level++) run.unlocked.add(level);
      for (let level = offer.from; level < offer.to; level++) run.cleared.add(level);
      next = offer.to;
      resetVisit = true;
    }
    game.pilot?.checkpointRun?.(game.attempt, run);
    end(game, "completed", complete ? run.id : undefined, {
      cleanBefore, cleanAfter: visit.clean, roundCleared: !offer && resetVisit,
      ...(offer?.kind === "readiness" ? { adaptivePassed: checkPassed } : {})
    });
    render(game);
    game.status.textContent = complete ? "Sound Hunt complete!" : "You found the matches!";
    if (run.done) game.actions.append(button("↻ Play activity again", () => newRun(game)));
    if (!complete) game.actions.append(button(next !== visit.level ? `→ Level ${next}` : "↻ Another board", () => {
      if (game.offered) visit.recent = [];
      const check = visit.teachingCheck;
      delete visit.teachingCheck;
      if (resetVisit) selectLevel(game, next);
      else nextBoard(game, next, null, check);
    }));
    const candidate = !offer && !resetVisit && board.level === required && getCandidate(game);
    if (!offer && !resetVisit && board.level === required && window.SnapdlyLessonClient?.enabled()) {
      const offerAtRest = () => {
        if (current !== game || game.board !== board || document.hidden || game.audio || game.drag) return;
        if (candidate?.kind === "readiness") {
        const success = ActivityTeaching.facts(record).find(f => f.outcome === "success");
        ActivityTeaching.offer(record, success, "board-end", ["readiness-check"],
          () => current === game && game.board === board, (_, decisionId, received) => nextBoard(game, candidate.to, { ...candidate, decisionId, received }),
          () => { game.offered = true; visit.recent = []; }, "Try Level " + candidate.to);
        } else offerTeaching(game, record, board);
      };
      if (game.audio) game.audio.addEventListener("ended", offerAtRest, {once:true});
      else offerAtRest();
    }
  }

  function open(screen, { onExit, avatar, pilot, childId, fixedPlay = false, allowSoundFixtures = false } = {}) {
    close();
    const bank = SoundHuntContent.available(fixedPlay ? allowSoundFixtures : !pilot || pilot.allowSoundFixtures === true);
    current = { screen, onExit, avatar, pilot, childId: childId || "guest", bank, fixedPlay };
    document.addEventListener("click", muteObserver);
    document.addEventListener("visibilitychange", visibilityObserver);
    picker(current);
  }

  function setAvatar(src) {
    if (!current) return;
    current.avatar = src;
    const image = current.screen.querySelector(".hunt-avatar img");
    if (image && image.getAttribute("src") !== (src || defaultAvatar)) image.src = src || defaultAvatar;
  }

  window.SoundHuntUI = { open, close, setAvatar };
})();
