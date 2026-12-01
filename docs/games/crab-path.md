# Crab Path

**Snapdly private pilot · Age four · Update the existing round progression**  
**Spatial navigation enrichment.** The child chooses a connected route to a visible destination and adjusts when an obstacle blocks it.

## Child experience

The child moves the crab toward a bucket by touching a glowing neighboring space. The crab travels one square horizontally or vertically. Rocks and water create detours on later boards. The child’s character stands beside the board, offers a visual next-step hint when tapped and celebrates when the crab arrives. The crab remains the piece the child moves.

The game opens directly on a board with six columns and four rows. The bucket remains visible. In regular play, highlight every walkable orthogonal neighbor. A tap on a blocked, diagonal, distant or current square gives brief visual feedback and leaves the crab in place. Only a tap on an adjacent obstacle counts toward guidance. During regular play, the child can retrace steps and take any legal route to the bucket. In guided practice, only the next square on a shortest route lights up and accepts a tap. A visible home control returns to the games menu at any time. Reaching the bucket completes the round once. Lock board input during the celebration. Preserve the existing transition timings of 1.35 seconds, or 0.65 seconds with reduced motion. The ninth finish waits for the child’s choice.

## Round progression

Play three layouts in order, with three rounds per layout and nine rounds total. The opening board of each layout is Round 1. The grid is 6 × 4 throughout.

| Layout | Crab start | Bucket | Obstacle count by round |
|---|---|---|---|
| 1. Right to left | Right edge, in either middle row | Left edge, in the same row | 0 → 2 → 4. The opening route takes five moves straight across. |
| 2. Left to right | Left edge | Right edge | 2 → 4 → 6. Choose two scattered obstacles for the opening board. |
| 3. Reach one entrance | One of the four center squares | Random edge square, including corners | 4–5 → 6–7 → 8–9. Choose one orthogonal neighbor of the bucket as its entrance. Block the other orthogonal neighbors and place three scattered obstacles elsewhere. A corner bucket needs one entrance blocker. Other edge buckets need two. |

Sample scattered obstacles on distinct empty squares, outside the endpoints and any reserved entrance cells. Require at least two possible simple routes from the start on each opening. Sample only openings that satisfy the board checks below. Two scattered obstacles give Layout 2 an immediate route choice. Layout 3 adds a third scattered obstacle and the challenge of finding the bucket’s entrance. Both rocks and water count toward the totals and block movement.

Within a layout, keep the start, bucket, and existing obstacles in place. After the crab reaches the bucket, show a short celebration. For Rounds 2 and 3, return the crab to the start and show both new obstacles as the next round opens. Keep the bucket’s sole entrance open and reachable in Layout 3.

After Round 3 in Layouts 1 and 2, open the next layout with its own endpoints and obstacles. After the ninth round, offer **Play again** and **More games**. **Play again** or re-entering from the menu starts a fresh playthrough at Layout 1. Each playthrough can draw new positions and obstacles within the layout rules.

### Choosing the new obstacles

- Use the completed route with loops removed. For example, if the child visits a square, explores a side branch, and returns to that square, leave the side trip out when choosing what to block. Keep all moves in the play record.
- Place at least one of the two new obstacles on an interior square of that route. Keep the start, bucket, and Layout 3 entrance clear. For the pilot, every board must have a route of ten moves or fewer. The child may take as many moves as needed. The ten-move limit applies to the shortest route from the layout start.
- Choose an opening that can handle any route the child takes to the bucket. For Round 2, choose a pair that also leaves a valid Round 3 change for every reachable route to the bucket. Check these conditions before offering the board so even an unexpected route can lead to the next round.

Give each cell a stable ID from 0 to 23, in reading order from the top left. The four center cells are 8, 9, 14 and 15. For chronological loop erasure, initialize a list with the start. Append each newly visited cell. On revisiting a cell already in the list, remove everything after its earlier occurrence. The list on arrival at the bucket is the route to block.

