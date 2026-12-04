# Beach Sound Hunt content

The tablet bundles 127 picture and spoken-name pairs and 26 separate letter cues. The current illustrations were added in commit `dc7dd3e`. Earlier engineering artwork included Twemoji graphics by Twitter, Inc. and contributors, rasterized and combined in some compositions. [Twemoji source](https://github.com/twitter/twemoji) · [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/)

## Family play approval

On December 3, 2026, the project owner approved all 127 picture and spoken-name pairs (version 2) and all 26 letter cues (version 1) for family play. The [approval list](../../sound-hunt-approvals.js) identifies the exact files covered by that decision.

## Approve a pair or cue for family play

The content owner coordinates picture recognition review with an early-childhood educator and pronunciation review with an audio reviewer. Compare the illustration with its spoken name and first sound in the manifest. For a letter, audition its isolated cue and confirm the scoring rule, including the written-X exception. Record the decision in the team's review record with the asset IDs and versions. Use synthetic households for review until family release is authorized.

After approval, add the exact manifest ID to the corresponding `words` or `letters` table in [sound-hunt-approvals.js](../../sound-hunt-approvals.js). Each entry records the manifest `version`, the review reference in `record`, and the SHA-256 hex digest of the clip in `audioSha256`. A word also requires the reviewed illustration's digest in `artSha256`. Obtain the digests with `sha256sum` or `shasum -a 256` on the files listed in the manifest. Increment the asset version and obtain a new review when the label, pronunciation, cue, or picture changes.

Run `node scripts/check-sound-approvals.js` to validate the recorded entries against the bundled bytes. Run `node scripts/check-sound-approvals.js --release` before family distribution to verify coverage of all 153 entries. The tablet build and family pilot server check every recorded digest. Hosted family play draws from reviewed pairs and reviewed letter cues. An unavailable level preserves progress and offers retry and Games. Synthetic households and standalone engineering previews can exercise the entire bank offline.

## Regenerate speech fixtures

The en-US eSpeak NG voice supplies the engineering clips. The generator checks each rendered word's first phoneme against the manifest, extracts each short letter cue from a word clip and records the letter name for X. Run the following commands from the repository root. [eSpeak NG](https://github.com/espeak-ng/espeak-ng)

```sh
npm ci
fixture_tools="$(mktemp -d)"
npm install --ignore-scripts --prefix "$fixture_tools" @echogarden/espeak-ng-emscripten@0.3.5
node scripts/build-sound-fixtures.mjs "$fixture_tools/node_modules"
node --test test/pilot-board-content.test.js
```
