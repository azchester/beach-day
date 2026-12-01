# Snapdly Beach Day implementation plan

**Adopted November 30, 2026.** The first demo takes one Paint by Number picture from an installed tablet to a caregiver’s report. Build it on both iPad and Android with the default avatar. Develop personalized avatars in parallel. The family pilot includes seven games, nine activities, publicly downloadable tablet apps, and invitation-only household signup.

The product brief governs consent, offline play, progress and retention. The portal PRD defines caregiver workflows. Each game PRD defines its board rules, qualifying completion and evidence. This plan sets the delivery order and the evidence needed to advance. [Product brief](product-mvp.md) · [Parent portal PRD](parent-portal.md) · [Game PRDs and acceptance cases](pilot-handoff.md)

## Starting point

The reviewed code at `27aaad4` contains five browser games, reusable artwork and input logic, a Node/SQLite household prototype, invitations, a profile picker, and a caregiver avatar approval flow. The current prototype stores selected game preferences. Its deletion flow emails an operator. Its configurable image adapter can call an external provider, and avatar generation is disabled in the checked-in deployment configuration. The installed apps, gameplay queue, parent reporting and managed deletion workflow require implementation. Beach Picnic and Beach Sound Hunt are new games. [Prototype README](https://github.com/azchester/beach-day/blob/27aaad47c7cd26a46699f5c72054f515cac06033/README.md) · [Session and preference storage](https://github.com/azchester/beach-day/blob/27aaad47c7cd26a46699f5c72054f515cac06033/server/store.js) · [Image adapter](https://github.com/azchester/beach-day/blob/27aaad47c7cd26a46699f5c72054f515cac06033/server/avatars.js)

## 1. Demonstrate Paint from tablet to caregiver

Mobile, backend and portal engineering own this milestone. Confirm a reproducible install and record the tested hardware and OS versions for both physical tablet platforms. Start with the existing JavaScript game inside a bundled app shell. Evaluate Capacitor as the first packaging option. Exercise landscape touch, audio, app suspension, cold start, session handling and protected local storage before applying the approach to other games. Bundle the fonts, artwork and other assets required to continue the open game offline. [Capacitor documentation](https://capacitorjs.com/docs)

Use an invited synthetic household and the real per-child authorization checks. Demonstrate approved core consent and a default avatar with photo consent pending. Let a caregiver sign in on a separate device. A child opens a Paint picture, makes a wrong match, corrects it, uses a hint and finishes while disconnected.

**Pass on each platform when all of the following are demonstrated.**

- Reconnect with a valid session. The selected child’s live report shows the play within 60 seconds of backend acceptance, including when interpretation is unavailable. The saved report uses the original play date and describes the observed matches and assistance.
- One distinct finish produces one immutable report and one caregiver email link. Restart with queued gameplay, interrupt acknowledgement, then retry. The same finish, report and delivery each count once.
- Switch siblings before a pending upload is accepted. Attribute the earlier gameplay to the profile that played. In a separate run, revoke the offline tablet before reconnecting. It honors the revocation and clears the queued gameplay before uploading.
- Opening another game offline requires reconnection. Complete the first demo with the default avatar while the image service is unavailable.

## 2. Prove shared progress with Beach Picnic

Game engineering, backend engineering and QA own this milestone. Implement enough of a Picnic activity to exercise its real ordinary-board, round, and full-run rules. Prepare two enrolled tablets in the same logical run with prior rounds cleared. Disconnect both and complete the final required round independently. Repeat the test with the opposite upload order.

**Pass when** both sets of attempts survive, the run earns one credit, and the caregiver gets one saved report and one email link. Two partial clean tallies from separate visits cannot combine. Complete a new run and verify it earns a separate report. Confirm that both devices retain valid unlocks and the most recent original preference change wins in either sync order. Use the shared timestamp tie-break for exact ties.

Exercise the weekly job at the same milestone. Close a Monday–Sunday week with zero play, accept a late Sunday activity, and verify the live view shows it on the original date while the archived week stays fixed. Stop the email worker after provider acceptance but before local acknowledgement. Reconcile with the same delivery key before resending. A failed send can retry while its saved report remains accessible. Record clock-skew and household time-zone change handling in the implementation and cover them with fixtures. Rehearse verified removal against queued gameplay, a pending report delivery and a simulated late avatar result, then restore a test backup. Repeat this exercise with the integrated services in milestone 3.

## 3. Complete games, portal, inference and operations

Game and content owners, portal and backend engineering, model operations and the pilot privacy operator share this milestone. Expand the proven sync and reporting path to each activity. Retain individual attempts, the applicable stable completion key and the exact archived report. Use device enrollment identity for remote sign-out even when profile selection rotates credentials.

| Activity | Evidence required for one saved completion report |
| --- | --- |
| Beach Picnic, Set a Place and Serve the Guests | Each activity has a separate full-run identity and its own terminal round. |
| Beach Sound Hunt, picture and letter modes | Each mode completes its own run through level 6. Replaying only that level leaves the original report intact. |
| Tide Pool Tidy | Three credited four-round circuits complete one group. |
| Crab Path | Finish round nine in the same playthrough. |
| Beach Puzzle | Complete a 25-piece picture. Earlier sizes supply progression evidence. |
| Paint by Number | Fill the final unfilled region of a picture at any label stage. |
| Crayon | Tap Done and commit the page receipt. Verify independent recovery if the receipt or local PNG save fails. The drawing stays on-device. |

Finish the portal’s invite redemption, email verification, account recovery, per-child consent, report filters and archive, device controls, and caregiver privacy requests. Show the factual evidence while AI interpretation is pending. Permit only recommendation choices provided by the active lesson and test the normal progression when a recommendation fails validation.

**Pass when** the game fixtures and portal acceptance checks pass, including nine separate completion triggers, incomplete play, dynamic difficulty, offline retries and household separation. Test a draft-expiry and a late avatar job after deletion. Verify that replacing an avatar unsuccessfully leaves its earlier approved version active.

### Privacy and operations acceptance

- Review the release build’s SDKs, hosting and processor data flows for email-plus eligibility. Document its follow-up delay, dispatch evidence and response to late bounces. Keep the applicable scope pending when a follow-up send fails. Use operator-reviewed signed forms wherever eligibility is unverified or unavailable. Confirm core and photo consent separately for each child. [Consent rule](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5)
- Assign operator coverage for form review and privacy requests. A restricted work queue or command can support a small pilot. Record caregiver verification, scope, receipt, expected completion timing, action taken and closure. On verified removal or withdrawal, block affected collection immediately and complete applicable active-store removal within seven calendar days. Photo-only withdrawal restores the default character while core play continues.
- Remove a test child while a tablet has queued play, an avatar job is running and a report email is pending. Recheck scope before each write or delivery. Restore a prior backup in a test environment and apply deletions before allowing access. Verify the affected data and links stay removed, and the sibling retains access. Separately exercise routine inactivity expiry, which preserves saved reports for the household. Use accelerated clocks for the 24-hour draft, 90-day raw event and 30-day backup limits.

## Work that begins alongside milestone 1

| Workstream | First output | Required before family release |
| --- | --- | --- |
| Sound Hunt content | Produce a small set of illustrations, recorded picture names and letter cues. Review each picture and pronunciation together and measure actual throughput. | Validate and bundle 127 picture/word entries and 26 letter cues. Verify the approved pronunciations, X exception, unambiguous boards and offline playback. |
| Board validation | Run Crab Path’s route fixtures and Tidy’s collection and practice constraints independently of the tablet UI. | Run the fixtures against the release content and on generator changes. |
| Local inference and avatars | Select a Snapdly-controlled host. Use synthetic images and gameplay to benchmark generation, cancellation, cleanup and reporting under competing demand. | Verify private drafts, approval, discard and replacement. Confirm the release configuration restricts photo processing to Snapdly-controlled infrastructure before enabling real uploads. |
| Staffing and release preparation | Assign responsibility for mobile/backend delivery, content production, inference operations, release, and caregiver request fulfillment. Establish access to test devices and store accounts. | Build a schedule from the first device results and asset-production rate. Record ownership, release configuration and results for each acceptance gate. |

## 4. Release and observe

Release and pilot operations own this milestone. Run the acceptance suite on physical iPad and Android hardware and in the caregiver website on phone and desktop. Exercise both the default and approved character. Prepare a synthetic reviewer household, live review backend, instructions for gated features, privacy disclosures, the in-app deletion path and public deletion request page. Use internal builds for engineering. Public distribution with invitation-only new accounts is the approved family release path. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)

**Release when** the public listings are available, an invited caregiver can install and complete setup through the normal workflow, all nine activities satisfy their requirements, and support can execute a verified removal from receipt through completion. During the pilot, observe a child’s first independent action, return to play and the caregiver’s understanding of a report. Keep enrolled families’ access after the observation period as specified in the brief.

Physical-device behavior, production consent eligibility, inference capacity, mail-provider reconciliation and store approval require evidence during delivery. The approved sequence sets the work and release gates without assigning unverified dates or results.
