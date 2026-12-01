# Paint by Number

**Snapdly private pilot · Age four · Keep the existing game**  
The Sensorial objective is to match the printed mark on a paint pot to the identical mark in the picture.

## Child experience

The child chooses one of eight outlined beach scenes and sees labeled paint pots. The page opens with every pot unselected. The child taps a pot, finds the same label in the picture, and taps that region. The matching region fills immediately. The child can keep using that pot or switch to another available color. Tapping their character highlights one pot and an unfilled region with the same label. When a pot is selected, the hint uses that pot.

Each scene uses eight pots and 17–21 regions. The child chooses each picture from the same gallery. A useful observation is that a child who used pot 3 on the boat finds another 3 elsewhere in the picture. Beach Picnic separately gives the observer evidence about quantities.

## Scene content and input

Use the existing scene geometry, palette order and gallery thumbnails. The table gives the expected number of tappable regions for each content fixture. All eight pot IDs must be used at least once in every scene. Decorative ink and outlines do not add regions.

| Scene ID | sun | crab | sandcastle | fish | starfish | boat | shell | bucket |
|---|---|---|---|---|---|---|---|---|
| Regions | 20 | 18 | 18 | 17 | 17 | 18 | 21 | 19 |

Each region has a stable ID within a version of its scene and one pot ID. Keep the region-to-pot and pot-to-color assignments when changing labels. Render the same glyph asset on a pot and its matching regions on both platforms. Use visible outlines, a selected-pot ring, a completion check and an accessible name for each pot. A completed region loses its label and retains its outline. A mismatch gives brief visual feedback and preserves both the region and selected pot. Offer static feedback with reduced motion. All steps work with sound muted.

Resolve each completed tap to at most one region. A foreground label targets its own region. A tap within a region targets that region. A tapped label or region can produce one recorded response even if both layers receive the gesture. Ignore a tap exactly on a shared border if no unique region can be identified. Ignore canceled touches, touches outside the picture and duplicate delivery of one gesture. Never redirect a wrong selection to a region matching the selected pot.

For a hint, highlight the selected pot and its first unfilled region in layout order. With no pot selected, use the first enabled pot in palette order. Show the hint for 5.5 seconds or until the target is filled, the child selects a different pot or leaves the board. Selecting the suggested pot leaves the cue visible. A new hint replaces the visible highlight. Keep the record of which region each shown hint helped until that attempt ends. The child still taps both the pot and the region.

## Label progression

Difficulty increases by mixing more kinds of labels on the same picture. Each version of a scene uses the same eight pots, colors, and region layout. After each finished picture, **Pick a picture** opens the gallery. The child can choose any of the eight scenes, including the one they just finished. The game applies the current stage's label rules to that scene.

| Stage | Labels on one picture | Progression |
|---|---|---|
| One Type | Start with eight numbers. After the first and second completions, draw Symbols, Letters, or Shapes with equal chance for the next picture. Keep the chosen type until the child completes a picture with it. | Three completed pictures advance the child to Two Types. |
| Two Types | For each new picture, randomly draw two different label types from Numbers, Letters, Shapes, and Symbols. Use four labels from each type. The pair can change between pictures. | Two completed pictures advance the child to Random Assortment. |
| Random Assortment | Draw eight distinct labels for each new picture, with at least one from each of the four types. | New pictures continue at this stage. |

Credit the picture when the child fills its final region. Count each finished attempt once, including replays and finishes with hints or corrected mismatches. Save the active stage, its completion count, and any pending single-type draw to the child profile. When a finish meets the threshold, advance immediately and start the new stage's count at zero. The next scene the child chooses uses the new stage, including after leaving and reopening the game. Count and stage changes come directly from completed pictures. Accuracy, assistance, and active time provide context for assessment and the parent brief.

Three-pot scenes with larger targets and a child-operated label selector are follow-up designs to revisit using pilot observations.

The second and third single-type draws are independent, so the same type may occur twice. For a Two Types picture, draw one of the six pairs uniformly, then sample four different labels from each set. For Random Assortment, sample one label per type, then sample four additional labels from the remaining 28 without replacement. Shuffle the eight selected labels across the eight pots on mixed pictures. Single-type pictures follow the order in the label table, beginning with 1 on pot 1 for Numbers. Save the actual assignment at attempt creation and reuse it when a picture resumes.

## Picture lifecycle and reports

| Event | Result |
|---|---|
| Visit gallery during play | Pause the current picture. Choosing the same scene resumes its attempt, pot selection, labels, evidence and filled regions. Choosing a different scene closes the previous attempt as left and deals a fresh picture. At most one unfinished picture is held during a visit. |
| Leave Paint, switch profile or end the app process | Close an unfinished attempt as left or interrupted. Keep the recorded responses and saved stage. The next visit starts at the gallery. A temporary background pause that retains the game resumes the same attempt. |
| Fill the final region | Lock the picture immediately and show **Pick a picture** and **More games**. One finished picture is one full activity for the saved caregiver report. The final fill, completed-attempt record and stage credit share the same attempt ID. Every completed replay is a new completion. Partially colored pictures contribute observed play to the live brief. |
| Continue offline or use two tablets | Bundle the eight scenes and all label assets so the open game can continue. Apply the shared device-session rules before uploading. Merge unique completed attempt IDs per child and stage actually played. Advance after three distinct One Type finishes and two distinct Two Types finishes. An excess finish at a previous stage stays in that stage’s history. It cannot count toward the next stage or undo an unlock. Apply the merged stage to the next new attempt. A picture already open keeps the label assignment it was dealt. |

