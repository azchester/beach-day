(function (root, factory) {
  "use strict";
  const tidy = factory();
  if (typeof module === "object" && module.exports) module.exports = tidy;
  else root.TidyPilot = tidy;
})(globalThis, function () {
  "use strict";

  const ROUND_COUNT = 4;
  const ACHIEVEMENT_SLOTS = [1, 2, 3];
  const PAIRS = [["kind", "color"], ["kind", "size"], ["color", "size"]];
  const axes = { kind: ["rock", "sandcastle", "shell"], color: ["orange", "blue"], size: ["big", "small"] };
  const pieces = [
    ["rock-speckled-gray", "rock-barnacle-gray", "sandcastle-keep-sand", "sandcastle-turret-sand", "shell-spiral-cream", "shell-clam-peach"],
    ["rock-barnacle-gray", "rock-speckled-gray", "sandcastle-drip-sand", "sandcastle-cone-sand", "shell-conch-peach", "shell-cowrie-peach"]
  ];
  const colors = ["orange", "blue", "orange", "blue", "orange", "blue"];
  const sizes = ["big", "small", "small", "big", "big", "small"];

  const collections = pieces.map((images, version) => images.map((source, index) => {
    const kind = axes.kind[Math.floor(index / 2)];
    const variant = source.split("-")[1];
    const id = `collection-${version + 1}-${kind}-${variant}`;
    return {
      id, kind, label: kind, variant, source, color: colors[index], size: sizes[index],
      art: `assets/tidy/${id}.png`
    };
  }));

  function shuffled(items, random) {
    const source = [...items];
    const result = [];
    while (source.length) result.push(source.splice(Math.floor(random() * source.length), 1)[0]);
    return result;
  }

  function savedPairOrder(childId) {
    let seed = 2166136261;
    for (const character of childId || "guest") seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
    return shuffled(PAIRS, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    });
  }

  function allowed(criteria, item) {
    return Object.entries(criteria).every(([key, value]) => item[key] === value);
  }

  function makePools(attributes, range = axes) {
    return attributes.reduce((pools, axis) => pools.flatMap(pool => range[axis].map(value => ({ ...pool, [axis]: value }))), [{}]).map(criteria => {
      const id = Object.values(criteria).join("-");
      return { id, criteria, label: Object.values(criteria).join(" "), picture: criteria.kind };
    });
  }

  function template(circuit, roundIndex) {
    const rules = [["kind"], ["color"], ["size"], circuit.pair];
    return { attributes: rules[roundIndex], pools: makePools(rules[roundIndex]) };
  }

  function practiceItems(collection, attributes, firstMismatch) {
    const anchor = collection.find(item => item.id === firstMismatch) || collection[0];
    const choices = {};
    for (const attribute of attributes) {
      choices[attribute] = [anchor[attribute], axes[attribute].find(value => value !== anchor[attribute])];
    }
    const pools = makePools(attributes, choices);
    const items = pools.map(pool => allowed(pool.criteria, anchor) ? anchor : collection.find(item => allowed(pool.criteria, item)));
    if (items.some(item => !item)) throw new Error("Tidy practice has an unmatched pool");
    return { items, pools };
  }

  function board(circuit, roundIndex, misses = 0, practice = false, firstMismatch, random = Math.random, role = "regular") {
    const { attributes, pools: regularPools } = template(circuit, roundIndex);
    const { items, pools } = practice ? practiceItems(circuit.collection, attributes, firstMismatch) :
      { items: circuit.collection, pools: regularPools };
    const sandIds = shuffled(items.map(item => item.id), random);
    const firstItem = items.find(item => item.id === sandIds[0]);
    const practiceHint = practice ? { itemId: firstItem.id, poolId: pools.find(pool => allowed(pool.criteria, firstItem)).id } : null;
    return {
      ...circuit, roundIndex, attributes, items, pools, sandIds, practice, practiceHint, misses, role,
      trayOrder: sandIds, hintDisplays: Number(practice),
      placed: Object.fromEntries(pools.map(pool => [pool.id, []])),
      hinted: practiceHint ? [practiceHint.itemId] : [], cancellations: 0,
      complete: false, mistakes: 0, firstMismatch: null, matchup: {}, firstErrors: { independent: 0, assisted: 0 },
      circuitComplete: false, groupComplete: false
    };
  }

  function createSession({ childId = "guest", group = 1, creditedSlots = [], random = Math.random, previousCollection } = {}) {
    const circuit = ACHIEVEMENT_SLOTS.find(slot => !creditedSlots.includes(slot)) || 1;
    // A profile sees the same first-three pair order on both devices.
    const pair = group === 1 ? savedPairOrder(childId)[circuit - 1] : shuffled(PAIRS, random)[0];
    const suggested = ((group - 1) * 3 + circuit - 1) % collections.length;
    const collectionIndex = suggested === previousCollection ? (suggested + 1) % collections.length : suggested;
    return board({
      childId, group, creditedSlots, circuit, collectionIndex, pair, collection: collections[collectionIndex],
      collectionId: `collection-${collectionIndex + 1}`
    }, 0, 0, false, null, random);
  }

  function itemById(session, id) {
    return session.items.find(item => item.id === id);
  }

  function accepts(item, poolId, session) {
    const pool = session.pools.find(entry => entry.id === poolId);
    return Boolean(item && pool && allowed(pool.criteria, item));
  }

  function currentRound(session) {
    return { id: session.roundIndex + 1, items: session.items, pools: session.pools };
  }

  function drop(session, itemId, poolId) {
    if (session.complete || !session.sandIds.includes(itemId) || !session.pools.some(pool => pool.id === poolId)) {
      return { ok: false, outcome: "canceled", session };
    }
    const item = itemById(session, itemId);
    const pool = session.pools.find(entry => entry.id === poolId);
    const matching = Object.keys(pool.criteria).filter(key => pool.criteria[key] === item[key]);
    const response = (session.matchup[itemId] || 0) + 1;
    const matchup = { ...session.matchup, [itemId]: response };
    const assisted = session.hinted.includes(itemId);
    if (!accepts(item, poolId, session)) {
      return { ok: false, outcome: "mismatch", matching, response, assisted,
        session: { ...session, matchup, mistakes: session.mistakes + 1,
          firstErrors: response === 1 ? { ...session.firstErrors,
            [assisted ? "assisted" : "independent"]: session.firstErrors[assisted ? "assisted" : "independent"] + 1 } : session.firstErrors,
          firstMismatch: session.firstMismatch || itemId } };
    }
    const sandIds = session.sandIds.filter(id => id !== itemId);
    const complete = sandIds.length === 0;
    const circuitComplete = complete && session.roundIndex === ROUND_COUNT - 1 && !session.mistakes && !session.practice;
    const groupComplete = circuitComplete && new Set([...session.creditedSlots, session.circuit]).size === 3;
    const placed = { ...session.placed, [poolId]: [...session.placed[poolId], itemId] };
    return { ok: true, outcome: "correct", matching, response, assisted, corrected: response > 1, session: {
      ...session, matchup, sandIds, placed, complete, circuitComplete, groupComplete
    } };
  }

  function hint(session, selectedItemId) {
    if (session.complete) return null;
    const itemId = session.sandIds.includes(selectedItemId) ? selectedItemId : session.sandIds[0];
    const item = itemById(session, itemId);
    const pool = session.pools.find(entry => accepts(item, entry.id, session));
    if (!pool) return null;
    return {
      itemId, poolId: pool.id,
      session: { ...session, hintDisplays: session.hintDisplays + 1,
        hinted: session.hinted.includes(itemId) ? session.hinted : [...session.hinted, itemId] }
    };
  }

  function cancelPlacement(session) {
    return session.complete ? session : { ...session, cancellations: session.cancellations + 1 };
  }

  function evidence(session) {
    const accepted = Object.values(session.placed).flat();
    const counts = { firstIndependent: 0, firstAssisted: 0, independentCorrections: 0, assistedCorrections: 0 };
    for (const id of accepted) {
      const assisted = session.hinted.includes(id);
      if (session.matchup[id] === 1) counts[assisted ? "firstAssisted" : "firstIndependent"]++;
      else counts[assisted ? "assistedCorrections" : "independentCorrections"]++;
    }
    return {
      collectionId: session.collectionId, attributes: session.attributes, group: session.group,
      circuit: session.circuit, round: session.roundIndex + 1, practice: session.practice,
      practiceCue: session.practiceHint, opportunities: session.items.length, accepted: accepted.length,
      attempted: Object.keys(session.matchup).length, hints: session.hintDisplays,
      pair: session.pair, pairOrder: session.group === 1 ? savedPairOrder(session.childId) : [],
      trayOrder: session.trayOrder, pools: session.pools.map(pool => pool.id),
      role: session.role, missesBefore: session.misses,
      ...(session.role === "regular" && session.roundIndex > 0 ? {
        previousRule: template(session, session.roundIndex - 1).attributes
      } : {}),
      ...(session.complete ? {
        missesAfter: session.practice || !session.mistakes ? 0 : session.misses + 1,
        transition: session.practice ? "return-from-practice" : !session.mistakes ?
          session.circuitComplete ? "circuit-complete" : "advance" : session.misses ? "practice" : "retry"
      } : {}),
      mistakes: session.mistakes, cancellations: session.cancellations, firstIndependentErrors: session.firstErrors.independent,
      firstAssistedErrors: session.firstErrors.assisted, ...counts
    };
  }

  function nextCircuit(session, random) {
    let { group, creditedSlots } = session;
    if (session.groupComplete) {
      group++;
      creditedSlots = [];
    } else if (session.circuitComplete) {
      creditedSlots = [...creditedSlots, session.circuit];
    }
    return createSession({ childId: session.childId, group, creditedSlots, random, previousCollection: session.collectionIndex });
  }

  function advance(session, random = Math.random) {
    if (!session.complete) return session;
    if (session.circuitComplete) return nextCircuit(session, random);
    const { childId, group, circuit, creditedSlots, collection, collectionId, collectionIndex, pair } = session;
    const base = { childId, group, circuit, creditedSlots, collection, collectionId, collectionIndex, pair };
    if (session.practice) return board(base, session.roundIndex, 0, false, null, random, "retry-after-practice");
    if (!session.mistakes) return board(base, session.roundIndex + 1, 0, false, null, random);
    return board(base, session.roundIndex, session.misses + 1, session.misses >= 1, session.firstMismatch, random, session.misses >= 1 ? "practice" : "retry");
  }

  function playAgain(session, random = Math.random) {
    return nextCircuit(session, random);
  }

  return { ROUND_COUNT, PAIRS, collections, makePools, savedPairOrder, createSession, currentRound, itemById, accepts, drop, hint, cancelPlacement, evidence, advance, playAgain };
});
