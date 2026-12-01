"use strict";

const sharp = require("sharp");
const { mkdir } = require("node:fs/promises");
const { collections } = require("../tidy-pilot");

const palette = { orange: [233, 155, 77], blue: [73, 150, 211] };

async function build(item) {
  const source = `assets/${item.source}.png`;
  const { data, info } = await sharp(source).trim({ threshold: 3 }).resize(128, 128, { fit: "inside" })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const color = palette[item.color];
  for (let offset = 0; offset < data.length; offset += 4) {
    const light = (data[offset] * 0.21 + data[offset + 1] * 0.72 + data[offset + 2] * 0.07) / 255;
    const shade = 0.57 + (light * 0.66);
    for (let channel = 0; channel < 3; channel++) data[offset + channel] = Math.min(255, Math.round(color[channel] * shade));
  }
  await sharp(data, { raw: info }).png().toFile(item.art);
}

async function main() {
  await mkdir("assets/tidy", { recursive: true });
  await Promise.all(collections.flat().map(build));
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