Keep the pending single-type draw consistent across devices. Draw it once per child and single-type completion slot, using a deterministic per-profile draw or a stored value that resolves to the same choice offline. Repeated sync of a finish produces one saved report and one caregiver email link at the original completion date. Use the shared sync and report contract for live update timing, weekly summaries and revoked sessions.

## Label sets

| Type | Labels |
|---|---|
| Numbers | 1, 2, 3, 4, 5, 6, 7, 8 |
| Letters | A, B, C, D, E, F, G, H |
| Shapes | Circle, oval, semicircle, triangle, square, long rectangle, trapezoid, hexagon |
| Symbols | Club, heart, spade, diamond, five-pointed star, musical note, smiley face, plus sign |

Single-type pictures use all eight labels from the chosen set. Two Types and Random Assortment draw from these same sets. Keep each scene's eight paint colors and region layout. Give each pot a unique label and show that identical label on every unfilled region assigned to it. Keep each label legible at tablet size and stable for the attempt. Draw the square upright and use a card-suit diamond so the two are easy to distinguish.

When the child fills the last region for the selected pot, replace its label with a check mark, disable the pot and immediately clear the selection. If regions remain, the next region tap before a new selection leaves the picture unchanged and records no scored response. A hint at that point highlights the first remaining enabled pot and its first unfilled region. The child chooses the next pot. When the final region on the picture fills, show the completion choices.

## Parent brief

