// Original capital manuscript paths, in the writing board's 100 × 100 coordinate space.
// Each semicolon separates deliberate lifts in the demonstration. Free writing may use other lifts.
(function (root, create) {
  if (typeof module === "object" && module.exports) module.exports = create();
  else root.SandLettersContent = create();
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  const order = "LTIHFECOQGUJSDPBRVAXYKNMWZ";
  const entries = {
    A: ["20,84 50,16 80,84;32,58 68,58", "Slant up to the top. Slant down. Put a line across the middle."],
    B: ["28,16 28,84;28,16 48,16 60,18 67,23 70,31 68,39 60,46 48,49 28,49 52,49 65,52 72,59 74,68 70,77 62,82 51,84 28,84", "Down. Back to the top. Make a small bump, then another bump below it."],
    C: ["74,25 65,18 53,15 42,16 32,22 25,31 21,42 21,56 25,68 33,78 44,84 56,85 66,82 75,75", "Start near the top. Curve around. Leave it open."],
    D: ["26,16 26,84;26,16 44,16 57,19 67,26 74,37 76,48 75,59 71,69 62,78 51,83 40,84 26,84", "Down. Back to the top. Curve out and around to the bottom."],
    E: ["28,16 28,84;28,16 75,16;28,48 64,48;28,84 75,84", "Down. Add a line across the top, the middle and the bottom."],
    F: ["28,16 28,84;28,16 75,16;28,48 64,48", "Down. Across the top. Across the middle."],
    G: ["75,25 65,18 54,15 42,16 31,23 24,32 21,44 21,56 26,69 35,79 46,84 57,84 67,80 75,73 75,54 54,54", "Make a big C. From the lower tip, go up a little, then in toward the middle."],
    H: ["25,16 25,84;75,16 75,84;25,49 75,49", "Down. Down. Join them in the middle."],
    I: ["50,16 50,84;30,16 70,16;30,84 70,84", "Down the middle. Across the top. Across the bottom."],
    J: ["66,16 66,64 65,72 62,78 56,83 48,85 40,84 34,80 30,73", "Down, then curl left at the bottom."],
    K: ["27,16 27,84;73,16 27,53 75,84", "Down. From the top right, slant in to the middle. Slant out to the bottom right."],
    L: ["28,16 28,84 75,84", "Down, then across the bottom."],
    M: ["17,84 17,16 50,63 83,16 83,84", "Go up. Slant down to the middle. Slant up. Go down."],
    N: ["23,84 23,16 77,84 77,16", "Go up. Slant down to the other side. Go up."],
    O: ["49,15 37,18 28,26 22,38 21,51 23,65 29,75 38,82 49,85 61,83 71,76 77,64 79,51 77,37 71,25 61,18 49,15", "Go around and meet where you started."],
    P: ["28,16 28,84;28,16 50,16 61,18 69,24 72,32 70,40 64,47 53,51 28,51", "Down. Back to the top. Curve out and back to the middle."],
    Q: ["49,15 37,18 28,26 22,38 21,51 23,65 29,75 38,82 49,85 61,83 71,76 77,64 79,51 77,37 71,25 61,18 49,15;55,65 82,89", "Make an O. Add a short slanting tail at the bottom right."],
    R: ["28,16 28,84;28,16 50,16 61,18 69,24 72,32 70,40 64,47 53,51 28,51;46,51 76,84", "Down. Make a bump from the top to the middle. Slant down to the right."],
    S: ["72,24 64,18 55,15 45,16 35,20 29,27 27,35 30,41 36,46 52,51 64,56 71,63 72,70 68,77 60,83 49,85 38,83 28,77", "Start at the top right. Curve left, turn back through the middle, then curl left at the bottom."],
    T: ["20,16 80,16;50,16 50,84", "Across the top. Down from the middle."],
    U: ["24,16 24,62 26,71 32,78 40,83 50,85 60,83 68,78 74,70 76,61 76,16", "Down one side. Curve around the bottom. Go up the other side."],
    V: ["20,16 50,84 80,16", "Slant down to a point. Slant back up."],
    W: ["12,16 30,84 50,42 70,84 88,16", "Slant down, up, down, up."],
    X: ["24,16 76,84;76,16 24,84", "Slant down across. From the other top corner, slant down across the first line."],
    Y: ["23,16 50,49;77,16 50,49 50,84", "Slant in from one top corner. Slant in from the other. Go down from where they meet."],
    Z: ["24,16 77,16 23,84 77,84", "Across the top. Slant down to the left. Across the bottom."]
  };
  const parse = definition => definition.split(";").map(stroke => stroke.split(" ").map(point => point.split(",").map(Number)));
  const letters = Object.fromEntries(Object.entries(entries).map(([key, [path, cue]]) => [key, { paths: parse(path), cue }]));
  const featureCues = {
    missing_diagonal: "Add the line that slants down to the right.",
    missing_middle_bar: "Add the line across the middle.",
    missing_bottom_bar: "Add a line across the bottom.",
    missing_crossbar: "Add a line between the two sides.",
    missing_tail: "Add the short slant at the bottom right.",
    reversed: "Look at which way the letter faces."
  };

  const featureTargets = {missing_diagonal:"R", missing_middle_bar:"F", missing_bottom_bar:"EL",
    missing_crossbar:"A", missing_tail:"Q", reversed:"BCDEFGJKLNPRSZ"};
  function supportsFeature(letter,feature) {
    return Object.hasOwn(featureTargets,feature) && featureTargets[feature].includes(letter);
  }
  return {order, parse, letters, featureCues, supportsFeature,
    versions:{scorerVersion:1, modelVersion:1, preprocessingVersion:1, rubricVersion:1, thresholdVersion:1}};
});
