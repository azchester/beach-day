# snapdly Parent Portal PRD

The parent portal is the caregiver website for the snapdly pilot. A caregiver can join an invited household, get a child ready to play on iPad or Android, and understand what the child practiced from a separate phone, tablet, or computer. The same caregiver account works on the website and in tablet setup.

The portal owns caregiver onboarding, child profiles and avatars, live and saved reports, signed-in devices, and privacy requests. The tablet owns child play. The shared product brief governs consent, retention, sync, and report delivery. Each game PRD governs what counts as evidence and full activity completion. [snapdly product brief](product-mvp.md) · [Pilot implementation handoff](pilot-handoff.md)

## Pages and entry points

| Screen | What the caregiver can do |
| --- | --- |
| Sign in and redeem invitation | Redeem a valid invitation, verify the caregiver email, sign in to an existing household, or recover access through the verified email. |
| Household setup | Review the direct notice, give parental consent, check its confirmation status, confirm the household time zone, and follow tablet setup instructions. |
| Reports | Select a child and date range, see live activity and supported trends, and open the archive. |
| Saved report | Read the exact weekly or activity-completion report that was originally issued. An email link opens this report after sign-in. |
| Children | View consent and setup status, add an approved child profile, set a nickname, choose the default character, and manage an optional avatar. |
| Devices | See signed-in tablet and web sessions with their latest activity. Sign out one device or all devices. |
| Account and privacy | Update the household time zone, review data and consent, request removal, and see request status. |

Use **Reports**, **Children**, **Devices**, and **Account** as the signed-in navigation. The default landing page is the report for the first active child. If there are no active child profiles, open setup and show the next available step. Keep the current child and date selection when a live report refreshes. The public privacy notice and account-deletion entry point must be reachable before sign-in. A protected link returns the caregiver to the requested screen after authentication and authorization.

## Household access and child setup

1. Redeem a valid, unused invitation in the browser or the tablet’s caregiver setup flow. Create one caregiver account for the household and verify the invited email address. Reject missing, expired, or reused invitations with a clear next step. An existing caregiver signs in with their account.
2. Send the direct privacy notice to the invited caregiver’s verified email and surface it in setup. The caregiver follows the notice link, signs in, confirms they are the child’s parent or guardian, and explicitly gives consent for each participating child. Use a neutral placeholder until consent is confirmed. Offer the optional photo permission as a separate choice.
3. Activate a child profile after core consent is verified. Confirm the child is four at enrollment and use a caregiver-chosen nickname or a default profile label. Give each approved child a separate profile, learning history, and character. Keep child setup, telemetry collection, and photo upload gated by the required consent.
4. Prefill the household time zone from the setup device and let the caregiver correct it. Explain that the time zone controls report dates and the weekly reporting boundary.
5. Show how to install snapdly and sign in on the tablet with the same caregiver account. When setup is complete, that tablet shows the household’s approved child profiles. If consent is still pending, keep the caregiver in setup and offer to check again. Selecting a child for handoff ends caregiver access on the tablet. After handoff, children choose profiles without entering credentials.

Caregivers can edit a profile nickname and resume setup from either entry point using the same household. A failure while saving, submitting consent, or verifying an invitation shows a recoverable state and keeps completed steps intact. Access recovery sends a reset link to the verified caregiver email. The recovery screen gives the same acknowledgement whether or not a submitted address matches an account.

### Consent confirmation

Use **email-plus** when the verified production data flows qualify under the shared product brief. After receiving affirmative consent, send a confirmation email after the configured reasonable delay. Repeat the notice, identify the authorized uses, and explain how to revoke consent in the parent portal. Confirm consent automatically when the email service accepts the follow-up for sending. Show **Awaiting confirmation** until then. A failed send keeps the affected scope pending and can be retried. Enable child play, gameplay collection, and photo uploads only for confirmed scopes.

When email-plus eligibility is unavailable or has yet to be verified, use the authenticated signed-form upload and operator review path. Show whether the form is pending, confirmed, or needs correction. Record the consent method, notice version, caregiver action, authorized uses, confirmation dispatch or operator decision, and verification date for each child. Photo permission added later follows the same confirmation process and leaves existing play available. [FTC parental consent guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)

## Child avatar

