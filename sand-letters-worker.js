"use strict";
let classifier;
try {
  importScripts("sand-letters-content.js","sand-letters-model.js");
  classifier = self.SandLettersModel;
} catch { /* A missing or incompatible model leaves the authored lesson available. */ }
self.onmessage = ({data}) => {
  try {
    const result = classifier?.assess(data) || {outcome:"uncertain", confidence:"low", feature:null};
    self.postMessage(result);
  } catch { self.postMessage({outcome:"uncertain", confidence:"low", feature:null}); }
};
