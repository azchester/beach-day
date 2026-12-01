# Beach Puzzle

**Snapdly private pilot · Age four**

**PRD status** Ready for pilot implementation

**Learning objective** Use picture details, edges, and relative position to connect parts of a whole. This activity practices spatial reasoning in the Mathematics area.

## Child experience

The child opens Beach Puzzle and chooses one of twelve illustrated scenes from the gallery. Their first puzzle starts with nine pieces. After they advance, each picture they choose starts at their saved level. Pieces arrive in a loose pile along the bottom of the beach towel. The child can start anywhere. When they bring two neighboring pieces into alignment, the pieces snap together and move as a group. An unmatched piece stays where the child leaves it, within reach. The small reference picture opens a larger preview, and the broom organizes loose pieces and groups without undoing joins.

The child’s approved illustration or default character sits beside the board. An avatar hint highlights two neighboring pieces from different groups when the child taps the character. The child still has to bring the pieces together. The hint, preview, broom, and snap feedback work with sound off.

Use the existing Beach, Sandcastle, Crab, Dolphins, Mermaid, Kite, Treasure, Whale, Beach at night, Shell boat, Rainbow and Starfish pictures. The gallery thumbnail, full preview, piece faces and completed image for one attempt use the same scene and artwork version. A four-piece starter remains a post-pilot option.

## Joining, arranging and hints

- Deal one singleton per source-image cell. Each flat outer edge and pair of complementary interior edges corresponds to its source-grid position. Pieces never rotate. Overlap in the opening pile is allowed if each piece has an exposed touch area or can be reached with Tidy. Dragging the towel has no effect. A primary drag moves the entire touched group, preserves its internal offsets, and brings it to the front. Ignore a second pointer during the drag. A canceled gesture leaves the group reachable and produces zero joins.
- On release, compare only pieces in different groups that share an edge in the source grid. Use the exact target position one grid cell to the correct side of the neighbor. Snap when the distance from the released position to that position is at most one-third of a rendered cell width, including the boundary. Measure before clamping at the board edge, then bring the whole joined group into reach. Diagonals, wrapped rows, reversed sides and visually similar but unrelated pieces stay separate. A free drop simply leaves the piece on the towel.
- If several pairs qualify, align to the closest one. Break an exact tie by the lower row-major moving piece ID, then the lower stationary piece ID. Merge each additional group already exactly seated against the newly joined group, allowing up to one logical pixel for layout rounding. Count one merge per distinct group absorbed. A second edge shared by the same two groups earns no extra merge. Dealing, hinting, Tidy, and rotating the tablet cannot join pieces.
- Preview shows the full current picture and suspends piece and tool input until dismissed. Closing returns to the same arrangement. Tidy lays out joined groups above loose pieces, preserves every join and keeps both pieces and controls reachable. Resize the board and scale groups together if the tablet changes orientation. Resuming landscape preserves the scene, piece groups, controls and attempt ID. Use pictured controls and visual feedback that a preschooler can follow with sound off. Give each control a platform accessibility label.
- On a hint tap, show a visible outline around the two pieces of one valid cross-group neighboring pair. Use a stable ordering of row-major piece IDs to resolve ties. The child makes the move. The cue clears after its two groups meet, a new cue replaces it, or the attempt ends. Record each tap that actually displays a cue once, including a repeated demonstration of the same pair. Link the most recently displayed relevant cue to the first merge it assists. A merge is counted once even if that pair was highlighted twice. Mark the first merge that brings the two highlighted pieces into the same group as cued. Other merges stay separately identifiable. Preview, Tidy and ordinary snap feedback are self-chosen tools or feedback.

## Difficulty and progression

| Level | Pieces | How the child earns the next level |
|---|---|---|
| 1 | 9 in a 3 × 3 grid | One hint-free finish in five minutes or less, or three hint-free finishes at any pace. |
| 2 | 16 in a 4 × 4 grid | One hint-free finish in ten minutes or less, or three hint-free finishes at any pace. |
| 3 | 25 in a 5 × 5 grid | Final level. After finishing, the child can choose another picture or return to the games menu. |

