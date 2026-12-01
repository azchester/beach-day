import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const manifest = require("../sound-hunt-content");
const dependencies = resolve(process.argv[2] || "node_modules");
const espeakPath = join(dependencies, "@echogarden/espeak-ng-emscripten/espeak-ng.js");
const { default: loadVoice } = await import(pathToFileURL(espeakPath));
const compiler = await loadVoice();
const voice = new compiler.eSpeakNGWorker();
const artwork = join(dependencies, "@twemoji/svg");

voice.set_voice("en-us");
voice.set_rate(145);

const illustrations = {
  desk: '<path d="M14 20h72v14H14zm3 14h8v43h-8zm58 0h8v43h-8z" fill="#ad6845"/><rect x="48" y="36" width="28" height="22" rx="2" fill="#c4814a"/><path d="M24 18l2-12h22l5 12" fill="#5698cd"/><path d="M55 16l12-7 12 5-12 6z" fill="#f4b859"/>',
  elbow: '<path d="M18 24c9-4 14 0 22 10l19 17 13-13c6-6 10-4 16 1 3 5 3 9-1 13L65 78c-3 4-11 4-16 0L16 48c-12-11-6-20 2-24z" fill="#e9a575"/><circle cx="56" cy="69" r="9" fill="#df9162"/>',
  gate: '<path d="M14 13v73M86 13v73M18 26h64M18 59h64M18 26l64 33" stroke="#b06c49" stroke-width="9" stroke-linecap="round"/><path d="M31 29v26m19-26v26m19-26v26" stroke="#c68a58" stroke-width="7"/>',
  gum: '<path d="M22 30L8 17v39l14-9m55-17l15-13v39l-15-9" fill="#ba83cd"/><rect x="20" y="22" width="61" height="32" rx="6" fill="#9e68b7"/><path d="M34 38h32" stroke="#ffdd7b" stroke-width="6" stroke-linecap="round"/><rect x="29" y="61" width="52" height="18" rx="5" fill="#f4a7bf"/>',
  ink: '<path d="M16 55c0-10 5-17 13-19V20h23v16c8 2 13 9 13 19v24H16z" fill="#455888"/><path d="M27 54h29v20H27z" fill="#e5dfca"/><path d="M61 63L85 12l7 5-25 49-8 5z" fill="#465563"/>',
  igloo: '<path d="M10 75a40 40 0 0 1 80 0z" fill="#b0d9ef" stroke="#5a9bbd" stroke-width="3"/><path d="M18 55h64M30 39h40M49 36v18M32 55v20M67 55v20" stroke="#76adc8" stroke-width="3"/><path d="M38 75V62a12 12 0 0 1 24 0v13z" fill="#345c82"/>',
  inchworm: '<path d="M10 72c13-2 14-35 36-35 23 0 21 31 37 31" stroke="#83ad4e" stroke-width="15" stroke-linecap="round" fill="none"/><circle cx="86" cy="60" r="12" fill="#9bc85e"/><circle cx="90" cy="57" r="2" fill="#263b39"/><path d="M20 78h72" stroke="#896244" stroke-width="5" stroke-linecap="round"/>',
  lamp: '<path d="M35 13h31l14 32H21z" fill="#f1bc54" stroke="#ac7c44" stroke-width="3"/><path d="M52 46v31m-20 0h40" stroke="#5f7d94" stroke-width="7" stroke-linecap="round"/>',
  mat: '<path d="M18 22h62l13 57H6z" fill="#e2a36b" stroke="#b47049" stroke-width="4"/><path d="M24 29h52l10 43H14zm-2 10h61m-64 10h67m-71 10h74" fill="none" stroke="#f7cb83" stroke-width="3"/>',
  mitten: '<path d="M32 79l-9-40c-2-10 8-14 13-7l5 7V20c0-17 27-18 32-2 4 12 4 43-3 61z" fill="#a07cc0"/><rect x="31" y="72" width="41" height="13" rx="4" fill="#675c99"/><path d="M47 32l16 13m-16 0l16-13" stroke="#efcefa" stroke-width="3"/>',
  ostrich: '<ellipse cx="45" cy="56" rx="28" ry="18" fill="#453b4a"/><path d="M60 52c13-4 7-25 14-34" fill="none" stroke="#d89c81" stroke-width="8"/><circle cx="78" cy="17" r="9" fill="#d89c81"/><path d="M86 17l11 4-9 4zM42 69l-5 18h10m10-18l3 18h9" fill="none" stroke="#b57c5d" stroke-width="3" stroke-linecap="round"/><path d="M19 48l-9-10 15 4z" fill="#eee5d0"/>',
  quail: '<path d="M15 52L5 42l19 2z" fill="#69566c"/><ellipse cx="43" cy="56" rx="29" ry="21" fill="#8b7390"/><path d="M21 61c7-17 30-22 42-8-3 16-26 23-42 8z" fill="#af8d76"/><path d="M30 57l6 4m3-8l6 4m2-8l6 4m-9 9l6 4" stroke="#6e5260" stroke-width="3" stroke-linecap="round"/><circle cx="68" cy="43" r="16" fill="#706280"/><path d="M68 30c0-11 6-16 14-14" fill="none" stroke="#4e4359" stroke-width="6" stroke-linecap="round"/><path d="M82 40l11 5-12 3z" fill="#d5a46d"/><circle cx="73" cy="41" r="3" fill="#29202c"/><path d="M42 75v11h8m7-11v9h8" fill="none" stroke="#b4795e" stroke-width="4" stroke-linecap="round"/>',
  quilt: '<rect x="12" y="14" width="76" height="72" rx="6" fill="#f2d0a0" stroke="#916e75" stroke-width="3"/><path d="M17 20h20v20H17zm23 23h20v20H40zm23-23h20v20H63zm0 46h20v15H63zm-46 0h20v15H17z" fill="#d98592"/><path d="M40 20h20v20H40zm-23 23h20v20H17zm46 0h20v20H63zm-23 23h20v15H40z" fill="#78a9a1"/>',
  rake: '<path d="M53 12v57M29 66h48m-45 0v13m10-13v13m11-13v13m11-13v13m10-13v13" stroke="#87674d" stroke-width="6" stroke-linecap="round"/>',
  top: '<path d="M16 35c7-9 19-13 35-13s28 4 35 13L51 84z" fill="#e78b75"/><ellipse cx="51" cy="38" rx="35" ry="12" fill="#f2c451"/><path d="M51 32V14" stroke="#7a614b" stroke-width="7" stroke-linecap="round"/><path d="M25 50h51" stroke="#b45970" stroke-width="5"/>',
  towel: '<rect x="21" y="14" width="58" height="72" rx="7" fill="#76bcd0"/><path d="M21 25h58m-58 7h58m-58 36h58m-58 7h58" stroke="#f7f3d5" stroke-width="3"/><path d="M27 87v6m10-6v6m10-6v6m10-6v6m10-6v6m9-6v6" stroke="#70aabd" stroke-width="3"/>',
  umpire: '<path d="M36 56h27l13 12 4 22H20l4-22z" fill="#334960"/><path d="M32 60L15 55 9 43m58 17l17-7 5-11" fill="none" stroke="#334960" stroke-width="11" stroke-linecap="round"/><path d="M9 43l-2-5m82 4l3-5" stroke="#c98f6c" stroke-width="8" stroke-linecap="round"/><circle cx="50" cy="40" r="18" fill="#c98f6c"/><path d="M32 33c0-15 34-15 36 0l6 5H29z" fill="#21324c"/><path d="M34 38h32l-3 15-13 8-13-8zM34 45h32m-30 7h28M44 39v17m12-17v17" fill="none" stroke="#bfc5c9" stroke-width="3" stroke-linejoin="round"/><path d="M33 70h34l-4 17H37z" fill="#607388"/>',
  xylophone: '<path d="M17 25l67 7v8l-67-6zm0 38l67-8v8l-67 9z" fill="#8f6245"/><path d="M21 22v51m11-49v47m11-45v42m11-39v37m11-35v32m11-30v27" stroke-width="9" stroke-linecap="round" stroke="#dc806f"/><path d="M32 24v47m22-42v37m22-33v27" stroke-width="9" stroke-linecap="round" stroke="#65acc5"/><path d="M60 11l22 12" stroke="#9b6b4d" stroke-width="4"/><circle cx="59" cy="11" r="5" fill="#edc75e"/>',
  yak: '<path d="M17 50c-2-8-9-13-12-9 1 11 5 19 12 25" fill="#6d5550"/><path d="M14 58c1-19 14-28 32-28 17 0 26 11 26 26l-3 19-6-4-6 8-6-7-7 8-6-8-8 5-5-9-7 5z" fill="#765749"/><path d="M25 72v15m13-12v12m15-12v12m11-17v17" stroke="#3c3739" stroke-width="6" stroke-linecap="round"/><path d="M72 40c-10-2-17-10-16-18 4 7 8 9 15 9m10 9c12-3 16-11 16-17-3 6-8 9-15 9" fill="none" stroke="#dfc9a1" stroke-width="5" stroke-linecap="round"/><path d="M62 50c0-13 24-18 28-5l-2 19-7 7-5-6-7 1z" fill="#513c3a"/><path d="M66 46l11-13 10 9-8 4-6-1-5 9z" fill="#89634e"/><ellipse cx="81" cy="59" rx="8" ry="5" fill="#966e5a"/><circle cx="81" cy="48" r="2" fill="#23212a"/><path d="M24 55l4 12m8-17l3 16m9-14l3 13m8-10l2 11" stroke="#92705b" stroke-width="3" stroke-linecap="round"/>',
  zucchini: '<path d="M18 68c4-13 30-40 50-45 16-4 23 5 15 17-8 14-39 37-52 40-6 2-15-5-13-12z" fill="#66945d"/><path d="M61 28l11 15M29 72c12-18 24-27 37-35" stroke="#8dac59" stroke-width="4" fill="none"/><path d="M81 29l9-8" stroke="#45694d" stroke-width="7" stroke-linecap="round"/>'
};

