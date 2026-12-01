"use strict";

const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const content = require("../sound-hunt-content");
const approvals = require("../sound-hunt-approvals");

function checkSoundApprovals(reviews = approvals, fullRelease = false) {
  const root = join(__dirname, "..");
  const available = content.available(false, reviews);
  for (const kind of ["words", "letters"]) {
    for (const [id, review] of Object.entries(reviews[kind])) {
      const entry = available[kind].find(candidate => candidate.id === id);
      if (!entry) throw new Error(`Invalid or outdated Sound Hunt ${kind} approval for ${id}`);
      for (const asset of entry.art ? ["art", "audio"] : ["audio"]) {
        const digest = createHash("sha256").update(readFileSync(join(root, entry[asset]))).digest("hex");
        if (digest !== review[asset + "Sha256"]) throw new Error(`Sound Hunt ${id} ${asset} has changed since review`);
      }
    }
  }
  if (fullRelease && (available.words.length !== content.words.length || available.letters.length !== content.letters.length)) {
    throw new Error(`Sound Hunt review is incomplete. Approved ${available.words.length}/${content.words.length} picture/name pairs and ${available.letters.length}/${content.letters.length} letter cues.`);
  }
  return available;
}

if (require.main === module) {
  try {
    const result = checkSoundApprovals(approvals, process.argv.includes("--release"));
    console.log(`Reviewed ${result.words.length} picture/name pairs and ${result.letters.length} letter cues.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { checkSoundApprovals };