The gallery opens directly. The app selects the earned level for every deal. If a prototype profile has only a manually selected star preference, initialize the pilot at nine pieces. Preserve any existing, validated earned levels and credits. The game checks for advancement after each completion and saves the earned level to the child’s profile when they qualify. **Continue** starts a fresh board of the same picture at the next level. Otherwise, **Try again** starts a fresh deal of the same picture at the current level. At either point, the child can choose a different picture or return to the games menu. Completing the 25-piece board finishes that picture’s run. **Play again** opens the gallery. Any picture chosen from the gallery starts a fresh board at the child’s saved level, with the completion tally they have earned at that level. Leaving an unfinished board ends the attempt. The next visit begins at the gallery.

### Progressive scaling

- Start each attempt with a fresh hint count and clock. Count an avatar hint when its cue appears, even if the child makes a different join. Preview and Tidy are available at every level and stay separate from hints.
- Count all foreground time between the board becoming playable and the final snap, including time spent looking at the pieces or using the preview. Pause the clock while the app is in the background or the device is locked. The child can play at their own pace past either limit. Timing appears only in the protected parent brief.
- Credit each distinct hint-free finish once at the level played. Keep the tally per child and level across picture changes, retries, and visits. Three finishes can come from the same picture or different pictures. A hinted or unfinished attempt leaves the tally as it was. A newly earned level starts its own tally at zero.
- Apply the completion rule in the game as soon as the final piece snaps into place, including while AI assessment or the parent brief is pending. Evaluate the attempt at the level played. Save the completion credit and any newly earned level together so a retried upload cannot grant either twice. Use the recorded result to explain progression in the parent brief.

Use a monotonic foreground-duration clock and compare the unrounded duration to 300,000 or 600,000 milliseconds. Count time in an open picture picker until the child dismisses it or chooses a replacement, since the original attempt remains open. Opening and dismissing a picker preserves the current deal. Choosing a new picture, including the same picture, closes an unfinished deal as restarted and creates a new attempt. Leaving for Games closes the attempt as left. A process termination ends an open attempt as interrupted using the latest recorded progress and elapsed foreground time. Reopening after termination begins at the gallery.

At completion, present the child's next choices only after local credit and the outcome have been saved together. When the third hint-free finish also meets the time limit, record both qualifying reasons and grant a single level advance. Hide the play toolbar, preview, hint and broom controls at every completion. Reopening the gallery never discards earned progress. If another valid device has already earned a higher level when the next deal starts, open at the highest known earned level.

Review hint-free foreground completion times and how children do on the next level after the first playtests.

## Offline progress and concurrent play

Package the pilot gallery, scene artwork and local joining, hinting and progression logic with the app. A signed-in child can continue an open puzzle offline, finish it and use its normal next choices inside Beach Puzzle. Entering another game requires a connection. Queue each attempt and event under the active profile with its original play date and a stable ID. Validate the session before syncing. Revocation clears pending play and local profile data before anything uploads.

For each child and level, combine unique hint-free completion attempt IDs from valid devices. A qualifying finish at Level 1 or 2 contributes once to that level regardless of arrival order. Preserve every valid attempt in history. Compute earned progress from the combined records, including cases where multiple devices each saw fewer than three finishes. Grant each child-level unlock once and keep the highest earned level. A late Level 1 completion cannot change the Level 2 tally. A current board keeps its originally dealt level through its final merge. When the next board opens it uses the newest known unlock. Show a single **Continue** to the higher level in place of **Try again** if an unlock arrived from the other device during play. Preserve the same next-picture and menu choices.

## Parent brief

Follow the shared parent-report requirements in the Beach Day product brief. A full Beach Puzzle activity is one completed 25-piece picture, with or without an avatar cue. Every completed 25-piece attempt, including a replay, earns one archived activity report and one caregiver delivery after backend acceptance. Use child and attempt ID for deduplication. A completed nine- or 16-piece board, a level unlock, or a partial 25-piece board updates the live and applicable weekly reports. None of those events triggers the full-activity report. Show the child’s saved level and a recent attempt that illustrates how they put the picture together. Report the piece count and completion outcome. For an unfinished board, use the largest connected group to describe observed progress. State how many avatar cues appeared when relevant, and describe reference preview or Tidy use as a choice the child made during play.