Use the [shared parent brief requirements](../product-mvp.md#parent-briefs). Describe the label types the child saw and the exact labels they matched. Show how many attempted regions they matched on the first try without a game hint, and mention a correction or hinted match when it helps explain their play. For an unfinished picture, report progress from the regions they attempted. Compare performance across pictures with comparable label types and region sizes. Describe the skill as visually matching identical marks. Number naming, letter reading, and counting require their own evidence.

When the child advances, say how many pictures they finished at the previous stage and what the next picture will include. Credit the child with playing the new stage once a picture at that stage has actually opened. Suggest one at-home matching activity using labels relevant to their recent play.

> On a picture with numbers and shapes, your child matched 14 of 18 regions on the first try without an avatar hint and used a hint to find one triangle. That was their second picture with two label types, so the next picture will mix numbers, letters, shapes, and symbols. At cleanup, put a triangle on a bin and on a few objects. Invite your child to find which objects go in the bin.

## Required telemetry

Collect the [shared gameplay records](../product-mvp.md#gameplay-telemetry) for each picture attempt. Start a new attempt when a fresh picture is dealt, even when the child replays the same scene. Returning to the same unfinished picture through the gallery resumes its existing attempt. Measure active play using the shared timing rule and exclude time spent in the gallery.

| When | Data to record |
|---|---|
| A picture opens | Scene ID, stage, completion count at that stage, and the actual label types used. Record each pot's ID and label ID and type, and each region's ID, matching pot ID, and size category. Derive size from the region’s filled area as a percentage of its full picture. Use small below 4%, medium from 4% to below 10%, and large from 10% upward. Bind these classifications to the scene version. Link a voluntary replay to its preceding attempt when available. |
| The child tries to fill a region | For an unfilled region and a selected pot, record the pot ID, region ID, response order for that region, and match or mismatch. Record a successful fill after a mismatch on that region as a correction. Keep pot changes, taps before pot selection, and taps on already filled regions outside the scored responses. |
| The child requests an avatar hint | Record whether a cue appeared, its pot and region IDs, and its order relative to responses. Link a later fill of the highlighted region to the shown cue, including after the highlight fades. Score responses to other regions on their own evidence. |
| The picture ends | Record the outcome and active time. Summarize regions offered, attempted, and filled by target label type, first-response matches with and without a shown cue for that region, mismatches, and successful corrections. An unfinished picture can contribute match evidence from the regions the child tried. |
| A completed picture updates progression | Record the credited attempt ID, stage and completion count before and after the credit, and the next single-type draw when applicable. For a stage change, link the completed attempts that met the threshold. Deduplicate credit and any resulting draw or stage change by child profile and completed attempt ID. |

## Requirements and acceptance checks

| Behavior | Check on a landscape tablet |
|---|---|
| Entry goes straight to the picture gallery. Pots and region labels are legible at the supported landscape size. | On a fresh profile, pick a scene and verify that it opens with numbered pots and regions. Tap an unfilled region before selecting a pot. It stays available. |
| The second and third single-type pictures use a random label type. | Finish the first picture, pick a scene, and verify that its labels all use the drawn type. Leave it unfinished and try a different scene. The same type applies until a picture is finished. Finish that picture and verify that a new draw governs the third single-type completion. Exercise each of the three possible draws. |
| Three single-type completions advance to Two Types. | Finish two single-type pictures and leave the third unfinished. Pick another scene and verify it still uses one type. Finish the third, open the gallery, and pick any scene. Verify that the new picture uses four labels from each of two types. |
| The pair can change between two-type pictures. | Finish a two-type picture and choose another scene. Use different test draws to verify that each picture gets its own pair and that both completions count toward advancement. |
| Two two-type completions advance to Random Assortment. | Finish one two-type picture and leave another unfinished. Verify the next new picture still uses two types. Finish it and choose a new scene. Verify that it opens in Random Assortment. Reopen the game and check that the active profile starts at Random Assortment and a fresh profile starts with Numbers. |
| Random Assortment draws labels for each new picture. | Start a Random Assortment picture and verify that its eight distinct labels include all four types. Reopen the same unfinished picture and check that the labels and fills are preserved. Use different test draws on fresh pictures to verify that the assortment can change. |
| Every label comes from the specified set. | Exercise each single type and compare its eight pots with the label table. In mixed pictures, verify the upright square and card-suit diamond are easy to distinguish at tablet size. |
| Label types change while the picture and colors stay familiar. | Play the same scene at each stage. Check that all eight labels are distinct, every unfilled region has one matching pot, and the same regions fill with the same colors across versions. |
| The avatar shows one match. | Tap the character before selecting a pot and verify one pot and its matching unfilled region highlight. Select that pot and confirm the hint stays visible for the placement or until it times out. |
| Both the label and its region are touch targets. | On a mixed picture, pick a pot and tap a matching label, then tap a matching region away from its label. Each fills once and its outlines remain visible. |
| Wrong choices are reversible. | Tap a mismatched region, then a matching one. Confirm that the first remains empty and that touching an already filled region preserves its color. Repeat with sound off. |
| A completed pot shows a check mark. | On a Symbols picture, select the smiley face and fill its matching regions. Verify that the pot shows the smiley face until its last region is filled, then changes to a check mark and becomes disabled. With other regions still unfilled, check that no pot remains selected. Tap one of those regions and verify its fill and scored-response count are unchanged. Tap the avatar and verify the cue points to a different enabled pot and one of its unfilled regions. Select that pot and fill the highlighted region. |
| Returning to the same unfinished picture preserves its labels and fills. | Open the gallery and reselect the same unfinished scene. Its labels and fills remain. Choose a different scene for a fresh page at the current stage. Leave the game and return to the same scene through the gallery to start it fresh at that stage. |
| Finishing offers a meaningful choice. | Fill the final region. Pick a picture opens the gallery, where even the same completed scene can be started afresh. More games returns to the menu. Verify the approved and default characters each appear during play. |
| The parent brief reports play and explains advancement. | Finish the second two-type picture with independent first-try matches, a correction, and a hinted fill. Verify the brief reports the observed label types and matches, distinguishes the cue and the correction, and describes Random Assortment as the next stage. Start a Random Assortment picture and leave it unfinished. Verify that the brief reports its observed play as incomplete. |
| Telemetry distinguishes initial responses, corrections, and cues. | Tap a region before choosing a pot, try a wrong label, correct it, and tap the filled region. Verify one mismatch and one correction on that region. Request a hint for a different region, fill an unrelated region, then fill the hinted region after the cue fades. Verify that only the hinted fill links to the cue. |
| Progress persists and completion credit is applied once. | Finish a threshold picture with a hint and a correction, then sync its completion twice. Verify one credit and one stage advance. Leave and return, choose another scene, and check that it uses the new stage. End another attempt early and verify that it leaves the count as it was. Switch profiles and verify independent progress. |
| Scoring survives interruptions. | On a fresh boat board, show a hint for region A, make a first-try match on a different region B, and make a mismatch followed by a correct match on A. Visit the gallery and resume. Verify two attempted and two filled regions, one independent first-try match, one mismatch, one assisted correction and zero completions until the last region fills. |
| Scene geometry and labels work on both tablets. | On the smallest supported landscape iPad and Android layouts, check all eight scene counts and all eight used pots. Tap each label center. Verify exactly its region responds, all marks fit the board, and the pilot shapes and symbols remain distinguishable. Tap a shared border, page background and filled region and check for unintended fills or scored responses. Repeat with muted audio and reduced motion. |
| Concurrent completions preserve the evidence. | Begin at two One Type credits. Finish two distinct One Type pictures on different tablets, one offline. Sync both, then resend both, in either order. Verify four unique One Type attempts in history, Two Types unlocked with zero Two Types credits, and one saved completion report for each finish. Finish a picture on a revoked offline tablet and verify its queued work is cleared on reconnect. |

## Pilot observation

Separate a symbol-matching error from a touch error. A child who points at the correct 3 but touches an adjacent sliver may need a larger target. When a child tries a mixed picture, note whether they recognize the matching labels across different types and choose to play another mix. Record spontaneous naming separately from the observed matches.

[Painting logic](../../paint.js) · [Shared pilot requirements](../product-mvp.md)
