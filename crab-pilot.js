(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory(require("./crab-boards"));
  else root.CrabPilot = factory(root.CrabBoards);
})(globalThis, function (collection) {
  "use strict";

  const WIDTH = 6;
  const HEIGHT = 4;
  const COUNT = WIDTH * HEIGHT;
  const PATH_COUNT = 9;
  const center = [8, 9, 14, 15];
  const edge = Array.from({ length: COUNT }, (_, cell) => cell).filter(cell => {
    const { x, y } = point(cell);
    return x === 0 || y === 0 || x === WIDTH - 1 || y === HEIGHT - 1;
  });
  const adjacent = Array.from({ length: COUNT }, (_, cell) => {
    const { x, y } = point(cell);
    return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) =>
      a >= 0 && a < WIDTH && b >= 0 && b < HEIGHT
    ).map(([a, b]) => b * WIDTH + a);
  });

  function point(cell) {
    return { x: cell % WIDTH, y: Math.floor(cell / WIDTH) };
  }

  function blocked(list) {
    return list.reduce((bits, cell) => bits | (1 << cell), 0);
  }

  function route(start, goal, mask) {
    const parents = Array(COUNT).fill(-1);
    parents[start] = start;
    const cells = [start];
    for (let index = 0; index < cells.length; index++) {
      const current = cells[index];
      if (current === goal) {
        const result = [goal];
        while (result.at(-1) !== start) result.push(parents[result.at(-1)]);
        return result.reverse();
      }
      for (const neighbor of adjacent[current]) {
        if (parents[neighbor] !== -1 || mask & (1 << neighbor)) continue;
        parents[neighbor] = current;
        cells.push(neighbor);
      }
    }
    return null;
  }

  function eraseLoops(moves) {
    const unique = [];
    for (const cell of moves) {
      const prior = unique.indexOf(cell);
      if (prior < 0) unique.push(cell);
      else unique.splice(prior + 1);
    }
    return unique;
  }

  function choose(items, random) {
    return items[Math.floor(random() * items.length)];
  }

  function chooseOpening(layout, check, random) {
    const choices = collection.openings[layout];
    const hard = check ? choices.filter(board => board.check) : [];
    return choose(hard.length ? hard : choices, random);
  }

  function openBoard(levelIndex, opening, oldObstacles, pair, readiness, random, second) {
    const obstacleList = pair.length ? pair : opening.obstacles;
    const obstacleTerrain = Object.fromEntries(obstacleList.map(cell => [cell, random() < 0.28 ? "water" : "rock"]));
    const obstacles = { ...oldObstacles, ...obstacleTerrain };
    const mask = blocked(Object.keys(obstacles).map(Number));
    const shortest = route(opening.start, opening.goal, mask).length - 1;
    const { x: sx, y: sy } = point(opening.start);
    const { x: gx, y: gy } = point(opening.goal);
    const pending = readiness.pending;
    const hardCheck = Boolean(pending && levelIndex % 3 && shortest >= 9 && shortest > Math.abs(sx - gx) + Math.abs(sy - gy));
    if (hardCheck) readiness = { streak: [], pending: false };
    return {
      levelIndex, opening, second, obstacles, mask, shortest, hardCheck, readiness,
      selectedPair: pair, attemptLinks: hardCheck ? pending : [],
      width: WIDTH, height: HEIGHT, start: point(opening.start), goal: point(opening.goal),
      crab: point(opening.start), current: opening.start, moves: [opening.start], obstacleTaps: 0,
      invalidTaps: 0, ignoredTaps: 0, revisits: 0,
      hintCount: 0, guided: false, guidedSteps: 0, helpEvents: 0, cue: null, complete: false
    };
  }

  function createSessionAt(levelIndex, { random = Math.random, readiness = { streak: [], pending: false } } = {}) {
    const opening = chooseOpening(0, false, random);
    return openBoard(0, opening, {}, [], readiness, random);
  }

  function currentLevel(session) {
    return { width: WIDTH, height: HEIGHT, start: session.start, goal: session.goal };
  }

  function cellAt(session, x, y) {
    const index = y * WIDTH + x;
    return session.obstacles[index] || (index === session.opening.goal ? "goal" : "sand");
  }

  function upcoming(session) {
    return route(session.current, session.opening.goal, session.mask)?.[1];
  }

  function hintMove(session) {
    const next = upcoming(session);
    return next === undefined ? null : point(next);
  }

  function legalMoves(session) {
    if (session.complete) return [];
    if (session.guided) return [hintMove(session)].filter(Boolean);
    return adjacent[session.current].filter(cell => !(session.mask & (1 << cell))).map(point);
  }

  function requestHint(session) {
    const origin = session.current;
    if (session.complete || session.guided || session.cue !== null) {
      return { session, shown: false, origin, target: upcoming(session), guidanceCount: session.helpEvents };
    }
    const cue = upcoming(session);
    if (cue === undefined) return { session, shown: false, origin, guidanceCount: session.helpEvents };
    const helpEvents = session.helpEvents + 1;
    return { session: { ...session, cue: helpEvents >= 3 ? null : cue, helpEvents, hintCount: session.hintCount + 1, guided: helpEvents >= 3 },
      shown: true, origin, target: cue, guidanceCount: helpEvents };
  }

  function clearHint(session) {
    return session?.cue !== null && session?.cue !== undefined ? { ...session, cue: null } : session;
  }

  function step(session, x, y, allowAutomaticGuidance = true) {
    if (session.complete || x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return { ok: false, session, outcome: "ignored" };
    const target = y * WIDTH + x;
    const obstacle = Boolean(session.obstacles[target]);
    const neighbor = adjacent[session.current].includes(target);
    const counted = !session.guided && obstacle && neighbor;
    const observation = { origin: session.current, target, targetKind: target === session.opening.goal ? "bucket" : cellAt(session, x, y),
      adjacent: neighbor, mode: session.guided ? "guided" : "regular" };
    if (!legalMoves(session).some(move => move.x === x && move.y === y)) {
      const helpEvents = session.helpEvents + Number(counted);
      return { ok: false, ...observation, guidanceCount: helpEvents,
        outcome: session.guided ? "guided-ignored" : obstacle ? "obstacle" : "invalid",
        session: { ...session, helpEvents, obstacleTaps: session.obstacleTaps + Number(!session.guided && obstacle),
          invalidTaps: session.invalidTaps + Number(!session.guided && !obstacle), ignoredTaps: session.ignoredTaps + Number(session.guided),
          cue: allowAutomaticGuidance && helpEvents >= 3 ? null : session.cue,
          guided: session.guided || (allowAutomaticGuidance && helpEvents >= 3) } };
    }
    const revisit = session.moves.includes(target);
    const result = { ...session, current: target, crab: point(target), moves: [...session.moves, target], revisits: session.revisits + Number(revisit),
      cue: null, guidedSteps: session.guidedSteps + Number(session.guided), complete: target === session.opening.goal };
    return { ok: true, ...observation, guidanceCount: session.helpEvents,
      followedCue: session.guided || target === session.cue, outcome: "moved", revisit, session: result };
  }

  function evidence(session) {
    const { levelIndex, opening, shortest, guided, obstacleTaps, invalidTaps, ignoredTaps, revisits, guidedSteps, hardCheck, complete } = session;
    const moves = session.moves.length - 1;
    const assisted = guided || session.hintCount > 0;
    return {
      layout: Math.floor(levelIndex / 3) + 1, round: levelIndex + 1,
      role: hardCheck ? "check" : levelIndex % 3 ? "detour" : "opening", width: WIDTH, height: HEIGHT,
      startCell: opening.start, goalCell: opening.goal, entranceCell: opening.entrance, finalCell: session.current,
      shortest, moves, hints: session.hintCount, guided, guidedSteps, obstacleTaps, invalidTaps, ignoredTaps, revisits,
      hardCheck, ...(complete ? { extraMoves: moves - shortest } : {}),
      ...(hardCheck ? { checkOutcome: !complete ? "incomplete" : assisted ? "supported" : "passed" } : {}),
      obstacles: Object.entries(session.obstacles).map(([cell, type]) => ({ cell: Number(cell), type,
        origin: session.selectedPair.includes(Number(cell)) ? "added" : levelIndex % 3 ? "carried" : "opening" })),
      startDistance: Math.abs(session.start.x - session.goal.x) + Math.abs(session.start.y - session.goal.y),
      entranceBlockers: opening.entrance == null ? [] : adjacent[opening.goal].filter(cell => cell !== opening.entrance),
      routeBlocks: session.routeBlocks || [],
      ...(session.deferred ? { deferredCheck: session.deferred } : {}),
      ...(complete ? { support: guided ? "guided" : assisted ? "avatar" : "independent" } : {}),
      ...(levelIndex % 3 && complete && !hardCheck ? { detourConditions: detourConditions(session) } : {}),
      checkAttempts: [...session.attemptLinks]
    };
  }

  function detourConditions(session) {
    return { uniqueRoute: session.revisits === 0, independent: session.hintCount === 0 && !session.guided,
      noObstacleTaps: session.obstacleTaps === 0, withinTwoMoves: session.moves.length - 1 <= session.shortest + 2 };
  }

  function guidedCue(session) {
    if (!session.guided || session.complete) return null;
    const remaining = route(session.current, session.opening.goal, session.mask);
    return { origin: session.current, target: remaining[1], remaining: remaining.length - 1 };
  }

  function recordDetour(session, attemptId) {
    if (!session.complete || session.levelIndex % 3 === 0 || session.hardCheck || session.readiness.pending) return session;
    const qualifies = Object.values(detourConditions(session)).every(Boolean);
    const streak = qualifies ? [...session.readiness.streak, attemptId].filter(Boolean).slice(-2) : [];
    if (!streak.length && !session.readiness.streak.length) return session;
    return { ...session, readiness: { streak, pending: streak.length === 2 ? streak : false } };
  }

  function advance(session, random = Math.random) {
    const next = session.levelIndex + 1;
    if (!session.complete || next >= PATH_COUNT) return session;
    if (next % 3 === 0) {
      const opening = chooseOpening(Math.floor(next / 3), session.readiness.pending, random);
      return openBoard(next, opening, {}, [], session.readiness, random);
    }
    const trappedRoute = new Set(eraseLoops(session.moves).slice(1, -1));
    const options = next % 3 === 1 ? session.opening.next : session.second.next;
    const candidates = options.filter(option => option.pair.some(cell => trappedRoute.has(cell)));
    const harder = session.readiness.pending ? candidates.filter(option => option.hard) : [];
    const selected = choose(harder.length ? harder : candidates, random);
    if (!selected) throw new Error("Missing certified Crab Path transition");
    const board = openBoard(next, session.opening, session.obstacles, selected.pair, session.readiness, random, selected);
    board.routeBlocks = selected.pair.filter(cell => trappedRoute.has(cell));
    if (session.readiness.pending && !board.hardCheck) board.deferred = [...session.readiness.pending];
    return board;
  }

  function playAgain(session, random = Math.random) {
    return createSessionAt(0, { random, readiness: session.readiness });
  }

  return { PATH_COUNT, WIDTH, HEIGHT, guidedCue, center, edge, adjacent, point, blocked, route, eraseLoops, createSessionAt,
    currentLevel, cellAt, legalMoves, requestHint, clearHint, hintMove, step, evidence, advance, playAgain, recordDetour };
});