| What happened | What the parent brief shows |
|---|---|
| Finished a 9- or 16-piece board | Foreground completion time and the level’s limit for one hint-free finish. Explain that the time covers the period the puzzle was open in the foreground. |
| Working toward the next level | Number of credited hint-free finishes at the current level out of three. Show progress across pictures and visits. |
| Earned a new level | Which finish qualified within the time limit or which three hint-free finishes counted. Describe the higher level as ready until the child starts a board at that level. |
| Finished a 25-piece board | Completion and the support the child used. The 25-piece board is the final level. |

For example, “Finished the nine-piece picture in 4 minutes 20 seconds without an avatar hint. The five-minute target was met and the 16-piece level is ready.” For the other route, “Finished three nine-piece puzzles without avatar hints and earned the 16-piece level.” Suggest trying a familiar physical puzzle and finding two pieces that show parts of the same object.

## Required telemetry

Collect the shared gameplay records in the Beach Day product brief for each puzzle. Give each new board its own attempt ID, including retries of the same picture. Measure progress through group merges and completed boards. Free moves and failed snaps are exploration.

| When | Data to record |
|---|---|
| A puzzle becomes playable | Scene ID and version, level, piece count, and entry path from the gallery, **Try again**, or **Continue**. Link a retry to its preceding attempt. Link the first board at an earned level to the advancement record, even when it starts from the gallery. |
| Pieces snap together | The two pieces that aligned, the groups that merged, the resulting group size, and the hint event if it highlighted pieces from the two groups merged by this snap. Count one join per group merge. Link multiple merges from one release with a common drop ID. A finished board has exactly 8, 15 or 24 merges at the respective level. Use piece IDs and event outcomes in telemetry. Keep raw touch coordinates on the device. |
| The child uses a tool | Record preview opens and Tidy uses as distinct events. For each avatar tap, record whether it showed a cue and which two pieces it highlighted. The advancement rule uses the count of shown cues. Join records show which cues the child acted on. |
| The attempt ends | Outcome, total foreground duration, hints shown, group merges, merges linked to a cue, and number of pieces in the largest group. Record a completed board, leaving for the menu or gallery, or an interruption under the shared outcomes. |
| The game evaluates Level 1 or 2 | For a completed board, record its level and time limit, whether the finish was hint-free, whether it earned a credit, and the tally before and after. If a level was earned, record the applicable criteria met, the triggering attempt ID for the timed finish, or the credited attempt IDs for the three-finish route. Keep the earned level and the first attempt played at that level identifiable as separate events. |

## Requirements and acceptance checks

Verify child-facing cases in the installed pilot apps on an iPad and an Android tablet. Use seeded layouts and a controllable clock for the spatial and time boundaries.