Every approved child can play with the default main character. Present **Play with default** and **Create avatar** as available setup choices. Optional, separately verified photo authorization is required before a source photo can be uploaded.

- The child’s page shows the active character and the state of the current draft. Keep one private preview at a time. Support upload, regeneration from the same photo, selecting another photo, discarding, and approving.
- While generation is pending or fails, the current approved avatar or default character remains usable. The caregiver can leave the page and return to the draft while it is valid. Show an expired state with a new upload option after the 24-hour draft limit.
- Approval links the illustration to the selected child and clears the source photo and obsolete drafts. The tablet uses the approved avatar for that child’s main character. Replacing an avatar retains the existing one until the caregiver approves the replacement.
- Removing the avatar restores the default and clears its derived versions and drafts. An in-flight generation job cannot bring back a removed or superseded image. Withdrawing photo authorization disables uploads and keeps the rest of the child’s play and reporting available.

Image processing runs in snapdly’s locally hosted environment. Child sessions can read only the active profile’s approved avatar. Signed consent files, source photos, and unapproved previews stay in caregiver or authorized operator workflows.

## Live report

### Curriculum map

The map lets the caregiver choose an approved child and explore the five age-four curriculum areas. Each activity shows its objective, verified play, available challenge and an optional home activity. The suggested next activity uses accepted progress and available activities. Crayon shows visits and foreground time. Map updates use the original play date after offline sync.

Review future topics and age groups after pilot feedback. To publish approved future content, add a reviewed entry to `server/curriculum-planned.json` with a unique `id`, an existing `area` ID, a `title`, a `skill`, an `objective` and `approved: true`. The map shows it as Planned. It becomes available for child play and progress only after its game and evidence rules ship.

The caregiver chooses a child and a single date or date range. Default to the last seven calendar days including today. Use the household time zone and the original play date, including for attempts synced after an outage. Display the selected period and last update time.

Show the skills practiced, specific recent observations, any supported trend, and a practical activity to try together. Include reasons for meaningful difficulty changes when recorded. Distinguish independent and assisted attempts. Use comparable skills, challenges, and assistance levels for trends and show the number of observations where useful. Show **No activity for these dates** for an empty range and **More practice needed to show a trend** when observations exist but a comparison is unsupported.

For Crayon, the live activity panel shows visits and foreground time. The completion receipt can generate a saved report. Drawings, strokes, scene choices, and interpretations of expression stay out of reports. More generally, report language describes observed play and keeps caregiver observations at home separate. Exclude diagnoses, age rankings, and conclusions unsupported by the recorded evidence.

**Performance requirement.** Show new evidence in the relevant live report within 60 seconds after the backend accepts it. An open page updates automatically. A reopened page shows the current accepted evidence for its selected period. If the AI interpretation is still processing, display the observations within the same 60 seconds and show the interpretation as pending. If it is unavailable, show the recorded evidence and the lesson’s suggested next step.

## Saved reports and emails

| Report | Trigger and content |
| --- | --- |
| Weekly | Publish one per active child when the previous Monday–Sunday week closes at Monday 00:00 in the household’s time zone. Use local calendar dates across daylight-saving changes. Summarize verified activity, supported progress, and a practical next step. Say so when the week had zero recorded play. |
| Completed activity | Publish once after the backend accepts a full-activity completion defined by the game PRD. Summarize the activity and relevant evidence from that run. An offline completion uses its original date and triggers after successful sync. Partial play updates the live report. |

Save the report before sending its email. Each email goes to the verified caregiver and links to the precise saved report behind sign-in. Keep report content and child data in the portal. Save one snapshot and one delivery record per child and week, or per child, activity, and completion. Retries keep the same snapshot, delivery key, and link. A failed delivery can retry independently while its report is already available in the archive. If interpretation is unavailable when publishing, save a factual report from the evidence already available.

The archive lists saved reports by child and date and distinguishes weekly from activity-completion reports. Display the covered period or original completion date and the separate generation date. Later activity, late syncs, or regenerated live interpretations leave the archived content intact. Caregivers can still open archived reports after a child profile’s routine inactivity expiry. Verified child-data removal, core consent withdrawal, and account deletion also apply to saved reports.

## Devices and session access

List current signed-in tablet and web sessions. Show a device or browser label, platform, last authenticated activity observed by the server, and a **This device** indicator for the active web session. A tablet offline since its last contact shows that last observed time.

