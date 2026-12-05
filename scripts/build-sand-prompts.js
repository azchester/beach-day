"use strict";
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");

execFileSync(process.env.PYTHON || "python3",
  [join(__dirname, "render-game-speech.py"), "--bank", "sand-letters", ...process.argv.slice(2)],
  { stdio: "inherit" });