**Board validation.** Precompute and bundle a versioned collection of openings and two-obstacle transitions that works offline. To validate a Round 2 state, list all legal pairs for Round 3. A pair must use two distinct free cells, preserve protected cells, and leave a shortest start-to-bucket route of 1–10 moves. The union of the cells in eligible pairs must intersect *every* simple route through the current board. Test this by temporarily blocking that union on the current board and checking that the bucket becomes unreachable. Restore the board after the test. For an opening, repeat the same test using only pairs whose resulting Round 2 state also passes the Round 3 test. For a check guaranteed in Round 2, filter its candidate boards to the check distance rule before testing coverage. Reject a failing state when building the collection. At play time, choose among the certified pairs intersecting the child’s loop-erased route. Keep the pair together. The union is only a validation aid. When more than one pair qualifies, vary the choice and log the pair.

**Reference boards for engineering and QA.** Lists below use the cell IDs above. Alternative Round 2 pairs are separate choices. Between them they cover every possible loop-erased opening route. Each listed Round 2 board still supports a legal Round 3 pair for every route through it.

| Layout and fixture | Start / bucket / entrance | Opening obstacles | Example certified Round 2 pairs | Opening → Round 2 shortest moves |
|---|---|---|---|---|
| 1, standard | 11 / 6 / unrestricted | None | (0, 7) or (0, 12) | 5 → 7 or 5 |
| 2, pending check | 18 / 23 / unrestricted | 11, 22 | (6, 15) or (13, 19) | 7 → 9 with either pair |
| 3, pending check | 14 / 2 / 3 | 1, 8, 9, 13, 18 | (5, 16) or (10, 15) | 6 → 10 with either pair |

A separate ordinary Layout 3 example starts at 8, with bucket 11, entrance 10 and obstacles 1, 5, 17, 18, 23. The straight opening route is 8–9–10–11. Adding 0 and 9 leaves a five-move route above and another below. If the child takes the upper route, adding 2 and 3 forces a change and leaves the five-move route below. Use a different pair when the lower route was taken.

## Adaptive progression and parent brief

The game applies these rules from play events, including while AI assessment is pending. Every finish at the bucket clears the current round. Guidance changes the controls on the current board, and a harder check occupies a detour round within the nine-round sequence.

### Guided practice on the current board

Start each board attempt with regular controls and a count of zero. Add one for each tap on an adjacent rock or water tile and for each avatar request that displays a cue. A regular avatar cue marks one shortest next step for up to 5.5 seconds of foreground play. A legal move, board close or entry into guidance clears it. Tapping the avatar while the cue is still visible leaves the cue in place and records a request with no new display. A repeat request counts once it displays a cue after the previous one clears. Both event types share one count, which carries across moves on the same attempt. Enter guided practice immediately on the third qualifying event, keeping the board and the crab’s current square.

If the third event is an avatar cue, record that cue once, then switch immediately to the first guided step without incrementing again. Clear the regular neighbor highlights when guidance starts. Highlight only the next square on a shortest remaining route to the bucket. Use shortest-path distance around obstacles. If several steps tie, use the first in right, left, down, up order for both a regular hint and a guided step. Keep the guided step highlighted until the child taps it. All other squares, including neighbors that are legal in regular play, stay unhighlighted and unavailable for moves. After each move, highlight only the next square. Keep guidance active until the child reaches the bucket or the attempt ends. Record taps on any other square as ignored. Avatar taps during guidance can point again to that same highlighted step with no new qualifying event. Inputs outside the board and its controls, canceled touches and extra fingers in the same gesture never change the route or help count.

### Harder check after independent detours

Two consecutive qualifying regular detours queue a harder check. A completed regular Round 2 or 3 must meet all four conditions to qualify.

- The legal move sequence visits each square at most once, including the start.
- The game displayed zero avatar hints and the child stayed in regular controls.
- The child tapped zero rock or water tiles anywhere on the board.
- The child finished within two legal moves of that board’s shortest route from start to bucket.

