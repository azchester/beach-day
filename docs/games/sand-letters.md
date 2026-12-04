# Sand Letters

Sand Letters covers 26 print capitals on a landscape tablet. Children watch an authored demonstration, trace the path, copy a separate example and write from a spoken letter name. A later-day check opens before the letter picker. The fixed free lesson uses L. The bundle includes 26 spoken letter names, 26 formation cues and six spoken, feature-specific hints. The letter-name recordings are separate from Beach Sound Hunt phonemes.

The on-device template classifier compares normalized pen paths with capital, reversed-form and confusion prototypes. Trace scoring also measures coverage of the fixed guide and stray marks. Assessment runs after Done in a dedicated worker with a 1.5-second deadline. Unavailable, invalid and timed-out results are uncertain. The game discards ink when the attempt closes. The server receives structured judgments, cue delivery, version numbers and per-board counts.

The first model-free success on each distinct capital contributes one alphabet slot. The server unions those slots across visits and devices. It publishes one archived completion and mail record per child and content pack. A later-day result is a separate observation. The caregiver map shows the strongest dated observation for each practiced capital.

## Synthetic evaluation

Model, rubric, thresholds and preprocessing are version 1. The held-out fixture uses one separately authored glyph per capital and two simulated input variants. Each target has one positive and 25 wrong-capital trials per simulated input. Letter paths used for classification and instruction are separate from these test glyphs. Synthetic finger and stylus results describe geometry transformations.

Run `node scripts/evaluate-sand-letters.js` for per-capital counts and timings. Run `node --test test/sand-letters.test.js` for guided matching, neutral input, the named R and F confusions, persistence, immutable first answers and cross-capital discrimination.

Across 52 positive trials, 42 matched, 0 were mismatches and 10 were uncertain. Across 1,300 negative trials, 0 were false matches and 204 were uncertain. These trials reuse one glyph per letter, so an overall error rate for children’s handwriting cannot be inferred. The project owner approved this version for live beta play. A consented evaluation of child-produced forms and physical tablet timing remains outstanding. [Release decision](../open-items.md#family-play-approval)

The table records a December 2 desktop Node run. Latency covers the classifier after input capture and excludes worker scheduling and rendering. Each p95 uses 26 submissions. There were no false matches or false mismatches for any target or input mode.

| Capital | Positive result, finger / stylus | Uncertain negative trials, finger / stylus | p95 ms, finger / stylus |
|---|---|---|---|
| A | uncertain / uncertain | 3 / 3 | 1.55 / 0.46 |
| B | match / match | 4 / 4 | 0.68 / 0.08 |
| C | match / match | 4 / 4 | 0.07 / 0.16 |
| D | match / match | 4 / 4 | 0.07 / 0.07 |
| E | match / match | 4 / 4 | 0.10 / 0.19 |
| F | match / match | 5 / 5 | 0.09 / 0.07 |
| G | match / match | 4 / 4 | 0.16 / 0.07 |
| H | match / match | 4 / 4 | 0.07 / 0.07 |
| I | match / match | 4 / 4 | 0.07 / 0.07 |
| J | match / match | 4 / 4 | 0.16 / 0.11 |
| K | match / match | 4 / 4 | 0.06 / 0.07 |
| L | match / match | 4 / 4 | 0.06 / 0.14 |
| M | match / match | 4 / 4 | 0.16 / 0.10 |
| N | uncertain / uncertain | 3 / 3 | 0.08 / 0.13 |
| O | uncertain / uncertain | 4 / 4 | 0.11 / 0.07 |
| P | match / match | 4 / 4 | 0.06 / 0.06 |
| Q | match / match | 4 / 4 | 0.09 / 0.07 |
| R | match / match | 4 / 4 | 0.07 / 0.06 |
| S | uncertain / uncertain | 4 / 4 | 0.07 / 0.10 |
| T | match / match | 4 / 4 | 0.07 / 0.07 |
| U | uncertain / uncertain | 3 / 3 | 0.06 / 0.06 |
| V | match / match | 4 / 4 | 0.07 / 0.09 |
| W | match / match | 4 / 4 | 0.07 / 0.06 |
| X | match / match | 4 / 4 | 0.07 / 0.07 |
| Y | match / match | 4 / 4 | 0.16 / 0.07 |
| Z | match / match | 4 / 4 | 0.06 / 0.06 |

## Integration checks

The browser acceptance script takes a synthetic household fixture, an output directory and an optional `WebKit` engine argument. For the free entitlement branch, run it against a disposable local database with `SNAPDLY_SYNTHETIC=1` and `SNAPDLY_DB` pointing at the fixture database. It uses the shipped menu, offline L scoring and later-day R practice, a two-tablet alphabet sync with a lost acknowledgement, the caregiver archive, and a separate sibling profile. It exercises model failure by returning a 404 for the worker’s classifier file during a new free visit. Both Chromium and WebKit passed. A score on an actual child’s handwriting and physical accessibility observation remain to be evaluated.
