# Tutor release verification

The baseline is `5a5eec2`. The only change on main after the plan review at `7f9108c` removed Family Picnic. Both Beach Picnic modes in this release use solo play. For an enrolled child with remote teaching enabled, each new meaningful play event can request a teaching decision on the current board. Duplicate requests for the same event share a decision.

## Comparison with the reviewed implementation

| Status on main | Behavior |
| --- | --- |
| Working | Local play, activity progression, first-response adapters, shared BKT replay, protected offline queues, consent and entitlement checks, the regional Bedrock retention and logging checks, caregiver reports and deletion. |
| Partial | Tutor demonstrations and independent checks existed. The rule windows, readiness intervals, amount of decision context and checks for fresh material varied by activity. A selected or accepted action could be mistaken for a cue that actually appeared. |
| Missing | Per-option supporting references, a frozen board and event cutoff, a separate receipt for each delivered step, and a nine-entry rehearsal for curriculum, BKT agreement and live selection. |

## In-activity teaching

The game asks the model after a response, a Help tap, or an eligible board transition. It sends the activity goal, current board, recent observations, skill estimate, prior teaching outcomes and the cues the activity can show. The model can choose a cue on a first attempt or let play continue after repeated mistakes. Unsolicited coaching appears as an optional offer. On a Help tap, the model can give the standard activity hint or show a teaching example directly. Offline, the device answers the request immediately.

Offline, or when an online decision misses the two-second deadline, the device applies the existing rules to cached and current play. A new response, change of board or departure cancels the earlier offer. Level progression and readiness checks keep their existing decision paths.

## Evidence used by the deterministic fallback

| Entry | Rule for an optional offer | Independent check |
| --- | --- | --- |
| Sound Hunt pictures | The current miss and an earlier miss for the same sound among the last three comparable ordinary boards, with different picture sets. A recurring wrong sound permits comparison. | Fresh word and position with the same sound and number of choices. |
| Sound Hunt letters | The two-board rule for the same letter. A picture bridge also needs two independent picture dates. X has a separate letter-name action. | Fresh word and position for the letter. |
| Picnic Set a Place | Same unaided item-to-slot error on consecutive ordinary boards in rounds 2–6 of one run and visit. Fork and napkin confusion permits the item comparison. | Rearranged basket at the original round. |
| Picnic Serve the Guests | In rounds 2–4, a complete seat chosen first on two consecutive ordinary boards while another seat needed an item. | First seat choice in a new guest arrangement. |
| Tide Pool Tidy | Errors on consecutive completed boards under the same rule. The next board must actually be required practice, before a placement. | First unaided placement when the rule returns. |
| Paint by Number | Same wrong pot on two distinct regions among the last three for the same mark and stage. Both regions may be in one picture. | Different uncued region in the same label group at a comparable stage. |
| Beach Puzzle | Pair help before a join on each of two separate completed puzzles of the same size. | Different neighboring pair on a fresh puzzle. |
| Crab Path | Help on two of the last three completed routes with the same detour layout. Harder check routes are excluded. | New detour with ordinary controls. |
| Sand Letters | Two completed regular boards for the same letter and stage in one visit. A repeated independent stroke error or two unaided tracing successes qualify. | First uncued submission on fresh recall sand. |

Sound readiness uses two consecutive clean boards at levels 2–4 across at least two targets. Set readiness uses all four items on two clean boards with different basket orders in rounds 1–2. Serve readiness uses all four items and a different guest or seat position in round 1. Earned advancement takes priority. Each resolved readiness offer requires two new qualifying boards. Each unsuccessful, declined or interrupted teaching strategy requires independent responses on two new attempts for that target before it can repeat.

## Automated checks

Run from the repository root with the Node runtime in the development workflow.

```sh
npm ci
npm test
python3 -m unittest discover -s test -p test_bedrock_author.py
npx playwright install chromium webkit
node test/browser-activity-teaching.cjs
node test/browser-lesson-cache.cjs
```

The parity tests pass tablet events through the server's attempt validator and compare facts, layouts, predictions and replay. The rule tests exercise the observation immediately below each threshold, its qualifying observation, declines, interruptions, uncertain and assisted responses, and later repeat points. The browser rehearsal uses a controlled selector. The live rehearsal below uses the configured model.

## Curriculum acceptance and live model checks

The project owner accepted the curriculum for this release on December 4, 2026. Independent labels are optional. Run the live model check against the synthetic histories even when no labels are available.

```sh
node scripts/evaluate-tutor.js live
```

Use the approved Snapdly Bedrock project, signing identity, region and model. Every entry needs at least 95% timely permitted answers within two seconds. Record calls, local continues, validation failures, response bytes, token counts, median and p95 latency. Supply the applicable USD prices per million tokens using `SNAPDLY_INPUT_USD_PER_MILLION` and `SNAPDLY_OUTPUT_USD_PER_MILLION` to report estimated cost. Examine failed cases. For a future independent comparison, `review-form FILE` generates blind packets and `live FILE` scores completed labels against both the model and the authored baseline. [Project configuration](activity-tutor-verification.md#live-teaching-rehearsal-and-operational-controls)

The audited `tutor-health START_ISO END_ISO CASE_UUID` command reports outcomes by skill, starting evidence and format. Use `tutor-health START_ISO END_ISO --usage CASE_UUID` for calls, token usage and calls per eligible foreground child-hour. Counts use boards completed or left within the reporting window. Use a full representative rehearsal window to set the operating budget.

## Checks on the release candidate

Install the tablet bundle built from the PR revision on a physical iPad, pointed at a server from the same revision. Use a synthetic child enrolled on both clients for the reconnection check. Record the build revision, OS and device for each result, and identify any simulated client. Android testing is informational for this release. [Tablet build and installation](pilot-build.md)

1. At an approved pause, decline an offer, accept another, interrupt a cue and complete a comparable unaided check. Check the caregiver view and delivery receipts against the screen.
2. Take both devices offline. Play overlapping skills, terminate and reopen the app, and reconnect the devices in reverse order. Compare their model counts and probabilities after both acknowledge. Confirm one receipt per delivered step, original practice dates and a usable board throughout.
3. Exercise queued refusal, expired access, profile removal and deletion during inference. Confirm the offer expires and protected local data clears.
4. Measure the normal local practice selection on the oldest supported device. Record the sample, median and p95. The limit is 50 ms at p95. Measure the tablet’s two-second deadline with the live ZDR route as well.
5. After these gates pass, merge, build the client and server from the merge SHA and use the repository deployment and distribution paths. Verify both running build identities, then smoke-test an enrolled household, a free profile, a delivered cue and a subsequent unaided response on the deployed revision.
