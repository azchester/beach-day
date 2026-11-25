/**
 * Paint by Number rules.
 * Run: node test/paint.test.js
 */
"use strict";

var path = require("path");
var assert = require("assert");
var Paint = require(path.join(__dirname, "..", "paint.js"));

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("PASS  " + name);
  } catch (e) {
    failed++;
    console.error("FAIL  " + name);
    console.error("      " + (e && e.message ? e.message : e));
  }
}

function always(v) {
  return function () {
    return v;
  };
}

function colorCounts(cells) {
  var map = {};
  cells.forEach(function (c) {
    map[c.color] = (map[c.color] || 0) + 1;
  });
  return map;
}

function fillAll(session) {
  var i;
  for (i = 0; i < session.cells.length; i++) {
    var cell = session.cells[i];
    var picked = Paint.selectColor(session, cell.color);
    assert.strictEqual(picked.ok, true);
    var result = Paint.fill(picked.session, cell.id);
    assert.strictEqual(result.ok, true);
    session = result.session;
  }
  return session;
}

function pathCorners(d) {
  var pts = [];
  var re = /([MLQ])\s*(-?[\d.]+)[,\s]+(-?[\d.]+)(?:\s+(-?[\d.]+)[,\s]+(-?[\d.]+))?/g;
  var m;
  while ((m = re.exec(d))) {
    if (m[1] === "Q") pts.push({ x: Number(m[4]), y: Number(m[5]) });
    else pts.push({ x: Number(m[2]), y: Number(m[3]) });
  }
  var uniq = [];
  pts.forEach(function (p) {
    var last = uniq[uniq.length - 1];
    if (!last || Math.abs(last.x - p.x) > 0.08 || Math.abs(last.y - p.y) > 0.08) {
      uniq.push(p);
    }
  });
  if (uniq.length >= 2) {
    var a = uniq[0];
    var b = uniq[uniq.length - 1];
    if (Math.abs(a.x - b.x) < 0.08 && Math.abs(a.y - b.y) < 0.08) uniq.pop();
  }
  return uniq;
}

function isAxisAlignedRectangle(d) {
  var uniq = pathCorners(d);
  if (uniq.length !== 4) return false;
  var xs = uniq.map(function (p) {
    return p.x;
  });
  var ys = uniq.map(function (p) {
    return p.y;
  });
  var minX = Math.min.apply(null, xs);
  var maxX = Math.max.apply(null, xs);
  var minY = Math.min.apply(null, ys);
  var maxY = Math.max.apply(null, ys);
  if (maxX - minX < 1 || maxY - minY < 1) return false;
  return uniq.every(function (p) {
    var onX = Math.abs(p.x - minX) < 0.4 || Math.abs(p.x - maxX) < 0.4;
    var onY = Math.abs(p.y - minY) < 0.4 || Math.abs(p.y - maxY) < 0.4;
    return onX && onY;
  });
}

function usedColors(layout) {
  var set = {};
  layout.forEach(function (c) {
    set[c.color] = true;
  });
  return Object.keys(set)
    .map(Number)
    .sort(function (a, b) {
      return a - b;
    });
}

test("createSession has no difficulty and deals one picture", function () {
  var s = Paint.createSession({ random: always(0) });
  assert.strictEqual(s.difficulty, undefined);
  assert.ok(s.cells.length >= 3);
  assert.strictEqual(s.selectedColor, null);
  assert.strictEqual(s.complete, false);
  var nColors = Object.keys(colorCounts(s.cells)).length;
  assert.ok(nColors >= 2 && nColors <= 8);
  assert.strictEqual(Paint.createSession().difficulty, undefined);
  assert.strictEqual(Paint.PICTURE_COUNT, 8);
});

test("pictureIndex is 0..7 and pictureId 0 is sun", function () {
  var s = Paint.createSession({ random: always(0) });
  assert.ok(s.pictureIndex >= 0 && s.pictureIndex <= 7);
  assert.strictEqual(Math.floor(s.pictureIndex), s.pictureIndex);
  assert.strictEqual(Paint.pictureId(s), "sun");
  assert.strictEqual(typeof Paint.pictureSrc, "undefined");
});

test("createSession uses the chosen picture and initializes its blank page", function () {
  Paint.PICTURES.forEach(function (id, index) {
    var s = Paint.createSession({ pictureIndex: index, random: always((index + 1) % Paint.PICTURE_COUNT / Paint.PICTURE_COUNT) });
    assert.strictEqual(Paint.pictureId(s), id);
    assert.deepStrictEqual(s.cells, Paint.layout(index).map(function (cell) {
      return { id: cell.id, color: cell.color };
    }));
    assert.deepStrictEqual(s.filled, {});
  });
});

