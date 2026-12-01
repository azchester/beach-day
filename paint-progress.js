(function (root) {
  "use strict";

  const sets = {
    numbers: [..."12345678"].map(id => [id, id, id]),
    letters: [..."ABCDEFGH"].map(id => [id, id, id]),
    shapes: [
      ["circle", "●", "circle"], ["oval", "⬮", "oval"], ["semicircle", "◓", "semicircle"],
      ["triangle", "▲", "triangle"], ["square", "■", "square"], ["rectangle", "▬", "long rectangle"],
      ["trapezoid", "⏢", "trapezoid"], ["hexagon", "⬢", "hexagon"]
    ],
    symbols: [
      ["club", "♣", "club"], ["heart", "♥", "heart"], ["spade", "♠", "spade"],
      ["diamond", "♦", "diamond"], ["star", "★", "star"], ["note", "♪", "musical note"],
      ["smiley", "☺", "smiley face"], ["plus", "+", "plus sign"]
    ]
  };
  const LABELS = Object.fromEntries(Object.entries(sets).map(([type, labels]) => [
    type, labels.map(([id, glyph, name]) => ({ type, id, glyph, name }))
  ]));
  const types = Object.keys(LABELS);

  function sample(values, count, random) {
    const remaining = values.slice();
    return Array.from({ length: count }, () => remaining.splice(Math.floor(random() * remaining.length), 1)[0]);
  }

  function singleType(childId, count) {
    if (count === 0) return "numbers";
    let hash = 2166136261;
    for (const char of childId + ":" + count) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return types[1 + (hash >>> 0) % 3];
  }

  function stageFor(counts) {
    if ((counts.one || 0) < 3) return "one";
    return (counts.two || 0) < 2 ? "two" : "random";
  }

  function deal(childId, counts = {}, random = Math.random) {
    const stage = stageFor(counts);
    if (stage === "one") return { stage, labels: LABELS[singleType(childId, counts.one || 0)].slice() };
    if (stage === "two") {
      const pool = sample(types, 2, random).flatMap(type => sample(LABELS[type], 4, random));
      return { stage, labels: sample(pool, 8, random) };
    }
    const required = types.flatMap(type => sample(LABELS[type], 1, random));
    const remaining = Object.values(LABELS).flat().filter(label => !required.includes(label));
    return { stage, labels: sample(required.concat(sample(remaining, 4, random)), 8, random) };
  }

  const marks = {
    circle: '<circle cx="10" cy="10" r="7"/>',
    oval: '<ellipse cx="10" cy="10" rx="8" ry="5"/>',
    semicircle: '<path d="M2 14a8 8 0 0 1 16 0Z"/>',
    triangle: '<path d="M10 2 19 17H1Z"/>',
    square: '<rect x="3" y="3" width="14" height="14"/>',
    rectangle: '<rect x="1" y="6" width="18" height="8"/>',
    trapezoid: '<path d="M5 4h10l4 12H1Z"/>',
    hexagon: '<path d="M5 3h10l4 7-4 7H5l-4-7Z"/>',
    club: '<path d="M8 14a4 4 0 1 1-2-7 4 4 0 1 1 8 0 4 4 0 1 1-2 7l1 4H7Z"/>',
    heart: '<path d="M10 18 3 11a5 5 0 0 1 7-7 5 5 0 0 1 7 7Z"/>',
    spade: '<path d="m10 2 7 7a4.4 4.4 0 0 1-5 7l1 2H7l1-2a4.4 4.4 0 0 1-5-7Z"/>',
    diamond: '<path d="m10 1 7 9-7 9-7-9Z"/>',
    star: '<path d="m10 1 2.6 5.4 6 .8-4.3 4.2 1 6L10 14.5 4.7 17.4l1-6-4.3-4.2 6-.8Z"/>',
    note: '<path d="M8 2h2c1 4 6 3 6 8-1.8-2.1-3.1-2.2-5-3v8c0 2-1.8 3.4-4 3.4S3 17.3 3 15.7c0-2.1 2.8-3.8 5-2.9Z"/>',
    smiley: '<circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="7.4" cy="8" r="1.1" stroke="none"/><circle cx="12.6" cy="8" r="1.1" stroke="none"/><path d="M6.5 11.5q3.5 5 7 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    plus: '<path d="M8 2h4v6h6v4h-6v6H8v-6H2V8h6Z"/>'
  };

  function draw(label, x, y, size) {
    const ns = "http://www.w3.org/2000/svg";
    const node = document.createElementNS(ns, "svg");
    node.setAttribute("viewBox", "0 0 20 20");
    node.setAttribute("x", String(x - size / 2));
    node.setAttribute("y", String(y - size / 2));
    node.setAttribute("width", String(size));
    node.setAttribute("height", String(size));
    node.setAttribute("fill", "currentColor");
    // Hollow marks still have a touch target across their entire printed area.
    node.innerHTML = '<rect width="20" height="20" fill="transparent" stroke="none"/>';
    if (marks[label.id]) {
      node.insertAdjacentHTML("beforeend", marks[label.id]);
      return node;
    }
    const text = document.createElementNS(ns, "text");
    text.setAttribute("x", "10");
    text.setAttribute("y", "10");
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "central");
    text.setAttribute("font-family", "Nunito, sans-serif");
    text.setAttribute("font-size", "18");
    text.setAttribute("font-weight", "700");
    text.textContent = label.glyph;
    node.append(text);
    return node;
  }

  const PaintProgress = { LABELS, singleType, stageFor, deal, draw };
  if (typeof module === "object" && module.exports) module.exports = PaintProgress;
  else root.PaintProgress = PaintProgress;
})(typeof globalThis === "object" ? globalThis : this);
