import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const manifest = require("../sound-hunt-content");
const dependencies = resolve(process.argv[2] || "node_modules");
const espeakPath = join(dependencies, "@echogarden/espeak-ng-emscripten/espeak-ng.js");
const { default: loadVoice } = await import(pathToFileURL(espeakPath));
const compiler = await loadVoice();
const voice = new compiler.eSpeakNGWorker();

voice.set_voice("en-us");
voice.set_rate(145);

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

await mkdir("assets/sound-hunt", { recursive: true });
const renders = new Map();
for (const word of manifest.words) {
  const fixture = speech(word.name);
  const initial = fixture.phonemes[0]?.id.replace(/[ˈˌː]/g, "").replace("ᵻ", "ɪ");
  if (initial !== word.phoneme) throw new Error(`Unexpected initial sound for ${word.id}: ${initial}`);
  renders.set(word.id, fixture);
  await writeFile(word.audio, wave(fixture.audio));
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
console.log(`Rendered ${manifest.words.length} word clips and ${manifest.letters.length} letter cues.`);