A step away from the bucket can qualify when it visits a new square and the route stays within the two-move limit. Opening rounds and incomplete attempts leave the count unchanged. Before a check is queued, a completed regular detour that falls short resets the count. Store the count and any pending check per child profile so they carry across visits. Keep the two qualifying attempts linked to the pending check until it starts. While a check is pending, intervening regular finishes leave those two evidence IDs intact. A guided regular detour finish clears the round and resets a streak that has yet to queue a check.

Use the next eligible Round 2 or 3 as the check. Its shortest route takes nine or ten moves and is longer than the start’s horizontal plus vertical distance to the bucket, so every route requires at least one step away. Keep the round’s endpoints, obstacle counts, blocked prior route and entrance rules. Try check-eligible certified pairs for the actual loop-erased prior route before choosing a regular pair. When none qualify, open its regular board and keep the check pending. When a check is pending at the start of Layout 2 or 3, use a prevalidated opening that can support it in Round 2. Starting the check consumes the pending check and resets the consecutive-detour count. Later regular detours build new evidence.

The child passes the check by reaching the bucket with zero displayed avatar hints and no guided practice. Regular legal-neighbor highlights are available throughout unassisted play, and revisits, obstacle taps and extra moves are allowed for a pass. A finish after a displayed avatar hint or guided practice records completion with support. An attempt that ends before reaching the bucket records an incomplete check. The consumed check stays in history. Two new qualifying detours can earn another.

### Leaving, reporting and syncing

A menu exit, profile switch or terminated app ends an unfinished attempt. Returning starts Layout 1 with a new playthrough ID. Backgrounding a still-running app pauses timers and input. Foregrounding resumes the same board if its session is valid for continued play. Preserve per-profile check readiness across visits. Remove earlier star selections from the routing decision. An outage during play allows the current game to continue through all nine rounds with bundled boards and local guidance.

Use the shared offline, device-revocation and cross-device rules. Queue events against their originating profile, playthrough and original play time. Keep unrelated playthroughs distinct across devices. Treat the profile’s readiness count, pending status and associated evidence IDs as one versioned value so competing updates cannot combine a count from one tablet with evidence from another. On reconnect, reconcile the most recent original change using the shared tie-break rule, retaining distinct played attempts and their observed outcomes.

Every bucket finish is a **round** completion. A **full activity** completes only when the ninth round finishes in the same playthrough, including a supported finish. Publish one static activity report and send one caregiver email link for that child and playthrough after backend acceptance. Repeated uploads and re-opening the end screen use the same completion ID. A new completed replay earns its own report. Earlier exits contribute observations to the live and weekly reports.

### Parent brief

Use the shared navigation assessment to describe what the child did after the route changed and how much help they used. Describe a passed check as completing the harder route independently. For a supported finish, describe the help the child received. A parent brief could say, “Your child found two detours independently. On the harder board, they finished by following one highlighted step at a time.” Suggest placing a familiar object beyond a chair and asking the child to show a way around it.

## Required telemetry

Use the shared gameplay records for profile, attempt, event and timing fields. Each board opening gets its own attempt ID. Record actions in order and link decisions to the exact attempt or events that triggered them. Use board cell IDs for all positions. Use stable IDs to deduplicate retried uploads so one tap, cue or qualifying detour counts once.

