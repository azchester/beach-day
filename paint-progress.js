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
    hexagon: '<path d="M5 3h10l4 7-4 7H5l-4-7Z"/>'
  };

  function draw(label, x, y, size) {
    const ns = "http://www.w3.org/2000/svg";
    if (label.type === "shapes") {
      const node = document.createElementNS(ns, "svg");
      node.setAttribute("viewBox", "0 0 20 20");
      node.setAttribute("x", String(x - size / 2));
      node.setAttribute("y", String(y - size / 2));
      node.setAttribute("width", String(size));
      node.setAttribute("height", String(size));
      node.setAttribute("fill", "currentColor");
      node.innerHTML = marks[label.id];
      return node;
    }
    const node = document.createElementNS(ns, "text");
    node.setAttribute("x", String(x));
    node.setAttribute("y", String(y));
    node.setAttribute("text-anchor", "middle");
    node.setAttribute("dominant-baseline", "central");
    node.setAttribute("font-family", "system-ui, sans-serif");
    node.setAttribute("font-size", String(size));
    node.setAttribute("font-weight", "700");
    node.setAttribute("fill", "currentColor");
    node.textContent = label.glyph;
    return node;
  }

  const PaintProgress = { LABELS, singleType, stageFor, deal, draw };
  if (typeof module === "object" && module.exports) module.exports = PaintProgress;
  else root.PaintProgress = PaintProgress;
})(typeof globalThis === "object" ? globalThis : this);
