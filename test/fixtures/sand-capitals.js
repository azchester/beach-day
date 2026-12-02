// Authored independently of the classifier prototypes on a separate 0–9 grid.
// These synthetic fixtures have known labels; they do not contain children's handwriting.
"use strict";
const shapes = {
  A:"08 40 88/26 66", B:"10 18/10 40 61 62 63 44 14 54 75 76 67 58 18",
  C:"71 50 30 11 02 05 17 38 58 77", D:"10 18/10 40 61 72 74 76 57 38 18",
  E:"10 18 78/10 70/14 64", F:"10 18/10 70/14 64",
  G:"71 50 30 11 02 05 17 38 58 77 75 45",
  H:"10 18/80 88/14 84", I:"20 70/40 48/28 78",
  J:"70 75 67 58 38 27 26", K:"10 18/70 15 78", L:"10 18 78",
  M:"08 00 45 80 88", N:"08 00 88 80",
  O:"40 20 11 02 04 06 17 28 48 68 77 86 84 82 71 60 40",
  P:"10 18/10 50 71 72 63 54 14", Q:"40 20 11 02 04 06 17 28 48 68 77 86 84 82 71 60 40/56 89",
  R:"10 18/10 50 71 72 63 54 14/34 78", S:"70 50 30 11 12 23 54 75 76 67 48 28 17",
  T:"00 80/40 48", U:"00 05 16 27 48 67 76 85 80", V:"00 48 80",
  W:"00 28 44 68 80", X:"00 88/80 08", Y:"00 44 80/44 48", Z:"00 80 08 88"
};
function glyph(letter, mode) {
  const base = shapes[letter].split("/").map(line=>line.split(" ").map(pair=>[Number(pair[0])*7+17,Number(pair[1])*7+18]));
  const wobble = mode === "finger" ? 1.3 : 0.25;
  return base.map((stroke,index) => {
    const output = [stroke[0]];
    for (let i=1;i<stroke.length;i++) {
      const [x,y] = stroke[i-1], [xx,yy] = stroke[i];
      output.push([(x+xx)/2+wobble*Math.sin(i+index),(y+yy)/2+wobble*Math.cos(i)],stroke[i]);
    }
    return output;
  }).reverse();
}
module.exports = {shapes,glyph};