| When | Data to record |
|---|---|
| A board starts | Playthrough ID, layout, round, board role (opening, regular detour, or harder check), rules version, dimensions, start and bucket cells, and shortest legal route length. Record each obstacle’s cell and type, identifying opening, carried-over and newly added obstacles. For Layout 3, record the sole entrance and the obstacles blocking the bucket’s other neighboring squares. For a detour, link the prior completed attempt and identify which new obstacle cells block its route after loops are removed. |
| The child taps a square | Origin and target cell, target tile type, adjacency, and current mode. Record whether the crab moved, the tap was invalid, or guidance ignored it. For a legal move, record whether it revisited any square in the attempt, including the start, and link the hint or guided step if the move followed one. For a tap counted toward guidance, record the updated count. |
| The child requests an avatar hint | Current cell, whether the request displayed a cue, and its target cell when shown. Record the updated guidance count when the cue qualifies. Link a subsequent move that follows the cue. Keep requests that display no cue identifiable. |
| Guided practice starts or shows a step | Record the three qualifying tap or hint event IDs and the entry cell on the same board attempt. For each guided cue, record current cell, highlighted next cell, remaining shortest route length, and the move event if the child takes it. |
| A regular detour ends or check readiness changes | For a completed regular detour, record whether it met each of the four strong-play conditions. Record the profile’s consecutive count before and after the decision and whether a check became pending. Keep the two qualifying attempt IDs as evidence. |
| A pending check is deferred or starts | Link to the original readiness decision. Record the layout and round considered, the reason for deferral if the board cannot support a check, or the attempt ID of the check that starts. At check start, record its shortest route length and the start’s horizontal plus vertical distance to the bucket. |
| A board attempt ends | End reason, active time, final cell, legal moves, revisits, obstacle taps, other invalid taps, ignored taps during guidance, displayed avatar hints, and guided steps. For a completed route, record the actual move count minus the shortest legal route length. Record whether guidance was used and how it ended. On a check, record passed, completed with support, or incomplete. For a regular finish also identify independent versus guided or avatar-assisted completion. An invalid board tap never changes the crab’s position. A legal revisit remains exploration for reporting. Record whether the attempt cleared the round and the resulting progression. |
| A playthrough ends or the child chooses what to play next | Record ninth-round completion or earlier exit, and link any child-initiated replay or game change to the activity the child selects. Log the child’s choice separately from automatic board transitions. |

## Requirements and acceptance checks

