# Tide Pool Tidy

**Snapdly private pilot · Age four · Extend an existing game**  
**Curriculum** · Sensorial. **Primary objective** · Recognize a kind across visually different examples and regroup the same objects by a different rule.

## Child experience

Tide Pool Tidy opens directly to familiar beach objects beside illustrated sorting pools. A cue showing the active rule stays visible above each pool. The child drags an object to a pool or taps the object and then the pool. A match stays put. A mismatch wiggles back so the child can try the same object again. Tapping their illustrated character highlights an available item and its matching pool.

The child sorts by kind, then color, then size, and finally by two attributes together.

**Touch behavior.** Tapping an unplaced item selects it. Tapping it again deselects it. Tapping another item changes the selection. A tap on a pool with an item selected or a drag released inside a pool submits one placement. Use the release point and nonoverlapping pool hit areas. A release outside all pools or an operating-system pointer cancellation returns the piece to the tray and counts as a canceled gesture. Selection changes, tapping an empty area and tapping a pool without a selection create no placement. A wrong pool leaves the piece available and selected. A matching pool locks it in place. Ignore a second finger during an active drag, further taps on locked pieces and input during an automatic board transition.

Tapping the avatar highlights the selected unplaced item and its matching pool. With no selection, use the first unplaced item in tray order. The child makes the placement. Keep the rule cues visible, including on a six-pool board after several objects have been placed. Keep Games reachable throughout play.

## Round sequence

| Round | Rule | What the child sees and does |
|---|---|---|
| 1 | Kind | Sort varied pictures of rocks, sandcastles, and shells into three pools. Each pool shows one example of its kind. |
| 2 | Color | Re-sort the same objects by color. Each pool shows only a plain swatch of its color. Use the same swatch shape and size for each color. |
| 3 | Size | Re-sort the same objects into big and small groups. One pool shows a large symbol and the other shows a small version of the same symbol. Keep the symbol’s shape and color the same. |
| 4 | Two attributes | Re-sort the same objects using the pair assigned to the circuit. Each pool shows both criteria. An item belongs in a pool when it matches both. |

### Pictures and pool examples

Use three object kinds throughout the progression: rocks, sandcastles, and shells. Draw recognizable variants within each kind. For example, the rock pool can show a smooth pebble while the pieces include a jagged rock and a rounded stone. A castle example can show a single tower while the pieces show an arch or several turrets. A shell example can show a scallop while the pieces include a spiral and a clam. Use visibly different forms or arrangements within a kind so the child identifies what the pictures have in common. Each kind pool’s reference art should differ from the sortable pieces on that board.

For the pilot, each circuit starts with six objects, two visually distinct pieces per kind. Use a different collection for the next circuit. The following sample shows one possible collection.

| Kind | Example piece | Another example piece |
|---|---|---|
| Rocks | Big orange jagged rock | Small blue rounded stone |
| Sandcastles | Small orange arch castle | Big blue turret castle |
| Shells | Big orange spiral shell | Small blue clam shell |

The sample has three kind groups and two groups each for color and size. It covers every pool combination for each of the three possible attribute pairs. Check that the sizes and colors are easy to distinguish on the tablet.

### Pilot collection and art contract

Use orange and blue for the two sorting colors and two visual sizes, small and big. Normalize each illustration to its visible artwork bounds and scale its longer side to the size token. The big token is 1.5 times the small token on the same board. Keep the two size classes visible even when pieces occupy different parts of the tray. Use the same two tokens for every kind. The tappable area for a small piece can extend beyond its artwork. Kind examples use neutral artwork so they do not imply an additional color or size requirement. Version the collection and store each object's stable ID, kind, illustrated silhouette, color and size.

The example above is a playable reference collection for all four rounds. To build other collections, deal one orange and one blue item of different silhouettes per kind, one small and one big. Assign big to orange for at least one kind and to blue for at least one other kind. This ensures that all four color and size combinations occur and that each kind occurs once with each color and once with each size. Give each kind a reference silhouette distinct from both of its playable silhouettes. Change at least one pictured silhouette between consecutive circuits. Shuffling the tray alone leaves the collection unchanged.

Ship at least two distinct, validated collections meeting these rules with the game. If a generated candidate fails validation, use a bundled valid collection that differs from the last in at least one silhouette. Verify every shipped piece against its color swatch and size marker on both tablet platforms. Sticks, kelp and glass from the existing prototype are outside the pilot rock category. Supply artwork or recolors that make both sorting colors recognizable across all three kinds.

### Two-attribute pools