| Behavior | Check on a landscape tablet |
|---|---|
| Choosing a picture uses the child’s saved level. | Open the gallery and verify all twelve pictures are available. Choose a picture on a fresh profile and verify nine pieces. Earn Level 2 and choose another picture from the gallery before tapping **Continue**. Verify 16 pieces. Earn Level 3 and choose a previously played picture. Verify 25 pieces. |
| Correct neighbors join and unrelated pieces remain freely movable. | Drag two unrelated pieces near one another, then join two actual neighbors. Move the joined group across the towel and add another piece. |
| The avatar gives one joining hint. | Tap the character after a join and confirm that two neighboring pieces in different groups highlight in place. Join an unrelated pair first and then connect the hinted groups. Check that the hint is associated with the second join. |
| The preview and broom support independent problem-solving. | Open and close the full-picture preview mid-assembly. Use the broom with singles and a joined group. All pieces remain reachable and the existing group stays joined. Check after a tablet resize or orientation change back to landscape. |
| Finishing reveals the whole picture and the next choices. | Join the last pieces and confirm the toolbar, preview, and broom disappear. Complete the 25-piece board and verify that **Play again** opens the gallery and **More games** returns to the menu. |
| Both levels allow a timed finish or three hint-free finishes. | At nine and 16 pieces, finish within the level’s time limit with zero hints. Verify that **Continue** deals the same picture at 16 and 25 pieces respectively. In separate playthroughs, finish three times over the time limit with zero hints at each level, changing pictures after the first finish and reopening the game after the second. Verify **Try again** after the first and second finishes and **Continue** after the third. |
| Timing appears only in the parent brief. | Finish with zero hints at exactly five minutes on the 9-piece board and ten minutes on the 16-piece board. Verify both qualify. Play past each limit and confirm the child can keep working, with the timer and limit absent throughout play and on the completion screen. Confirm the protected parent brief shows the recorded foreground completion time and applicable limit. |
| The clock counts time in the foreground. | Keep a playable board in the foreground without touching it, open and study the preview, then background the app and return before finishing. Confirm the recorded completion time includes both foreground intervals and excludes the background interval. |
| Each profile tracks its own hint-free finishes per level. | Earn Level 2 through three hint-free Level 1 finishes and verify that Level 2 starts at zero. At Level 2, finish once over the time limit with zero hints, then finish within the limit using a hint. Choose another picture and verify that the tally remains at one. Replay an upload and confirm the same finish is credited once. Switch to a second profile at Level 2 and verify that its own tally applies. |
| Leaving returns the child to the gallery. | Leave an unfinished 16-piece board, reopen the game, and choose a picture. Verify a fresh 16-piece board with the same tally. Switch to a second profile that has yet to advance and confirm its picture starts with nine pieces. |
| Telemetry reflects joins and tool use. | Move unrelated pieces, snap together actual neighbors, open the preview, and use Tidy. Leave the puzzle unfinished and verify the join and tool records, largest group size, and incomplete outcome. Verify the brief credits the progress and describes the preview as a tool. |
| Progression telemetry explains the parent brief. | With AI assessment pending, earn the next level through three hint-free finishes across different pictures. Replay the final upload and verify one advancement tied to the three attempts. Open the brief before starting a new board and verify that it shows the higher level as ready and explains how it was earned. Start a different picture from the gallery and verify the level start links to that advancement. Repeat on a separate profile for the timed route. |
| Spatial boundaries and interruptions | With a 90-unit cell, drop a true neighbor exactly 30 units from its correct seat, then 31 units away on a fresh board. Only the first joins. Try a diagonal, reversed orientation of the pair, second pointer and canceled drag. None produce a join. Place one piece between two correctly seated groups. Verify two merges with one drop ID and no duplicate merge from touching two edges of the same group. |
| Time thresholds use unrounded play time. | Test a zero-hint first finish at 300,001 ms on nine pieces and 600,001 ms on 16 pieces. Each earns one tally credit and leaves the level unchanged. Repeat from two prior credits and within the time limit. One level is earned and both qualifying criteria are recorded. |
| Offline replay and full activity reports | Disconnect mid-puzzle and finish. Reconnect and retry the same upload. Verify one activity report and one email delivery for a 25-piece finish, dated to the original play date. A completed nine-piece board, a 16-piece unlock and a partial 25-piece picture produce live evidence with no activity-completion report. Complete another 25-piece picture and verify a second report. Revoke an offline device and verify it signs out before uploading. |
| Concurrent credits | Complete two over-time hint-free nine-piece boards on tablet A and one on tablet B under the same child. Sync in either order and repeat one upload. Verify all three credits, one unlock, one fresh Level 2 tally, and a 16-piece next deal. If a fourth nine-piece board is open during reconciliation, it remains at nine pieces until closed. |
| Legacy preferences and process exit | Open a legacy profile that only selected three stars manually. Verify nine pieces initially. Open a profile with verified Level 2 credit and verify 16 pieces. Terminate the app mid-board and relaunch. Confirm that progress history shows an interruption with no completion credit and the next visit opens the gallery. |

## Pilot observation

For a child new to the game, start by watching whether they can find and join a pair on a nine-piece board. Record what they did before the first join, including checking the reference, using Tidy, tapping the character, or asking an adult to help. Look for observable evidence of the skill, such as recognizing a boat across two pieces and bringing those parts together. Track choosing another picture separately from finishing the first. Ask the caregiver whether the child used a similar clue in a physical puzzle.

[Shared pilot requirements](../product-mvp.md) · [Puzzle logic](../../puzzle.js) · [Piece layout](../../puzzle-layout.js)