| Behavior | Check on a landscape tablet |
|---|---|
| The child can identify the crab, bucket and available next moves without reading. | Open Crab Path with sound off. Verify the starting board has a reachable bucket. Tap a highlighted neighbor and watch the crab move exactly one square. |
| The board enforces the movement rule in both directions. | Tap a diagonal space, a distant space, water and a rock. The crab stays in place. Move away from the bucket to take a detour, then step back onto a previously visited walkable square. |
| The character can show a hint and the child still moves the crab. | Tap the approved or default character on an unfinished board. One shortest-route step highlights. Wait, then tap a legal square yourself. Verify the request and cue appear in the attempt record. |
| The game opens directly into its route sequence. | Open Crab Path from a new profile and from a profile with an earlier saved star preference. Confirm the first board is available immediately. |
| Three layouts have three rounds each. | Start on an open board with the crab on the right. Confirm that a short celebration precedes each automatic transition. Verify Layout 2 starts on the left with random obstacles and Layout 3 starts in the center with the bucket on an edge. After the ninth round, check for Play again and More games. Re-entering from the menu starts at Layout 1. |
| Obstacles accumulate within each layout and leave a reachable route. | Verify the opening counts and that Rounds 2 and 3 keep the grid, endpoints, and prior obstacles. Complete an opening route with a side trip that returns to the same square. Verify that exactly two obstacles appear and one blocks the route after the side trip is removed. With the ordinary Layout 3 reference board, try the upper and lower Round 2 routes on separate runs. Each should allow Round 3 to add a valid pair and leave a route within ten moves. Verify that the avatar hint leads to a reachable bucket and the board fits on a landscape tablet. |
| Layout 3 keeps a single entrance. | Test a corner bucket and a bucket elsewhere on an edge. Verify that the opening has exactly three scattered obstacles plus the appropriate entrance blockers. Count one walkable orthogonal neighbor of the bucket in all three rounds, and verify that it stays in the same square and remains reachable. |
| Three qualifying events start guided practice on the current board. | On separate runs, make three adjacent obstacle taps, request three shown avatar cues, or use a mix that totals three. Verify regular movement is available after two events. Trigger the third event from a square with multiple legal neighbors. Verify only one shortest-route step lights up. Tap a different neighbor that is legal in regular play and verify it stays unhighlighted, the crab stays put, and the tap is recorded as ignored. Follow the cues to the bucket, checking that each move highlights only the next step. Verify the next round restores regular movement. |
| Strong play triggers a harder check within the nine rounds. | Finish one regular detour on a shortest route and a second in two extra moves. Use no hints, revisits, or obstacle taps. Verify the next eligible detour is a nine- or ten-move check that requires a step away from the bucket. On separate runs, finish a regular detour after revisiting a square, seeing a hint, tapping an obstacle, or taking more than two extra moves. Verify the round clears and the detour resets the qualifying count. Verify that a pending check carries forward if the layout cannot support it. |
| Any unassisted finish passes the harder check. | Reach the bucket after backtracking, tapping one obstacle, and taking more than two extra moves. Verify the check passes and advances if the child received no hint or guidance. On separate runs, finish after an avatar cue or guided practice. Verify both advance and record completion with support. Verify leaving the board mid-check records an incomplete check. |
| Assessment reflects navigation evidence. | Use independent detours, legal backtracking, and repeated avatar hints on separate runs. Verify the brief describes the detours and the role of hints. |
| Telemetry distinguishes blocked moves from exploration and guidance. | Tap a nonadjacent rock and verify it is an obstacle tap with the guidance count still at zero. Tap an adjacent obstacle, revisit a square, tap another adjacent obstacle, and request a cue. Verify the two adjacent taps and shown cue trigger guidance on the same attempt. Tap a different square during guidance and verify it is recorded separately as ignored. Finish and verify the revisit, guided moves, and extra moves appear in the record. |
| Check readiness is traceable per profile. | After one qualifying detour, end another attempt before reaching the bucket and return. Verify the unfinished board stays incomplete and the count remains one. Finish a second qualifying detour, replay its telemetry upload, and verify one pending check tied to the two attempt IDs. Trace a deferral and eventual check start to that decision. Play on a different child profile and verify its evidence and readiness are independent. |
| Every shipped board can progress for every legal route. | Run the coverage check against every bundled opening and each eligible Round 2 child state. Independently enumerate the simple paths of the three reference openings. The expected totals are 3,400, 531 and 28 respectively. Verify each path intersects a certified pair. Verify every next board respects its obstacle count, entrance and ten-move cap. |
| Offline completion reaches the right caregiver report. | Go offline during round eight, finish nine, then reconnect. Verify one completion and report after valid sync, plus one email link even after upload retry. On a revoked device, verify sign-out and queue clearance happen before upload. Exit on round eight in a separate run and verify no full-activity report. |
| Inputs during transitions preserve the round boundary. | Tap the bucket twice on arrival, then the avatar while celebrating. Verify a single finish and no new hint. Background the app during play, return and verify the same board with paused time excluded. Leave via Home and re-enter to verify a fresh opening and retained readiness. Test on an iPad and an Android tablet in landscape. |
| Concurrent play preserves evidence. | Use two tablets with the same profile and change readiness at different original times. Sync in both arrival orders. Verify the later readiness value and its matching evidence IDs win and each distinct attempt is retained once. |

## Pilot observation

Watch a decision where two legal moves are available. Does the child choose a useful detour, revisit an earlier position, or ask their character for help? Reaching a bucket by following every highlighted square gives limited evidence of planning a whole route. Count only child-initiated replays or game changes as voluntary engagement. An optional everyday example is choosing a way around a chair to reach a familiar object.

The prototype’s movement and hint logic is in `path.js`. Its six-board star recipes must be replaced by this nine-round sequence. [Shared pilot requirements](../product-mvp.md)