In Round 4, show one pool for every combination of the two selected attributes. Multiply the number of pools from their single-attribute rounds to get the total. Each combined pool displays the cues for both values.

| Attribute pair | Pools |
|---|---:|
| Kind + color | 3 × 2 = 6 |
| Kind + size | 3 × 2 = 6 |
| Color + size | 2 × 2 = 4 |

Choose the pair before selecting the circuit’s collection so every pool in Round 4 has at least one matching object. Give each item exactly one valid destination. For example, when one pool is for orange shells, the collection also contains an orange sandcastle and a blue shell that belong in other pools.

### Circuits, advancement, and replay

- Shuffle the three Round 4 attribute pairs for each child’s first three completed circuits. Keep that order across visits and advance to the next pair when the child finishes a circuit. Replays after completion can draw any pair at random.
- A circuit uses the same six objects and assigned attribute pair through all four rounds and their retries.
- One completed board with zero mismatched placements clears its round. A finished regular board with a mismatch counts as an unsuccessful attempt. Earlier round clears still count toward the circuit. Count canceled gestures separately.
- When a board ends within a circuit, show a brief visual cue and automatically open the next board. After the first unsuccessful attempt, open the regular retry. After two unsuccessful attempts in the same round, open a mandatory simpler practice board before the next regular retry.
- Completing all four rounds earns one circuit credit, including when a round took multiple attempts. Three completed circuits mark the activity complete.
- After the first and second circuits, offer **Continue** and **More games**. Continue opens Round 1 with a new collection. After the third circuit, offer **Play again** and **More games**.
- Save completed circuits and pair order per child profile. When the child leaves mid-circuit and returns, open a fresh board in Round 1 with the saved circuit count. Keep the next pair in the sequence. The unfinished board and partial circuit reset. Replay keeps the completion status.

### Saved state and interrupted play

Create one shuffled pair order per child before the first circuit can be played. Both tablets serving that profile use the same order, including offline. Derive it from a shared profile seed or persist it with the child profile and cache it at entry. Ignore a star setting saved by the previous game version. A child with no circuit credits starts in the first slot.

Switching to another game or child, explicitly leaving, or relaunching after the app terminated ends an unfinished attempt. Re-entry starts Round 1 in that same circuit slot with a fresh attempt ID, an empty board and zero unsuccessful attempts. Preserve earlier observations. Briefly backgrounding and resuming the live app restores the board and excludes the pause from active time. Losing the network keeps the current board, round clears and local practice and circuit progression available.

Commit the final accepted placement, board outcome and resulting circuit credit together, retaining the original play time and stable IDs for sync. Track earned slots per child. Retrying the same event or completing the same initial slot on two tablets awards that slot once and retains each distinct attempt as evidence. Advance only to an uncredited slot. Syncing an older tablet cannot undo an earned slot. Apply the shared device session check and data-clearing rules on reconnect.

### Full-activity reports and replay

The third credited slot completes the first full Tide Pool Tidy activity. Give that three-circuit group a stable identity per child and generate one saved completion report after the backend accepts the evidence for its three slots. A single circuit, a practice board and an incomplete circuit contribute observations for the live and weekly reports. Each later set of three completed replay circuits produces another saved activity report. Each replay circuit can use any of the three pairs. Keep the first completion on the child’s profile and keep the same three-slot count across visits within each replay group.

Use an increasing group number and a slot within the group (1–3). Credit a given slot once even when two devices separately finish it. Preserve both circuit attempts in the history. Close a group only when all three slots have accepted credit. Stage out-of-order events until the missing prerequisites sync. The completed report retains the third credited slot’s original play date. Use the same completed-group identity for publication, email and retries. After the initial milestone, each circuit end can continue to offer Play again and More games while the next three-circuit group accumulates.

## Adaptive progression and parent brief

The four rounds are a fixed sequence. The game scales support within the current round. A completed six-object board with zero mismatches clears the round, including when a hint was shown. A completed board with one or more mismatches adds one unsuccessful attempt for that round, regardless of how many errors were corrected. An interrupted board and a canceled gesture do not add an unsuccessful attempt. After the first unsuccessful board, retry the regular board. After the second, automatically open mandatory practice. This works with or without an AI assessment.

Practice uses fewer pieces and clearer cues for the same rule. In Round 4, keep the circuit’s assigned pair and give the child choices that require both attributes to find the correct pool. Highlight the first piece and its matching pool automatically, then let the child make the move. Use the same recoverable feedback for subsequent placements. Once every practice piece is sorted, including any corrections, automatically return to the same round with the original six objects and reset its unsuccessful-attempt count. Earlier round clears remain credited within that circuit. Practice contributes learning evidence. Circuit credit comes from clearing all four regular rounds.

