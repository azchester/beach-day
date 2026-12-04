# Activity and tutor verification

The December 2, 2026 build extends Beach Day at `bf673083f4e8ad863f4509c0896abcd1ade7a0c5` with eight games and ten activity identities. The [shared lesson engine](../lesson-engine.js) scores first responses in nine identities. Crayon records visits and page completion. Sand Letters scores submitted strokes on the tablet. The caregiver portal shows dated observations, assistance and follow-up outcomes.

## Evidence

| Scenario | Result in a disposable synthetic household |
| --- | --- |
| Paint by Number | An independent mismatch, correction and separate hint survived offline completion. Device restart and retry produced one archived report and one mail delivery. The live caregiver view refreshed 12.6 seconds after acceptance in the browser rehearsal. |
| Beach Sound Hunt | Both modes ran through six levels. Two households received different eligible demonstrations for the same letter. The browser used predetermined model responses and the real authenticated API to exercise both branches. Immediate and later independent checks reached the correct caregiver. |
| Beach Picnic | Two tablets independently completed the final round. Both acknowledgement orders retained their distinct boards, converged on skill estimates, and produced one saved completion. A supported readiness board preserved the child's existing round. |
| Tide Pool Tidy, Crab Path and Beach Puzzle | Browser play exercised the mandatory practice and attribute contrast, both supported route detours, and a fresh puzzle pair after a demonstrated join. |
| Sand Letters | Chromium and WebKit exercised offline scoring, blank recall, the fixed free sample, an unavailable classifier and repeat submissions. Two devices reached 25 then 26 distinct capitals for one archived report. See [scoring and per-capital synthetic results](games/sand-letters.md). |
| Crayon and caregiver access | Crayon stayed open-ended and artwork stayed local. The phone and desktop portal displayed five areas and ten identities. Saved reports and PDFs opened, retries preserved archived text, and switching siblings preserved household and child scope. |
| Free access | A previously tutored profile replayed the seven established games at fixed introductory difficulty. The browser observed zero gameplay, tutor or preference POSTs. The server rejected a direct difficulty change. Sand Letters provided its fixed L sample. |
| Installed apps | The Android 17 Pixel Tablet emulator and iPadOS 27.2 iPad Pro simulator passed the documented installed flows. A physical iPad mini running iPadOS 27.2.1 also opened a live Bedrock teaching example in Paint by Number. [Device results](tutor-native-verification.md) |

The December 2 local run passed 141 Node tests and 20 Python tests. Run `npm ci` and `npm test` from the repository root. The local Bedrock authoring suite uses Python 3.11 or newer. Install Playwright Chromium and WebKit for the browser checks. The standalone tests below create or intercept their own synthetic environments.

```sh
python3.11 -m unittest discover -s test -p test_bedrock_author.py
node test/browser-activity-teaching.cjs
node test/browser-lesson-cache.cjs
node scripts/evaluate-sand-letters.js
```

The [pilot build guide](pilot-build.md) describes the synthetic fixture for the remaining browser and installed tests. The Sand browser script takes the generated household JSON, an evidence directory and `Chromium` or `WebKit`. Use a fresh household for each run. The [development workflow](../.github/workflows/development.yml) includes Chromium, the Node suite and both native builds.

## Live teaching rehearsal and operational controls

Use a signed AWS identity authorized to assume the Snapdly curriculum role and the named, active project in Northern Virginia. Set `SNAPDLY_BEDROCK_PROJECT_ID`, `SNAPDLY_BEDROCK_REGION`, `SNAPDLY_BEDROCK_MODEL` and, for role assumption, `SNAPDLY_BEDROCK_ROLE_ARN` in the server environment. The adapter checks project retention, source-region invocation logging and, for US Ergo, the active inference profile and its destination models before sending a selection. The response must contain an eligible strategy and its corresponding reason or the approved continue choice. The request deadline is two seconds on the tablet.

```sh
aws sts get-caller-identity --query Arn --output text
SNAPDLY_LIVE_LESSON_TEST=1 node --test --test-name-pattern='Live Bedrock strategy' test/pilot-backend.test.js
```

On December 2 the live check passed in AWS CloudShell using commit `bbf9e80`. The Snapdly author IAM user assumed the curriculum role in Northern Virginia. The application verified the named project's active status, zero retention, disabled regional invocation logging and the active US Ergo inference profile. Each result passed the server's eligible-strategy and reason checks.

| Synthetic history | Model-selected strategy | Reason | End-to-end server decision time |
| --- | --- | --- | --- |
| Paint, repeated mismatches | `match-mark` | `repeated_error` | 1,330 ms |
| Sound Hunt, prior independent picture matches | `model-example` | `repeated_error` | 1,132 ms |
| Sound Hunt, earlier unsuccessful bridge and repeated M distractor | `model-example` | `repeated_error` | 1,469 ms |

Each CloudShell case required a model-sourced answer. A disabled, timed-out or discarded answer fails the rehearsal. The approved continue choice passes. The Android emulator verified the ordinary-play fallback. The [installed Android fixture](../test/android-paint.cjs) can exercise the live route using `SNAPDLY_TEST_LESSON=live`.

The signed build from `d51a892` passed the live Paint by Number check on a physical iPad. The first Sun board timed out at 1,954 ms. On a fresh board, Bedrock selected `match-mark` for `repeated_error` in 1,645 ms. The tester tapped **Show me** and confirmed that **Match the mark** opened. [Physical iPad evidence](tutor-native-verification.md#physical-ipad-paint-by-number)

Existing core approvals recorded under the earlier notice keep local practice, progress and reports. Sending a teaching request requires the current confirmed notice and its recorded authorization for Bedrock. A legacy approval by itself leaves remote teaching off.

For a routing or validation incident, set `SNAPDLY_TUTOR_REMOTE=off` on the app process and restart it. Children can continue the authored activity and ordinary local practice. Restore the configured route after its synthetic checks pass. The initial release has one compatible rubric and parameter pack. For a future pack rollback, retain the original facts and earned credits, verify compatibility with retained checkpoints, and rehearse rebuilding projections before switching packs. [Staff commands and audit](pilot-operations.md#authenticate-and-audit-staff-operations)

## Remaining family release work

| Owner | Evidence still required |
| --- | --- |
| Curriculum and content | The project owner [approved all 153 Sound Hunt clips for family play](../assets/sound-hunt/ATTRIBUTION.md#family-play-approval). Sand Letters is also approved for beta play. Handwriting accuracy and abstentions on representative child-produced capitals still need measurement. [Release decision](open-items.md#family-play-approval) |
| Mobile QA | Exercise touch, stylus, accessibility, audio, process death and sync on physical iPad and Android hardware. Measure the 50 ms p95 local-selection target on the oldest supported device. |
| Inference and privacy | Review current disclosures, consent and processor settings before family use. Test production removal and restore under the existing operations plan. |
| Release and operations | Assign named release owners. Verify production mail and operator coverage, signing, store review, the reviewer household, public deletion path and an invited family's install through the distribution channels. |
