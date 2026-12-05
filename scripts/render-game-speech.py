"""Render the bundled en-US recordings. See assets/sound-hunt/ATTRIBUTION.md."""

import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import wave

from kokoro_onnx import Kokoro
from misaki.espeak import EspeakFallback
import numpy as np
import onnxruntime as ort


ROOT = Path(__file__).resolve().parents[1]
VOICE = "af_heart"


def catalog(module):
    return json.loads(subprocess.check_output(
        ["node", "-p", f"JSON.stringify(require('./{module}'))"], cwd=ROOT
    ))


def write_clip(path, samples, rate):
    # Keep quiet consonant attacks and releases. Remove the long lead-in the
    # model sometimes inserts before a single sound, then leave brief headroom.
    if rate != 24000 or not np.all(np.isfinite(samples)):
        raise ValueError(f"Invalid waveform for {path.name}")
    peak = np.max(np.abs(samples))
    if peak < 0.01:
        raise ValueError(f"Silent recording for {path.name}")
    active = np.flatnonzero(np.abs(samples) > peak * 0.006)
    clip = samples[max(0, active[0] - rate // 50):active[-1] + rate // 25 + 1].copy()
    fade = min(rate // 250, len(clip) // 2)
    ramp = np.linspace(0, 1, fade)
    clip[:fade] *= ramp
    clip[-fade:] *= ramp[::-1]
    voiced = clip[np.abs(clip) > peak * 0.05]
    gain = min(0.79 / peak, 0.14 / np.sqrt(np.mean(voiced ** 2)))
    pcm = np.rint(np.pad(clip * gain, (rate // 100, rate // 20)) * 32767).astype("<i2")
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wav:
        wav.setparams((1, 2, rate, len(pcm), "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())


def after_spoken_intro(samples, rate, word):
    # The short lead sentence gives an isolated word natural sentence-final
    # intonation. Cut in the quiet pause between sentences, before its onset.
    frame = rate // 200
    frames = samples[:len(samples) // frame * frame].reshape(-1, frame)
    energy = np.sqrt(np.mean(frames ** 2, axis=1))
    active = np.flatnonzero(energy > 0.006)
    if not len(active):
        raise ValueError(f"Missing speech for {word}")
    gaps = [(right - left, left, right) for left, right in zip(active, active[1:])
            if 0.18 < (left - active[0]) * frame / rate < 1.1
            and (active[-1] - right) * frame / rate > 0.12]
    if not gaps or max(gaps)[0] * frame / rate < 0.08:
        raise ValueError(f"No clear sentence break before {word}")
    _, left, right = max(gaps)
    return samples[(left + right) // 2 * frame:]


def render(args, staged):
    ort.disable_telemetry_events()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    session = ort.InferenceSession(str(args.model_dir / "kokoro-v1.0.onnx"),
                                   sess_options=options, providers=["CPUExecutionProvider"])
    voice = Kokoro.from_session(session, str(args.model_dir / "voices-v1.0.bin"))
    english = EspeakFallback(british=False)

    def pronunciation(text):
        phones, _ = english(SimpleNamespace(text=text))
        if not phones:
            raise ValueError(f"No pronunciation for {text}")
        return phones

    def speak(relative, phones, speed, word=None):
        audio, rate = voice.create(phones, voice=VOICE, speed=speed, is_phonemes=True,
                                   trim=False, sentence_pause=0 if word else 0.20,
                                   clause_pause=0 if word else 0.08)
        if word:
            audio = after_spoken_intro(audio, rate, word)
        write_clip(staged / relative, audio, rate)

    if args.bank in ("both", "sound-hunt"):
        hunt = catalog("sound-hunt-content")
        onsets = {}
        for word in hunt["words"]:
            phones = pronunciation(word["name"])
            # Kokoro represents the voiced affricate with one token.
            onset = word["phoneme"].replace("dʒ", "ʤ")
            if not phones.lstrip("ˈˌ").startswith(onset):
                raise ValueError(f"Unexpected onset for {word['name']}: {phones}")
            onsets[word["letter"]] = onset
            label = word["name"]
            speak(word["audio"], pronunciation(f"Listen. {label}."), 0.93, word=label)
        for letter in hunt["letters"]:
            key = letter["id"]
            # Render the isolated sound itself. Q includes its glide, and X
            # uses the spoken letter name under the written-X matching rule.
            phones = pronunciation(key) if letter["rule"] == "letter-name" else onsets[key]
            speak(letter["audio"], "kw" if key == "Q" else phones, 0.86)

    if args.bank in ("both", "sand-letters"):
        sand = catalog("sand-letters-content")
        directory = Path("assets/sand-letters")
        if not args.features_only:
            for letter, entry in sand["letters"].items():
                speak(directory / f"name-{letter.lower()}.wav", pronunciation(f"Write capital {letter}."), 0.95)
                speak(directory / f"form-{letter.lower()}.wav", pronunciation(entry["cue"]), 0.95)
        for feature, cue in sand["featureCues"].items():
            speak(directory / f"cue-{feature.replace('_', '-')}.wav", pronunciation(cue), 0.95)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=os.environ.get("KOKORO_MODEL_DIR", "."))
    parser.add_argument("--bank", choices=("sound-hunt", "sand-letters", "both"), default="both")
    parser.add_argument("--features-only", action="store_true")
    args = parser.parse_args()
    if args.features_only and args.bank != "sand-letters":
        parser.error("--features-only requires --bank sand-letters")
    with tempfile.TemporaryDirectory(dir=ROOT / "assets") as tmp:
        staged = Path(tmp)
        render(args, staged)
        clips = sorted(staged.rglob("*.wav"))
        for source in clips:
            dest = ROOT / source.relative_to(staged)
            dest.parent.mkdir(parents=True, exist_ok=True)
            source.replace(dest)
    print(f"Rendered {len(clips)} speech clips.")


if __name__ == "__main__":
    main()
