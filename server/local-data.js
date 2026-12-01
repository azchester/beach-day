"use strict";

const { existsSync } = require("node:fs");
const { resolve } = require("node:path");

function localDataPath(name) {
  const current = resolve(".snapdly", name);
  const previous = resolve(".beachday", name);
  return !existsSync(current) && existsSync(previous) ? previous : current;
}

module.exports = { localDataPath };