test("sun palette and colorName", function () {
  var pal = Paint.palette(0);
  assert.deepStrictEqual(pal, ["sunflower", "orange", "sky", "sand", "water", "kelp", "coral", "peach"]);
  assert.strictEqual(Paint.palette(1)[0], "coral");
  assert.strictEqual(Paint.colorName(0, 1), "sunflower");
  assert.strictEqual(Paint.colorName(0, 9), null);
  assert.strictEqual(Paint.hex("sunflower"), "#ffe14a");
});

test("every palette has sky water sand, no foam, pot 1 is subject", function () {
  var expected = {
    sun: ["sunflower", "orange", "sky", "sand", "water", "kelp", "coral", "peach"],
    crab: ["coral", "sand", "sky", "water", "orange", "kelp", "peach", "sunflower"],
    sandcastle: ["sand", "orange", "sky", "navy", "coral", "water", "sunflower", "kelp"],
    fish: ["sunflower", "water", "sky", "navy", "coral", "kelp", "orange", "sand"],
    starfish: ["orange", "sand", "water", "sky", "coral", "sunflower", "peach", "kelp"],
    boat: ["coral", "peach", "sky", "water", "sunflower", "navy", "sand", "orange"],
    shell: ["peach", "orange", "sand", "kelp", "sunflower", "water", "coral", "sky"],
    bucket: ["coral", "sand", "peach", "navy", "sky", "orange", "sunflower", "water"]
  };
  var subjectOne = {
    sun: "sunflower",
    crab: "coral",
    sandcastle: "sand",
    fish: "sunflower",
    starfish: "orange",
    boat: "coral",
    shell: "peach",
    bucket: "coral"
  };
  Paint.PICTURES.forEach(function (id, index) {
    var pal = Paint.palette(index);
    assert.deepStrictEqual(pal, expected[id]);
    assert.strictEqual(pal[0], subjectOne[id]);
    assert.ok(pal.indexOf("sky") !== -1);
    assert.ok(pal.indexOf("water") !== -1);
    assert.ok(pal.indexOf("sand") !== -1);
    assert.ok(pal.indexOf("foam") === -1);
    assert.notStrictEqual(Paint.colorName(index, 1), "foam");
  });
});

test("no picture uses a white or cream pot", function () {
  Paint.PICTURES.forEach(function (_, index) {
    var pal = Paint.palette(index);
    assert.ok(pal.indexOf("foam") === -1, Paint.PICTURES[index] + " palette still has foam");
    Paint.layout(index).forEach(function (cell) {
      var name = Paint.colorName(index, cell.color);
      var hex = Paint.hex(name).toLowerCase();
      assert.notStrictEqual(name, "foam");
      assert.notStrictEqual(hex, "#fff8ee");
      assert.notStrictEqual(hex, "#ffffff");
    });
  });
});

test("sun layout uses only open paints and organic paths", function () {
  var layout = Paint.layout(0);
  var seen = {};
  assert.ok(layout.length >= 3);
  layout.forEach(function (cell) {
    assert.ok(cell.color >= 1 && cell.color <= 8);
    assert.ok(cell.d && cell.d.charAt(0) === "M");
    assert.strictEqual(isAxisAlignedRectangle(cell.d), false, "sun cell " + cell.id + " is a rectangle");
    seen[cell.color] = true;
  });
  assert.ok(Object.keys(seen).length >= 2);
});

test("crab layout is organic, not boxed", function () {
  var layout = Paint.layout(1);
  assert.ok(layout.length >= 3);
  layout.forEach(function (cell) {
    assert.ok(cell.color >= 1 && cell.color <= 8);
    assert.ok(cell.d && cell.d.charAt(0) === "M");
    assert.strictEqual(isAxisAlignedRectangle(cell.d), false, "crab cell " + cell.id + " is a rectangle");
  });
});

test("selectColor 1 succeeds and does not mutate input", function () {
  var s = Paint.createSession({ random: always(0) });
  var result = Paint.selectColor(s, 1);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.session.selectedColor, 1);
  assert.strictEqual(s.selectedColor, null);
});

test("selectColor 0 and 99 fail", function () {
  var s = Paint.createSession({ random: always(0) });
  assert.strictEqual(Paint.selectColor(s, 0).ok, false);
  assert.strictEqual(Paint.selectColor(s, 99).ok, false);
});

test("a color stays selected until its last region is filled", function () {
  var s = Paint.createSession({ random: always(0) });
  var counts = colorCounts(s.cells);
  var color = s.cells.find(function (cell) { return counts[cell.color] > 1; }).color;
  var matches = s.cells.filter(function (cell) { return cell.color === color; });
  s = Paint.selectColor(s, color).session;
  matches.forEach(function (cell) {
    assert.strictEqual(s.selectedColor, color);
    assert.strictEqual(Paint.hasUnfilledColor(s, color), true);
    s = Paint.fill(s, cell.id).session;
  });
  assert.strictEqual(s.selectedColor, null);
  assert.strictEqual(Paint.hasUnfilledColor(s, color), false);
  assert.strictEqual(Paint.selectColor(s, color).ok, false);
  var other = s.cells.find(function (cell) { return cell.color !== color; });
  assert.strictEqual(Paint.selectColor(s, other.color).ok, true);
  assert.strictEqual(Paint.selectColor(Paint.playAgain(s, always(0)), color).ok, true);
});

