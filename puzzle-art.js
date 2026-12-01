/* Compose approved illustrations locally. Only bundled backgrounds and an already authorized avatar are used. */
(function (root) {
  "use strict";

  // Center, baseline, maximum width and height on the original 768 × 576 scene layout.
  const placements = [
    [378, 505, 240, 365], [464, 487, 246, 365], [521, 500, 244, 374],
    [379, 501, 239, 360], [244, 451, 223, 340], [314, 516, 239, 318],
    [465, 485, 242, 365], [416, 354, 209, 296], [378, 505, 240, 365],
    [385, 441, 236, 310], [378, 505, 245, 366], [378, 505, 240, 367]
  ];

  async function loadImage(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  }

  // Generated full-body PNGs can have different transparent margins. Rest their actual feet on the baseline.
  function visibleBounds(image) {
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (pixels[(y * canvas.width + x) * 4 + 3] < 12) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) throw new Error("Empty avatar");
    return [left, top, right - left + 1, bottom - top + 1];
  }

  function create(pictures, onChange) {
    let revision = 0;
    let avatar = null;
    const urls = new Map();
    const background = index => pictures[index].src.replace("/puzzles/", "/puzzles/backgrounds/").replace(/\.jpg$/, ".webp");
    const source = index => urls.get(index) || (avatar ? background(index) : pictures[index].src);

    async function setAvatar(src) {
      if (avatar === src) return;
      const current = ++revision;
      const previous = [...urls.values()];
      avatar = src;
      urls.clear();
      onChange();
      for (const url of previous) if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      if (!src) return;

      let child, bounds;
      try {
        child = await loadImage(src);
        bounds = visibleBounds(child);
      } catch {
        if (revision === current) void setAvatar(null);
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = 576;
      const ctx = canvas.getContext("2d");
      for (const [index, picture] of pictures.entries()) {
        if (revision !== current) return;
        try {
          const base = await loadImage(background(index));
          if (revision !== current) return;
          ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
          const [center, baseline, maxWidth, maxHeight] = placements[index];
          const scale = Math.min(maxWidth / bounds[2], maxHeight / bounds[3]);
          const w = bounds[2] * scale, h = bounds[3] * scale;
          ctx.drawImage(child, ...bounds, center - w / 2, baseline - h, w, h);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.94));
          if (revision !== current) return;
          if (!blob) throw new Error("Scene unavailable");
          urls.set(index, URL.createObjectURL(blob));
        } catch {
          if (revision !== current) return;
          urls.set(index, picture.src);
        }
        onChange(index);
      }
    }
    return { source, setAvatar };
  }

  root.PuzzleArt = { create };
})(window);
