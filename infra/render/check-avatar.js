"use strict";

const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { performance } = require("node:perf_hooks");
const sharp = require("sharp");
const { avatarRenderer, normalizePhoto } = require("../../server/avatars");

async function main() {
  const photo = await normalizePhoto(await readFile(join(__dirname, "../../assets/kid-look.png")));
  const render = avatarRenderer({ mode: "local", localOrigin: "http://127.0.0.1:8769",
    localToken: process.env.SNAPDLY_INFERENCE_TOKEN });
  const started = performance.now();
  let preview;
  try {
    preview = await render(photo, AbortSignal.timeout(18 * 60_000));
    const image = sharp(preview);
    const { width, height, format, hasAlpha } = await image.metadata();
    const alpha = (await image.stats()).channels[3];
    if (width !== 512 || height !== 512 || format !== "png" || !hasAlpha || alpha.min !== 0 || alpha.max < 192) {
      throw new Error("Invalid synthetic preview.");
    }
    console.log(`SageMaker avatar rehearsal passed in ${Math.round(performance.now() - started)} ms.`);
  } finally {
    photo.fill(0);
    preview?.fill(0);
  }
}

main().catch(() => {
  console.error("SageMaker avatar rehearsal failed.");
  process.exitCode = 1;
});
