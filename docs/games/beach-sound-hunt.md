# Beach Sound Hunt

**Snapdly private pilot · Age four · New game**  
**Curriculum:** Language. The child matches pictures by the first sound of their spoken names and matches spoken sounds to uppercase letters.

## Two activities

| Activity | Target at the top | What the child does |
|---|---|---|
| Match pictures by sound | One or two pictures | Find the pictures below whose names start with the same sound as the target. |
| Match sounds to letters | One or two uppercase letters | Match the beginning sound of each pictured choice to the letter that represents it. |

The targets stay across the top of the landscape tablet and the pictured choices sit below. Give every target and every choice its own speaker button. A picture’s speaker plays its whole spoken name. A letter’s speaker plays the sound it represents on that board. X uses the spoken letter name. Play those clips only when the child taps a speaker. Opening a board, tapping a picture to answer, and placing a picture leaves speech silent. A speaker tap leaves the answer state as it was. Both activities are available from the first visit. Tapping a choice picture selects it when there is one target. With two targets, the child drags each picture to the one that matches its beginning sound.

From Games, show two illustrated activity cards (two pictures with the same starting sound, or a letter with a picture). Tapping a card opens its saved level, initially Level 1. Show a touch-accessible level picker with six ordered positions and visible lock states. Only unlocked levels can be selected. Games and the activity picker stay available between boards as well as during play. A board ends on its last correct answer. Show the result and wait for the child to choose the next board or leave. The avatar can celebrate silently.

## Level sequence

Use the same six levels in both activities. The only change is whether each target is a picture or an uppercase letter.

| Level | Targets | Choices below | What completes a playthrough |
|---|---|---|---|
| 1 | One | Two pictures. One matches and one does not. | Select the one match. |
| 2 | One | Three pictures. One matches and two do not. | Select the one match. |
| 3 | One | Four pictures. Randomly choose two or three matches. Fill the other spots with nonmatches. | Select every match. |
| 4 | Two | Two pictures. One matches each target. | Drag one picture to each target. |
| 5 | Two | Three pictures. Two match one target and one matches the other. Randomly choose which target gets two. | Drag all three pictures to their matching targets. |
| 6 | Two | Four pictures. Randomly split them 1+3, 2+2, or 3+1 across the targets. | Drag all four pictures to their matching targets. |

Generate a fresh board for each new playthrough, replay, or level. Randomly draw the targets, the valid choices, and their positions within that level’s rules. Avoid repeating the same full board immediately when the content bank supports another valid draw. Use distinct spoken sounds for targets that are matched by sound. A nonmatch must fail the matching rule for every target, and every picture on a two-target board matches exactly one target. Each target has at least one match. Generate only splits the selected targets can supply. In letter matching, X can supply at most two matching choices. Level 3 with X therefore uses two matches. In a two-target board featuring X, the other target receives the extra picture whenever a split requires three matches.

### Example boards

| Level | Picture target(s) | Letter equivalent | Pictured choices |
|---|---|---|---|
| 1 | sun | S | sock, cup |
| 2 | moon | M | fish, mat, cup |
| 3 | fish | F | fan, sun, fork, feet. In this example, three match. |
| 4 | sun, moon | S, M | sock, mat |
| 5 | sun, moon | S, M | soap, mat, sock |
| 6 | sun, moon | S, M | sand, sock, soap, mat. In this example, three go to the first target and one to the second. |

Examples illustrate the rules for each level. The pilot content bank covers **all 26 uppercase letters**. There are five familiar, pictureable words for each letter from A to W and for Y and Z. **X has two examples, x-ray and xylophone.** That gives 127 letter-to-example entries. Store each picture’s spoken name, letter, and actual beginning sound, and review the illustration with its recording.

