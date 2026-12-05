(function () {
  "use strict";

  var session = null;
  var pathSession = null;
  var activeGame = null;
  var drag = null;
  var selectedId = null;
  var menuPick = "tidy";
  var cheerTimer = null;
  var hopTimer = null;
  var celebrateTimer = null;
  var profile = JSON.parse(document.getElementById("player-settings").textContent);
  var DEFAULT_KID = "assets/kid.png";
  var DEFAULT_CELEBRATION = [
    "assets/kid.png",
    "assets/kid-cele-1.png",
    "assets/kid-cele-2.png",
    "assets/kid-cele-3.png",
    "assets/kid-cele-2.png",
    "assets/kid-cele-3.png"
  ];
  var personalizedKid = profile?.avatar || null;
  var currentAvatarPath = profile?.avatarPath || personalizedKid;
  var pendingAvatarPath = null;
  var avatarRevision = 0;
  var KID_IDLE = personalizedKid || DEFAULT_KID;
  var KID_CELEBRATE = personalizedKid ? [personalizedKid] : DEFAULT_CELEBRATION;
  var KID_THINK = personalizedKid || "assets/kid-think.png";
  var KID_LOOK = personalizedKid || "assets/kid-look.png";
  var kidState = "still";
  var kidIdleTimer = null;
  var kidPoseTimer = null;
  var kidLookFlipTimer = null;
  var kidLastIdle = null;
  var kidThoughtThisStretch = false;
  var kidHint = null;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var menuScreen = document.getElementById("menu-screen");
  var difficultyPicker = document.getElementById("difficulty-picker");
  var puzzlePicker = document.getElementById("puzzle-picker");
  var picturePicker = document.getElementById("picture-picker");
  var pictureChoices = document.getElementById("picture-choices");
  var picturePickerGame = null;
  var playScreen = document.getElementById("play-screen");
  var pathScreen = document.getElementById("path-screen");
  var sandEl = document.getElementById("sand");
  var poolsEl = document.getElementById("pools");
  var roundProgress = document.getElementById("round-progress");
  var pathProgress = document.getElementById("path-progress");
  var pathBoard = document.getElementById("path-board");
  var puzzleScreen = document.getElementById("puzzle-screen");
  var puzzleOptions = document.getElementById("puzzle-options");
  var choosePuzzle = document.getElementById("choose-puzzle");
  var puzzleField = document.getElementById("puzzle-field");
  var puzzlePreview = document.getElementById("puzzle-preview");
  var puzzlePreviewImg = document.getElementById("puzzle-preview-img");
  var puzzleTidy = document.getElementById("puzzle-tidy");
  var puzzlePeek = document.getElementById("puzzle-peek");
  var puzzlePeekImg = document.getElementById("puzzle-peek-img");
  var puzzlePeekClose = document.getElementById("puzzle-peek-close");
  var puzzlePeekDim = document.getElementById("puzzle-peek-dim");
  var paintScreen = document.getElementById("paint-screen");
  var paintBlobs = document.getElementById("paint-blobs");
  var paintLabels = document.getElementById("paint-labels");
  var paintPots = document.getElementById("paint-pots");
  var paintSession = null;
  var paintAttempt = null;
  var paintLabelsByPot = null;
  var paintCue = null;
  var paintRetry = document.getElementById("paint-retry");
  var pilot = profile && profile.pilot;
  var fixedPlay = profile?.pilot === false;
  var tidyRules = pilot ? TidyPilot : TidePool;
  var pathRules = pilot ? CrabPilot : CrabPath;
  var pathAttempt = null, pathRun = null;
  var tidyRetry = document.getElementById("tidy-retry");
  var pathRetry = document.getElementById("path-retry");
  var pathTriggerEvents = [], pathCueEvent = null;
  var boardTransition = null;
  var tidyAttempt = null, tidyRun = null;
  var pilotStatus = document.getElementById("pilot-status");
  var pilotReady = BeachPilot.init(profile).catch(function () {
    BeachPilot.status("This tablet could not open its local play storage.");
  });
  var checkingGame = false;
  var crayonScreen = document.getElementById("crayon-screen");
  var crayonBlobs = document.getElementById("crayon-blobs");
  var crayonLines = document.getElementById("crayon-lines");
  var crayonCanvas = document.getElementById("crayon-canvas");
  var crayonPots = document.getElementById("crayon-pots");
  var crayonEraser = document.getElementById("crayon-eraser");
  var crayonUndo = document.getElementById("crayon-undo");
  var crayonDone = document.getElementById("crayon-done");
  var crayonPage = document.getElementById("crayon-page");
  var crayonSession = null;
  var crayonCtx = null;
  var crayonErasing = false;
  var crayonStrokes = [];
  var crayonPointer = null;
  var crayonVisit = null;
  var crayonReceipt = null;
  var crayonFrozen = null;
  var crayonShell = document.getElementById("crayon-shell");
  var crayonShellDetail = document.getElementById("crayon-shell-detail");
  var crayonRetrySave = document.getElementById("crayon-retry-save");
  var sandLettersScreen = document.getElementById("sand-letters-screen");
  var picnicScreen = document.getElementById("picnic-screen");
  var soundHuntScreen = document.getElementById("sound-hunt-screen");
  var puzzleSession = null;
  var puzzleArtwork = PuzzleArt.create(Puzzle.pictures, refreshPuzzleArtwork);
  var puzzleAttempt = null;
  var puzzleCue = null;
  var puzzleHintEventId = null;
  var puzzleContinue = document.getElementById("puzzle-continue");
  var puzzleRetry = document.getElementById("puzzle-retry");
  var puzzlePos = {};
  var puzzleCell = 72;
  var puzzleTab = 16;
  var puzzleDealCell;
  var puzzleSize;
  var cheerEl = document.getElementById("cheer");
  var cheerWords = document.getElementById("cheer-words");
  var playAgainBtn = document.getElementById("play-again");
  var playAgainLabel = document.getElementById("play-again-label");
  var moreGamesBtn = document.getElementById("more-games");
  var exhibits = document.getElementById("exhibits");
  var difficultyTitle = document.getElementById("difficulty-title");
  var difficultyButtons = difficultyPicker.querySelectorAll("[data-difficulty]");
  var difficultyClose = difficultyPicker.querySelector(".picker-close");
  var difficultySaveStatus = document.getElementById("difficulty-save-status");
  var difficultyLevels = ["easy", "medium", "hard"];
  var difficultyKeyPrefix = "snapdly.default-player.difficulty.";
  var difficultyChoices = profile ? profile.difficulty : {};
  var difficultySaving = false;
  var difficultyGame = null;
  var activeDifficulty = null;
  var leveledGames = {
    tidy: { screen: playScreen, start: startTidy },
    path: { screen: pathScreen, start: startPath },
    puzzle: { screen: puzzleScreen, start: startPuzzle }
  };
  var pictureGames = {
    paint: { screen: paintScreen, start: startPaint },
    crayon: { screen: crayonScreen, start: startCrayon }
  };

  function show(el) {
    el.hidden = false;
    el.classList.remove("hidden");
  }

  function hide(el) {
    el.hidden = true;
    el.classList.add("hidden");
  }

  function hideCheer() {
    clearKidHint();
    window.clearTimeout(cheerTimer);
    if (boardTransition) window.clearTimeout(boardTransition.timer);
    boardTransition = null;
    cheerTimer = null;
    hide(cheerEl);
    cheerEl.classList.remove("is-puzzle");
    cheerEl.classList.remove("is-paint");
    if (puzzleScreen) puzzleScreen.classList.remove("is-won");
    if (paintScreen) paintScreen.classList.remove("is-won");
    if (crayonScreen) crayonScreen.classList.remove("is-won");
    hide(playAgainBtn);
    playAgainLabel.textContent = "Play again";
    hide(moreGamesBtn);
    hide(puzzleContinue);
    stopCelebrate();
    maybeStartKidIdle();
  }

  function closePuzzlePeek() {
    if (puzzlePeek?.open) puzzlePeek.close();
  }

  function openPuzzlePeek() {
    if (!puzzleSession || puzzleSession.complete || !puzzlePeek || !puzzlePeekImg) return;
    cancelPuzzleDrag();
    puzzlePeekImg.src = puzzleArtwork.source(puzzleSession.pictureIndex);
    if (puzzleAttempt) puzzleAttempt.evidence.previews++;
    BeachPilot.event(puzzleAttempt, { action: "preview" });
    puzzlePeek.showModal();
    stopKidIdle();
  }

  function peekOpen() {
    return Boolean(puzzlePeek?.open);
  }

  function paintKids() {
    document.querySelectorAll("[data-kid]").forEach(function (el) {
      var img = document.createElement("img");
      img.className = "kid-art";
      img.alt = "";
      img.draggable = false;
      img.addEventListener("error", function () {
        if (personalizedKid && img.getAttribute("src") === personalizedKid) {
          currentAvatarPath = null;
          setPlayerAvatar(null);
          return;
        }
        if (img.getAttribute("src") === KID_IDLE) return;
        resetKidArt(img);
        kidState = "still";
      });
      img.src = KID_IDLE;
      var button = el.querySelector(".kid-button");
      if (button) {
        button.prepend(img);
        button.addEventListener("click", function () { onKidTap(el, button); });
      } else {
        el.replaceChildren(img);
      }
    });
    if (personalizedKid) return;
    [KID_THINK, KID_LOOK].forEach(function (src) {
      var pre = new Image();
      pre.src = src;
    });
  }

  function setKidSrc(src) {
    document.querySelectorAll(".kid-art").forEach(function (img) {
      if (img.getAttribute("src") !== src) img.src = src;
    });
  }

  function setPlayerAvatar(source) {
    var previous = personalizedKid;
    personalizedKid = source;
    KID_IDLE = source || DEFAULT_KID;
    KID_THINK = source || "assets/kid-think.png";
    KID_LOOK = source || "assets/kid-look.png";
    KID_CELEBRATE = source ? [source] : DEFAULT_CELEBRATION;
    setKidSrc(KID_IDLE);
    window.PicnicUI?.setAvatar?.(KID_IDLE);
    window.SoundHuntUI?.setAvatar?.(KID_IDLE);
    void puzzleArtwork.setAvatar(source);
    if (previous?.startsWith("blob:") && previous !== source) URL.revokeObjectURL(previous);
  }

  document.addEventListener("pilot-player-state", async function (event) {
    var path = event.detail.avatar || null;
    if (!path) {
      avatarRevision++;
      currentAvatarPath = pendingAvatarPath = null;
      if (personalizedKid) setPlayerAvatar(null);
      return;
    }
    if (path === currentAvatarPath) {
      if (pendingAvatarPath && pendingAvatarPath !== path) {
        avatarRevision++;
        pendingAvatarPath = null;
      }
      return;
    }
    if (path === pendingAvatarPath) return;
    if (!window.SnapdlyNative) {
      currentAvatarPath = path;
      setPlayerAvatar(path);
      return;
    }
    var revision = ++avatarRevision;
    pendingAvatarPath = path;
    try {
      var response = await fetch(path, { cache: "no-store" });
      if (!response.ok) return;
      var image = await response.blob();
      if (revision !== avatarRevision) return;
      currentAvatarPath = path;
      setPlayerAvatar(URL.createObjectURL(image));
    } catch {
      // Keep the current authorized image while a new version loads.
    } finally {
      if (revision === avatarRevision) pendingAvatarPath = null;
    }
  });

  function stopCelebrate() {
    if (celebrateTimer) {
      window.clearInterval(celebrateTimer);
      celebrateTimer = null;
    }
    document.querySelectorAll(".cheer-kid, .path-kid, .sand-kid").forEach(function (el) {
      el.classList.remove("is-cheering");
    });
    setKidSrc(KID_IDLE);
  }

  function celebrateKid() {
    BeachSound.play("celebrate");
    clearKidHint();
    stopKidIdle();
    stopCelebrate();
    var cheerKid = document.querySelector(".cheer-kid");
    if (reduceMotion) {
      setKidSrc(KID_CELEBRATE[KID_CELEBRATE.length - 1]);
      return;
    }
    if (cheerKid) {
      cheerKid.classList.remove("is-cheering");
      void cheerKid.offsetWidth;
      cheerKid.classList.add("is-cheering");
    }
    var i = 0;
    setKidSrc(KID_CELEBRATE[0]);
    celebrateTimer = window.setInterval(function () {
      i += 1;
      if (i >= KID_CELEBRATE.length) {
        window.clearInterval(celebrateTimer);
        celebrateTimer = null;
        setKidSrc(KID_CELEBRATE[KID_CELEBRATE.length - 1]);
        return;
      }
      setKidSrc(KID_CELEBRATE[i]);
    }, 140);
  }

  function visibleKidHost() {
    if (playScreen && !playScreen.hidden) return playScreen.querySelector(".sand-kid");
    if (pathScreen && !pathScreen.hidden) return pathScreen.querySelector(".path-kid");
    if (puzzleScreen && !puzzleScreen.hidden) return puzzleScreen.querySelector(".puzzle-kid");
    if (paintScreen && !paintScreen.hidden) return paintScreen.querySelector(".paint-kid");
    if (crayonScreen && !crayonScreen.hidden) return crayonScreen.querySelector(".crayon-kid");
    return null;
  }

  function visibleKidArt() {
    var host = visibleKidHost();
    return host ? host.querySelector(".kid-art") : null;
  }

  function clearKidHint() {
    if (!kidHint) return;
    window.clearTimeout(kidHint.timer);
    if (kidHint.foreground) window.clearTimeout(kidHint.foreground.timer);
    kidHint.bubble.textContent = "";
    kidHint.targets.forEach(function (el) {
      el.classList.remove("kid-hint-target");
    });
    kidHint = null;
    paintCue = null;
  }

  // Tablet suspensions pause both the celebration delay and a regular Crab hint.
  function foregroundTimer(duration, onEnd) {
    var state = { remaining: duration, timer: null, started: null, onEnd: onEnd };
    resumeTimer(state);
    return state;
  }

  function resumeTimer(state) {
    if (!state || state.started !== null || document.hidden) return;
    state.started = performance.now();
    state.timer = window.setTimeout(state.onEnd, state.remaining);
  }

  function pauseTimer(state) {
    if (!state || state.started === null) return;
    window.clearTimeout(state.timer);
    state.remaining = Math.max(0, state.remaining - (performance.now() - state.started));
    state.started = null;
  }

  function currentKidHint(preview = false) {
    if (activeGame === "tidy" && !session.complete) {
      var id = selectedId || session.sandIds[0];
      var poolId;
      if (pilot) {
        var cue = tidyRules.hint(session, selectedId);
        if (!cue) return null;
        if (!preview) session = cue.session;
        id = cue.itemId;
        poolId = cue.poolId;
        if (!preview && tidyAttempt) Object.assign(tidyAttempt.evidence, tidyRules.evidence(session));
      } else {
        var item = tidyRules.itemById(session, id);
        poolId = session.pools.find(function (pool) {
          return tidyRules.accepts(item, pool.id, session);
        })?.id;
      }
      if (!poolId) return null;
      return {
        text: selectedId ? "Try this pool!" : "Match this one to its pool!",
        targets: [
          sandEl.querySelector('[data-id="' + id + '"]'),
          poolsEl.querySelector('[data-pool="' + poolId + '"]')
        ],
        tidy: { itemId: String(id), targetId: String(poolId) }
      };
    }
    if (activeGame === "path") {
      if (pilot && !preview) {
        var requested = pathRules.requestHint(pathSession);
        var guidedChanged = requested.session.guided !== pathSession.guided;
        pathSession = requested.session;
        var hintId = recordPathEvent("hint", {
          targetId: String(requested.target ?? ""), outcome: requested.shown ? "shown" : "repeat",
          origin: requested.origin, target: requested.target, guidanceCount: requested.guidanceCount, shown: requested.shown
        });
        if (requested.shown) {
          pathCueEvent = hintId;
          pathTriggerEvents.push(hintId);
        }
        if (!requested.shown && !pathSession.guided) return null;
        if (guidedChanged) {
          recordGuidedStep(true);
          renderPath();
        }
      }
      var move = pathRules.hintMove(pathSession);
      if (move) return {
        text: "Hop here!",
        targets: [pathBoard.querySelector('[data-x="' + move.x + '"][data-y="' + move.y + '"]')]
      };
    }
    if (activeGame === "paint" && paintSession && !paintSession.complete) {
      var pot = paintSession.selectedColor || Paint.palette(paintSession.pictureIndex).findIndex(function (_, i) {
        return Paint.hasUnfilledColor(paintSession, i + 1);
      }) + 1;
      var region = paintSession.cells.find(function (cell) {
        return cell.color === pot && !paintSession.filled[cell.id];
      });
      if (region) return {
        text: "Match these marks!",
        paint: { potId: pot, regionId: region.id },
        targets: paintTargets(pot, region.id)
      };
    }
    if (activeGame === "crayon" && crayonSession && !crayonSession.complete) {
      var potButton = crayonPots.querySelector('[aria-pressed="true"]') || crayonPots.firstElementChild;
      return { text: "Draw here!", targets: [potButton, crayonCanvas].filter(Boolean) };
    }
    if (activeGame === "puzzle" && puzzleSession && !puzzleSession.complete) {
      var size = puzzleSession.rows * puzzleSession.cols;
      for (var a = 0; a < size; a++) {
        var b = Puzzle.neighbors(puzzleSession, a).filter(function (id) {
          return id > a && Puzzle.canSnap(puzzleSession, a, id);
        }).sort(function (x, y) { return x - y; })[0];
        if (b !== undefined) return { text: "Try these two pieces!", puzzle: [a, b], targets: puzzleTargets([a, b]) };
      }
    }
    return null;
  }

  function onKidTap(host, button, standardOnly = false) {
    if (host !== visibleKidHost() || !cheerEl.hidden || peekOpen() || drag || crayonPointer !== null) return;
    var bubble = host.querySelector(".kid-hint");
    if (!standardOnly && bubble && pilot && window.SnapdlyLessonClient?.enabled() && activeGame !== "crayon") {
      const preview = currentKidHint(true);
      if (!preview) return;
      const standard = () => onKidTap(host, button, true);
      if (preview.paint) return ActivityTeaching.requestHelp(paintAttempt, { regionId: preview.paint.regionId },
        () => offerPaintTeaching(paintAttempt, "play-help"), standard);
      if (preview.tidy) return ActivityTeaching.requestHelp(tidyAttempt, preview.tidy,
        () => offerTidyTeaching(tidyAttempt, null, "play-help"), standard);
      if (preview.puzzle) return ActivityTeaching.requestHelp(puzzleAttempt,
        { itemId: String(preview.puzzle[0]), targetId: String(preview.puzzle[1]) },
        () => offerPuzzleTeaching(puzzleAttempt, "play-help"), standard);
      if (activeGame === "path") return ActivityTeaching.requestHelp(pathAttempt, {},
        () => offerPathTeaching(pathAttempt, pathSession, "play-help"), standard);
    }
    var hint = bubble && currentKidHint();
    if (bubble && !hint) return;
    stopKidIdle();
    kidThoughtThisStretch = false;
    if (!bubble) {
      void button.offsetWidth;
      playKidPose("sparkle");
      return;
    }
    clearKidHint();
    void bubble.offsetWidth;
    bubble.textContent = hint.text;
    hint.targets.forEach(function (el) { el.classList.add("kid-hint-target"); });
    kidHint = { bubble: bubble, targets: hint.targets };
    if (pilot && activeGame === "path") {
      kidHint.foreground = foregroundTimer(5500, function () {
        clearKidHint();
        pathSession = pathRules.clearHint(pathSession);
      });
    } else if (!hint.puzzle) kidHint.timer = window.setTimeout(clearKidHint, 5500);
    if (hint.paint) {
      paintCue = hint.paint;
      BeachPilot.event(paintAttempt, { action: "hint", ...paintCue, shown: true });
    }
    if (hint.puzzle) {
      puzzleCue = hint.puzzle;
      if (puzzleAttempt) puzzleAttempt.evidence.hints++;
      puzzleHintEventId = BeachPilot.event(puzzleAttempt, {
        action: "hint", itemId: String(puzzleCue[0]), targetId: String(puzzleCue[1])
      });
    }
    if (hint.tidy) {
      BeachPilot.event(tidyAttempt, { action: "hint", shown: true, outcome: "requested", ...hint.tidy });
    }
    playKidPose("hint");
    BeachSound.play("hint");
  }

  function clearKidTimers() {
    if (kidIdleTimer) {
      window.clearTimeout(kidIdleTimer);
      kidIdleTimer = null;
    }
    if (kidPoseTimer) {
      window.clearTimeout(kidPoseTimer);
      kidPoseTimer = null;
    }
    if (kidLookFlipTimer) {
      window.clearTimeout(kidLookFlipTimer);
      kidLookFlipTimer = null;
    }
  }

  function resetKidArt(img) {
    if (!img) return;
    img.src = KID_IDLE;
    img.classList.remove("is-looking-right", "is-nodding", "is-hmm", "is-fidgeting", "is-hinting", "is-sparkling");
  }

  function stopKidIdle() {
    clearKidTimers();
    kidState = "still";
    resetKidArt(visibleKidArt());
  }

  function scheduleKidIdle() {
    if (reduceMotion) return;
    if (kidIdleTimer) window.clearTimeout(kidIdleTimer);
    kidIdleTimer = window.setTimeout(function () {
      kidIdleTimer = null;
      playKidPose(BeachKid.nextIdle(kidLastIdle, kidThoughtThisStretch, Math.random));
    }, BeachKid.idleDelay(Math.random));
  }

  function startKidIdle() {
    stopKidIdle();
    kidThoughtThisStretch = false;
    kidLastIdle = null;
    scheduleKidIdle();
  }

  function maybeStartKidIdle() {
    if (cheerEl && !cheerEl.hidden) return;
    if (peekOpen()) return;
    if (!visibleKidHost()) return;
    startKidIdle();
  }

  function noteKidPlay() {
    kidThoughtThisStretch = false;
    if (kidIdleTimer) {
      window.clearTimeout(kidIdleTimer);
      kidIdleTimer = null;
    }
  }

  function playKidPose(kind, side) {
    if (reduceMotion && kind !== "sparkle") return;
    if (!BeachKid.canStart(kidState)) return;
    var img = visibleKidArt();
    if (!img) return;
    if (kidIdleTimer) {
      window.clearTimeout(kidIdleTimer);
      kidIdleTimer = null;
    }
    kidState = "posing";
    resetKidArt(img);
    if (kind === "think") {
      img.src = KID_THINK;
      kidThoughtThisStretch = true;
      kidLastIdle = "think";
    } else if (kind === "glance" || kind === "look") {
      img.src = KID_LOOK;
      if (kind === "glance" && side === "right") img.classList.add("is-looking-right");
      if (kind === "look") {
        kidLastIdle = "look";
        kidLookFlipTimer = window.setTimeout(function () {
          kidLookFlipTimer = null;
          img.classList.add("is-looking-right");
        }, Math.floor(BeachKid.POSE_MS.look / 2));
      }
    } else if (kind === "nod") {
      img.classList.add("is-nodding");
    } else if (kind === "hmm") {
      img.classList.add("is-hmm");
    } else if (kind === "fidget") {
      img.classList.add("is-fidgeting");
      kidLastIdle = "fidget";
    } else if (kind === "hint") {
      img.classList.add("is-hinting");
    } else if (kind === "sparkle") {
      img.classList.add("is-sparkling");
    }
    var ms = BeachKid.POSE_MS[kind] || 600;
    kidPoseTimer = window.setTimeout(function () {
      kidPoseTimer = null;
      resetKidArt(img);
      kidState = "still";
      scheduleKidIdle();
    }, ms);
  }

  function reactKid(kind, info, targetEl) {
    if (reduceMotion) return;
    noteKidPlay();
    if (!BeachKid.shouldReact(kind, info || {})) {
      // A winning move is about to cheer; do not arm an idle under the overlay.
      if (kidState === "still" && !(info && info.won)) scheduleKidIdle();
      return;
    }
    if (!BeachKid.canStart(kidState)) return;
    var side;
    if (kind === "glance" && targetEl) {
      var host = visibleKidHost();
      if (host) {
        var kr = host.getBoundingClientRect();
        var tr = targetEl.getBoundingClientRect();
        side = BeachKid.glanceSide(kr.left + kr.width / 2, tr.left + tr.width / 2);
      }
    }
    playKidPose(kind, side);
  }

  function pieceSrc(kind, variant, color) {
    return "assets/" + kind + "-" + variant + "-" + color + ".png";
  }

  function art(kind, variant, color) {
    return (
      '<img class="piece-art" src="' +
      pieceSrc(kind, variant, color) +
      '" alt="" draggable="false" />'
    );
  }

  function crabGlyph() {
    return '<img class="glyph" src="assets/crab.png" alt="" draggable="false" />';
  }

  function bucketGlyph() {
    return '<img class="glyph" src="assets/bucket.png" alt="" draggable="false" />';
  }

  function poolPicture(picture) {
    if (picture === "orange-shell") return art("shell", "scallop", "orange");
    if (picture === "shell") return art("shell", "scallop", "peach");
    if (picture === "rock") return art("rock", "pebble", "gray") + art("rock", "driftwood", "brown");
    return art("sandcastle", "turret", "sand");
  }

  function pieceButton(item, inPool) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "piece" + (inPool ? " in-pool" : "");
    btn.dataset.id = item.id;
    btn.setAttribute("aria-label", item.label || [item.size, item.color, item.kind].join(" "));
    if (item.art) {
      var image = document.createElement("img");
      image.className = "tidy-pilot-piece size-" + item.size;
      image.src = item.art;
      image.alt = "";
      image.draggable = false;
      btn.append(image);
    } else btn.innerHTML = art(item.kind, item.variant, item.color);
    return btn;
  }

  function pulse(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(function () {
      el.classList.remove(cls);
    }, reduceMotion ? 0 : 450);
  }

  function goMenu() {
    ActivityTeaching.cancel();
    closePaint("left");
    if (crayonVisit) void BeachPilot.finish(crayonVisit, "left");
    crayonVisit = null;
    if (crayonReceipt) BeachPilot.active.delete(crayonReceipt.id);
    crayonReceipt = null;
    crayonFrozen = null;
    crayonSession = null;
    crayonEndDraw();
    crayonStrokes = [];
    if (crayonCtx) crayonCtx.clearRect(0, 0, crayonCanvas.width, crayonCanvas.height);
    if (crayonShellDetail.open) crayonShellDetail.close();
    closePuzzleAttempt("left");
    if (tidyAttempt?.outcome === "open") void BeachPilot.finish(tidyAttempt, "left");
    if (pathAttempt?.outcome === "open") void BeachPilot.finish(pathAttempt, "left");
    tidyAttempt = pathAttempt = null;
    if (activeGame === "sand-letters") SandLettersUI.close();
    hide(sandLettersScreen);
    if (activeGame === "picnic") PicnicUI.close();
    if (activeGame === "sound-hunt") SoundHuntUI.close();
    hide(picnicScreen);
    hide(soundHuntScreen);
    BeachSound.stopEffects();
    stopKidIdle();
    window.clearTimeout(hopTimer);
    if (difficultyPicker.open) difficultyPicker.close();
    if (puzzlePicker.open) puzzlePicker.close();
    if (picturePicker.open) picturePicker.close();
    activeGame = null;
    activeDifficulty = null;
    drag = null;
    crayonEndDraw();
    hide(playScreen);
    hide(pathScreen);
    hide(puzzleScreen);
    hide(paintScreen);
    hide(crayonScreen);
    closePuzzlePeek();
    hideCheer();
    show(menuScreen);
    setMenuPick(menuPick || "tidy");
  }

  function showActivity(game, screen) {
    ActivityTeaching.cancel();
    BeachSound.stopEffects();
    activeGame = game;
    drag = null;
    hide(menuScreen);
    [playScreen, pathScreen, puzzleScreen, paintScreen, crayonScreen, picnicScreen, soundHuntScreen, sandLettersScreen].forEach(function (activity) {
      if (activity === screen) show(activity);
      else hide(activity);
    });
    hideCheer();
  }

  function setMenuPick(game) {
    menuPick = game;
    [].forEach.call(exhibits.querySelectorAll(".exhibit"), function (btn) {
      var on = btn.dataset.game === game;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function savedDifficulty(game) {
    if (fixedPlay) return "easy";
    if (difficultyChoices[game]) return difficultyChoices[game];
    if (profile) return null;
    try {
      var level = window.localStorage.getItem(difficultyKeyPrefix + game) ??
        window.localStorage.getItem("beach-day.default-player.difficulty." + game);
      if (difficultyLevels.indexOf(level) !== -1) return level;
    } catch (err) {
      // Play and remember choices for this page when storage is unavailable.
    }
    return null;
  }

  async function saveDifficulty(game, level) {
    if (fixedPlay) return false;
    if (profile) {
      var response = await fetch("/api/player/difficulty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ childId: profile.childId, game: game, level: level })
      });
      if (response.status === 401 || response.status === 409) {
        window.location.assign("/");
        return false;
      }
      if (!response.ok) throw new Error("Couldn't save the difficulty.");
      difficultyChoices[game] = level;
      return true;
    }
    difficultyChoices[game] = level;
    try {
      window.localStorage.setItem(difficultyKeyPrefix + game, level);
    } catch (err) {
      // The in-memory choice is still used when the child returns to the game.
    }
    return true;
  }

  function showDifficultyPicker(game, current) {
    if (fixedPlay || difficultyPicker.open) return;
    difficultyGame = game;
    difficultySaveStatus.hidden = true;
    difficultyTitle.textContent = exhibits.querySelector('[data-game="' + game + '"] .exhibit-name').textContent;
    var selectedButton = null;
    difficultyButtons.forEach(function (button) {
      var selected = button.dataset.difficulty === current;
      button.setAttribute("aria-pressed", String(selected));
      if (selected) selectedButton = button;
    });
    difficultyPicker.showModal();
    (selectedButton || difficultyButtons[0]).focus();
  }

  function startLeveledGame(game, level, restartRound) {
    var activity = leveledGames[game];
    var count = difficultyLevels.indexOf(level) + 1;
    var control = activity.screen.querySelector("[data-change-difficulty]");
    control.innerHTML = '<img class="difficulty-star" src="assets/icon-star.svg" alt="" />'.repeat(count);
    control.setAttribute("aria-label", "Change difficulty, " + count + (count === 1 ? " star" : " stars"));
    activeDifficulty = level;
    activity.start(level, restartRound);
  }

  Paint.PICTURES.forEach(function (id, index) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "btn picture-choice";
    button.dataset.pictureIndex = String(index);
    var name = document.createElement("span");
    name.textContent = id.charAt(0).toUpperCase() + id.slice(1);
    button.append(picturePreview(id, index), name);
    pictureChoices.appendChild(button);
  });

  function showPicturePicker(game) {
    if (picturePicker.open) return;
    picturePickerGame = game;
    if (activeGame === "paint") BeachPilot.pause(paintAttempt);
    var current = game === "paint" ? paintSession : crayonSession;
    pictureChoices.querySelectorAll("[data-picture-index]").forEach(function (button) {
      var selected = activeGame === game && current.pictureIndex === Number(button.dataset.pictureIndex);
      if (selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    picturePicker.showModal();
    picturePicker.scrollTop = 0;
  }

  picturePicker.addEventListener("close", function () {
    if (activeGame === "paint") BeachPilot.resume(paintAttempt);
    if (picturePickerGame === "crayon" && activeGame !== "crayon" && crayonVisit) {
      void BeachPilot.finish(crayonVisit, "left");
      crayonVisit = null;
    }
  });

  pictureChoices.addEventListener("click", function (event) {
    var choice = event.target.closest("[data-picture-index]");
    if (!choice || !picturePicker.open) return;
    var game = picturePickerGame;
    var activity = pictureGames[game];
    var current = game === "paint" ? paintSession : crayonSession;
    var index = Number(choice.dataset.pictureIndex);
    picturePicker.close();
    if (activeGame === game && current.pictureIndex === index && !current.complete) return;
    activity.start(index);
    activity.screen.querySelector("[data-pick-picture]").focus();
  });

  function pickerOpen() {
    return difficultyPicker.open || puzzlePicker.open || picturePicker.open;
  }

  async function openGame(game) {
    if (pickerOpen() || checkingGame) return;
    if (pilot) {
      checkingGame = true;
      await pilotReady;
      var authorized = await BeachPilot.probe(true);
      checkingGame = false;
      if (!authorized) return;
      BeachPilot.status("");
    }
    if (game === "sand-letters") {
      showActivity(game, sandLettersScreen);
      SandLettersUI.open(sandLettersScreen, {onExit: goMenu, pilot: pilot ? BeachPilot : null, avatar: KID_IDLE});
      return;
    }
    if (game === "picnic") {
      showActivity("picnic", picnicScreen);
      PicnicUI.open(picnicScreen, {
        onExit: goMenu, avatar: KID_IDLE, pilot: pilot ? BeachPilot : null, childId: profile?.childId, fixedPlay
      });
      return;
    }
    if (game === "sound-hunt") {
      showActivity("sound-hunt", soundHuntScreen);
      SoundHuntUI.open(soundHuntScreen, {
        onExit: goMenu, avatar: KID_IDLE, pilot: pilot ? BeachPilot : null, childId: profile?.childId,
        fixedPlay, allowSoundFixtures: profile?.allowSoundFixtures === true
      });
      return;
    }
    if (pilot && game === "puzzle") {
      puzzlePicker.showModal();
      return;
    }
    if (pilot && (game === "tidy" || game === "path")) {
      leveledGames[game].screen.querySelector("[data-change-difficulty]").hidden = true;
      leveledGames[game].start();
      return;
    }
    if (pictureGames[game]) {
      if (game === "crayon" && pilot && !crayonVisit) {
        crayonVisit = BeachPilot.begin("crayon", { contentId: "visit", evidence: { receipt: false } });
        if (crayonVisit) crayonVisit.evidence.visitId = crayonVisit.id;
      }
      showPicturePicker(game);
      return;
    }
    var level = savedDifficulty(game);
    if (level) startLeveledGame(game, level, false);
    else showDifficultyPicker(game, null);
  }

  exhibits.addEventListener("pointerenter", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (btn) setMenuPick(btn.dataset.game);
  }, true);

  exhibits.addEventListener("focusin", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (btn) setMenuPick(btn.dataset.game);
  });

  exhibits.addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (!btn) return;
    setMenuPick(btn.dataset.game);
    btn.classList.remove("hop");
    void btn.offsetWidth;
    btn.classList.add("hop");
    if (hopTimer) window.clearTimeout(hopTimer);
    hopTimer = window.setTimeout(function () {
      openGame(btn.dataset.game);
    }, reduceMotion ? 0 : 280);
  });

  document.addEventListener("keydown", function (event) {
    if (menuScreen.hidden || pickerOpen()) return;
    if (event.target.closest && event.target.closest("[data-sound-toggle]")) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      var games = BeachMenu.gameIds(exhibits.querySelectorAll(".exhibit"));
      if (!games.length) return;
      var at = games.indexOf(menuPick);
      if (at < 0) at = 0;
      if (event.key === "ArrowRight") at = (at + 1) % games.length;
      else at = (at + games.length - 1) % games.length;
      setMenuPick(games[at]);
      exhibits.querySelector('[data-game="' + menuPick + '"]').focus();
    }
    if (event.key === "Enter" && menuPick) {
      event.preventDefault();
      window.clearTimeout(hopTimer);
      BeachSound.play("tap");
      openGame(menuPick);
    }
  });

  document.querySelectorAll("[data-back]").forEach(function (btn) {
    btn.addEventListener("click", goMenu);
  });

  document.querySelectorAll("[data-pick-picture]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      showPicturePicker(activeGame);
    });
  });

  document.querySelectorAll("[data-change-difficulty]").forEach(function (btn) {
    if (fixedPlay) hide(btn);
    btn.addEventListener("click", function () {
      showDifficultyPicker(activeGame, activeDifficulty);
    });
  });

  difficultyButtons.forEach(function (btn) {
    btn.addEventListener("click", async function () {
      if (difficultySaving) return;
      var game = difficultyGame;
      var level = btn.dataset.difficulty;
      var restartRound = activeGame === game;
      if (restartRound && activeDifficulty === level) {
        difficultyPicker.close();
        return;
      }
      difficultySaving = true;
      difficultyButtons.forEach(function (button) { button.disabled = true; });
      difficultyClose.disabled = true;
      difficultySaveStatus.hidden = true;
      try {
        if (!await saveDifficulty(game, level)) return;
      } catch (err) {
        difficultySaveStatus.textContent = "Couldn't save your stars. Tap to try again.";
        difficultySaveStatus.hidden = false;
        return;
      } finally {
        difficultySaving = false;
        difficultyButtons.forEach(function (button) { button.disabled = false; });
        difficultyClose.disabled = false;
      }
      difficultyPicker.close();
      startLeveledGame(game, level, restartRound);
    });
  });

  difficultyPicker.addEventListener("cancel", function (event) {
    if (difficultySaving) event.preventDefault();
  });

  moreGamesBtn.addEventListener("click", goMenu);

  document.addEventListener("click", function (event) {
    var control = event.target.closest ? event.target.closest(
      ".exhibit, [data-back], [data-change-difficulty], [data-difficulty], .picker-close, [data-pick-picture], [data-picture-index], #more-games, #play-again, #choose-puzzle, .puzzle-option, #puzzle-preview, #puzzle-peek-close, #puzzle-peek-dim"
    ) : null;
    if (control && !control.disabled) BeachSound.play("tap");
  });

  playAgainBtn.addEventListener("click", function () {
    if (activeGame === "puzzle") {
      puzzlePicker.showModal();
      return;
    }
    if (pictureGames[activeGame]) {
      showPicturePicker(activeGame);
      return;
    }
    BeachSound.stopEffects();
    hideCheer();
    if (activeGame === "path") {
      if (pilot) {
        startPath(undefined, false, pathAttempt?.id);
        return;
      }
      pathSession = pathRules.playAgain(pathSession);
      renderPath();
    } else {
      selectedId = null;
      if (pilot) {
        session = tidyRules.createSession({
          childId: profile.childId, ...BeachPilot.progress("tidy"), previousCollection: session.collectionIndex
        });
        tidyRun = crypto.randomUUID();
        beginTidyBoard(tidyAttempt?.id, session.group === 1 ? "continue" : "replay");
      } else session = tidyRules.playAgain(session);
      renderTidy();
    }
  });

  puzzleContinue.addEventListener("click", function () {
    if (activeGame !== "puzzle" || !pilot || !puzzleSession?.complete) return;
    var nextLevel = pilotPuzzleLevel();
    dealPuzzle(nextLevel, puzzleSession.pictureIndex, nextLevel === puzzleSession.difficulty ? "retry" : "continue");
  });

  function startTidy(difficulty, restartRound) {
    var roundIndex = restartRound ? session.roundIndex : 0;
    selectedId = null;
    if (pilot) {
      session = tidyRules.createSession({ childId: profile.childId, ...BeachPilot.progress("tidy") });
      tidyRun = crypto.randomUUID();
      beginTidyBoard();
    } else session = tidyRules.createSessionAt(roundIndex, { difficulty: difficulty });
    showActivity("tidy", playScreen);
    renderTidy();
  }

  function beginTidyBoard(previousAttemptId, entry = previousAttemptId ? "automatic" : "menu") {
    ActivityTeaching.cancel();
    tidyRetry.hidden = true;
    tidyAttempt = BeachPilot.begin("tidy", {
      runId: tidyRun, contentVersion: 2, contentId: "tidy-" + session.circuit + "-" + (session.roundIndex + 1),
      evidence: { ...tidyRules.evidence(session), previousAttemptId, entry }
    });
    if (session.practiceHint) {
      BeachPilot.event(tidyAttempt, {
        action: "hint", itemId: session.practiceHint.itemId, targetId: session.practiceHint.poolId, shown: true, outcome: "automatic"
      });
    }
  }

  function offerTidyTeaching(record, practice, boundary = "practice-entry") {
    const fact = ActivityTeaching.observation(record,boundary);
    const rule = session.attributes;
    const source = practice ? session.practiceHint?.itemId : record?.events.at(-1)?.itemId;
    const anchor = session.items.find(item => item.id === source);
    const other = anchor && session.items.find(item => rule.some(axis => item[axis] !== anchor[axis]));
    if (!fact || !other) return;
    const previous = record.evidence.previousRule || [["kind"], ["color"], ["size"]][session.roundIndex - 1];
    const options = ["contrast-objects"];
    if (previous) options.push("show-rule-change");
    const isCurrent = () => activeGame === "tidy" && tidyAttempt === (practice || record) && (!practice || !Object.keys(session.matchup).length);
    ActivityTeaching.offer(record, fact, boundary, options, isCurrent, (strategy, decisionId, received) => {
      const row = ActivityTeaching.row();
      const changed = strategy === "show-rule-change";
      for (const item of [anchor, other]) {
        const image = document.createElement("img");
        image.src = item.art;
        image.alt = [item.size, item.color, item.kind].join(" ");
        if (item.size === "small") image.className = "teaching-small";
        const caption = rule.map(axis => item[axis]).join(" and ");
        row.append(ActivityTeaching.figure(image, caption));
      }
      const currentRule = rule.join(" and ");
      ActivityTeaching.show(changed ? "The sorting rule changed" : "Look at these two",
        changed ? "First we sorted by " + previous.join(" and ") + ". Now sort by " + currentRule + "."
          : "Look at " + currentRule + " to find where each one belongs.", row, { received(kind) {
          received(kind);
          const active = practice || record;
          if (active.outcome !== "open") return;
          for (const item of [anchor, other]) {
            if (!session.sandIds.includes(item.id) || session.hinted.includes(item.id)) continue;
            const hint = tidyRules.hint(session, item.id);
            if (!hint) continue;
            session = hint.session;
            Object.assign(active.evidence, tidyRules.evidence(session));
            BeachPilot.event(active, { action: "hint", shown: true, itemId: item.id, targetId: hint.poolId });
          }
        } });
    }, undefined, undefined, practice);
  }

  function offerPathTeaching(record, finished, boundary = "play-finish") {
    if (finished.hardCheck) return;
    const fact = ActivityTeaching.observation(record,boundary);
    const start = boundary==="play-finish" ? finished.opening.start : finished.current;
    const route = CrabPilot.route(start, finished.opening.goal, finished.mask);
    if (!fact || !route || route.length < 2) return;
    const isCurrent = () => activeGame === "path" && pathAttempt === record && !document.hidden;
    ActivityTeaching.offer(record, fact, boundary, finished.routeBlocks?.length ? ["first-legal-turn", "contrast-routes"] : ["first-legal-turn"], isCurrent, (strategy, decisionId, received) => {
      const contrast = strategy === "contrast-routes";
      const grid = document.createElement("div");
      grid.className = "teaching-route";
      grid.setAttribute("role", "img");
      grid.setAttribute("aria-label", contrast ? "A route around the new obstacle" : "A safe first step from the crab");
      for (let cell = 0; cell < finished.width * finished.height; cell++) {
        const tile = document.createElement("span");
        if (finished.obstacles[cell]) {
          tile.className = "obstacle";
          tile.textContent = contrast && finished.routeBlocks.includes(cell) ? "✕" : "●";
        } else if (cell === route[0]) tile.textContent = "🦀";
        else if (cell === route.at(-1)) tile.textContent = "🪣";
        else if (contrast ? route.includes(cell) : cell === route[1]) {
          tile.className = "route-step";
          tile.textContent = "•";
        }
        grid.append(tile);
      }
      const timer = boardTransition;
      pauseTimer(timer);
      ActivityTeaching.show(contrast ? "A new way around" : "The first step",
        contrast ? "Follow the sand around the blocked spot to reach the bucket." : "From the crab, look for the marked sand tile next door.",
        grid, { received(kind) {
          received(kind);
          if (record.outcome !== "open" || pathSession.guided || pathSession.cue === route[1]) return;
          pathSession = { ...pathSession, hintCount: pathSession.hintCount + 1, cue: route[1] };
          pathCueEvent = recordPathEvent("hint", { shown: true, outcome: "shown", origin: start,
            target: route[1], targetId: String(route[1]), guidanceCount: pathSession.helpEvents });
        }, cleanup: () => { if (isCurrent() && boardTransition === timer) resumeTimer(timer); } });
    }, undefined, undefined, undefined, () => {
      if (boundary !== "play-response" || pathSession.guided || pathSession.helpEvents < 3) return false;
      pathSession = { ...pathSession, guided: true, cue: null };
      recordGuidedStep(true);
      renderPath();
      return true;
    });
  }

  function poolCriteria(pool) {
    var criteria = pool.criteria;
    var cues = [];
    if (criteria.kind) {
      var example = {
        rock: art("rock", "pebble", "gray"),
        shell: art("shell", "scallop", "peach"),
        sandcastle: art("sandcastle", "mound", "sand")
      }[criteria.kind];
      cues.push('<span class="tidy-kind-sample">' + example + "</span>");
    }
    if (criteria.color) cues.push('<span class="tidy-pool-swatch is-' + criteria.color + '"></span>');
    if (criteria.size) cues.push('<span class="tidy-pool-size is-' + criteria.size + '"></span>');
    return cues.join("");
  }

  function renderSand() {
    sandEl.innerHTML = "";
    session.sandIds.forEach(function (id) {
      var item = tidyRules.itemById(session, id);
      var btn = pieceButton(item, false);
      if (item.id === selectedId) btn.classList.add("selected");
      sandEl.appendChild(btn);
      bindDrag(btn, item);
    });
  }

  function renderPools() {
    poolsEl.innerHTML = "";
    var round = tidyRules.currentRound(session);
    poolsEl.classList.toggle("tidy-many-pools", round.pools.length > 3);
    round.pools.forEach(function (pool) {
      var el = document.createElement("div");
      el.className = "pool";
      el.dataset.pool = pool.id;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", pool.picture === "orange-shell" ? "orange shells" : pool.label);
      el.innerHTML =
        '<div class="pool-art' + (!pool.criteria && pool.picture === "rock" ? " is-pair" : "") + '">' +
        (pool.criteria ? poolCriteria(pool) : poolPicture(pool.picture)) +
        "</div>" +
        '<div class="pool-catch" data-catch="' +
        pool.id +
        '"></div>';
      var catcher = el.querySelector(".pool-catch");
      session.placed[pool.id].forEach(function (id) {
        var item = tidyRules.itemById(session, id);
        catcher.appendChild(pieceButton(item, true));
      });
      poolsEl.appendChild(el);
    });
  }

  function renderTidy() {
    clearKidHint();
    roundProgress.textContent = fixedPlay ? "" : (session.roundIndex + 1) + "/" + tidyRules.ROUND_COUNT;
    renderSand();
    renderPools();
    if (session.practiceHint && session.sandIds.includes(session.practiceHint.itemId)) {
      var item = sandEl.querySelector('[data-id="' + session.practiceHint.itemId + '"]');
      var pool = poolsEl.querySelector('[data-pool="' + session.practiceHint.poolId + '"]');
      [item, pool].filter(Boolean).forEach(function (el) { el.classList.add("kid-hint-target"); });
    }
  }

  function poolFromPoint(x, y) {
    var stack = document.elementsFromPoint(x, y);
    for (var i = 0; i < stack.length; i++) {
      var node = stack[i].closest ? stack[i].closest("[data-pool]") : null;
      if (node) return node;
    }
    return null;
  }

  function liftPiece(btn, event) {
    var rect = btn.getBoundingClientRect();
    btn.classList.add("dragging");
    btn.style.left = rect.left + "px";
    btn.style.top = rect.top + "px";
    btn.style.width = rect.width + "px";
    btn.style.height = rect.height + "px";
    btn.style.left = event.clientX - drag.dx + "px";
    btn.style.top = event.clientY - drag.dy + "px";
  }

  function bindDrag(btn, item) {
    btn.addEventListener("pointerdown", function (event) {
      if (drag || event.isPrimary === false || event.button !== 0) return;
      ActivityTeaching.cancel();
      event.preventDefault();
      BeachSound.play("pick");
      var rect = btn.getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        id: item.id,
        btn: btn,
        dx: event.clientX - rect.left,
        dy: event.clientY - rect.top,
        startX: event.clientX,
        startY: event.clientY,
        moved: false
      };
      reactKid("glance", { isDeselect: selectedId === item.id }, btn);
      try {
        btn.setPointerCapture(event.pointerId);
      } catch (err) {}
    });

    btn.addEventListener("pointermove", function (event) {
      if (!drag || drag.pointerId !== event.pointerId || drag.btn !== btn) return;
      var dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (!drag.moved && dist < 10) return;
      if (!drag.moved) {
        drag.moved = true;
        liftPiece(btn, event);
        return;
      }
      btn.style.left = event.clientX - drag.dx + "px";
      btn.style.top = event.clientY - drag.dy + "px";
    });

    btn.addEventListener("pointerup", finishPointer);
    btn.addEventListener("pointercancel", finishPointer);
    btn.addEventListener("lostpointercapture", finishPointer);
  }

  function tryDrop(itemId, poolEl, gesture) {
    if (!poolEl || session.complete) return false;
    if (session.practice) ActivityTeaching.cancel();
    var result = tidyRules.drop(session, itemId, poolEl.dataset.pool);
    session = result.session;
    if (tidyAttempt) Object.assign(tidyAttempt.evidence, tidyRules.evidence(session));
    BeachPilot.event(tidyAttempt, {
      action: "placement", itemId: String(itemId), targetId: poolEl.dataset.pool,
      outcome: result.ok ? "matched" : "mismatch", gesture,
      response: result.response, assisted: result.assisted, corrected: result.corrected, matching: result.matching
    }, session.complete);
    if (pilot && !session.complete && !session.practice) offerTidyTeaching(tidyAttempt,null,"play-response");
    selectedId = result.ok ? null : itemId;
    renderTidy();
    var fresh = poolsEl.querySelector('[data-pool="' + poolEl.dataset.pool + '"]');
    pulse(fresh, result.ok ? "splash" : "wiggle");
    if (result.ok) {
      BeachSound.play("splash");
      reactKid("nod", { won: session.complete });
      if (session.complete) afterTidyRound();
    } else {
      BeachSound.play("retry");
      reactKid("hmm", { didMiss: true });
    }
    return true;
  }

  function recordTidyCancellation(id) {
    if (!tidyAttempt) return;
    session = tidyRules.cancelPlacement(session);
    Object.assign(tidyAttempt.evidence, tidyRules.evidence(session));
    BeachPilot.event(tidyAttempt, { action: "canceled", itemId: String(id), gesture: "drag" });
  }

  function finishPointer(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    var btn = drag.btn;
    var id = drag.id;
    var moved = drag.moved;
    var canceled = event.type !== "pointerup";
    var poolEl = canceled ? null : poolFromPoint(event.clientX, event.clientY);
    drag = null;
    btn.classList.remove("dragging");
    btn.style.left = "";
    btn.style.top = "";
    btn.style.width = "";
    btn.style.height = "";

    if (canceled) {
      recordTidyCancellation(id);
      renderTidy();
    } else if (!moved) {
      selectedId = selectedId === id ? null : id;
      renderTidy();
    } else if (!tryDrop(id, poolEl, "drag")) {
      if (!poolEl) recordTidyCancellation(id);
      BeachSound.play("setDown");
      renderTidy();
    }
  }

  poolsEl.addEventListener("click", function (event) {
    if (drag || !selectedId) return;
    var poolEl = event.target.closest ? event.target.closest("[data-pool]") : null;
    tryDrop(selectedId, poolEl, "tap");
  });

  async function afterTidyRound() {
    if (pilot) {
      var attempt = tidyAttempt;
      tidyRetry.disabled = true;
      var saved = await BeachPilot.finish(attempt, "completed");
      if (tidyAttempt !== attempt || activeGame !== "tidy") return;
      tidyRetry.hidden = saved;
      tidyRetry.disabled = false;
      if (!saved) return;
      if (session.circuitComplete) {
        var groupComplete = BeachPilot.progress("tidy").group > session.group;
        cheerWords.textContent = groupComplete ? "All tidy!" : "Ready for another collection?";
        playAgainLabel.textContent = groupComplete ? "Play again" : "Continue";
        show(cheerEl);
        celebrateKid();
        show(playAgainBtn);
        show(moreGamesBtn);
        return;
      }
      celebrateKid();
      const nextTidyBoard = function () {
        session = tidyRules.advance(session);
        selectedId = null;
        hideCheer();
        beginTidyBoard(attempt.id);
        renderTidy();
        if (session.practice) offerTidyTeaching(attempt, tidyAttempt);
      };
      if (!session.practice && session.mistakes && session.misses >= 1) nextTidyBoard();
      else boardTransition = foregroundTimer(reduceMotion ? 650 : 1350, nextTidyBoard);
      return;
    }
    selectedId = null;
    celebrateKid();
    if (fixedPlay || session.roundIndex >= tidyRules.ROUND_COUNT - 1) {
      cheerWords.textContent = "All tidy!";
      show(cheerEl);
      if (!fixedPlay) session = tidyRules.advance(session);
      show(playAgainBtn);
      show(moreGamesBtn);
      return;
    }
    cheerTimer = window.setTimeout(function () {
      session = tidyRules.advance(session);
      hideCheer();
      renderTidy();
    }, reduceMotion ? 650 : 1350);
  }

  function startPath(difficulty, restartRound, replayOf) {
    var levelIndex = restartRound ? pathSession.levelIndex : 0;
    pathSession = pathRules.createSessionAt(levelIndex, { difficulty: difficulty, readiness: BeachPilot.progress("path").readiness });
    if (pilot) {
      pathRun = crypto.randomUUID();
      beginPathBoard(replayOf, replayOf ? "replay" : "menu");
    }
    showActivity("path", pathScreen);
    renderPath();
  }

  function beginPathBoard(previousAttemptId, entry = "automatic") {
    ActivityTeaching.cancel();
    pathTriggerEvents = [];
    pathCueEvent = null;
    pathRetry.hidden = true;
    pathAttempt = BeachPilot.begin("path", {
      runId: pathRun, contentVersion: 2, contentId: "path-" + pathSession.opening.start + "-" + pathSession.opening.goal,
      evidence: { ...pathRules.evidence(pathSession), previousAttemptId, entry }
    });
  }

  function recordPathEvent(action, observation, terminal = false) {
    if (!pathAttempt) return;
    Object.assign(pathAttempt.evidence, pathRules.evidence(pathSession));
    return BeachPilot.event(pathAttempt, { action, ...observation }, terminal);
  }

  function recordGuidedStep(entering) {
    var cue = pathRules.guidedCue(pathSession);
    if (!cue) return;
    pathCueEvent = recordPathEvent("guided-step", { ...cue,
      ...(entering ? { triggerEvents: [...pathTriggerEvents] } : {}) });
  }

  function renderPath() {
    clearKidHint();
    var level = pathRules.currentLevel(pathSession);
    var moves = pathRules.legalMoves(pathSession);
    var legal = {};
    moves.forEach(function (m) {
      legal[m.x + "," + m.y] = true;
    });
    pathProgress.textContent = fixedPlay ? "" : (pathSession.levelIndex + 1) + "/" + pathRules.PATH_COUNT;
    pathBoard.innerHTML = "";
    for (var y = 0; y < level.height; y++) {
      var row = document.createElement("div");
      row.className = "path-row";
      for (var x = 0; x < level.width; x++) {
        var type = pathRules.cellAt(pathSession, x, y);
        if (type === "bucket") type = "goal";
        var here = pathSession.crab.x === x && pathSession.crab.y === y;
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tile " + type;
        btn.dataset.x = String(x);
        btn.dataset.y = String(y);
        if (here) btn.classList.add("here");
        if (legal[x + "," + y]) btn.classList.add("legal");
        if (type === "rock") btn.setAttribute("aria-label", "rock");
        else if (type === "water") btn.setAttribute("aria-label", "water");
        else if (here) btn.setAttribute("aria-label", "crab");
        else if (type === "goal") btn.setAttribute("aria-label", "bucket");
        else btn.setAttribute("aria-label", "sand");
        if (here) btn.innerHTML = crabGlyph();
        else if (type === "goal") btn.innerHTML = bucketGlyph();
        row.appendChild(btn);
      }
      pathBoard.appendChild(row);
    }
  }

  var extraPathPointers = new Set();
  pathBoard.addEventListener("pointerdown", function (event) {
    if (event.isPrimary) extraPathPointers.delete(event.pointerId);
    else extraPathPointers.add(event.pointerId);
  });
  pathBoard.addEventListener("pointercancel", function (event) { extraPathPointers.delete(event.pointerId); });
  pathBoard.addEventListener("click", function (event) {
    if (extraPathPointers.delete(event.pointerId)) return;
    var tile = event.target.closest ? event.target.closest(".tile") : null;
    if (!tile || !pathSession || pathSession.complete) return;
    var x = Number(tile.dataset.x);
    var y = Number(tile.dataset.y);
    // A connected tutor can let the child try another route after repeated obstacle taps.
    const consultTutor = pilot && !pathSession.hardCheck && window.SnapdlyLessonClient?.remoteAvailable();
    var result = pathRules.step(pathSession, x, y, !consultTutor);
    if (pilot) {
      var guidedChanged = pathSession.guided !== result.session.guided;
      var qualifies = result.guidanceCount > pathSession.helpEvents;
      pathSession = result.session;
      var moveId = recordPathEvent("move", {
        targetId: String(result.target ?? ""), outcome: result.outcome, origin: result.origin,
        targetKind: result.targetKind, adjacent: result.adjacent, mode: result.mode,
        target: result.target, guidanceCount: result.guidanceCount, revisit: result.revisit, followedCue: result.followedCue,
        ...(result.followedCue && pathCueEvent ? { cueEventId: pathCueEvent } : {})
      }, pathSession.complete);
      if (qualifies) pathTriggerEvents.push(moveId);
      if (guidedChanged || (result.ok && pathSession.guided)) recordGuidedStep(guidedChanged);
      if (!pathSession.complete) offerPathTeaching(pathAttempt,pathSession,"play-response");
      if (guidedChanged) {
        renderPath();
        tile = pathBoard.querySelector('[data-x="' + x + '"][data-y="' + y + '"]');
      }
    }
    if (!result.ok) {
      BeachSound.play("retry");
      pulse(tile, "wiggle");
      reactKid("hmm", { didMiss: true });
      return;
    }
    pathSession = result.session;
    BeachSound.play("step");
    renderPath();
    var fresh = pathBoard.querySelector('[data-x="' + x + '"][data-y="' + y + '"]');
    pulse(fresh, "splash");
    if (pathSession.complete) afterPath();
    else reactKid("nod", {});
  });

  async function afterPath() {
    if (pilot) {
      var attempt = pathAttempt;
      pathRetry.disabled = true;
      var finished = pathSession;
      var advanced = pathRules.recordDetour(finished, attempt.id);
      var decision = { streakBefore: finished.readiness.streak.length, streakAfter: advanced.readiness.streak.length,
        checkPending: Boolean(advanced.readiness.pending) };
      var saved = await BeachPilot.finish(attempt, "completed", decision, pathSession.levelIndex === 8 ? pathRun : undefined);
      if (pathAttempt !== attempt || activeGame !== "path") return;
      pathRetry.hidden = saved;
      pathRetry.disabled = false;
      if (!saved) return;
      pathSession = advanced;
      if (pathSession !== finished) void BeachPilot.preference("path", "readiness", pathSession.readiness);
    }
    celebrateKid();
    pathScreen.querySelector(".path-kid").classList.add("is-cheering");
    if (fixedPlay || pathSession.levelIndex >= pathRules.PATH_COUNT - 1) {
      cheerWords.textContent = "You found the bucket!";
      show(cheerEl);
      if (!fixedPlay) pathSession = pathRules.advance(pathSession);
      show(playAgainBtn);
      show(moreGamesBtn);
      if (pilot) offerPathTeaching(attempt, finished);
      return;
    }
    var nextBoard = function () {
      pathSession = pathRules.advance(pathSession);
      if (pilot) {
        beginPathBoard(attempt.id);
        if (pathSession.hardCheck) void BeachPilot.preference("path", "readiness", pathSession.readiness);
      }
      hideCheer();
      renderPath();
    };
    if (pilot) {
      boardTransition = foregroundTimer(reduceMotion ? 650 : 1350, nextBoard);
      offerPathTeaching(attempt, finished);
    }
    else cheerTimer = window.setTimeout(nextBoard, reduceMotion ? 650 : 1350);
  }

  tidyRetry.addEventListener("click", afterTidyRound);
  pathRetry.addEventListener("click", afterPath);

  function jigPt(x1, y1, tx, ty, nx, ny, along, out) {
    return {
      x: x1 + tx * along + nx * out,
      y: y1 + ty * along + ny * out
    };
  }

  function jigCmd(cmd, p) {
    return " " + cmd + " " + p.x.toFixed(2) + " " + p.y.toFixed(2);
  }

  function jigEdgePath(x1, y1, x2, y2, ox, oy, kind, tab) {
    if (kind === "flat") return " L " + x2.toFixed(2) + " " + y2.toFixed(2);
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.hypot(dx, dy) || 1;
    var tx = dx / len;
    var ty = dy / len;
    var sign = kind === "tab" ? 1 : -1;
    var nx = ox * sign;
    var ny = oy * sign;
    var mid = len * 0.5;
    var r = tab * 0.52;
    var centerOut = tab * 0.4;
    function p(along, out) {
      return jigPt(x1, y1, tx, ty, nx, ny, along, out);
    }
    function knob(deg) {
      var rad = (deg * Math.PI) / 180;
      return p(mid + Math.sin(rad) * r, centerOut + Math.cos(rad) * r);
    }
    var neck = Math.sqrt(Math.max(0, r * r - centerOut * centerOut));
    return (
      jigCmd("L", p(mid - neck, 0)) +
      jigCmd("C", p(mid - neck, 0)) +
      jigCmd("", knob(-125)) +
      jigCmd("", knob(-80)) +
      jigCmd("C", knob(-40)) +
      jigCmd("", knob(40)) +
      jigCmd("", knob(80)) +
      jigCmd("C", knob(125)) +
      jigCmd("", p(mid + neck, 0)) +
      jigCmd("", p(mid + neck, 0)) +
      " L " + x2.toFixed(2) + " " + y2.toFixed(2)
    );
  }

  function jigClip(session, id, cell, tab) {
    var x0 = tab;
    var y0 = tab;
    var x1 = tab + cell;
    var y1 = tab + cell;
    var d = "M " + x0 + " " + y0;
    d += jigEdgePath(x0, y0, x1, y0, 0, -1, Puzzle.edge(session, id, "n"), tab);
    d += jigEdgePath(x1, y0, x1, y1, 1, 0, Puzzle.edge(session, id, "e"), tab);
    d += jigEdgePath(x1, y1, x0, y1, 0, 1, Puzzle.edge(session, id, "s"), tab);
    d += jigEdgePath(x0, y1, x0, y0, -1, 0, Puzzle.edge(session, id, "w"), tab);
    return d + " Z";
  }

  function startPuzzle(difficulty, restartRound) {
    if (restartRound) {
      dealPuzzle(difficulty, puzzleSession.pictureIndex);
    } else {
      puzzlePicker.showModal();
    }
  }

  function buildPuzzleOptions() {
    Puzzle.pictures.forEach(function (picture, index) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "puzzle-option";
      var img = document.createElement("img");
      img.dataset.puzzlePicture = String(index);
      img.src = puzzleArtwork.source(index);
      img.alt = picture.name;
      img.draggable = false;
      img.loading = "lazy";
      button.appendChild(img);
      button.addEventListener("click", function () {
        puzzlePicker.close();
        dealPuzzle(pilot ? pilotPuzzleLevel() : activeDifficulty, index);
        choosePuzzle.focus();
      });
      puzzleOptions.appendChild(button);
    });
  }

  function refreshPuzzleArtwork(index) {
    const nodes = index === undefined ? puzzleOptions.querySelectorAll("[data-puzzle-picture]") :
      puzzleOptions.querySelectorAll('[data-puzzle-picture="' + index + '"]');
    for (const node of nodes) node.src = puzzleArtwork.source(Number(node.dataset.puzzlePicture));
    if (!puzzleSession || (index !== undefined && index !== puzzleSession.pictureIndex)) return;
    const src = puzzleArtwork.source(puzzleSession.pictureIndex);
    puzzlePreviewImg.src = puzzlePeekImg.src = src;
    // Keep the active gesture, positions and groups intact when an approved illustration changes.
    for (const image of puzzleField.querySelectorAll(".jig image")) image.setAttribute("href", src);
  }

  function fieldSize(field) {
    field = field || puzzleField.getBoundingClientRect();
    return { w: field.width, h: field.height, box: puzzleCell + puzzleTab * 2, cell: puzzleCell };
  }

  function resizePuzzle() {
    if (!puzzleSession || puzzleScreen.hidden) return;
    var field = puzzleField.getBoundingClientRect();
    if (!field.width || !field.height || (field.width === puzzleSize.w && field.height === puzzleSize.h)) return;

    cancelPuzzleDrag();
    var resized = PuzzleLayout.resizePieces(
      puzzlePos, puzzleSize, fieldSize(field), puzzleSession.rows, puzzleDealCell
    );
    puzzlePos = resized.pos;
    puzzleCell *= resized.scale;
    puzzleTab *= resized.scale;
    puzzleSize = fieldSize(field);
    if (resized.scale !== 1) renderPuzzle();
    if (puzzleSession.complete) centerCompletedPuzzle();
    else if (resized.scale === 1) applyPuzzlePos();
  }

  function applyPuzzlePos() {
    Object.keys(puzzlePos).forEach(function (id) {
      var el = puzzleField.querySelector('[data-id="' + id + '"]');
      if (!el) return;
      el.style.left = puzzlePos[id].x + "px";
      el.style.top = puzzlePos[id].y + "px";
    });
  }

  function rectOnField(el, field) {
    if (!el) return { x: 0, y: 0, w: 0, h: 0 };
    var r = el.getBoundingClientRect();
    return {
      x: r.left - field.left,
      y: r.top - field.top,
      w: r.width,
      h: r.height
    };
  }

  function unionRect(a, b) {
    var x = Math.min(a.x, b.x);
    var y = Math.min(a.y, b.y);
    var r = Math.max(a.x + a.w, b.x + b.w);
    var bot = Math.max(a.y + a.h, b.y + b.h);
    return { x: x, y: y, w: r - x, h: bot - y };
  }

  function tidyPuzzle() {
    if (!puzzleSession || puzzleSession.complete || peekOpen()) return;
    cancelPuzzleDrag();
    if (puzzleAttempt) puzzleAttempt.evidence.tidyUses++;
    BeachPilot.event(puzzleAttempt, { action: "tidy" });
    BeachSound.play("sweep");
    var field = puzzleField.getBoundingClientRect();
    var kid = puzzleScreen.querySelector(".puzzle-kid");
    var preview = rectOnField(puzzlePreview, field);
    var reserve = unionRect(rectOnField(puzzleTidy, field), rectOnField(kid, field));
    puzzlePos = PuzzleLayout.tidyPositions({
      groups: puzzleSession.groups,
      pos: puzzlePos,
      box: puzzleCell + puzzleTab * 2,
      fieldW: field.width,
      fieldH: field.height,
      preview: preview,
      reserve: reserve,
      gap: 10,
      complete: puzzleSession.complete
    });
    applyPuzzlePos();
  }

  function dealPuzzle(difficulty, pictureIndex, entry = "gallery") {
    var precedingAttemptId = entry === "gallery" ? null : puzzleAttempt?.id;
    closePuzzleAttempt("restarted");
    puzzleRetry.hidden = true;
    showActivity("puzzle", puzzleScreen);
    closePuzzlePeek();
    puzzleSession = Puzzle.createSession({ difficulty: difficulty, pictureIndex: pictureIndex });
    puzzleCue = null;
    puzzleScreen.querySelector("[data-change-difficulty]").hidden = Boolean(pilot || fixedPlay);
    puzzleAttempt = BeachPilot.begin("puzzle", {
      contentId: Puzzle.pictureSrc(puzzleSession).split("/").pop().split(".")[0],
      contentVersion: 2,
      evidence: {
        entry, ...(precedingAttemptId ? { previousAttemptId: precedingAttemptId } : {}),
        pieces: puzzleSession.rows * puzzleSession.cols, hints: 0, largestGroup: 1,
        joins: 0, assistedJoins: 0, previews: 0, tidyUses: 0
      }
    });

    // Keep a loose pile on the lower sand and leave room above to assemble the picture.
    var field = puzzleField.getBoundingClientRect();
    var preview = rectOnField(puzzlePreview, field);
    var kid = rectOnField(puzzleScreen.querySelector(".puzzle-kid"), field);
    var tidyButton = rectOnField(puzzleTidy, field);
    var gap = 8;
    var width = Math.max(1, Math.min(kid.x, tidyButton.x) - gap * 2);
    var count = puzzleSession.rows * puzzleSession.cols;
    var pileWidth = width * (count > 16 ? 0.88 : 0.74);
    var pileHeight = Math.max(1, Math.min(field.height * 0.48, field.height - preview.y - preview.h - gap * 2));
    var cols = Math.min(count, Math.ceil(Math.sqrt(count * pileWidth / pileHeight)));
    var rows = Math.ceil(count / cols);
    var maxCell = Math.min(pileWidth / (1.9 + (cols - 1) * 1.04), pileHeight / (1.96 + (rows - 1) * 0.85));
    puzzleCell = Math.min(110, Math.max(24, Math.floor(maxCell)));
    puzzleTab = Math.round(puzzleCell * 0.3);
    puzzleDealCell = puzzleCell;
    puzzleSize = fieldSize(field);
    var box = puzzleCell + puzzleTab * 2;
    var stepX = puzzleCell * 1.04;
    var stepY = puzzleCell * 0.85;
    var top = field.height - gap - box - (rows - 1) * stepY - puzzleCell * 0.18;
    var dealOrder = puzzleSession.groups.map(function (group) { return group[0]; });
    for (var i = dealOrder.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var saved = dealOrder[i];
      dealOrder[i] = dealOrder[j];
      dealOrder[j] = saved;
    }
    if (puzzleAttempt) puzzleAttempt.evidence.dealOrder = [...dealOrder];
    puzzlePos = {};
    var index = 0;
    for (var row = 0; row < rows; row++) {
      var length = Math.floor(count / rows) + (row < count % rows ? 1 : 0);
      var rowWidth = box + (length - 1) * stepX;
      var left = gap + (width - rowWidth) / 2 + (Math.random() - 0.5) * puzzleCell * 0.44;
      for (var col = 0; col < length; col++) {
        puzzlePos[dealOrder[index++]] = {
          x: left + col * stepX + (Math.random() - 0.5) * puzzleCell * 0.28,
          y: top + row * stepY + (Math.random() - 0.5) * puzzleCell * 0.36
        };
      }
    }
    renderPuzzle();
  }

  function renderPuzzle() {
    puzzleField.innerHTML = "";
    var src = puzzleArtwork.source(puzzleSession.pictureIndex);
    if (puzzlePreviewImg) puzzlePreviewImg.src = src;
    if (puzzlePeekImg && peekOpen()) puzzlePeekImg.src = src;
    var cell = puzzleCell;
    var tab = puzzleTab;
    var box = cell + tab * 2;
    var fullW = puzzleSession.cols * cell;
    var fullH = puzzleSession.rows * cell;
    var id;
    for (id = 0; id < puzzleSession.rows * puzzleSession.cols; id++) {
      var rc = Puzzle.rowCol(puzzleSession, id);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jig";
      btn.dataset.id = String(id);
      btn.style.width = box + "px";
      btn.style.height = box + "px";
      btn.style.left = puzzlePos[id].x + "px";
      btn.style.top = puzzlePos[id].y + "px";
      var d = jigClip(puzzleSession, id, cell, tab);
      var clipId = "jigclip-" + id;
      var imgX = tab - rc.col * cell;
      var imgY = tab - rc.row * cell;
      btn.innerHTML =
        '<svg viewBox="0 0 ' +
        box +
        " " +
        box +
        '" width="' +
        box +
        '" height="' +
        box +
        '" overflow="visible" aria-hidden="true">' +
        '<defs><clipPath id="' +
        clipId +
        '"><path d="' +
        d +
        '"/></clipPath></defs>' +
        '<image href="' +
        src +
        '" x="' +
        imgX +
        '" y="' +
        imgY +
        '" width="' +
        fullW +
        '" height="' +
        fullH +
        '" clip-path="url(#' +
        clipId +
        ')" preserveAspectRatio="none"></image>' +
        '<path d="' +
        d +
        '" fill="none" stroke="#111111" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"></path>' +
        "</svg>";
      btn.setAttribute("aria-label", "Puzzle piece " + (id + 1));
      puzzleField.appendChild(btn);
      bindJigDrag(btn, id);
    }
    if (puzzleCue && kidHint) {
      kidHint.targets = puzzleTargets(puzzleCue);
      kidHint.targets.forEach(function (element) { element.classList.add("kid-hint-target"); });
    }
  }

  function pilotPuzzleLevel() {
    return { 9: "easy", 16: "medium", 25: "hard" }[BeachPilot.progress("puzzle").pieces];
  }

  function puzzleTargets(pair) {
    return pair.map(function (id) { return puzzleField.querySelector('[data-id="' + id + '"]'); }).filter(Boolean);
  }

  function closePuzzleAttempt(outcome) {
    cancelPuzzleDrag();
    if (puzzleAttempt?.outcome === "open") void BeachPilot.finish(puzzleAttempt, outcome);
    puzzleAttempt = null;
    puzzleCue = null;
    puzzleHintEventId = null;
  }

  function groupIds(id) {
    var i;
    for (i = 0; i < puzzleSession.groups.length; i++) {
      if (puzzleSession.groups[i].indexOf(id) !== -1) return puzzleSession.groups[i].slice();
    }
    return [id];
  }

  function bindJigDrag(btn, id) {
    btn.addEventListener("pointerdown", function (event) {
      if (peekOpen() || puzzleSession.complete || drag || event.isPrimary === false || event.button !== 0) return;
      ActivityTeaching.cancel();
      event.preventDefault();
      event.stopPropagation();
      BeachSound.play("pick");
      var ids = groupIds(id);
      var starts = {};
      var unclamped = {};
      ids.forEach(function (pid) {
        starts[pid] = { x: puzzlePos[pid].x, y: puzzlePos[pid].y };
        unclamped[pid] = { x: starts[pid].x, y: starts[pid].y };
      });
      drag = {
        kind: "jig",
        pointerId: event.pointerId,
        button: btn,
        ids: ids,
        starts: starts,
        unclamped: unclamped,
        x: event.clientX,
        y: event.clientY,
        moved: false
      };
      reactKid("glance", {}, btn);
      ids.forEach(function (pid) {
        var el = puzzleField.querySelector('[data-id="' + pid + '"]');
        if (el) el.classList.add("dragging");
      });
      try {
        btn.setPointerCapture(event.pointerId);
      } catch (err) {}
    });

    btn.addEventListener("pointermove", moveJig);
    btn.addEventListener("pointerup", finishJig);
    btn.addEventListener("pointercancel", finishJig);
    btn.addEventListener("lostpointercapture", finishJig);
  }

  function cancelPuzzleDrag() {
    if (drag?.kind === "jig") finishJig({ pointerId: drag.pointerId, type: "pointercancel" });
  }

  function moveJig(event) {
    if (peekOpen() || drag?.kind !== "jig" || drag.pointerId !== event.pointerId) return;
    var dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    drag.ids.forEach(function (id) {
      drag.unclamped[id] = { x: drag.starts[id].x + dx, y: drag.starts[id].y + dy };
      puzzlePos[id] = drag.unclamped[id];
    });
    var size = fieldSize();
    puzzlePos = PuzzleLayout.clampGroup(puzzlePos, drag.ids, size.box, size.w, size.h);
    applyPuzzlePos();
  }

  function finishJig(event) {
    if (!drag || drag.kind !== "jig" || drag.pointerId !== event.pointerId) return;
    var canceled = event.type !== "pointerup";
    if (!canceled) moveJig(event);
    var ids = drag.ids;
    var unclamped = drag.unclamped;
    var moved = drag.moved;
    var starts = drag.starts;
    var button = drag.button;
    drag = null;
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    ids.forEach(function (pid) {
      var el = puzzleField.querySelector('[data-id="' + pid + '"]');
      if (el) el.classList.remove("dragging");
      if (canceled) puzzlePos[pid] = starts[pid];
    });
    if (canceled) {
      if (moved) applyPuzzlePos();
      return;
    }
    if (!moved) return;
    var snapped = trySnapGroup(ids, unclamped);
    if (snapped) {
      reactKid("nod", { won: puzzleSession.complete });
    } else if (moved) {
      if (pilot && puzzleAttempt) {
        // A free drop can simply rearrange the pieces. It is an observation, never a scored failure.
        const pair=closestPuzzleSeat(ids,unclamped,Infinity);
        if (pair) {
          BeachPilot.event(puzzleAttempt,{action:"drop",outcome:"unjoined",itemId:String(pair.moving),targetId:String(pair.fixed)});
          offerPuzzleTeaching(puzzleAttempt,"play-response");
        }
      }
      BeachSound.play("setDown");
      reactKid("hmm", { didMiss: true });
    }
  }

  function unclampedPos(raw, id) {
    if (raw) {
      if (raw[id] !== undefined) return raw[id];
      if (raw[String(id)] !== undefined) return raw[String(id)];
    }
    return puzzlePos[id];
  }

  function closestPuzzleSeat(ids, raw, limit) {
    var best = null;
    ids.slice().sort(function (a, b) { return a - b; }).forEach(function (moving) {
      Puzzle.neighbors(puzzleSession, moving).slice().sort(function (a, b) { return a - b; }).forEach(function (fixed) {
        if (!Puzzle.canSnap(puzzleSession, moving, fixed)) return;
        var a = Puzzle.rowCol(puzzleSession, moving), b = Puzzle.rowCol(puzzleSession, fixed);
        var from = unclampedPos(raw, moving);
        var seat = PuzzleLayout.snapSeat(from, puzzlePos[fixed], a.col - b.col, a.row - b.row, puzzleCell);
        var dist = Math.hypot(seat.x - from.x, seat.y - from.y);
        if (dist <= limit && (!best || dist < best.dist)) best = { moving, fixed, dist, dx: seat.x - from.x, dy: seat.y - from.y };
      });
    });
    return best;
  }

  function trySnapGroup(ids, raw) {
    var seat = closestPuzzleSeat(ids, raw, puzzleCell / 3);
    if (!seat) return false;
    var dropId = pilot ? crypto.randomUUID() : null;
    var first = ids[0];
    while (seat) {
      var movingGroup = Math.min(...ids);
      var stationaryGroup = Math.min(...groupIds(seat.fixed));
      ids.forEach(function (id) {
        var point = unclampedPos(raw, id);
        puzzlePos[id] = { x: point.x + seat.dx, y: point.y + seat.dy };
      });
      puzzleSession = Puzzle.snap(puzzleSession, seat.moving, seat.fixed).session;
      ids = groupIds(first);
      var cued = puzzleCue && groupIds(puzzleCue[0]).includes(puzzleCue[1]);
      var hintEventId = cued ? puzzleHintEventId : null;
      if (cued) {
        puzzleCue = null;
        puzzleHintEventId = null;
        clearKidHint();
      }
      if (puzzleAttempt) {
        puzzleAttempt.evidence.largestGroup = Math.max(puzzleAttempt.evidence.largestGroup, ids.length);
        puzzleAttempt.evidence.joins++;
        if (cued) puzzleAttempt.evidence.assistedJoins++;
      }
      BeachPilot.event(puzzleAttempt, {
        action: "join", itemId: String(seat.moving), targetId: String(seat.fixed),
        movingGroup: movingGroup, stationaryGroup: stationaryGroup,
        outcome: cued ? "assisted" : "joined", dropId: dropId, groupSize: ids.length,
        ...(hintEventId ? { hintEventId: hintEventId } : {})
      }, puzzleSession.complete);
      raw = null;
      seat = closestPuzzleSeat(ids, raw, 1);
    }
    BeachSound.play("snap");
    var size = fieldSize();
    puzzlePos = PuzzleLayout.clampGroup(puzzlePos, ids, size.box, size.w, size.h);
    renderPuzzle();
    if (puzzleSession.complete) void afterPuzzle();
    else if (pilot) offerPuzzleTeaching(puzzleAttempt,"play-response");
    return true;
  }

  function centerCompletedPuzzle() {
    var ids = [];
    var id;
    for (id = 0; id < puzzleSession.rows * puzzleSession.cols; id++) ids.push(id);
    var size = fieldSize();
    puzzlePos = PuzzleLayout.centerGroup(puzzlePos, ids, size.box, size.w, size.h, 300);
    applyPuzzlePos();
  }

  async function afterPuzzle() {
    var attempt = puzzleAttempt;
    var played = puzzleSession.rows * puzzleSession.cols;
    puzzleRetry.disabled = true;
    var saved = !pilot || await BeachPilot.finish(attempt, "completed", {}, played === 25 ? attempt?.id : undefined);
    if (attempt !== puzzleAttempt || activeGame !== "puzzle") return;
    puzzleRetry.disabled = false;
    puzzleRetry.hidden = saved;
    if (!saved) return;
    centerCompletedPuzzle();
    puzzleScreen.classList.add("is-won");
    cheerEl.classList.add("is-puzzle");
    cheerWords.textContent = "What a puzzle!";
    show(cheerEl);
    celebrateKid();
    show(playAgainBtn);
    show(moreGamesBtn);
    if (pilot && played < 25) {
      puzzleContinue.textContent = BeachPilot.progress("puzzle").pieces > played ? "Continue" : "Try again";
      show(puzzleContinue);
      playAgainLabel.textContent = "Pick a picture";
    }
    if (pilot) offerPuzzleTeaching(attempt);
  }

  puzzleRetry.addEventListener("click", afterPuzzle);
  document.addEventListener("pilot-player-state", function () {
    if (activeGame === "puzzle" && !puzzleContinue.hidden && BeachPilot.progress("puzzle").pieces > puzzleSession.rows * puzzleSession.cols) {
      puzzleContinue.textContent = "Continue";
    }
  });

  function startPaint(pictureIndex) {
    var previousAttemptId = paintSession?.complete && paintSession.pictureIndex === pictureIndex ? paintAttempt?.id : null;
    closePaint("left");
    showActivity("paint", paintScreen);
    paintSession = Paint.createSession({ pictureIndex: pictureIndex });
    var progress = BeachPilot.progress("paint");
    var deal = PaintProgress.deal(profile?.childId || "prototype", progress.counts);
    paintLabelsByPot = deal.labels;
    paintAttempt = BeachPilot.begin("paint", {
      contentId: Paint.pictureId(paintSession),
      evidence: {
        stage: deal.stage, stageCount: progress.counts?.[deal.stage] || 0,
        labels: deal.labels.map(({ type, id }) => ({ type, id })),
        ...(previousAttemptId ? { previousAttemptId } : {})
      }
    });
    paintRetry.hidden = true;
    renderPaint();
  }

  function closePaint(outcome) {
    if (paintAttempt?.outcome === "open") {
      void BeachPilot.finish(paintAttempt, outcome);
    } else if (paintAttempt && !paintRetry.hidden) {
      void BeachPilot.discard(paintAttempt);
    }
    paintAttempt = null;
    paintSession = null;
    paintRetry.hidden = true;
  }

  function offerPaintTeaching(record, boundary) {
    if (!record || !window.SnapdlyLessonClient?.enabled()) return;
    const fact = ActivityTeaching.observation(record,boundary);
    if (!fact) return;
    const expected = paintLabelsByPot.find(label => label.id === fact.target);
    const confused = paintLabelsByPot.find(label => label.id === fact.contrast) || paintLabelsByPot.find(label => label.id !== fact.target);
    if (!expected) return;
    const options = confused ? ["match-mark", "compare-marks"] : ["match-mark"];
    const size = record.events.length;
    const isCurrent = () => activeGame === "paint" && paintAttempt === record && !pickerOpen() && record.events.length === size;
    ActivityTeaching.offer(record, fact, boundary, options, isCurrent, (strategy, decisionId, received) => {
      const compare = strategy === "compare-marks";
      const row = ActivityTeaching.row();
      const draw = (label, name, pot) => {
        const namespace = "http://www.w3.org/2000/svg";
        const picture = document.createElementNS(namespace, "svg");
        picture.setAttribute("viewBox", "0 0 90 86");
        const shape = document.createElementNS(namespace, "path");
        shape.setAttribute("d", pot ? "M12 24 Q10 18 17 17 H73 Q80 18 78 24 L71 70 Q70 75 63 75 H27 Q20 75 19 70 Z"
          : "M7 22 Q17 8 34 14 L67 8 Q78 9 81 22 L75 70 Q64 81 45 75 L15 77 Q5 67 9 50 Z");
        const potId = paintLabelsByPot.indexOf(label) + 1;
        shape.setAttribute("fill", pot ? Paint.hex(Paint.colorName(paintSession.pictureIndex, potId)) : "#fff");
        shape.setAttribute("stroke", "#203f48");
        shape.setAttribute("stroke-width", "3");
        picture.append(shape, PaintProgress.draw(label, 45, 45, 34));
        return ActivityTeaching.figure(picture, name);
      };
      row.append(draw(expected, "Paint pot", true), draw(expected, "Matching space", false));
      if (compare) row.append(draw(confused, "Different mark", false));
      ActivityTeaching.show(compare ? "Look at both marks" : "Match the mark",
        compare ? "Find the two marks with the same shape." : "The mark on the pot matches the mark in the space.", row, { received(kind) {
          received(kind);
          const regionId = record.events.at(-1)?.regionId;
          if (record.outcome === "open" && Number.isInteger(regionId) && !paintSession.filled[regionId]) {
            BeachPilot.event(record, { action: "hint", shown: true, regionId, potId: paintLabelsByPot.indexOf(expected) + 1 });
          }
        } });
    });
  }

  function offerPuzzleTeaching(record, boundary = "play-finish") {
    const fact = ActivityTeaching.observation(record,boundary);
    const join = fact && record.events.at(-1);
    if (!join) return;
    const pair = [Number(join.itemId), Number(join.targetId)];
    const isCurrent = () => activeGame === "puzzle" && puzzleAttempt === record && !pickerOpen();
    ActivityTeaching.offer(record, fact, boundary, ["picture-detail", "matching-edge"], isCurrent, (strategy, decisionId, received) => {
      const row = ActivityTeaching.row();
      const joined = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const coords = pair.map(id => Puzzle.rowCol(puzzleSession, id));
      const minRow = Math.min(...coords.map(p => p.row)), minCol = Math.min(...coords.map(p => p.col));
      const box = puzzleCell + puzzleTab * 2;
      const width = box + Math.abs(coords[1].col - coords[0].col) * puzzleCell;
      const height = box + Math.abs(coords[1].row - coords[0].row) * puzzleCell;
      joined.setAttribute("viewBox", "0 0 " + width + " " + height);
      for (const [index, id] of pair.entries()) {
        const drawing = puzzleField.querySelector('[data-id="' + id + '"] svg')?.cloneNode(true);
        if (!drawing) return false;
        const clip = drawing.querySelector("clipPath");
        const image = drawing.querySelector("image");
        clip.id = "teaching-piece-" + id;
        image.setAttribute("clip-path", "url(#" + clip.id + ")");
        drawing.setAttribute("x", (coords[index].col - minCol) * puzzleCell);
        drawing.setAttribute("y", (coords[index].row - minRow) * puzzleCell);
        if (strategy === "matching-edge") drawing.lastElementChild.setAttribute("stroke-width", "4");
        joined.append(drawing);
      }
      row.append(ActivityTeaching.figure(joined, "Two neighboring pieces"));
      ActivityTeaching.show(strategy === "matching-edge" ? "Look at the edges" : "Follow the picture",
        strategy === "matching-edge" ? "The bump on one piece fits the space on its neighbor." :
          "Look at the picture where these two pieces meet.", row, { received(kind) {
            received(kind);
            if (record.outcome !== "open" || !Puzzle.canSnap(puzzleSession, ...pair)) return;
            puzzleCue = pair;
            record.evidence.hints++;
            puzzleHintEventId = BeachPilot.event(record, { action: "hint", itemId: String(pair[0]), targetId: String(pair[1]) });
          } });
    });
  }

  function paintTargets(pot, region) {
    return [
      paintPots.querySelector('[data-color="' + pot + '"]'),
      paintBlobs.querySelector('path[data-cell="' + region + '"]')
    ].filter(Boolean);
  }

  function picturePreview(id, index) {
    var svgNS = "http://www.w3.org/2000/svg";
    var preview = document.createElementNS(svgNS, "svg");
    preview.setAttribute("viewBox", "0 0 100 100");
    preview.setAttribute("aria-hidden", "true");
    Paint.layout(index).forEach(function (cell) {
      var path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", cell.d);
      path.setAttribute("fill", Paint.hex(Paint.colorName(index, cell.color)));
      preview.appendChild(path);
    });
    appendPictureInk(preview, id);
    return preview;
  }

  function appendPictureInk(svg, id) {
    var ink = window.PAINT_INK && window.PAINT_INK[id];
    if (!Array.isArray(ink)) return;
    ink.forEach(function (d) {
      var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("class", "paint-ink");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "#2a2438");
      path.setAttribute("stroke-width", "1.1");
      path.setAttribute("pointer-events", "none");
      svg.appendChild(path);
    });
  }

  function renderPaint() {
    var layout = Paint.layout(paintSession.pictureIndex);
    paintBlobs.innerHTML = "";
    if (paintLabels) paintLabels.innerHTML = "";
    var fontSize = layout.length > 22 ? "4.6" : "5.6";
    layout.forEach(function (cell) {
      var pathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      pathEl.setAttribute("d", cell.d);
      pathEl.setAttribute("data-cell", String(cell.id));
      pathEl.setAttribute("stroke", "#2a2438");
      pathEl.setAttribute("stroke-width", "1.1");
      pathEl.setAttribute("stroke-linejoin", "round");
      pathEl.setAttribute("stroke-linecap", "round");
      if (paintSession.filled[cell.id]) {
        pathEl.setAttribute("fill", Paint.hex(Paint.colorName(paintSession.pictureIndex, cell.color)));
      } else {
        pathEl.setAttribute("fill", "#ffffff");
      }
      paintBlobs.appendChild(pathEl);
      if (paintSession.filled[cell.id]) {
        return;
      }
      var label = PaintProgress.draw(paintLabelsByPot[cell.color - 1], cell.lx ?? 50, cell.ly ?? 50, Number(fontSize));
      label.setAttribute("stroke", "#fff8ee");
      label.setAttribute("stroke-width", "0.85");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("data-cell", String(cell.id));
      if (paintLabels) paintLabels.appendChild(label);
      else paintBlobs.appendChild(label);
    });
    appendPictureInk(paintBlobs, Paint.pictureId(paintSession));
    var pots = Paint.palette(paintSession.pictureIndex);
    var used = {};
    layout.forEach(function (cell) {
      used[cell.color] = true;
    });
    paintPots.innerHTML = "";
    pots.forEach(function (name, i) {
      var n = i + 1;
      if (!used[n]) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "paint-pot";
      btn.disabled = !Paint.hasUnfilledColor(paintSession, n);
      if (paintSession.selectedColor === n) btn.classList.add("is-on");
      btn.style.background = Paint.hex(name);
      btn.dataset.color = String(n);
      var mark = paintLabelsByPot[i];
      btn.setAttribute("aria-label", btn.disabled ? mark.name + " complete" : "Paint " + mark.name);
      btn.setAttribute("aria-pressed", String(paintSession.selectedColor === n));
      if (btn.disabled) btn.textContent = "✓";
      else {
        var icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 20 20");
        icon.setAttribute("aria-hidden", "true");
        icon.appendChild(PaintProgress.draw(mark, 10, 10, 16));
        btn.appendChild(icon);
      }
      paintPots.appendChild(btn);
    });
    if (paintCue && kidHint) {
      kidHint.targets = paintTargets(paintCue.potId, paintCue.regionId);
      kidHint.targets.forEach(function (element) { element.classList.add("kid-hint-target"); });
    }
  }

  paintPots.addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest("[data-color]") : null;
    if (!btn || btn.disabled || !paintSession) return;
    var result = Paint.selectColor(paintSession, Number(btn.dataset.color));
    if (!result.ok) return;
    if (Number(btn.dataset.color) !== paintSession.selectedColor) ActivityTeaching.cancel();
    if (paintCue && Number(btn.dataset.color) !== paintCue.potId) clearKidHint();
    BeachPilot.touch(paintAttempt);
    paintSession = result.session;
    BeachSound.play("color", Number(btn.dataset.color));
    renderPaint();
  });

  function paintRegionForTap(event) {
    var node = event.target.closest ? event.target.closest("[data-cell]") : event.target;
    if (!node || !node.hasAttribute?.("data-cell")) return null;
    if (paintLabels.contains(node)) return Number(node.dataset.cell);
    if (!paintBlobs.contains(node)) return null;

    var screenPoint = new DOMPoint(event.clientX, event.clientY);
    var pointOn = function (path) { return screenPoint.matrixTransform(path.getScreenCTM().inverse()); };
    var targetPoint = pointOn(node);
    if (node.isPointInStroke(targetPoint)) {
      var sharedOutline = Array.from(paintBlobs.querySelectorAll("path[data-cell]")).some(function (path) {
        return path !== node && path.isPointInStroke(pointOn(path));
      });
      if (sharedOutline) return null;
    }
    return node.isPointInFill(targetPoint) ? Number(node.dataset.cell) : null;
  }

  function fillPaintRegion(event) {
    if (!paintSession?.selectedColor || paintSession.complete) return;
    var id = paintRegionForTap(event);
    if (!Number.isInteger(id) || paintSession.filled[id]) return;
    ActivityTeaching.cancel();
    var result = Paint.fill(paintSession, id);
    BeachPilot.event(paintAttempt, { action: "response", potId: paintSession.selectedColor, regionId: id }, result.session.complete);
    if (!result.session.complete && pilot) offerPaintTeaching(paintAttempt,"play-response");
    if (!result.ok) {
      BeachSound.play("retry");
      var path = paintBlobs.querySelector('path[data-cell="' + id + '"]');
      if (reduceMotion) {
        path.classList.add("paint-mismatch");
        window.setTimeout(function () { path.classList.remove("paint-mismatch"); }, 450);
      } else pulse(path, "wiggle");
      return;
    }
    if (paintCue?.regionId === id) clearKidHint();
    paintSession = result.session;
    BeachSound.play("paint");
    renderPaint();
    if (paintSession.complete) void finishPaint();
    else reactKid("nod", {});
  }

  document.getElementById("paint-page").addEventListener("click", fillPaintRegion);

  async function finishPaint() {
    var attempt = paintAttempt;
    paintRetry.disabled = true;
    var saved = !pilot || await BeachPilot.finish(attempt, "completed", {}, attempt?.id);
    if (paintAttempt !== attempt) return;
    paintRetry.disabled = false;
    paintRetry.hidden = saved;
    if (saved) {
      afterPicture(paintScreen);
      if (pilot) offerPaintTeaching(attempt, "play-finish");
    }
  }

  paintRetry.addEventListener("click", finishPaint);
  document.addEventListener("pilot-status", function (event) {
    pilotStatus.textContent = event.detail;
    pilotStatus.hidden = !event.detail;
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      pauseTimer(boardTransition);
      pauseTimer(kidHint?.foreground);
      if (activeGame === "tidy" && drag) finishPointer({ pointerId: drag.pointerId, type: "pointercancel" });
      BeachPilot.pause(paintAttempt);
      cancelPuzzleDrag();
      BeachPilot.pause(puzzleAttempt);
      BeachPilot.pause(pathAttempt);
      BeachPilot.pause(tidyAttempt);
    } else {
      resumeTimer(boardTransition);
      resumeTimer(kidHint?.foreground);
      if (!picturePicker.open) BeachPilot.resume(paintAttempt);
      BeachPilot.resume(puzzleAttempt);
      BeachPilot.resume(pathAttempt);
      BeachPilot.resume(tidyAttempt);
    }
  });

  function afterPicture(screen) {
    screen.classList.add("is-won");
    cheerEl.classList.add("is-paint");
    cheerWords.textContent = "What a picture!";
    playAgainLabel.textContent = "Pick a picture";
    show(cheerEl);
    celebrateKid();
    show(playAgainBtn);
    show(moreGamesBtn);
  }

  function sizeCrayonCanvas() {
    var dpr = window.devicePixelRatio || 1;
    var w = crayonPage.clientWidth;
    var h = crayonPage.clientHeight;
    if (w < 1 || h < 1) return;
    var width = Math.max(1, Math.floor(w * dpr));
    var height = Math.max(1, Math.floor(h * dpr));
    if (crayonCtx && crayonCanvas.width === width && crayonCanvas.height === height) return;
    crayonCanvas.width = width;
    crayonCanvas.height = height;
    crayonCtx = crayonCanvas.getContext("2d");
    redrawCrayon();
  }

  function clearCrayonCanvas() {
    crayonEndDraw();
    crayonStrokes = [];
    crayonErasing = false;
    sizeCrayonCanvas();
    redrawCrayon();
    updateCrayonTools();
  }

  // Store positions relative to the page so drawing and undo survive a resize.
  function crayonPoint(event) {
    var rect = crayonCanvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  function setCrayonBrush(stroke) {
    crayonCtx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
    crayonCtx.lineCap = "round";
    crayonCtx.lineWidth = crayonCanvas.width * (stroke.erase ? 0.085 : 0.06);
    crayonCtx.fillStyle = stroke.color;
    crayonCtx.strokeStyle = stroke.color;
  }

  function drawCrayonPoint(point, previous) {
    var width = crayonCanvas.width;
    var height = crayonCanvas.height;
    crayonCtx.beginPath();
    if (previous) {
      crayonCtx.moveTo(previous.x * width, previous.y * height);
      crayonCtx.lineTo(point.x * width, point.y * height);
      crayonCtx.stroke();
    } else {
      crayonCtx.arc(point.x * width, point.y * height, crayonCtx.lineWidth / 2, 0, Math.PI * 2);
      crayonCtx.fill();
    }
  }

  function redrawCrayon() {
    if (!crayonCtx) return;
    crayonCtx.clearRect(0, 0, crayonCanvas.width, crayonCanvas.height);
    crayonStrokes.forEach(function (stroke) {
      setCrayonBrush(stroke);
      stroke.points.forEach(function (point, index) {
        drawCrayonPoint(point, stroke.points[index - 1]);
      });
    });
  }

  function updateCrayonTools() {
    crayonEraser.setAttribute("aria-pressed", String(crayonErasing));
    crayonUndo.disabled = !crayonStrokes.length;
    crayonPots.querySelectorAll(".crayon-pot").forEach(function (pot) {
      var selected = !crayonErasing && Number(pot.dataset.color) === crayonSession.selectedColor;
      pot.classList.toggle("is-on", selected);
      pot.setAttribute("aria-pressed", String(selected));
    });
  }

  function renderCrayonPage() {
    if (!crayonBlobs || !crayonPots || !crayonSession) return;
    var layout = Paint.layout(crayonSession.pictureIndex);
    crayonBlobs.innerHTML = "";
    if (crayonLines) crayonLines.innerHTML = "";
    layout.forEach(function (cell) {
      var fillEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      fillEl.setAttribute("d", cell.d);
      fillEl.setAttribute("fill", "#ffffff");
      crayonBlobs.appendChild(fillEl);
      var lineEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      lineEl.setAttribute("d", cell.d);
      lineEl.setAttribute("fill", "none");
      lineEl.setAttribute("stroke", "#2a2438");
      lineEl.setAttribute("stroke-width", "1.1");
      lineEl.setAttribute("stroke-linejoin", "round");
      lineEl.setAttribute("stroke-linecap", "round");
      if (crayonLines) crayonLines.appendChild(lineEl);
    });
    if (crayonLines) appendPictureInk(crayonLines, Crayon.pictureId(crayonSession));
    var pots = Paint.palette(crayonSession.pictureIndex);
    var used = {};
    layout.forEach(function (cell) {
      used[cell.color] = true;
    });
    crayonPots.innerHTML = "";
    pots.forEach(function (name, i) {
      var n = i + 1;
      if (!used[n]) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "paint-pot crayon-pot";
      btn.style.background = Paint.hex(name);
      btn.dataset.color = String(n);
      btn.setAttribute("aria-label", name);
      crayonPots.appendChild(btn);
    });
  }

  function startCrayon(pictureIndex) {
    showActivity("crayon", crayonScreen);
    crayonEndDraw();
    crayonSession = Crayon.createSession({ pictureIndex: pictureIndex });
    crayonReceipt = null;
    crayonFrozen = null;
    crayonDone.querySelector("span").textContent = "Done";
    crayonScreen.querySelector("[data-pick-picture]").hidden = false;
    crayonScreen.querySelector("[data-back]").setAttribute("aria-label", "Games");
    crayonDone.disabled = false;
    crayonDone.hidden = false;
    crayonRetrySave.hidden = true;
    crayonShell.hidden = Crayon.pictureId(crayonSession) !== "shell";
    renderCrayonPage();
    clearCrayonCanvas();
  }

  function crayonStartDraw(event) {
    if (!crayonSession || crayonSession.complete || !crayonCtx || crayonPointer !== null || event.isPrimary === false || event.button !== 0) return;
    event.preventDefault();
    var point = crayonPoint(event);
    var color = Paint.colorName(crayonSession.pictureIndex, crayonSession.selectedColor);
    var stroke = { erase: crayonErasing, color: Paint.hex(color), points: [point] };
    crayonStrokes.push(stroke);
    crayonPointer = event.pointerId;
    crayonUndo.disabled = false;
    if (crayonCanvas.setPointerCapture && event.pointerId != null) {
      try {
        crayonCanvas.setPointerCapture(event.pointerId);
      } catch (err) {}
    }
    setCrayonBrush(stroke);
    drawCrayonPoint(point);
  }

  function crayonMoveDraw(event) {
    if (crayonPointer !== event.pointerId) return;
    event.preventDefault();
    var stroke = crayonStrokes[crayonStrokes.length - 1];
    var previous = stroke.points[stroke.points.length - 1];
    var point = crayonPoint(event);
    if (previous.x === point.x && previous.y === point.y) return;
    stroke.points.push(point);
    drawCrayonPoint(point, previous);
  }

  function crayonEndDraw(event) {
    if (crayonPointer === null || (event && crayonPointer !== event.pointerId)) return;
    if (event) event.preventDefault();
    crayonPointer = null;
  }

  crayonEraser.addEventListener("click", function () {
    if (!crayonSession || crayonSession.complete) return;
    crayonErasing = !crayonErasing;
    BeachSound.play("tap");
    updateCrayonTools();
  });

  crayonUndo.addEventListener("click", function () {
    if (!crayonSession || crayonSession.complete || !crayonStrokes.length) return;
    crayonEndDraw();
    crayonStrokes.pop();
    redrawCrayon();
    BeachSound.play("tap");
    updateCrayonTools();
  });

  if (crayonPots) {
    crayonPots.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-color]") : null;
      if (!btn || !crayonSession || crayonSession.complete) return;
      var result = Crayon.selectColor(crayonSession, Number(btn.dataset.color));
      if (!result.ok) return;
      crayonSession = result.session;
      crayonErasing = false;
      BeachSound.play("color", Number(btn.dataset.color));
      updateCrayonTools();
    });
  }

  crayonShell.addEventListener("click", function () { crayonShellDetail.showModal(); });

  function freezeCrayon() {
    var canvas = document.createElement("canvas");
    canvas.width = crayonCanvas.width;
    canvas.height = crayonCanvas.height;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(crayonCanvas, 0, 0);
    var serialize = new XMLSerializer();
    return { canvas: canvas, layers: [crayonBlobs, crayonLines].map(function (layer) {
      var copy = layer.cloneNode(true);
      copy.setAttribute("width", String(canvas.width));
      copy.setAttribute("height", String(canvas.height));
      return serialize.serializeToString(copy);
    }) };
  }

  async function saveCrayon(receipt, frozen) {
    crayonRetrySave.hidden = true;
    try {
      var images = await Promise.all(frozen.layers.map(async function (layer) {
        var image = new Image();
        image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(layer);
        await image.decode();
        return image;
      }));
      var canvas = document.createElement("canvas");
      canvas.width = frozen.canvas.width;
      canvas.height = frozen.canvas.height;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff8ee";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(images[0], 0, 0);
      ctx.drawImage(frozen.canvas, 0, 0);
      ctx.drawImage(images[1], 0, 0);
      if (!await BeachPilot.saveDrawing(receipt, canvas.toDataURL("image/png"))) throw new Error("Local save failed");
    } catch {
      if (crayonReceipt === receipt) crayonRetrySave.hidden = false;
    }
  }

  crayonRetrySave.addEventListener("click", function () {
    if (crayonReceipt && crayonFrozen) void saveCrayon(crayonReceipt, crayonFrozen);
  });

  crayonDone.addEventListener("click", async function () {
    if (!crayonSession || crayonDone.disabled || (crayonSession.complete && !crayonReceipt)) return;
    crayonEndDraw();
    crayonDone.disabled = true;
    crayonScreen.querySelector("[data-pick-picture]").hidden = true;
    if (!crayonSession.complete) {
      crayonSession = Crayon.done(crayonSession).session;
      if (pilot) {
        BeachPilot.touch(crayonVisit, true);
        crayonFrozen = freezeCrayon();
        crayonReceipt = BeachPilot.begin("crayon", {
          contentId: "page", evidence: { receipt: true, visitId: crayonVisit?.id }, durable: false
        });
      }
    }
    var receipt = crayonReceipt;
    var frozen = crayonFrozen;
    var saved = !pilot || await BeachPilot.finish(receipt, "completed", { activeMs: 0 }, receipt?.id);
    if (saved && receipt) void saveCrayon(receipt, frozen);
    if (crayonReceipt !== receipt || activeGame !== "crayon") return;
    crayonDone.disabled = false;
    crayonDone.hidden = saved;
    if (saved) {
      crayonScreen.querySelector("[data-back]").setAttribute("aria-label", "Games");
      afterPicture(crayonScreen);
    } else {
      crayonScreen.querySelector("[data-back]").setAttribute("aria-label", "More games");
      crayonDone.querySelector("span").textContent = "Retry finish";
    }
  });

  if (crayonCanvas) {
    crayonCanvas.addEventListener("pointerdown", crayonStartDraw);
    crayonCanvas.addEventListener("pointermove", crayonMoveDraw);
    crayonCanvas.addEventListener("pointerup", crayonEndDraw);
    crayonCanvas.addEventListener("pointercancel", crayonEndDraw);
    crayonCanvas.addEventListener("lostpointercapture", crayonEndDraw);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      crayonEndDraw();
      BeachPilot.pause(crayonVisit);
    } else BeachPilot.resume(crayonVisit);
  });
  window.setInterval(function () {
    if (!document.hidden) {
      BeachPilot.touch(crayonVisit, true);
      BeachPilot.touch(puzzleAttempt, true);
    }
  }, 10000);

  if (puzzleTidy) puzzleTidy.addEventListener("click", tidyPuzzle);
  if (puzzlePreview) puzzlePreview.addEventListener("click", openPuzzlePeek);
  if (puzzlePeekClose) puzzlePeekClose.addEventListener("click", closePuzzlePeek);
  if (puzzlePeek) puzzlePeek.addEventListener("close", maybeStartKidIdle);
  if (puzzlePeekDim) puzzlePeekDim.addEventListener("click", closePuzzlePeek);
  choosePuzzle.addEventListener("click", function () { puzzlePicker.showModal(); });
  buildPuzzleOptions();
  void puzzleArtwork.setAvatar(personalizedKid);
  new ResizeObserver(resizePuzzle).observe(puzzleField);

  window.addEventListener("resize", function () {
    if (crayonScreen && !crayonScreen.hidden) sizeCrayonCanvas();
  });

  paintKids();
  if (profile) {
    if (pilot) window.SnapdlyThemes?.enterMenu();
    if (pilot || fixedPlay) document.getElementById("choose-profile").href = "/?tablet=1";
    show(document.getElementById("choose-profile"));
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) window.location.reload();
    });
  }
  setMenuPick("tidy");
})();
