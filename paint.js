/**
 * Paint by Number — palettes, layouts, fill.
 * Works in Node (tests) and the browser (window.Paint).
 */
(function (root) {
  "use strict";

  var PICTURES = ["sun", "crab", "sandcastle", "fish", "starfish", "boat", "shell", "bucket"];
  var PICTURE_COUNT = PICTURES.length;
  var COLORS = ["sunflower", "orange", "coral", "peach", "sand", "foam", "sky", "water", "kelp", "navy"];
  var COLOR_HEX = {
    sunflower: "#ffe14a",
    orange: "#f4a03c",
    coral: "#e24b3c",
    peach: "#f7c09a",
    sand: "#f2d04a",
    foam: "#fff8ee",
    sky: "#4eb0ea",
    water: "#2aa8a8",
    kelp: "#2f7a52",
    navy: "#2a3a6a"
  };
  var PALETTES = {
    sun: ["sunflower", "orange", "sky", "sand", "water", "kelp", "coral", "peach"],
    crab: ["coral", "sand", "sky", "water", "orange", "kelp", "peach", "sunflower"],
    sandcastle: ["sand", "orange", "sky", "navy", "coral", "water", "sunflower", "kelp"],
    fish: ["sunflower", "water", "sky", "navy", "coral", "kelp", "orange", "sand"],
    starfish: ["orange", "sand", "water", "sky", "coral", "sunflower", "peach", "kelp"],
    boat: ["coral", "peach", "sky", "water", "sunflower", "navy", "sand", "orange"],
    shell: ["peach", "orange", "sand", "kelp", "sunflower", "water", "coral", "sky"],
    bucket: ["coral", "sand", "peach", "navy", "sky", "orange", "sunflower", "water"]
  };

  var FACETS =
    typeof PAINT_FACETS !== "undefined"
      ? PAINT_FACETS
      : typeof require === "function"
        ? require("./paint-layouts.js")
        : {};

  function pickIndex(n, random) {
    if (n <= 0) return 0;
    var i = Math.floor(random() * n);
    if (i < 0) return 0;
    if (i >= n) return n - 1;
    return i;
  }

  function clampPicture(index) {
    if (typeof index !== "number" || index !== index) return 0;
    var i = Math.floor(index);
    if (i < 0) return 0;
    if (i >= PICTURE_COUNT) return PICTURE_COUNT - 1;
    return i;
  }

  function palette(pictureIndex) {
    var id = PICTURES[clampPicture(pictureIndex)];
    return PALETTES[id].slice();
  }

  function colorName(pictureIndex, colorNumber) {
    if (colorNumber < 1 || colorNumber > 8 || colorNumber !== Math.floor(colorNumber)) return null;
    return PALETTES[PICTURES[clampPicture(pictureIndex)]][colorNumber - 1] || null;
  }

  function hex(name) {
    return COLOR_HEX[name] || "#fff8ee";
  }

  function facetRows(id) {
    var rows = FACETS[id];
    return Array.isArray(rows) ? rows : [];
  }

  function layout(pictureIndex) {
    var id = PICTURES[clampPicture(pictureIndex)];
    return facetRows(id).map(function (cell, i) {
      return {
        id: i,
        color: cell.color,
        d: cell.d,
        lx: cell.lx,
        ly: cell.ly,
        size: cell.size
      };
    });
  }

  function hasUnfilledColor(session, color) {
    return session.cells.some(function (cell) {
      return cell.color === color && !session.filled[cell.id];
    });
  }

  function cloneSession(s) {
    var filled = {};
    Object.keys(s.filled).forEach(function (k) {
      filled[k] = s.filled[k];
    });
    return {
      pictureIndex: s.pictureIndex,
      selectedColor: s.selectedColor,
      cells: s.cells.map(function (c) {
        return { id: c.id, color: c.color };
      }),
      filled: filled,
      complete: s.complete
    };
  }

  function createSession(opts) {
    opts = opts || {};
    var random = typeof opts.random === "function" ? opts.random : Math.random;
    var pictureIndex = Number.isInteger(opts.pictureIndex) && opts.pictureIndex >= 0 && opts.pictureIndex < PICTURE_COUNT
      ? opts.pictureIndex
      : pickIndex(PICTURE_COUNT, random);
    var cells = layout(pictureIndex).map(function (c) {
      return { id: c.id, color: c.color };
    });
    return {
      pictureIndex: pictureIndex,
      selectedColor: null,
      cells: cells,
      filled: {},
      complete: false
    };
  }

  function pictureId(session) {
    return PICTURES[clampPicture(session.pictureIndex)];
  }

  function selectColor(session, n) {
    var next = cloneSession(session);
    if (!hasUnfilledColor(next, n)) {
      return { ok: false, session: next };
    }
    next.selectedColor = n;
    return { ok: true, session: next };
  }

  function fill(session, cellId) {
    var next = cloneSession(session);
    if (next.selectedColor == null) return { ok: false, session: next };
    var cell = null;
    var i;
    for (i = 0; i < next.cells.length; i++) {
      if (next.cells[i].id === cellId) {
        cell = next.cells[i];
        break;
      }
    }
    if (!cell) return { ok: false, session: next };
    if (next.filled[cellId]) return { ok: false, session: next };
    if (cell.color !== next.selectedColor) return { ok: false, session: next };
    next.filled[cellId] = true;
    if (!hasUnfilledColor(next, cell.color)) {
      next.selectedColor = null;
      next.complete = next.cells.every(function (c) {
        return next.filled[c.id];
      });
    }
    return { ok: true, session: next };
  }

  function playAgain(session, random) {
    return createSession({ random: random });
  }

  var Paint = {
    PICTURE_COUNT: PICTURE_COUNT,
    PICTURES: PICTURES,
    COLORS: COLORS,
    palette: palette,
    colorName: colorName,
    hex: hex,
    layout: layout,
    pictureId: pictureId,
    createSession: createSession,
    hasUnfilledColor: hasUnfilledColor,
    selectColor: selectColor,
    fill: fill,
    playAgain: playAgain
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Paint;
  } else {
    root.Paint = Paint;
  }
})(typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : this);
