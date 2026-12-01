(function (root) {
  "use strict";
  // Release reviewers add the version, review record and exact asset digests
  // after reviewing the picture and spoken name together, or the letter cue.
  const approvals = { words: {}, letters: {} };
  if (typeof module === "object" && module.exports) module.exports = approvals;
  else root.SoundHuntApprovals = approvals;
})(globalThis);
