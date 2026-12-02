(function (root, create) {
  if (typeof module === "object" && module.exports) module.exports = create(require("./sand-letters-content"));
  else root.SandLettersModel = create(root.SandLettersContent);
})(typeof self !== "undefined" ? self : globalThis, function (content) {
  "use strict";
  const {letters,parse,featureCues} = content;
  // Compare sampled curves bidirectionally with distance fields. A margin against other capitals,
  // missing components and reversed forms lets ambiguous ink abstain. No time or pressure input.
  const resolution = 36;
  function sample(strokes) {
    const points = [];
    for (const stroke of strokes) {
      if (!stroke.length) continue;
      points.push(stroke[0]);
      for (let i = 1; i < stroke.length; i++) {
        const [x, y] = stroke[i - 1], [xx, yy] = stroke[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(xx - x, yy - y) / 1.6));
        for (let n = 1; n <= steps; n++) points.push([x + (xx - x) * n / steps, y + (yy - y) * n / steps]);
      }
    }
    return points;
  }
  function shape(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs) - x, height = Math.max(...ys) - y;
    const scale = (resolution - 3) / Math.max(width, height, 1);
    const cells = new Set(points.map(([px, py]) => {
      const col = Math.round((px - x - width/2) * scale + (resolution - 1)/2);
      const row = Math.round((py - y - height/2) * scale + (resolution - 1)/2);
      return row * resolution + col;
    }));
    const field = new Float32Array(resolution * resolution).fill(resolution);
    for (const cell of cells) field[cell] = 0;
    for (let i = 0; i < field.length; i++) {
      const col = i % resolution;
      if (col) field[i] = Math.min(field[i], field[i-1] + 1);
      if (i >= resolution) field[i] = Math.min(field[i], field[i-resolution] + 1, col ? field[i-resolution-1] + 1.414 : resolution,
        col < resolution-1 ? field[i-resolution+1] + 1.414 : resolution);
    }
    for (let i = field.length-1; i >= 0; i--) {
      const col = i % resolution;
      if (col < resolution-1) field[i] = Math.min(field[i], field[i+1] + 1);
      if (i < field.length-resolution) field[i] = Math.min(field[i], field[i+resolution]+1,
        col ? field[i+resolution-1]+1.414 : resolution, col < resolution-1 ? field[i+resolution+1]+1.414 : resolution);
    }
    return {cells, field, width, height};
  }
  function cost(left, right) {
    let sum = 0;
    for (const cell of left.cells) sum += right.field[cell] ** 2;
    return Math.sqrt(sum / left.cells.size);
  }
  const templates = [];
  function template(label, strokes) { templates.push({label, shape: shape(sample(strokes))}); }
  for (const [key, glyph] of Object.entries(letters)) template(key, glyph.paths);
  template("J", [...letters.J.paths, [[45,16],[85,16]]]);
  template("vertical", [[[50,16],[50,84]]]);
  template("F-without-middle", [letters.F.paths[0], letters.F.paths[1]]);
  template("A-without-bar", [letters.A.paths[0]]);
  for (const key of "BCDEFGJKLNPRSZ") template("mirror-" + key, letters[key].paths.map(stroke => stroke.map(([x,y]) => [100-x,y])));
  // Only add competitors with visible distinguishing features. For example, an unmarked oval
  // cannot distinguish a zero from an O when a child is prompted for capital O.
  const competitors = {
    "number-1": "35,32 52,16 52,84 35,84 70,84",
    "number-2": "24,32 29,22 40,16 53,15 66,20 72,29 70,39 61,50 25,84 76,84",
    "number-3": "25,24 37,16 51,16 62,20 68,30 67,39 58,47 44,49 60,50 71,58 73,68 69,77 57,84 42,85 26,77",
    "number-4": "65,85 65,15 21,63 80,63",
    "number-5": "73,16 31,16 27,48 39,43 51,43 65,48 73,59 72,71 65,80 51,85 37,84 23,76",
    "number-6": "67,16 54,17 41,25 32,38 25,57 26,73 35,82 49,85 63,80 70,69 69,58 63,49 52,44 39,46 29,54",
    "number-7": "20,17 78,17 39,84",
    "number-8": "48,49 35,44 29,36 29,27 35,19 46,15 59,18 66,26 67,36 61,44 48,49 34,56 27,66 28,75 36,82 48,85 61,83 70,76 71,65 63,56 48,49",
    "number-9": "67,53 55,57 41,57 30,51 26,40 28,28 38,19 50,16 62,19 70,28 72,42 69,60 58,77 45,85",
    "lower-b": "28,16 28,84 28,57 39,46 51,42 62,45 71,55 73,66 69,76 59,83 45,85 32,79",
    "lower-h": "27,16 27,84 27,57 35,47 46,42 57,43 66,50 69,59 69,84",
    "lower-r": "30,40 30,84 30,54 39,45 49,41 58,42 64,45"
  };
  for (const [key,path] of Object.entries(competitors)) template(key,parse(path));
  const features = { "R:P": "missing_diagonal", "F:F-without-middle": "missing_middle_bar", "L:vertical": "missing_bottom_bar",
    "E:F": "missing_bottom_bar", "A:A-without-bar": "missing_crossbar", "Q:O": "missing_tail" };
  function traceBands(strokes, reference) {
    const ink = sample(strokes), guide = sample(reference);
    function fractionNear(points, line) {
      return points.filter(([x,y]) => line.some(([a,b]) => (x-a)**2 + (y-b)**2 <= 49)).length / points.length;
    }
    return { coverage: fractionNear(guide, ink), inside: fractionNear(ink, guide) };
  }
  const uncertain = () => ({outcome:"uncertain",confidence:"low",feature:null});
  function classify(letter, strokes, bands) {
    const ink = shape(sample(strokes));
    if (Math.max(ink.width, ink.height) < 6) return uncertain();
    const costs = new Map();
    for (const t of templates) {
      const distance = (cost(ink,t.shape) + cost(t.shape,ink))/2;
      costs.set(t.label, Math.min(distance, costs.get(t.label) ?? Infinity));
    }
    const ranked = [...costs].sort((a,b)=>a[1]-b[1]);
    const [best, distance] = ranked[0];
    if (letter === "I" && best === "vertical") return uncertain();
    const diff = ranked[1][1] - distance;
    if (best === letter && distance < 2.15 && diff >= 0.24) {
      if (bands && (bands.coverage < .83 || bands.inside < .82)) return uncertain();
      return {outcome:"match",confidence:"high",feature:null};
    }
    if (best !== letter && distance < 2.0 && costs.get(letter) - distance > 0.55) {
      const feature = features[letter + ":" + best] || (best === "mirror-" + letter ? "reversed" : null);
      return {outcome:"mismatch",confidence:"high",feature};
    }
    return uncertain();
  }
  function assess(input = {}) {
    const {letter, stage, strokes, feature} = input || {};
    if (!Object.hasOwn(letters,letter) || !Array.isArray(strokes) || !strokes.length || strokes.length > 100) return uncertain();
    let count = 0, length = 0;
    for (const line of strokes) {
      if (!Array.isArray(line) || line.length > 3000) return uncertain();
      for (let i=0; i<line.length; i++) {
        const point = line[i];
        if (!Array.isArray(point) || point.length !== 2 || point.some(n=>!Number.isFinite(n) || n<0 || n>100)) return uncertain();
        if (i) length += Math.hypot(point[0]-line[i-1][0],point[1]-line[i-1][1]);
      }
      count += line.length;
    }
    if (count > 6000 || length < 8 || length > 1300) return uncertain();
    if (stage !== "trace") return classify(letter,strokes);
    let guide = letters[letter].paths;
    const focused = feature && Object.hasOwn(featureCues,feature);
    if (focused) {
      const reference = guide.at(-1);
      guide = [letter === "L" && feature === "missing_bottom_bar" ? reference.slice(-2) : reference];
    }
    const bands = traceBands(strokes,guide);
    const result = focused
      ? (bands.coverage >= .83 && bands.inside >= .82 ? {outcome:"match",confidence:"high",feature:null} : uncertain())
      : classify(letter,strokes,bands);
    const band = n => n >= .83 ? "high" : n >= .45 ? "medium" : "low";
    const completedSegments = guide.flatMap((line,index)=>traceBands(strokes,[line]).coverage>=.83 ? [index] : []);
    const firstStroke = strokes.find(line=>line.length>1);
    const start = firstStroke?.[0], first = guide[0][0], last = guide[0].at(-1);
    const direction = !start ? "unknown" : Math.hypot(start[0]-first[0],start[1]-first[1]) < 9 ? "starts-at-dot" :
      Math.hypot(start[0]-last[0],start[1]-last[1]) < 9 ? "opposite-end" : "another-start";
    return {...result,coverageBand:band(bands.coverage),strayBand:band(1-bands.inside),completedSegments,direction};
  }
  return {...content, assess};
});
