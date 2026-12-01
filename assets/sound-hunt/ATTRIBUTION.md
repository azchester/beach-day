# Beach Sound Hunt engineering fixtures

The game packages one illustration and one spoken-name clip per approved word ID, plus a separate cue for each letter. This set supports synthetic engineering checks. Some pictures use a related object or a composite to stand in for the named item. An educator and audio reviewer still need to audition every cue and verify that every image elicits its intended name before family use.

The fixture artwork includes Twemoji graphics by Twitter, Inc. and contributors under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The generator rasterizes the graphics and combines several into new compositions. It also draws original illustrations for several fixture entries. [Twemoji source](https://github.com/twitter/twemoji)

The speech fixtures use the en-US eSpeak NG voice. The generator tests the first phoneme of each rendered word against the manifest and extracts short letter sounds from the matching word clips. It renders the spoken letter X separately. Neither renderer nor artwork dependency is used at runtime. [eSpeak NG](https://github.com/espeak-ng/espeak-ng)

Run these commands from the repository root to regenerate the assets.

```sh
npm ci
fixture_tools="$(mktemp -d)"
npm install --ignore-scripts --prefix "$fixture_tools" @echogarden/espeak-ng-emscripten@0.3.5 @twemoji/svg@15.0.0
node scripts/build-sound-fixtures.mjs "$fixture_tools/node_modules"
node --test test/pilot-board-content.test.js
```