function speech(text) {
  const chunks = [];
  const phonemes = [];
  voice.synthesize(text, (samples, events) => {
    if (samples?.length) chunks.push(Buffer.from(new Int16Array(samples).buffer));
    phonemes.push(...events.filter(event => event.type === "phoneme" && event.id && !event.id.startsWith("(")));
  });
  return { audio: Buffer.concat(chunks), phonemes };
}

function wave(audio) {
  const rate = voice.samplerate;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + audio.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(audio.length, 40);
  return Buffer.concat([header, audio]);
}

function sharpenClip(array) {
  const peak = Math.max(...array.map(value => Math.abs(value)));
  if (peak === 0) throw new Error("Empty speech cue");
  const gain = Math.min(8, 18000 / peak);
  return new Int16Array(array.map(value => Math.round(value * gain)));
}

async function renderArt(entry) {
  if (illustrations[entry.id]) {
    return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${illustrations[entry.id]}</svg>`)).resize(144, 144).png().toBuffer();
  }
  const icons = entry.icon.split("+");
  const layers = await Promise.all(icons.map(async (icon, index) => {
    const id = [...icon].filter(char => char !== "\ufe0f").map(char => char.codePointAt(0).toString(16)).join("-");
    let art;
    try { art = await readFile(join(artwork, `${id}.svg`)); }
    catch { art = await readFile(join(artwork, `${id.split("-")[0]}.svg`)); }
    const size = icons.length === 1 ? 124 : 90;
    return { input: await sharp(art).resize(size, size).png().toBuffer(), top: icons.length === 1 ? 10 : 14 + index * 19,
      left: icons.length === 1 ? 10 : 6 + index * 40 };
  }));
  return sharp({ create: { width: 144, height: 144, channels: 4, background: "#00000000" } }).composite(layers).png().toBuffer();
}

await mkdir("assets/sound-hunt", { recursive: true });
const renders = new Map();
for (const word of manifest.words) {
  const fixture = speech(word.name);
  const initial = fixture.phonemes[0]?.id.replace(/[ˈˌː]/g, "").replace("ᵻ", "ɪ");
  if (initial !== word.phoneme) throw new Error(`Unexpected initial sound for ${word.id}: ${initial}`);
  renders.set(word.id, fixture);
  await writeFile(word.audio, wave(fixture.audio));
  await writeFile(word.art, await renderArt(word));
}
for (const letter of manifest.letters) {
  if (letter.id === "X") {
    await writeFile(letter.audio, wave(speech("X").audio));
    continue;
  }
  const representative = manifest.words.find(word => word.letter === letter.id);
  const { audio, phonemes } = renders.get(representative.id);
  const onset = phonemes[letter.id === "Q" ? 2 : 1];
  const end = onset ? Math.round(voice.samplerate * onset.audio_position / 1000) : 2200;
  const fadeSamples = 90;
  const samples = new Int16Array(new Int16Array(audio.buffer, audio.byteOffset, end));
  for (let offset = 0; offset < fadeSamples; offset++) {
    const index = end - fadeSamples + offset;
    samples[index] *= 1 - offset / fadeSamples;
  }
  const cue = sharpenClip(samples);
  await writeFile(letter.audio, wave(Buffer.concat([Buffer.from(cue.buffer), Buffer.alloc(2205 * 2)])));
}
console.log(`Rendered ${manifest.words.length} word clips and pictures and ${manifest.letters.length} letter cues.`);