| Practice rule | Pieces and targets |
|---|---|
| Kind, color or size | Use two pieces with different values of the active attribute from the circuit collection. Show their two matching pools. Include the item from the first mismatch on the triggering board. |
| Any two-attribute pair | Use four items and four pools covering two values on each axis, one item per combination. For a kind axis select two kinds, including the kind of the first mismatched item. For color + size use all four combinations. Include the first mismatched item and pick other pieces from the same circuit. Both distractors sharing exactly one attribute with each item must be visible. |

Practice begins with all pieces in the tray. The first automatic highlight covers one piece and one matching pool. Once practice ends, deal all six original pieces again, empty each pool and restore all original pool criteria. Keep the regular pool order and rule cues on every retry of this round.

Use the shared assessment in the Beach Day product brief to track kind, color, size, and each two-attribute pair separately. Use first placements after a rule change on the same collection to assess that transition. Compare like boards and distinguish practice and placements with a shown cue from unassisted placements. Time and hint use provide context for the assessment. The game rules determine advancement and practice.

The parent brief can say, “Sorted all six objects by kind on the first try. After two color boards with a mismatch, practiced color with fewer objects. Then finished the six-object color board without a mismatch.” For that pattern, suggest sorting the same toys by kind and then by color. For a two-attribute challenge, suggest finding objects that match both criteria, such as toys that are both blue and small. Describe completed circuits separately from performance on a specific rule.

## Required telemetry

Collect the shared gameplay records in the Beach Day product brief for each sorting board.

| When | Data to record |
|---|---|
| A circuit starts | Circuit ID, group number and slot, first-three pair sequence or replay status, assigned Round 4 pair, and collection ID for the six regular objects. Start a new circuit ID when a child returns after leaving an incomplete circuit. |
| A board starts | Circuit ID, unique board attempt ID, round, rule or pair, and board role: first regular attempt, regular retry, mandatory practice, or regular retry after practice. Record the circuit's collection ID and the board's actual object IDs, each pictured variant's kind, color, and size, and each pool's criteria and position. On transition to a new rule, link the preceding round and its rule for that collection. |
| The child sorts an item | Item, chosen pool when applicable, tap or drag, action order, and result: correct, mismatch, or canceled. Link first attempts and corrections to the same item on that board. In Round 4, retain which selected-pool criteria the item matched so a one-criterion mismatch is distinguishable from a mismatch on both. |
| A cue is triggered | Source (automatic first-match guidance in practice or child-requested avatar hint), whether it appeared, item and pool highlighted, and event order relative to the placement. Mark placements of that item made after its cue appeared as assisted for the remainder of that attempt. Preserve the assistance status of earlier actions. A request that shows no cue does not mark a placement as assisted. |
| A board ends and the game transitions | Active time, end reason, items offered and sorted, first-placement successes, mismatch and correction counts, cancellations, and whether a regular round cleared. Record the unsuccessful-board count before and after the transition and its reason: advance, retry, mandatory practice after the second unsuccessful regular board, or return after practice with the count reset. Link the practice board to its triggering regular attempt and the following retry to its practice attempt. |
| A circuit ends | Circuit ID, assigned pair, cleared rounds, complete or unfinished outcome, whether milestone credit was awarded, and saved completed-circuit count. Deduplicate repeated uploads by child profile and circuit ID. Award at most one credit per group and slot across distinct circuit IDs. Track completed replays separately once the child has earned all three milestone circuits. |

For each board, one offered item is one opportunity. Its first submitted placement is its first response. A later correct placement after a mismatch is one correction for that item, even if the child tried several incorrect pools. Count every submitted mismatch. Distinguish independent and assisted first responses. Rule-switch evidence uses the first regular board immediately following a cleared round and identifies the preceding rule. Regular retries and practice have their own evidence.

## Requirements and acceptance checks