test("fill matching empty cell succeeds and does not mutate input", function () {
  var s = Paint.createSession({ random: always(0) });
  var cell = s.cells[0];
  s = Paint.selectColor(s, cell.color).session;
  var before = Object.keys(s.filled).length;
  var result = Paint.fill(s, cell.id);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.session.filled[cell.id], true);
  assert.strictEqual(Object.keys(s.filled).length, before);
});

test("fill with no pot fails", function () {
  var s = Paint.createSession({ random: always(0) });
  var result = Paint.fill(s, s.cells[0].id);
  assert.strictEqual(result.ok, false);
});

test("fill wrong color fails", function () {
  var s = Paint.createSession({ random: always(0) });
  var cell = s.cells.filter(function (c) {
    return c.color === 1;
  })[0];
  var other = s.cells.filter(function (c) {
    return c.color !== 1;
  })[0];
  assert.ok(cell && other);
  s = Paint.selectColor(s, other.color).session;
  var result = Paint.fill(s, cell.id);
  assert.strictEqual(result.ok, false);
  assert.ok(!result.session.filled[cell.id]);
});

test("fill of a filled cell fails", function () {
  var s = Paint.createSession({ random: always(0) });
  var cell = s.cells[0];
  s = Paint.selectColor(s, cell.color).session;
  s = Paint.fill(s, cell.id).session;
  var result = Paint.fill(s, cell.id);
  assert.strictEqual(result.ok, false);
});

test("fill of unknown cellId fails", function () {
  var s = Paint.createSession({ random: always(0) });
  s = Paint.selectColor(s, 1).session;
  assert.strictEqual(Paint.fill(s, 999).ok, false);
});

test("filling the last cell sets complete", function () {
  var s = fillAll(Paint.createSession({ random: always(0) }));
  assert.strictEqual(s.complete, true);
});

test("playAgain deals a new picture and keeps no difficulty", function () {
  var s = Paint.createSession({ random: always(0) });
  var again = Paint.playAgain(s, always(0.99));
  assert.strictEqual(again.difficulty, undefined);
  assert.notStrictEqual(again.pictureIndex, s.pictureIndex);
  assert.strictEqual(again.selectedColor, null);
  assert.strictEqual(Paint.playAgain().difficulty, undefined);
});

test("two random stubs differ in pictureIndex", function () {
  var a = Paint.createSession({ random: always(0) });
  var b = Paint.createSession({ random: always(0.99) });
  assert.notStrictEqual(a.pictureIndex, b.pictureIndex);
});

test("every picture layout has organic cells and in-range colors", function () {
  Paint.PICTURES.forEach(function (_, index) {
    var layout = Paint.layout(index);
    assert.ok(layout.length >= 3, Paint.PICTURES[index] + " too few cells");
    layout.forEach(function (cell) {
      assert.ok(cell.d && cell.d.charAt(0) === "M");
      assert.ok(cell.color >= 1 && cell.color <= 8);
      assert.strictEqual(
        isAxisAlignedRectangle(cell.d),
        false,
        Paint.PICTURES[index] + " cell " + cell.id + " is a rectangle"
      );
    });
  });
});

test("every picture is a 16-22 cell scene with pots 1..K and no foam", function () {
  Paint.PICTURES.forEach(function (id, index) {
    var layout = Paint.layout(index);
    assert.ok(layout.length >= 16 && layout.length <= 22, id + " cells=" + layout.length);
    var used = usedColors(layout);
    var k = used[used.length - 1];
    assert.ok(k >= 7 && k <= 8, id + " K=" + k);
    used.forEach(function (n, i) {
      assert.strictEqual(n, i + 1, id + " gap at " + n);
    });
    var names = used.map(function (n) {
      return Paint.colorName(index, n);
    });
    assert.ok(names.indexOf("sky") !== -1, id + " missing sky");
    assert.ok(names.indexOf("water") !== -1, id + " missing water");
    assert.ok(names.indexOf("sand") !== -1, id + " missing sand");
    names.forEach(function (name) {
      assert.notStrictEqual(name, "foam");
      assert.notStrictEqual(name, null);
    });
    layout.forEach(function (cell) {
      assert.ok(cell.d && cell.d.charAt(0) === "M");
      assert.ok(/Z\s*$/.test(cell.d));
      assert.strictEqual(isAxisAlignedRectangle(cell.d), false, id + " cell " + cell.id + " is a rectangle");
      assert.ok(cell.lx >= 0 && cell.lx <= 100);
      assert.ok(cell.ly >= 0 && cell.ly <= 100);
    });
  });
});

console.log("");
console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
