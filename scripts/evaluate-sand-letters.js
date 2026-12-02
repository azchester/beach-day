"use strict";
const {performance} = require("node:perf_hooks");
const {assess, letters} = require("../sand-letters-model");
const {glyph} = require("../test/fixtures/sand-capitals");

const targets = Object.keys(letters);
console.log("target,input,positive_matches,false_matches,false_mismatches,uncertain_positive,uncertain_negative,p95_ms");
for (const target of targets) {
  for (const mode of ["finger","stylus"]) {
    const stats = {positive:0, falseMatch:0, falseMismatch:0, uncertainPositive:0, uncertainNegative:0};
    const timings = [];
    for (const actual of targets) {
      const input = {letter:target, stage:"recall", strokes:glyph(actual,mode)};
      const start = performance.now();
      const {outcome} = assess(input);
      timings.push(performance.now()-start);
      if (actual === target) {
        if (outcome === "match") stats.positive++;
        else if (outcome === "mismatch") stats.falseMismatch++;
        else stats.uncertainPositive++;
      } else if (outcome === "match") stats.falseMatch++;
      else if (outcome === "uncertain") stats.uncertainNegative++;
    }
    const p95 = timings.sort((a,b)=>a-b)[Math.ceil(timings.length*.95)-1];
    console.log([target,mode,stats.positive,stats.falseMatch,stats.falseMismatch,stats.uncertainPositive,stats.uncertainNegative,p95.toFixed(2)].join(","));
  }
}
