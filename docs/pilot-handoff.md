# Snapdly Beach Day pilot — implementation handoff

Reviewed November 30, 2026. Seven game PRDs cover nine activities for children who are four at enrollment. Each game received an individual review and a second pass across games. Development can start against the behaviors and acceptance cases in the linked documents. The existing browser prototype supports only part of the pilot; the installed iPad and Android apps and the caregiver web flows require their own acceptance runs.

Read the **[Beach Day product brief](product-mvp.md)** for app entry, profiles, caregiver consent, device revocation, offline play, conflicts and reports. Open the game PRD for its board rules, child controls, progression and tests. The [preschool curriculum](preschool-curriculum.md) explains the learning objectives and in-person observations.

[Parent Portal PRD](parent-portal.md) covers caregiver setup, child profiles and avatars, live and saved reports, device sign-out, privacy requests, and website acceptance checks.

## Implementation order

Use the [implementation plan](implementation-plan.md) for milestone owners, dependencies, and acceptance checks.

1. **First internal demo — Paint by Number.** Install the app on a physical iPad and Android tablet. On each, use the default avatar and a test child with confirmed core consent. Open a picture, disconnect, finish it, and reconnect. On a separate caregiver device, verify the correct child’s evidence appears within 60 seconds of backend acceptance, including when AI interpretation is unavailable. Expect one saved report and one email link per distinct finish even after a retry. Switch siblings with gameplay queued and verify attribution. In a separate run, revoke the offline tablet and verify the queue clears before upload.
2. **Second integration test — Beach Picnic.** On two tablets, finish the same child’s same activity run while offline. Reconnect in both possible orders using separate fixtures. Both sets of attempts survive, the run earns credit once, and the caregiver receives one saved report and one email link. Also exercise weekly reporting, failed delivery, and verified removal while work is pending.
3. **Complete and release the pilot.** Bring all seven games and nine activities through device, portal, and privacy acceptance. Distribute the finished apps through the public stores with household signup by invitation. Use internal builds for the engineering demos.

Start Sound Hunt’s 127 picture-and-word pairs and 26 letter cues alongside the first tablet build. Validate Crab Path routes and Tide Pool Tidy collections in parallel. Test personalized avatar generation on Snapdly-controlled infrastructure with synthetic images. The first demo uses the default character while this work proceeds.

## Game-by-game review

| Game | What an implementer previously had to guess | Decision and acceptance case |
| --- | --- | --- |
| [Beach Picnic](games/beach-picnic.md) | Which seat accepts a duplicate item, how guidance affects clean credit, and when a full activity ends. | A valid item can fill any open matching slot. The two activities have separate runs and reports. Verify three clean ordinary boards at the terminal round after prior required coverage, even after an adaptive check. |
| [Beach Sound Hunt](games/beach-sound-hunt.md) | Which words, recordings and sound pairs make a board answerable, and how replay affects progression. | The manifest supplies 127 labels for 26 letters. Validate targets against the recorded first sound, with an explicit X recognition rule. Each mode completes its own six-level run. A replay of level 6 alone leaves the previous report intact. |
| [Tide Pool Tidy](games/tide-pool-tidy.md) | How to guarantee a valid collection and practice board, and how to count a circuit played on two devices. | Validate six-object collections against all three attribute pairs. Two unsuccessful regular boards trigger same-rule practice. Three credited circuits produce one report, including after retries. |
| [Crab Path](games/crab-path.md) | How to block the route a child actually took while keeping the next board solvable. | Remove loops from the traveled route and select a certified obstacle pair. Test three layouts of three rounds each, including a longer readiness check when it is earned. The ninth bucket finish triggers the report. |
| [Beach Puzzle](games/beach-puzzle.md) | The copies disagreed on difficulty selection, timing, hint credit and completion. | Start at nine pieces. Earn 16 and then 25 with one hint-free finish in five or ten foreground minutes respectively, or three hint-free finishes at that level. Preview and Tidy are separate from avatar hints. One finished 25-piece picture triggers the report. |
| [Paint by Number](games/paint-by-number.md) | The copies disagreed on label types and progression. Simultaneous completions could double-credit a stage. | Three single-type pictures unlock two-type pictures; two more at the two-type stage unlock mixed pictures. Every completed picture produces its own report. Verify selecting another pot after the previous one is exhausted and reconciling two distinct offline finishes. |
| [Crayon](games/crayon.md) | The documents differed on what to track, what Done saves, and what happens if saving fails. | Done finishes any page, including a blank one, and initiates a private on-device PNG. The learning panel shows opens and foreground time. A separate minimal receipt triggers a completion report without uploading a drawing. Test receipt failure and PNG failure separately. |

## Which versions supplied the requirements

| Documents | Source used for this handoff |
| --- | --- |
| Crab Path, Crayon, Beach Puzzle, Paint by Number | The November 29 evening game-specific revisions on the Mac. These supplied the detailed progression, drawing and reporting rules that the older pilot copies lacked. |
| Beach Picnic | The November 30 pilot revision. Built-in side characters fill the guest seats; the child is the host. |
| Beach Sound Hunt, Tide Pool Tidy | The Mac and pilot source files matched before review. |
| Beach Day product brief | The November 30 pilot revision for the installed apps, web portal, offline/current-game rule, device management and saved reports. Its game summaries now match the reviewed game PRDs. |

## Shared implementation choices

Use the normal tablet and reporting flows to exercise the cases below. The values chosen during review are pilot defaults and can be tuned after observing families.

- **Caregiver consent.** Use email-plus for routine signup after verifying production eligibility. Require explicit consent per child and a delayed follow-up email before automatic activation. Keep photo permission separate and use signed-form review when email-plus is unavailable.
- **Completion and delivery.** The same accepted activity completion gets one immutable report and one caregiver email link. Offline completions use their original play date. An accepted attempt updates the live report within 60 seconds, even while interpretation is pending. Weeks run Monday through Sunday in the household time zone.
- **Two tablets.** Keep distinct evidence from each device. Union valid earned unlocks. Resolve competing preference changes by original change time and the stable tie-break in the brief. Picnic and Sound Hunt use a shared run identity and local in-visit clean tallies. Exercise both upload orders and revoked sessions.
- **Content and tuning.** Sound Hunt’s word roster needs illustrated and recorded assets checked together before boards can use them. Tide Pool Tidy’s two sorting colors and size ratio, the adaptive thresholds in Picnic and Sound Hunt, and other numeric tolerances in the individual games are specified for the initial build. Use the included fixtures to validate them when content changes.
- **Drawing.** The optional shell reference stays available without tracking. A caregiver can retrieve the PNG from that tablet. The completion receipt and on-device image save have independent retry behavior.
- **Release evidence.** Exercise every game with the default and approved avatar on physical iPad and Android tablets. Include interrupted gestures, cold restart, loss of connection, stale state, repeated sync, remote sign-out and report delivery. Content production, device testing and pilot observation remain implementation and release work.

## Business planning

- [Business plan](https://chatgpt.com/library?file_id=libfile_fde3_f-9950eb3de23c8191b448efb648d06923_b5312dcf8c008191b7a7585ac46b3eee&account_id=personal)
- [Investor memo](https://chatgpt.com/library?file_id=libfile_fde3_f-5d1a4e7b6e3c8191be430a873180fb48_b5312dcf8c008191b7a7585ac46b3eee&account_id=personal)
