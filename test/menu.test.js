/**
 * Menu game order.
 * Run: node test/menu.test.js
 */
"use strict";

var path = require("path");
var assert = require("assert");
var BeachMenu = require(path.join(__dirname, "..", "menu.js"));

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

function card(game) {
  return { dataset: { game: game } };
}

test("gameIds is the data-game of each card in order", function () {
  assert.deepStrictEqual(
    BeachMenu.gameIds([card("tidy"), card("puzzle"), card("path")]),
    ["tidy", "puzzle", "path"]
  );
});

test("gameIds picks up a fourth card without a hardcoded list", function () {
  assert.deepStrictEqual(
    BeachMenu.gameIds([card("tidy"), card("puzzle"), card("path"), card("paint")]),
    ["tidy", "puzzle", "path", "paint"]
  );
});

test("gameIds picks up a fifth card without a hardcoded list", function () {
  assert.deepStrictEqual(
    BeachMenu.gameIds([
      card("tidy"),
      card("puzzle"),
      card("path"),
      card("paint"),
      card("crayon")
    ]),
    ["tidy", "puzzle", "path", "paint", "crayon"]
  );
});

test("gameIds skips cards with no data-game", function () {
  assert.deepStrictEqual(BeachMenu.gameIds([card("tidy"), card(""), card("path")]), ["tidy", "path"]);
  assert.deepStrictEqual(BeachMenu.gameIds(null), []);
});

console.log(passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
