(function (root, factory) {
  "use strict";
  const picnic = factory();
  if (typeof module === "object" && module.exports) module.exports = picnic;
  else root.BeachPicnic = picnic;
})(globalThis, function () {
  "use strict";

  const ITEMS = ["plate", "cup", "fork", "napkin"];
  const SET = "picnic-set";
  const SERVE = "picnic-serve";
  const LAST = { [SET]: 6, [SERVE]: 4 };
  const GUESTS = ["crab", "shell", "castle", "starfish"];
  const PALETTE = { plate: "#ffd56a", cup: "#49bac1", fork: "#e9e5d6", napkin: "#ed826e" };
  const MAT = { width: 180, height: 105 };
  const setItems = {
    plate: { x: 103, y: 59, width: 54, height: 54 },
    cup: { x: 151, y: 36, width: 36, height: 45 },
    fork: { x: 60, y: 58, width: 20, height: 66 },
    napkin: { x: 29, y: 56, width: 34, height: 51 }
  };

  function circle() {
    return Array.from({ length: 32 }, (_, index) => {
      const angle = index * Math.PI / 16;
      return [Math.cos(angle) * 20, Math.sin(angle) * 20];
    });
  }

  const SILHOUETTES = {
    plate: circle(),
    cup: [[-13, -16], [13, -16], [12, -10], [18, -10], [18, 3], [9, 7], [8, 16], [-9, 16]],
    fork: [[-7, -28], [-4, -28], [-4, -18], [-2, -18], [-2, -28], [1, -28], [1, -18], [3, -18], [3, -28], [6, -28], [6, -11], [2, -7], [2, 28], [-2, 28], [-2, -7], [-7, -11]],
    napkin: [[-13, -20], [13, -20], [13, 20], [-13, 20]]
  };

  function orderedSample(items, count, random) {
    const candidates = [...items];
    const selected = [];
    while (selected.length < count) {
      const index = Math.floor(random() * candidates.length);
      selected.push(candidates.splice(index, 1)[0]);
    }
    return selected;
  }

  function seat(index, character, required, { reference = false, arrival = false } = {}) {
    const x = (index % 2) * 200 + 5;
    const y = Math.floor(index / 2) * 142 + 34;
    return {
      id: `seat-${index}`, character, reference, arrival, x, y,
      zones: ITEMS.map(item => ({
        ...setItems[item], x: x + setItems[item].x, y: y + setItems[item].y,
        id: `seat-${index}:${item}`, seatId: `seat-${index}`, item, reference,
        required: required.includes(item), occupied: !required.includes(item), attempts: 0
      }))
    };
  }

  function createBoard(activity, round, { mode = "ordinary", random = Math.random, bag = [], lastOrder, previousGuests } = {}) {
    if (!LAST[activity] || !Number.isInteger(round) || round < 1 || round > LAST[activity]) {
      throw new RangeError("Invalid picnic round");
    }
    let guidance;
    let seats;
    let nextBag = [...bag];
    if (activity === SET) {
      guidance = ["", "example", "dimmed", "outline", "none", "prefilled", "prefilled"][round];
      let required = ITEMS;
      if (round === 5) {
        if (!nextBag.length) nextBag = orderedSample(ITEMS, ITEMS.length, random);
        required = [nextBag.shift()];
      }
      if (round === 6) required = orderedSample(ITEMS, 1 + Math.floor(random() * ITEMS.length), random);
      seats = round === 1 ? [seat(0, "host", [], { reference: true }), seat(1, "", required)] : [seat(0, "host", required)];
    } else {
      guidance = round === 1 ? "example" : "none";
      const guests = round < 3 ? 1 : round === 3 ? 2 : 2 + Math.floor(random() * 2);
      const characters = ["host", ...orderedSample(GUESTS, guests, random)];
      if (previousGuests && characters.join() === previousGuests.join()) {
        // The host stays in place. Even a one-guest round can use a new guest.
        characters[1] = GUESTS.find(guest => !characters.includes(guest));
      }
      const prefilled = round < 3 ? [0] : round === 3 ? [0, 1] :
        orderedSample(characters.map((_, index) => index), Math.floor(random() * characters.length), random);
      seats = characters.map((character, index) => seat(index, character, prefilled.includes(index) ? [] : ITEMS, {
        reference: round < 4 && index === 0, arrival: round === 3 && index === 2
      }));
    }
    let order = orderedSample(ITEMS, ITEMS.length, random);
    if (lastOrder?.every((item, index) => item === order[index])) order = [...order.slice(1), order[0]];
    return { activity, round, mode, guidance, seats, order, nextBag, mistakes: 0, complete: false, hinted: new Set(), hintedRequests: 0, events: [] };
  }

  function zones(board) {
    return board.seats.flatMap(seat => seat.zones);
  }

  function area(points) {
    return Math.abs(points.reduce((sum, [x, y], index) => {
      const [nx, ny] = points[(index + 1) % points.length];
      return sum + x * ny - nx * y;
    }, 0)) / 2;
  }

  function clip(polygon, axis, edge, sense) {
    const result = [];
    for (const [index, current] of polygon.entries()) {
      const prior = polygon[(index + polygon.length - 1) % polygon.length];
      const inCurrent = (current[axis] - edge) * sense >= 0;
      const inPrior = (prior[axis] - edge) * sense >= 0;
      if (inPrior !== inCurrent) {
        const intersection = [...current];
        const other = 1 - axis;
        intersection[other] = prior[other] + (current[other] - prior[other]) * (edge - prior[axis]) / (current[axis] - prior[axis]);
        intersection[axis] = edge;
        result.push(intersection);
      }
      if (inCurrent) result.push(current);
    }
    return result;
  }

  function coverage(item, point, zone) {
    const shape = SILHOUETTES[item];
    const x = zone.x - point.x;
    const y = zone.y - point.y;
    const edges = [[0, x - zone.width / 2, 1], [0, x + zone.width / 2, -1], [1, y - zone.height / 2, 1], [1, y + zone.height / 2, -1]];
    const overlap = edges.reduce((polygon, cut) => clip(polygon, ...cut), shape);
    return area(overlap) / area(shape);
  }

  function targetAt(board, point) {
    return zones(board).find(zone =>
      Math.abs(zone.x - point.x) <= zone.width / 2 && Math.abs(zone.y - point.y) <= zone.height / 2
    );
  }

  function dragTarget(board, item, point) {
    let best = { zone: undefined, overlap: 0 };
    let overlapping = 0;
    for (const zone of zones(board)) {
      const overlap = coverage(item, point, zone);
      if (overlap > 0) overlapping++;
      if (overlap > best.overlap) best = { zone, overlap };
    }
    return { ...best, ambiguous: overlapping > 1 };
  }

  function hint(board, item) {
    const empty = zones(board).filter(zone => !zone.occupied);
    const zone = empty.find(target => target.item === item) || empty[0];
    board.hintedRequests++;
    if (zone) board.hinted.add(zone.id);
    const event = { action: "hint", shown: Boolean(zone) };
    if (zone) Object.assign(event, { item: zone.item, zoneId: zone.id, seatId: zone.seatId });
    board.events.push(event);
    return event;
  }

  function place(board, item, point, input) {
    if (board.complete || !ITEMS.includes(item)) return null;
    if (input === "cancel") {
      const event = { action: "placement", item, input: "drag", result: "canceled" };
      board.events.push(event);
      return event;
    }
    const tapZone = input === "tap" ? targetAt(board, point) : null;
    const drag = input === "drag" ? dragTarget(board, item, point) : null;
    const zone = tapZone || drag?.zone;
    const overlap = input === "drag" ? drag.overlap : zone && coverage(item, zone, zone);
    let result = "off-zone";
    if (zone?.occupied) result = zone.reference ? "reference" : "occupied";
    else if (zone && zone.item !== item) result = "wrong-item";
    else if (zone) result = overlap >= 0.75 - Number.EPSILON ? "accepted" : "insufficient-overlap";
    const event = { action: "placement", item, input, result, ...(drag?.ambiguous && {ambiguous:true}) };
    if (zone) {
      event.seatId = zone.seatId;
      event.zoneId = zone.id;
      if (zone.occupied && board.activity === SERVE) {
        event.completeSeat = board.seats.some(seat => seat.id === zone.seatId &&
          seat.zones.every(target => target.occupied));
      } else if (!zone.occupied) {
        zone.attempts++;
        event.response = zone.attempts;
        event.assisted = board.hinted.has(zone.id);
      }
    }
    if (result === "accepted") {
      zone.occupied = true;
      event.corrected = zone.attempts > 1;
      board.complete = zones(board).every(target => target.occupied);
    } else board.mistakes++;
    board.events.push(event);
    return event;
  }

  function boardEvidence(board) {
    const required = zones(board).filter(zone => zone.required);
    const placements = board.events.filter(event => event.result === "accepted");
    const firstGuest = board.seats.find(seat => seat.character && seat.character !== "host" && seat.zones.some(zone => zone.required));
    return {
      opportunities: required.length, accepted: placements.length, mistakes: board.mistakes,
      hints: board.hinted.size, hintRequests: board.hintedRequests,
      clean: board.complete && board.mistakes === 0, guidance: board.guidance,
      independent: placements.filter(event => event.response === 1 && !event.assisted).length,
      requiredZones: required.map(zone => zone.id),
      seats: board.seats.map(seat => ({
        id: seat.id, character: seat.character || "practice", arrival: seat.arrival,
        startsComplete: !seat.zones.some(zone => zone.required)
      })),
      guests: board.seats.map(seat => seat.character).filter(Boolean),
      guestExemplar: firstGuest?.character, guestSeatId: firstGuest?.id, basketOrder: [...board.order],
      seatsCompleted: board.seats.filter(seat => seat.zones.some(zone => zone.required) && seat.zones.every(zone => zone.occupied)).map(seat => seat.id)
    };
  }

  function applyBoard(run, visit, board) {
    const evidence = boardEvidence(board);
    if (board.mode !== "ordinary" || !evidence.clean) return { cleared: false, finished: false };
    visit.clean++;
    if (visit.clean !== 3) return { cleared: false, finished: false };
    const round = board.round;
    run.cleared.add(round);
    if (round < LAST[board.activity]) run.unlocked.add(round + 1);
    const finished = !run.finished && round === LAST[board.activity] && run.cleared.size === round;
    if (finished) run.finished = true;
    return { cleared: true, finished };
  }

  async function runId(childId, activity, number) {
    const payload = new TextEncoder().encode(`snapdly:picnic:${childId}:${activity}:${number}`);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", payload));
    digest[6] = (digest[6] & 15) | 128;
    digest[8] = (digest[8] & 63) | 128;
    const hex = Array.from(digest.slice(0, 16), value => value.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  return { ITEMS, SET, SERVE, LAST, MAT, PALETTE, SILHOUETTES, createBoard, zones, coverage, targetAt, dragTarget, hint, place, boardEvidence, applyBoard, runId };
});