| Behavior | Check on a landscape tablet |
|---|---|
| The child can recognize each kind across different pictures. | Cover any text and mute audio. Verify three kind pools and that no sortable picture duplicates its pool’s reference art. Sort a jagged rock with a smooth pebble example, a castle with a different layout than its example, and a differently shaped shell. Each lands in the correct pool. |
| Every dealt item has a valid destination and touch errors are recoverable. | Complete rounds using both tap-to-place and drag. Try a wrong pool and then the correct one. Verify only one copy of the object moves. |
| The child can reclassify the same collection. | Verify each circuit starts with six objects, two per kind. Verify the same items return in Rounds 2–4 and on retries. Confirm the next circuit uses a different collection. In Round 2, check that the pool cues are plain color swatches of the same size and shape. In Round 3, check that the pool cues show the same symbol and color at two sizes. Confirm that different kinds can share a pool under the active rule. |
| The last round requires both active attributes. | Verify six pools for kind + color, six for kind + size, and four for color + size, with both cues and at least one matching object per pool. Try placing an item in a pool that matches only one attribute, then place it in its unique matching pool. Retry the board and verify the attribute pair stays the same. |
| Circuit completion survives earlier failed board attempts. | Clear kind, make one wrong placement in color, then finish the board. Verify the child retries color with the same objects. Clear color, size, and Round 4 to earn one circuit credit. Verify the activity marks complete when the third circuit is credited. |
| The first three completed circuits use all three pairs. | Complete one circuit, leave during the second, then return and finish two more. Verify the completed circuits use each attribute pair once and the unfinished attempt leaves the next pair available. Check a second profile to confirm progress is separate. |
| The child returns to a fresh circuit with earned credit. | Complete one circuit, clear kind in the next, then leave and re-open the game. Verify the child starts in Round 1 with one completed circuit. |
| The child can sort as soon as the game opens. | Select Tide Pool Tidy from Games, both on a new profile and on a profile with a saved star preference from the earlier version. The sorting board opens directly. Verify the child can start with both a selected avatar and the default. |
| Boards advance automatically and the child chooses when to start another circuit. | Verify a visual cue precedes automatic advancement or retry within a circuit. Check that circuit one and two end with Continue and More games. After completing circuit three, verify Play again opens a fresh board and keeps completion status. Count voluntary continuation after a child initiates another circuit or activity. |
| Two unsuccessful boards trigger mandatory practice for the current rule. | Clear kind, then finish two color boards with a mismatch on each. Verify the first opens a regular retry and the second automatically opens a smaller color practice board with a highlighted first match. Make and correct a practice mistake. Finish placing the pieces to return to Round 2 with the original six objects and the earlier kind clear preserved. Verify the next unsuccessful board opens a regular retry. |
| Telemetry identifies what happened after the rule switch. | Reuse the collection, put an item in the wrong pool, cancel a separate drag, and show a hint. Verify boards using the same collection share a collection ID and telemetry distinguishes the wrong pool, cancellation, correction, and hint target. |
| Telemetry explains the change in support and the circuit credit. | With AI assessment unavailable, finish two unsuccessful Round 4 boards, including a wrong pool that matches just one attribute. Verify the count increases once per finished board and the second triggers practice for the same pair. Verify the automatic cue is recorded separately from an avatar hint. Finish practice with a correction and verify the transition resets the count, returns to the same six objects, and awards no round or circuit credit. Then clear the round with a clean, hinted retry, sync the completion twice, and verify one circuit credit and distinct assisted and unassisted observations. Interrupt another attempt after a mismatch and verify it stays incomplete without incrementing the unsuccessful-board count. |
| The generator and practice deals preserve the intended rule. | For each shipped collection and each pair, enumerate all six placements. Each piece matches exactly one regular pool and every pool has a match. Check that each two-attribute practice deal has four different combinations. For each practice piece, one wrong pool must match only its first attribute and another only its second. Force an invalid generated candidate and verify a valid, different bundled collection opens. |
| Cancellations and assistance have the correct denominators. | Select and deselect an item, drag it outside all pools, then choose a wrong pool. Request the avatar hint for the item and make the correct placement. Verify one attempted item, one incorrect independent first response, one assisted correction and one canceled drag. Finishing the remaining pieces counts as one unsuccessful regular board. |
| Earned progress survives disconnection and duplicate play. | Disconnect mid-round and complete a circuit. Verify local progression continues. Upload the queue twice with a valid session and verify one credit and the original play date. Have two tablets complete the same initial slot. Sync in reverse play order and confirm one slot, both circuit histories and the correct next pair. Verify that a revoked device discards unsent results on reconnect. |
| Saved reports use a full three-circuit group. | Complete two initial slots and sync. Verify the live brief updates within 60 seconds of acceptance and there is no saved Tidy completion report. Finish slot three offline, sync twice, and verify one saved report and one email link for the same child. Play three further circuits. Confirm the first two update progress, the third produces the second saved report, and the original report stays fixed. |

## Pilot observation

Watch one placement using a familiar example, one using a new-looking item and one after the rule changes. Note when the child points at the right pool but the gesture misses, or taps the character for help. A caregiver may later notice sorting by kind or color during cleanup. Record exactly what the child did and who gave the instruction.

[Beach Day product brief and shared pilot requirements](../product-mvp.md)
