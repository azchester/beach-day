"use strict";
const {execFileSync} = require("node:child_process");
const {mkdirSync, readFileSync} = require("node:fs");
const {join} = require("node:path");
const {letters,featureCues} = require("../sand-letters-content");
const directory = join(__dirname, "../assets/sand-letters");
mkdirSync(directory, {recursive:true});
function record(clip,prompt) {
  const file = join(directory, clip + ".wav");
  execFileSync("/usr/bin/say", ["-v", "Samantha", "-r", "145", "--file-format", "WAVE",
    "--data-format", "LEI16@16000", "-o", file, prompt]);
  if (readFileSync(file).length < 12000) throw new Error("No audible recording in " + file);
}
if (!process.argv.includes("--features-only")) {
  for (const [letter, {cue}] of Object.entries(letters)) {
    record("name-" + letter.toLowerCase(),"Write capital " + letter + ".");
    record("form-" + letter.toLowerCase(),cue);
  }
}
for (const [feature,cue] of Object.entries(featureCues)) record("cue-"+feature.replaceAll("_","-"),cue);