**X letter-recognition rule.** In letter matching, accept x-ray and xylophone for uppercase X and use the spoken letter name for that target. In picture matching, group each word by its actual initial sound. X-ray starts with the vowel in the letter name and xylophone starts with /z/. Whenever X appears in a two-target letter board, each choice must still have a single valid destination. [X-ray pronunciation](https://dictionary.cambridge.org/pronunciation/english/x-ray) · [Xylophone pronunciation](https://dictionary.cambridge.org/pronunciation/english/xylophone)

### Pilot word and audio manifest

The following roster supplies the 127 pictured entries for the first build. Each comma-separated entry is one spoken label. Pictures should show the named object, action or relation clearly. Use stable word, artwork and clip IDs. For each entry record its uppercase letter, exact recorded label, first spoken phoneme, and asset version. For each letter record its own cue clip and scoring rule. The pilot uses one consistent US English recording set. Approve the recorded sound and picture together before enabling an entry.

| Letter | Letter cue | Five spoken picture names, except X |
|---|---|---|
| A | short a as in ant | ant, apple, ax, alligator, astronaut |
| B | b as in ball | ball, bear, boat, banana, bed |
| C | hard c as in cup | cup, cat, cow, crab, cake |
| D | d as in dog | dog, duck, drum, doll, desk |
| E | short e as in egg | egg, elbow, elephant, elf, engine |
| F | f as in fish | fish, fan, fork, feet, feather |
| G | hard g as in goat | goat, gate, gum, goose, guitar |
| H | h as in hat | hat, hen, horse, hand, hammer |
| I | short i as in ink | ink, insect, igloo, inchworm, invitation |
| J | j as in jar | jar, jam, jet, jug, jellyfish |
| K | k as in kite | kite, key, king, kitten, kangaroo |
| L | l as in leaf | leaf, lamp, lion, lemon, ladder |
| M | m as in moon | moon, mat, milk, mitten, mouse |
| N | n as in net | net, nose, nest, needle, nut |
| O | short o as in otter | otter, ox, octopus, olive, ostrich |
| P | p as in pig | pig, pen, pan, peach, pie |
| Q | qu as in queen | queen, quilt, quail, quarter, question mark |
| R | r as in ring | ring, rope, rake, rabbit, rainbow |
| S | s as in sun | sun, sock, soap, sand, seal |
| T | t as in top | top, tub, tent, tiger, towel |
| U | short u as in up | up, umbrella, underwear, umpire, upside down |
| V | v as in van | van, vest, vase, vine, violin |
| W | w as in web | web, window, wagon, wolf, wave |
| X | spoken letter name | x-ray, xylophone |
| Y | y as in yarn | yarn, yak, yo-yo, yogurt, yawn |
| Z | z as in zoo | zoo, zebra, zipper, zero, zucchini |

Record the cue itself. The example after “as in” directs the recording team and is never part of the cue. For Q the letter cue is the two-sound sequence at the beginning of *queen*. The word’s first phoneme for picture matching is the same as in *cup*. For X, the picture-mode groups are short e for *x-ray* and z for *xylophone*. A different illustration or pronunciation can ship under a new manifest version after the content checks pass.

**Board validation.** Choose distinct word IDs without replacement, including picture targets. In picture mode compare the first phoneme of the approved recordings regardless of spelling. For example, *cup* and *kite* match. In letter mode assign matches from the selected letter’s roster. Exclude any distractor whose first phoneme also occurs among that letter's roster so an acoustically defensible answer is never marked wrong. Two letter targets must have disjoint first-phoneme sets. This rules out C/K, C/Q, K/Q, E/X and X/Z for this manifest. The same exclusion applies on a single-target board when drawing distractors. If a requested pair or quota is invalid, draw from the remaining feasible candidates before presenting the board. If an asset issue leaves no feasible candidate at the level, keep prior credit and show a visual retry or Games action. Do not present an unanswerable board. In either mode, validate the level's quotas against eligible distinct words after removing picture targets. Generate only from feasible target groups and splits. Compare consecutive boards by targets and choice identities regardless of position. If a different board is feasible, shuffling the same cards alone does not count as fresh.

## Answer interaction and feedback

**One target.** The child taps one picture at a time. A correct tap places a green checkmark over the picture. An incorrect tap places a red X over it. The result stays visible for the rest of that board and the answer area of the picture locks after the first tap. Its speaker stays available. Keep the total number of correct answers hidden. The board completes when the child finds every match.

**Two targets.** The child drags each picture to a matching target. Correctly placed pictures stay visible at their assigned targets. An incorrect drop gives the picture a brief “no” shake, plays a subtle sound when audio is enabled, and returns it to where the drag began. The same board stays available so the child can correct the drop. Use the touch release point within the target’s visible drop zone to select a destination. The two zones do not overlap. Releasing outside both zones, lifting after an operating-system cancellation, or tapping the speaker cancels the drag without a mistake. Lock correctly placed cards against further answers. Ignore extra simultaneous pointers and late callbacks after board closure. Complete the board when every picture is correctly placed.

A child can hear a target or choice as often as they want. Play one clip at a time and stop playback when leaving the board. If audio is muted, make it clear how to hear a word and how to return to Games. If a clip fails, let the child retry or load another playable board. A failed audio request does not count as an answer. Tapping a new speaker stops the current clip and starts the selected clip from the beginning. A muted or failed speaker shows a visible muted or retry icon. A retry keeps the board. If the child requests a replacement board, close the failed board as technically interrupted with no clean credit and preserve earlier clean completions. Ship the manifest, pictures, cue clips and word recordings locally so both modes and all level rules of the already-open game work while disconnected. Apply the shared session check before uploading queued actions on reconnect.

### Avatar hint

Tapping the custom or default avatar highlights one unanswered matching picture and its target. This works on tap and drag boards in both activities. The child still selects or drags the picture. Spoken audio still comes from the speaker controls. A hint leaves the board and clean-completion count intact. Record the hinted response as assisted when assessing independent play.

## Advancement and replay

Award one clean completion when the child finishes a board without any incorrect taps or drops. A mistake makes that board ineligible for credit. The child can still finish it and play a fresh board. Earlier clean boards count toward the level during the current visit. On the standard path, unlock the next level after three clean completions. Both activities have their own progress and may be played in either order.

Save the selected level and highest unlocked level per child profile and activity, just as Beach Picnic saves rounds. On return, reopen the selected level with a fresh board and the clean-completion count at zero. The child can replay any unlocked earlier level and return to a later unlocked one. Save level selection and unlocks when they happen. Leaving or switching a level or activity discards the board, answer marks and placements, and in-level clean-completion count.

### Full activity completion

Picture matching and letter matching each produce their own activity report. The ordinary qualifying path clears Levels 1 through 6. Clearing a level takes three clean regular boards in a visit. A successful readiness check can bypass intervening levels as specified below. An avatar hint preserves clean credit for an otherwise mistake-free board and marks the cued response as assisted. A check, a practice board, a single completed board, and an unlock alone do not complete an activity.

Track the next required level for the run per profile and activity, separate from the highest unlocked level and selected replay level. After three clean regular boards at the run's current level, advance the run once. At Level 6, that transition completes the run. Reopening a saved level starts a new in-level tally but preserves previously cleared or bypassed levels in the run. Replaying another unlocked level updates the live brief and leaves the run's next required level intact. On completing a run, offer **Play activity again**, **Choose a level** and **Games**. Play activity again starts a new run at Level 1 with earned unlocks preserved. Keep Play activity again available in that activity’s picker after the child leaves its completion screen. Choosing and replaying Level 6 alone cannot deliver a second full-activity report. Use one shared run number per profile and activity. The initial run is 1. Play activity again after completed run N opens run N+1 with N as its predecessor. Concurrent starts from the same predecessor refer to the same new run. Record each credited board and its original play time under its unique attempt ID. Clean tallies stay local to one tablet visit. For each fully cleared or validly bypassed run level, merge the earned transition once. The service creates the completion report and its delivery record once per (profile, activity, run number). Capture the final attempt and original completion time that triggered the saved report. If two tablets independently finish that run, retain both attempts in the live history and keep the original saved report fixed. Weekly reporting follows the shared product brief.

## Adaptive progression and parent brief

Apply the [shared adaptive progression](../product-mvp.md) independently to picture-to-picture matching and uppercase-letter matching. Speaker replays are part of the task. Keep the X letter-recognition exception distinct from evidence of beginning-sound matching.

Only offer adaptation at a board boundary, with an eligible recommendation for the current activity and the child’s choice to try it. Use distinct, newly completed regular boards in this run at its current required level for eligibility. A new run begins with an empty set of qualifying attempts. Assessment history from prior runs remains available for reporting. Earlier-level replays, checks and guided practice stay separate. Apply a standard level advance first if the last board already completed the three-clean requirement. Use the following pilot thresholds.

| Offer | Evidence and effect |
|---|---|
| Check a later level | At Levels 2–4, the two most recent completed regular boards at this level were mistake-free, without avatar cues, and included at least two distinct target phonemes (picture mode) or letter IDs (letter mode) across the boards. Level 1 uses the standard path. Offer the check at current level + 2 when the current and intervening levels still require coverage in this run. Levels permanently unlocked in a prior run remain eligible for this check. The check is one fresh board drawn to all destination-level rules. Levels 4–6 must include a placement to each target. Every required match must be made on the first response, with no mistaken answers or avatar cues. A speaker tap is allowed. |
| Check result | On passing, mark the current uncompleted level and intervening level as bypassed, unlock all levels through the destination, and open regular play there with zero clean boards. On a failed or declined check, return to the current level and its previous tally. Neither a successful check nor a check with assistance awards regular credit. Require two new eligible regular boards before another check offer. |
| Simpler contrast | When the last two completed regular boards at the run level each contain a wrong answer involving the same target sound or letter, offer a practice board with one target, one match and one distractor. Reuse the troublesome target sound or letter and, when feasible, the mistaken contrast, using new pictured choices. A two-target sorting problem can be practiced with one of its two targets. Complete the practice by finding its match, then return to the original run level and tally on a fresh board. Practice and declining support preserve all unlocks. |

If evidence is incomplete, mixed, offline or the recommendation arrives after the eligible boundary, continue normal play. An unused recommendation expires when the child changes the activity or level. Recording the same event twice must never unlock another level.

The parent brief says which beginning sounds or letter associations the child matched in the game and whether the evidence comes from single-target or two-target play. Suggest a quick listening game with two familiar objects for beginning sounds, or finding one uppercase letter on a sign and saying a word that starts with its sound for letter matching. When evidence concerns X in letter mode, suggest noticing the written X in *x-ray* or *xylophone*.

## Required telemetry

Collect the [shared gameplay records](../product-mvp.md) separately for picture-to-picture matching and uppercase-letter matching.

| When | Data to record |
|---|---|
| A board starts | Activity, level, tap or drag mode, target and choice picture IDs, target sounds or letters, choice positions, and correct matches by target. Tag the X letter-recognition rule where used. |
| The child answers | Choice, target for a drop, and result: correct match, wrong tap or wrong target, or canceled drop. Retain the first answer in order, first response for each choice, and successful correction after a wrong drop. Record any avatar cue shown for that choice or target when available. |
| The child taps a speaker | Target or choice clip ID and whether playback started, was unavailable because of a sound setting, or failed. Replays remain listening events. Keep them outside mistake and avatar assistance counts. |
| The board ends | Active time, status (completed clean, completed with mistakes, or incomplete with exit/interruption reason), number of matches offered and found, number of answer attempts and mistakes, and which choices or targets were answered correctly on the first try. Untapped distractors stay outside the first-response accuracy denominator. |

For each picture, its first committed, previously unscored tap or drop is its first response. A canceled drag, speaker use, or repeat tap on a locked item has no scoring effect. Count an independent first success only if the choice was correct on that first response and the avatar had not cued that particular choice. Store a shown hint against its choice ID so answering another picture first does not erase or transfer assistance. Send the level tally transition, unlock, check pass/fail, run ID, and first full completion with the attempt that caused each. Distinguish generated opportunities from distinct choices actually answered.

## Pilot acceptance checks

| Behavior | Check on a landscape tablet |
|---|---|
| Speech plays on demand. | Open a board, tap a picture, and make a correct drop. Verify no spoken clip starts. Tap each speaker, including one on a checked or crossed-out picture, and verify the appropriate sound plays with the answer state intact. |
| The level generator respects every choice count. | Exercise both activities across all six levels. Verify the two possible match counts in Level 3 and the 1+3, 2+2, and 3+1 splits in Level 6. With X as a letter target, check that it receives at most two matches and only x-ray and xylophone qualify. Test replay and check that targets, choices, and positions can change. |
| Tap answers give immediate feedback and lock. | On Level 3, tap a right and a wrong picture. Verify the green check and red X stay visible, and each picture’s answer area ignores a second tap. Verify that the number of matches stays hidden and the board completes when the last right picture is found. This board earns no clean credit. |
| Incorrect drags return to their origin. | Drop a picture on the wrong target and verify the shake, subtle sound, and return. Correct the drop, verify prior correct drops stay visible, and finish sorting the rest. The board completes for practice. |
| Speech is intelligible during play. | Rapidly tap different speakers, mute and restore audio, and leave mid-clip. Check that clips never overlap and the new board begins without speech from the previous one. |
| The standard path uses three clean boards. | With no adaptive recommendation, complete two boards cleanly, one with a mistake, then one cleanly. Verify the level unlocks on the final clean board. Leave partway through the next level and reopen it with a new board and zero clean completions. Revisit an earlier level and verify the later level stays unlocked. |
| Adaptation and the brief distinguish the two matching skills. | Produce repeated independent picture matches and repeated letter errors. Verify the game offers a later picture check and simpler letter practice. Replay speaker clips and verify they do not count as mistakes or assisted answers. Verify the brief gives a next step that matches the reported skill. |
| Telemetry distinguishes listening, correct answers, and retries. | On a tap board, replay a clip, select a wrong picture, then find all matches. On a drag board, drop a picture on the wrong target and correct it. Check the recorded audio and answer outcomes, first responses, and match counts. |
| Both activities are available independently. | With a fresh profile, enter letter matching first. Play picture matching and return to letter matching. Verify the two activities and different child profiles keep their own selected and unlocked levels. |
| The avatar shows one visual match. | Tap the avatar after answering one picture on a tap board and after placing one picture on a drag board. Verify one unanswered matching picture and its target highlight. The child still makes the answer and spoken audio stays quiet. |
| The child can play with their character or the default. | Use each character in both activities. Verify all words and sounds can be heard and every answer can be given by touch. |
| Content can be built and evaluated offline. | Validate 26 letter records, 127 unique picture/word records, their audio, distinct choice/target IDs and level quotas. Enumerate every feasible target group and split for both modes. Confirm no board includes an acoustically valid distractor, even when C, K, Q, E, Z or X is involved. Force a C/K picture match, an X letter board, and E/X and X/Z letter-pair requests. The picture match succeeds and the conflicting letter pairs never generate. |
| Cancellation and assistance have distinct evidence. | Drop outside both targets, tap the avatar, replay a clip, place a different card correctly, then place the hinted card. Expect zero mistakes, two first responses, one assisted response and one independent response. Rapid double-touch on the final item closes the attempt once. |
| Readiness checks have bounded consequences. | Starting at Level 2 in one activity, use two fully independent boards with different target classes. Accept the Level 4 check and sort correctly to both targets. Verify the skipped levels stay selectable, the Level 4 tally starts at zero, and the other activity is unchanged. Repeat with a wrong drop, a hint and a declined offer. Verify each preserves ordinary progress at Level 2. |
| Full-activity reports survive retries. | From a fresh run, clear five levels and two clean boards at Level 6. Expect live progress only. Disconnect and complete the third Level 6 board. Reconnect with a valid session and retry upload. Expect one saved report and delivery record for this activity, dated to the play. Replay the final level, then choose a new full run. Only finishing the new run can deliver another activity report. |
| Two offline finishes refer to one full run. | On two tablets with the same profile, activity and run number at Level 6, disconnect both. Complete two clean boards on tablet A and one on B. Sync and confirm the run stays open. Disconnect and finish the remaining clean boards independently in each still-open visit. Sync and retry in both arrival orders. Both sets of attempts survive and only one saved report and one delivery exist for the run. Launch Play activity again from that completed run on both tablets and verify both reference the same next run. |
| A replay run can earn fresh skips. | Finish and reopen the activity through Play activity again with all six levels permanently unlocked. Clear Level 1. At Level 2, prior runs’ evidence alone produces no offer. Complete two new eligible regular boards and pass the new Level 4 check. Verify that only the Level 2 and Level 3 coverage in this replay run changes and the preceding run and its saved report stay fixed. |

## Pilot observation

Observe whether the child distinguishes the speaker from the answer area, recognizes the spoken names, and can match a new picture first to a picture and then to an uppercase letter. Count independent first choices separately from answers corrected after feedback. Record audio or vocabulary problems separately from matching mistakes.

Before inviting families, content QA listens to every letter cue and word, checks the labels against the pictures, and signs off on each enabled manifest entry. Test the installed iPad and Android apps with sound on and muted. Record any picture consistently given a different name, revise its art or label, and rerun the board validation against the new manifest before release. Final art and recording production are implementation deliverables.

[Shared pilot requirements](../product-mvp.md)