- **Sign out** revokes the selected session. **Sign out all devices** revokes every household session and returns the current browser to sign-in. Confirm the scope of the requested sign-out before applying it.
- A connected device loses authenticated access on its next session check or request. A tablet rechecks when it comes to the foreground and before syncing gameplay.
- An offline tablet can finish the game already open. When it reconnects, the app checks its session before uploading. A revoked tablet clears the local profile cache and unsent telemetry and returns to sign-in. A still-authorized tablet syncs once, with retries preserving the original play dates and attempt IDs.
- If two tablets update the same saved preference, use the most recent original change time. Preserve distinct attempts and valid earned unlocks from both devices.

Server authorization scopes all reports, media, profiles, device actions, and privacy requests to the signed-in household. A child session has no portal privileges. An authenticated link to a report still requires permission to see that specific version.

## Account and privacy

Show the active household time zone, each child’s core and optional photo authorization status, and a link to the published retention policy. Let a verified caregiver request access to or review of stored child data, withdraw either consent scope, remove a child profile, or delete the household account. Make the child or household scope clear before submission. For an archived child, provide the same request path from the saved report archive. Use the existing authorized pilot review and fulfillment process.

Confirm receipt with a reference and expected timing. Show status and provide a retry if submission fails. Once a core withdrawal or removal is verified, block new affected child play data and uploads immediately. Remove applicable active records within seven calendar days of verification and tell the caregiver when fulfillment is complete. Revoke access to affected saved reports and email links. Withdrawal limited to photos removes stored photos and avatars on the same schedule, switches to the default character, and preserves play with core consent.

Follow the shared product brief’s retention schedule. Abandoned avatar drafts expire within 24 hours, individual gameplay events within 90 days, and encrypted backups within 30 days of creation. Profiles and live progress expire 12 months after the last play or caregiver report view, with at least 30 days’ notice. Saved reports follow the household account lifetime and child data removal rules. Keep child data out of report emails and links. [snapdly product brief](product-mvp.md)

## Implementation acceptance

| ID | Verify before inviting families |
| --- | --- |
| PORTAL-01 | Redeem fresh invitations from the web and tablet and verify invalid and reused invitations fail. Recover access through the verified email. Sign in on both surfaces to the same household. |
| PORTAL-02 | Use email-plus with two children. Verify a pending or failed confirmation keeps the relevant profile or scope gated. Send the follow-up after the configured delay and verify automatic activation for the first child. Confirm play and reporting work while photo permission remains pending and the second child remains gated. Run the signed-form fallback with a synthetic form and verify activation follows operator approval. |
| PORTAL-03 | Generate and regenerate an avatar, approve it for one child, and verify it is the main character on the tablet. Test that a failed or expired draft keeps the current avatar and a late result cannot restore deleted artwork. |
| PORTAL-04 | Use two households and a child session. Verify that neither an unrelated household nor a child session can load another person’s report or image, call household controls, or redeem a forwarded report link. |
| PORTAL-05 | Open a live report on a separate device. Accept new and retried telemetry and verify once-only evidence within 60 seconds, including while AI interpretation is pending. Verify empty and sparse periods, comparable trends, and the original play date for late offline evidence. |
| PORTAL-06 | Close a weekly period with and without play. Verify one saved report and one delivery per active child. Run activity completion fixtures for all nine activities and confirm that partial play generates no completion report. Retry an offline finish and a failed email. Verify the same authenticated report link and unchanged saved content after late evidence. |
| PORTAL-07 | Show two tablet sessions and a browser with correct last activity. Revoke one tablet while it is offline, reconnect it, and confirm sign-out before uploads. Verify the other devices retain access. Then revoke all sessions and verify the portal also returns to sign-in. |
| PORTAL-08 | Request review and verified removal of a child with both live and saved reports. Check that links, gameplay, media, and queued work are removed or blocked while the sibling retains access. Test photo-only withdrawal, full household deletion, and backup restore protections. |
| PORTAL-09 | Complete setup, read a report from an email link, and submit a privacy request on a phone-sized browser and on desktop. Verify readable layouts at increased zoom, keyboard operation, visible focus, and understandable status and recovery text. |

Use test profiles and test images for acceptance. Run the tablet-to-web paths with a physical iPad and Android tablet before the pilot.
