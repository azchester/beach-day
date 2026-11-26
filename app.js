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
  var personalizedKid = profile && profile.avatar;
  var KID_IDLE = personalizedKid || DEFAULT_KID;
  var KID_CELEBRATE = personalizedKid ? [personalizedKid] : [
    "assets/kid.png",
    "assets/kid-cele-1.png",
    "assets/kid-cele-2.png",
    "assets/kid-cele-3.png",
    "assets/kid-cele-2.png",
    "assets/kid-cele-3.png"
  ];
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
  var hintEl = document.getElementById("round-hint");
  var pathHint = document.getElementById("path-hint");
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
  var puzzleSession = null;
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
  var menuCrab = document.getElementById("menu-crab");
  var difficultyTitle = document.getElementById("difficulty-title");
  var difficultyButtons = difficultyPicker.querySelectorAll("[data-difficulty]");
  var difficultyClose = difficultyPicker.querySelector(".picker-close");
  var difficultySaveStatus = document.getElementById("difficulty-save-status");
  var difficultyLevels = ["easy", "medium", "hard"];
  var difficultyKeyPrefix = "beach-day.default-player.difficulty.";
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
    stopCelebrate();
    maybeStartKidIdle();
  }

  function closePuzzlePeek() {
    if (puzzlePeek) hide(puzzlePeek);
    maybeStartKidIdle();
  }

  function openPuzzlePeek() {
    if (!puzzleSession || !puzzlePeek || !puzzlePeekImg) return;
    puzzlePeekImg.src = Puzzle.pictureSrc(puzzleSession);
    show(puzzlePeek);
    stopKidIdle();
  }

  function peekOpen() {
    return puzzlePeek && !puzzlePeek.hidden;
  }

  function paintKids() {
    document.querySelectorAll("[data-kid]").forEach(function (el) {
      var img = document.createElement("img");
      img.className = "kid-art";
      img.alt = "";
      img.draggable = false;
      img.addEventListener("error", function () {
        if (personalizedKid && img.getAttribute("src") === personalizedKid) {
          personalizedKid = null;
          KID_IDLE = KID_THINK = KID_LOOK = DEFAULT_KID;
          KID_CELEBRATE = [DEFAULT_KID];
          setKidSrc(DEFAULT_KID);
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
    kidHint.bubble.textContent = "";
    kidHint.targets.forEach(function (el) {
      el.classList.remove("kid-hint-target");
    });
    kidHint = null;
  }

  function currentKidHint() {
    if (activeGame === "tidy" && !session.complete) {
      var id = selectedId || session.sandIds[0];
      var item = TidePool.itemById(session, id);
      var pool = session.pools.find(function (pool) {
        return TidePool.accepts(item, pool.id, session);
      });
      return {
        text: selectedId ? "Try this pool!" : "Match this one to its pool!",
        targets: [
          sandEl.querySelector('[data-id="' + id + '"]'),
          poolsEl.querySelector('[data-pool="' + pool.id + '"]')
        ]
      };
    }
    if (activeGame === "path") {
      var move = CrabPath.hintMove(pathSession);
      if (move) return {
        text: "Hop here!",
        targets: [pathBoard.querySelector('[data-x="' + move.x + '"][data-y="' + move.y + '"]')]
      };
    }
    return null;
  }

  function onKidTap(host, button) {
    if (host !== visibleKidHost() || !cheerEl.hidden || peekOpen() || drag || crayonPointer !== null) return;
    var bubble = host.querySelector(".kid-hint");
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
    kidHint = { bubble: bubble, targets: hint.targets, timer: window.setTimeout(clearKidHint, 5500) };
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
    btn.setAttribute("aria-label", item.label);
    btn.innerHTML = art(item.kind, item.variant, item.color);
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
    setMenuPick(menuPick || "tidy", false);
  }

  function showActivity(game, screen) {
    BeachSound.stopEffects();
    activeGame = game;
    drag = null;
    hide(menuScreen);
    [playScreen, pathScreen, puzzleScreen, paintScreen, crayonScreen].forEach(function (activity) {
      if (activity === screen) show(activity);
      else hide(activity);
    });
    hideCheer();
  }

  function placeMenuCrab(game) {
    if (!menuCrab || !menuScreen) return;
    var card = exhibits.querySelector('[data-game="' + game + '"]');
    var dx = BeachMenu.crabOffsetPx(
      menuScreen.getBoundingClientRect(),
      card ? card.getBoundingClientRect() : null
    );
    menuCrab.style.setProperty("--crab-x", dx + "px");
  }

  function setMenuPick(game, scuttle) {
    menuPick = game;
    [].forEach.call(exhibits.querySelectorAll(".exhibit"), function (btn) {
      var on = btn.dataset.game === game;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    placeMenuCrab(game);
    if (scuttle && !reduceMotion) {
      menuCrab.classList.remove("scuttle");
      void menuCrab.offsetWidth;
      menuCrab.classList.add("scuttle");
    }
  }

  function savedDifficulty(game) {
    if (difficultyChoices[game]) return difficultyChoices[game];
    if (profile) return null;
    try {
      var level = window.localStorage.getItem(difficultyKeyPrefix + game);
      if (difficultyLevels.indexOf(level) !== -1) return level;
    } catch (err) {
      // Play and remember choices for this page when storage is unavailable.
    }
    return null;
  }

  async function saveDifficulty(game, level) {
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
    if (difficultyPicker.open) return;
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
    var current = game === "paint" ? paintSession : crayonSession;
    pictureChoices.querySelectorAll("[data-picture-index]").forEach(function (button) {
      var selected = activeGame === game && current.pictureIndex === Number(button.dataset.pictureIndex);
      if (selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    picturePicker.showModal();
    picturePicker.scrollTop = 0;
  }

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

  function openGame(game) {
    if (pickerOpen()) return;
    if (pictureGames[game]) {
      showPicturePicker(game);
      return;
    }
    var level = savedDifficulty(game);
    if (level) startLeveledGame(game, level, false);
    else showDifficultyPicker(game, null);
  }

  exhibits.addEventListener("pointerenter", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (btn) setMenuPick(btn.dataset.game, true);
  }, true);

  exhibits.addEventListener("focusin", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (btn) setMenuPick(btn.dataset.game, true);
  });

  exhibits.addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest(".exhibit") : null;
    if (!btn) return;
    setMenuPick(btn.dataset.game, true);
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
      setMenuPick(games[at], true);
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
      pathSession = CrabPath.playAgain(pathSession);
      renderPath();
    } else {
      selectedId = null;
      session = TidePool.playAgain(session);
      renderTidy();
    }
  });

  function startTidy(difficulty, restartRound) {
    var roundIndex = restartRound ? session.roundIndex : 0;
    selectedId = null;
    session = TidePool.createSessionAt(roundIndex, { difficulty: difficulty });
    showActivity("tidy", playScreen);
    renderTidy();
  }

  function renderTidyHint() {
    var n = session.roundIndex + 1;
    var extra = session.twoRule ? " This pool wants orange shells." : "";
    hintEl.textContent = "Round " + n + " of " + TidePool.ROUND_COUNT + "." + extra;
  }

  function renderSand() {
    sandEl.innerHTML = "";
    session.sandIds.forEach(function (id) {
      var item = TidePool.itemById(session, id);
      var btn = pieceButton(item, false);
      if (item.id === selectedId) btn.classList.add("selected");
      sandEl.appendChild(btn);
      bindDrag(btn, item);
    });
  }

  function renderPools() {
    poolsEl.innerHTML = "";
    var round = TidePool.currentRound(session);
    round.pools.forEach(function (pool) {
      var el = document.createElement("div");
      el.className = "pool";
      el.dataset.pool = pool.id;
      var label = pool.picture === "orange-shell" ? "orange shells" : pool.label;
      el.innerHTML =
        '<div class="pool-art' + (pool.picture === "rock" ? " is-pair" : "") + '">' +
        poolPicture(pool.picture) +
        "</div>" +
        '<div class="pool-catch" data-catch="' +
        pool.id +
        '"></div>' +
        '<p class="pool-name">' +
        label +
        "</p>";
      var catcher = el.querySelector(".pool-catch");
      session.placed[pool.id].forEach(function (id) {
        var item = TidePool.itemById(session, id);
        catcher.appendChild(pieceButton(item, true));
      });
      poolsEl.appendChild(el);
    });
  }

  function renderTidy() {
    clearKidHint();
    renderTidyHint();
    renderSand();
    renderPools();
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
  }

  function tryDrop(itemId, poolEl) {
    if (!poolEl) return false;
    var result = TidePool.drop(session, itemId, poolEl.dataset.pool);
    session = result.session;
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

  function finishPointer(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    var btn = drag.btn;
    var id = drag.id;
    var moved = drag.moved;
    var canceled = event.type === "pointercancel";
    var poolEl = canceled ? null : poolFromPoint(event.clientX, event.clientY);
    drag = null;
    btn.classList.remove("dragging");
    btn.style.left = "";
    btn.style.top = "";
    btn.style.width = "";
    btn.style.height = "";

    if (canceled) {
      renderTidy();
    } else if (!moved) {
      selectedId = selectedId === id ? null : id;
      renderTidy();
    } else if (!tryDrop(id, poolEl)) {
      BeachSound.play("setDown");
      renderTidy();
    }
  }

  poolsEl.addEventListener("click", function (event) {
    if (!selectedId) return;
    var poolEl = event.target.closest ? event.target.closest("[data-pool]") : null;
    tryDrop(selectedId, poolEl);
  });

  function afterTidyRound() {
    selectedId = null;
    celebrateKid();
    if (session.roundIndex >= TidePool.ROUND_COUNT - 1) {
      cheerWords.textContent = "All tidy!";
      show(cheerEl);
      session = TidePool.advance(session);
      show(playAgainBtn);
      show(moreGamesBtn);
      return;
    }
    cheerTimer = window.setTimeout(function () {
      session = TidePool.advance(session);
      hideCheer();
      renderTidy();
    }, reduceMotion ? 650 : 1350);
  }

  function startPath(difficulty, restartRound) {
    var levelIndex = restartRound ? pathSession.levelIndex : 0;
    pathSession = CrabPath.createSessionAt(levelIndex, { difficulty: difficulty });
    showActivity("path", pathScreen);
    renderPath();
  }

  function renderPath() {
    clearKidHint();
    var level = CrabPath.currentLevel(pathSession);
    var moves = CrabPath.legalMoves(pathSession);
    var legal = {};
    moves.forEach(function (m) {
      legal[m.x + "," + m.y] = true;
    });
    pathHint.textContent =
      "Path " + (pathSession.levelIndex + 1) + " of " + CrabPath.PATH_COUNT + ". Tap a glowing square.";
    pathBoard.innerHTML = "";
    for (var y = 0; y < level.height; y++) {
      var row = document.createElement("div");
      row.className = "path-row";
      for (var x = 0; x < level.width; x++) {
        var type = CrabPath.cellAt(pathSession, x, y);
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

  pathBoard.addEventListener("click", function (event) {
    var tile = event.target.closest ? event.target.closest(".tile") : null;
    if (!tile || !pathSession || pathSession.complete) return;
    var x = Number(tile.dataset.x);
    var y = Number(tile.dataset.y);
    var result = CrabPath.step(pathSession, x, y);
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

  function afterPath() {
    celebrateKid();
    pathScreen.querySelector(".path-kid").classList.add("is-cheering");
    if (pathSession.levelIndex >= CrabPath.PATH_COUNT - 1) {
      cheerWords.textContent = "You found the bucket!";
      show(cheerEl);
      pathSession = CrabPath.advance(pathSession);
      show(playAgainBtn);
      show(moreGamesBtn);
      return;
    }
    cheerTimer = window.setTimeout(function () {
      pathSession = CrabPath.advance(pathSession);
      hideCheer();
      renderPath();
    }, reduceMotion ? 650 : 1350);
  }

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
      img.src = picture.src;
      img.alt = picture.name;
      img.draggable = false;
      img.loading = "lazy";
      button.appendChild(img);
      button.addEventListener("click", function () {
        puzzlePicker.close();
        dealPuzzle(activeDifficulty, index);
        choosePuzzle.focus();
      });
      puzzleOptions.appendChild(button);
    });
  }

  function fieldSize(field) {
    field = field || puzzleField.getBoundingClientRect();
    return { w: field.width, h: field.height, box: puzzleCell + puzzleTab * 2, cell: puzzleCell };
  }

  function resizePuzzle() {
    if (!puzzleSession || puzzleScreen.hidden) return;
    var field = puzzleField.getBoundingClientRect();
    if (!field.width || !field.height || (field.width === puzzleSize.w && field.height === puzzleSize.h)) return;

    if (drag && drag.kind === "jig") finishJig({ pointerId: drag.pointerId, type: "pointercancel" });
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

  function dealPuzzle(difficulty, pictureIndex) {
    showActivity("puzzle", puzzleScreen);
    closePuzzlePeek();
    puzzleSession = Puzzle.createSession({ difficulty: difficulty, pictureIndex: pictureIndex });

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
    var src = Puzzle.pictureSrc(puzzleSession);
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
      btn.setAttribute("aria-label", "piece");
      puzzleField.appendChild(btn);
      bindJigDrag(btn, id);
    }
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

    btn.addEventListener("pointermove", function (event) {
      if (peekOpen()) return;
      if (!drag || drag.kind !== "jig" || drag.pointerId !== event.pointerId) return;
      var dx = event.clientX - drag.x;
      var dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      drag.ids.forEach(function (pid) {
        drag.unclamped[pid] = { x: drag.starts[pid].x + dx, y: drag.starts[pid].y + dy };
        puzzlePos[pid] = { x: drag.unclamped[pid].x, y: drag.unclamped[pid].y };
      });
      var size = fieldSize();
      puzzlePos = PuzzleLayout.clampGroup(puzzlePos, drag.ids, size.box, size.w, size.h);
      applyPuzzlePos();
    });

    btn.addEventListener("pointerup", finishJig);
    btn.addEventListener("pointercancel", finishJig);
  }

  function finishJig(event) {
    if (!drag || drag.kind !== "jig" || drag.pointerId !== event.pointerId) return;
    var ids = drag.ids;
    var unclamped = drag.unclamped;
    var moved = drag.moved;
    drag = null;
    ids.forEach(function (pid) {
      var el = puzzleField.querySelector('[data-id="' + pid + '"]');
      if (el) el.classList.remove("dragging");
    });
    if (!moved || event.type === "pointercancel") return;
    var snapped = trySnapGroup(ids, unclamped);
    if (snapped) {
      reactKid("nod", { won: puzzleSession.complete });
    } else if (moved) {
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

  function trySnapGroup(ids, raw) {
    var i;
    var n;
    var nid;
    var neighbors;
    for (i = 0; i < ids.length; i++) {
      neighbors = Puzzle.neighbors(puzzleSession, ids[i]);
      for (n = 0; n < neighbors.length; n++) {
        nid = neighbors[n];
        if (ids.indexOf(nid) !== -1) continue;
        if (!Puzzle.canSnap(puzzleSession, ids[i], nid)) continue;
        var rcA = Puzzle.rowCol(puzzleSession, ids[i]);
        var rcB = Puzzle.rowCol(puzzleSession, nid);
        var from = unclampedPos(raw, ids[i]);
        // Use unclamped starts+dx/dy; a clamped draw pos would miss an off-field seat.
        var seat = PuzzleLayout.snapSeat(
          from,
          puzzlePos[nid],
          rcA.col - rcB.col,
          rcA.row - rcB.row,
          puzzleCell
        );
        if (!seat.ok) continue;
        var result = Puzzle.snap(puzzleSession, ids[i], nid);
        if (!result.ok) continue;
        puzzleSession = result.session;
        BeachSound.play("snap");
        var dx = seat.x - from.x;
        var dy = seat.y - from.y;
        ids.forEach(function (pid) {
          var p = unclampedPos(raw, pid);
          puzzlePos[pid] = { x: p.x + dx, y: p.y + dy };
        });
        var size = fieldSize();
        puzzlePos = PuzzleLayout.clampGroup(puzzlePos, groupIds(ids[0]), size.box, size.w, size.h);
        renderPuzzle();
        if (puzzleSession.complete) afterPuzzle();
        return true;
      }
    }
    return false;
  }

  function centerCompletedPuzzle() {
    var ids = [];
    var id;
    for (id = 0; id < puzzleSession.rows * puzzleSession.cols; id++) ids.push(id);
    var size = fieldSize();
    puzzlePos = PuzzleLayout.centerGroup(puzzlePos, ids, size.box, size.w, size.h, 300);
    applyPuzzlePos();
  }

  function afterPuzzle() {
    centerCompletedPuzzle();
    puzzleScreen.classList.add("is-won");
    cheerEl.classList.add("is-puzzle");
    cheerWords.textContent = "What a puzzle!";
    show(cheerEl);
    celebrateKid();
    show(playAgainBtn);
    show(moreGamesBtn);
  }

  function startPaint(pictureIndex) {
    showActivity("paint", paintScreen);
    paintSession = Paint.createSession({ pictureIndex: pictureIndex });
    renderPaint();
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
      var label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", String(cell.lx != null ? cell.lx : 50));
      label.setAttribute("y", String((cell.ly != null ? cell.ly : 50) + 0.35));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("dominant-baseline", "middle");
      label.setAttribute("font-family", "Tahoma, Nunito, sans-serif");
      label.setAttribute("font-size", fontSize);
      label.setAttribute("font-weight", "700");
      label.setAttribute("fill", "#1a1a1a");
      label.setAttribute("stroke", "#fff8ee");
      label.setAttribute("stroke-width", "0.85");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("data-cell", String(cell.id));
      label.textContent = String(cell.color);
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
      btn.setAttribute("aria-label", btn.disabled ? name + " complete" : "color " + n);
      btn.textContent = btn.disabled ? "✓" : String(n);
      paintPots.appendChild(btn);
    });
  }

  paintPots.addEventListener("click", function (event) {
    var btn = event.target.closest ? event.target.closest("[data-color]") : null;
    if (!btn || btn.disabled || !paintSession) return;
    var result = Paint.selectColor(paintSession, Number(btn.dataset.color));
    if (!result.ok) return;
    paintSession = result.session;
    BeachSound.play("color", Number(btn.dataset.color));
    renderPaint();
  });

  function fillPaintRegion(event) {
    var node = event.target.closest ? event.target.closest("[data-cell]") : event.target;
    if (!node || !node.getAttribute || !paintSession) return;
    var id = Number(node.getAttribute("data-cell"));
    if (id !== id) return;
    var result = Paint.fill(paintSession, id);
    if (!result.ok) {
      if (!paintSession.filled[id]) BeachSound.play("retry");
      pulse(paintBlobs.querySelector('path[data-cell="' + id + '"]'), "wiggle");
      return;
    }
    paintSession = result.session;
    BeachSound.play("paint");
    renderPaint();
    if (paintSession.complete) afterPicture(paintScreen);
    else reactKid("nod", {});
  }

  paintBlobs.addEventListener("click", fillPaintRegion);
  paintLabels.addEventListener("click", fillPaintRegion);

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

  if (crayonDone) {
    crayonDone.addEventListener("click", function () {
      if (!crayonSession || crayonSession.complete) return;
      crayonEndDraw();
      crayonSession = Crayon.done(crayonSession).session;
      afterPicture(crayonScreen);
    });
  }

  if (crayonCanvas) {
    crayonCanvas.addEventListener("pointerdown", crayonStartDraw);
    crayonCanvas.addEventListener("pointermove", crayonMoveDraw);
    crayonCanvas.addEventListener("pointerup", crayonEndDraw);
    crayonCanvas.addEventListener("pointercancel", crayonEndDraw);
    crayonCanvas.addEventListener("lostpointercapture", crayonEndDraw);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) crayonEndDraw();
  });

  if (puzzleTidy) puzzleTidy.addEventListener("click", tidyPuzzle);
  if (puzzlePreview) puzzlePreview.addEventListener("click", openPuzzlePeek);
  if (puzzlePeekClose) puzzlePeekClose.addEventListener("click", closePuzzlePeek);
  if (puzzlePeekDim) puzzlePeekDim.addEventListener("click", closePuzzlePeek);
  choosePuzzle.addEventListener("click", function () { puzzlePicker.showModal(); });
  buildPuzzleOptions();
  new ResizeObserver(resizePuzzle).observe(puzzleField);

  window.addEventListener("resize", function () {
    if (menuScreen && !menuScreen.hidden) placeMenuCrab(menuPick);
    if (crayonScreen && !crayonScreen.hidden) sizeCrayonCanvas();
  });

  paintKids();
  if (profile) {
    show(document.getElementById("choose-profile"));
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) window.location.reload();
    });
  }
  setMenuPick("tidy", false);
})();
