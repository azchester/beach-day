# Beach Sound Hunt content

The tablet bundles 127 picture and spoken-name pairs and 26 separate letter cues. The current illustrations were added in commit `dc7dd3e`. Earlier engineering artwork included Twemoji graphics by Twitter, Inc. and contributors, rasterized and combined in some compositions. [Twemoji source](https://github.com/twitter/twemoji) · [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/)

## Family play approval

On December 4, 2026, the project owner approved the new spoken recordings for family play. Sound Hunt uses the 127 spoken picture names (version 3) and 26 letter cues (version 2) in `voice-2/`. The approval also covers all 58 Sand Letters recordings from the same iPad build, comprising 26 capital names, 26 formation directions and six correction prompts. [Reviewed audio revision](https://github.com/azchester/beach-day/commit/e992fee090cf0aeba9a8f4d4907ebfa1219cb36f) · [Sound Hunt approval hashes](../../sound-hunt-approvals.js) · [Reviewed Sand Letters files](https://github.com/azchester/beach-day/tree/e992fee090cf0aeba9a8f4d4907ebfa1219cb36f/assets/sand-letters)

## Approve a pair or cue for family play

The content owner coordinates picture recognition review with an early-childhood educator and pronunciation review with an audio reviewer. Compare the illustration with its spoken name and first sound in the manifest. For a letter, audition its isolated cue and confirm the scoring rule, including the written-X exception. Record the decision in the team's review record with the asset IDs and versions. Use synthetic households for review until family release is authorized.

After approval, add the exact manifest ID to the corresponding `words` or `letters` table in [sound-hunt-approvals.js](../../sound-hunt-approvals.js). Each entry records the manifest `version`, the review reference in `record`, and the SHA-256 hex digest of the clip in `audioSha256`. A word also requires the reviewed illustration's digest in `artSha256`. Obtain the digests with `sha256sum` or `shasum -a 256` on the files listed in the manifest. Increment the asset version and obtain a new review when the label, pronunciation, cue, or picture changes.

Run `node scripts/check-sound-approvals.js` to validate the recorded entries against the bundled bytes. Run `node scripts/check-sound-approvals.js --release` before family distribution to verify coverage of all 153 entries. The tablet build and family pilot server check every recorded digest. Hosted family play draws from reviewed pairs and reviewed letter cues. An unavailable level preserves progress and offers retry and Games. Synthetic households and standalone engineering previews can exercise the entire bank offline.

## Regenerate the spoken recordings

Sound Hunt and Sand Letters share Kokoro’s American English `af_heart` voice. The authoring tool renders mono 24 kHz PCM WAV files locally. Sound Hunt checks each word’s opening sound against the roster and renders each letter cue from phonemes, including /kw/ for Q and the letter name for X. Sand Letters reads the capital names, formation directions and six correction prompts from its game content. The tablet plays the bundled recordings offline. [Kokoro model and voice](https://huggingface.co/hexgrad/Kokoro-82M) · [ONNX model and voice pack](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1)

Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the linked release into one directory. From the repository root, run the following commands with Python 3.11 and Node installed.

```sh
python3.11 -m venv /tmp/snapdly-speech-env
/tmp/snapdly-speech-env/bin/pip install kokoro-onnx==0.6.1 misaki==0.9.4
/tmp/snapdly-speech-env/bin/python scripts/render-game-speech.py --model-dir /path/to/model-files
node --test test/pilot-board-content.test.js test/sand-letters.test.js
node scripts/check-sound-approvals.js --release
```

Use `--bank sound-hunt` or `--bank sand-letters` to regenerate one game. Add `--features-only` with `--bank sand-letters` for the six correction prompts.
