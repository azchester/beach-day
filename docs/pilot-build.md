# snapdly pilot build and verification

The December 2 activity and tutor build adds Sand Letters and shared tutoring across the scored games. Read the [current verification record](activity-tutor-verification.md) for the test results, release gates and live Bedrock rehearsal.

The implementation is based on approved plan commit `efed2891eb1abfccecb2b6a7adc6ccd6fcb1d910`. The [implementation plan](implementation-plan.md) sets the delivery order. The [product brief](product-mvp.md), [parent portal PRD](parent-portal.md), [curriculum](preschool-curriculum.md), and [game PRDs](games/) define release acceptance.

## Develop in Codex Cloud

Connect this GitHub repository to a private Codex Cloud environment with Node.js 24 and `npm ci`. Start pilot tasks from `main`. Open the original cloud task on mobile to pick up its work. Commit and push changes to GitHub so they are available to other tasks. [Codex Cloud environments](https://developers.openai.com/codex/environments/cloud-environments)

The [Development checks workflow](../.github/workflows/development.yml) runs the Node suite, synthetic Chromium tests of tablet-to-caregiver sync and caregiver-only drawing export, the Android debug build, and the unsigned iPad simulator build. Review the results in the pull request’s Checks tab. Use the device steps below for installed-app acceptance.

For a private web preview, start a synthetic pilot and forward port `8767` using HTTP Previews. For sign-in from the preview URL, set both `SNAPDLY_ORIGIN` and `SNAPDLY_SYNTHETIC_HTTPS_ORIGIN` to its exact HTTPS origin, with `HOST=127.0.0.1`. Account creation through the HTTPS preview uses the invitation and file-only mail flow below. The loopback browser test uses its own fresh database and origin.

## Run a synthetic household

Node.js 22.16 or newer is required by the backup command. Use a fresh private directory each time you want a clean fixture. These commands use loopback HTTP and deliver email to files. [Node.js SQLite backup API](https://nodejs.org/download/release/v22.18.0/docs/api/sqlite.html#sqlitebackupsource-db-destination-options)

```sh
npm ci
export SNAPDLY_PILOT=1 SNAPDLY_SYNTHETIC=1
export PORT=8767 HOST=127.0.0.1 SNAPDLY_ORIGIN=http://127.0.0.1:8767
export SNAPDLY_DEMO_DIR="$(mktemp -d)"
export SNAPDLY_DB="$SNAPDLY_DEMO_DIR/households.sqlite"
export MAIL_PREVIEW_DIR="$SNAPDLY_DEMO_DIR/mail"
npm run pilot:migrate
npm start
```

In a second terminal with the same variables, run the fixture command. It creates an invited synthetic household, sets a caregiver PIN, submits synthetic signed-form fixtures, confirms core consent, and leaves photo consent unset. It writes two test child profiles, a synthetic sign-in token, and the PIN to a private file.

```sh
npm run pilot:synthetic -- "$SNAPDLY_DEMO_DIR/household.json"
```

The browser and Android harnesses use the private fixture token on the synthetic server. To exercise manual setup with a configured provider, run `npm run invite -- caregiver@example.test`, open the printed link, and sign in with the matching provider account. Set a caregiver PIN, add a child, submit a synthetic PDF for core consent, and approve the pending form through the operator CLI.

```sh
node --env-file-if-exists=.env server/operator.js consent-queue
node --env-file-if-exists=.env server/operator.js export-form CHILD_UUID core CASE_UUID > private-form.pdf
node --env-file-if-exists=.env server/operator.js approve CHILD_UUID core CASE_UUID REVIEWED_SUBMISSION_UUID
npm test
npx playwright install chromium
npm run test:browser -- "$SNAPDLY_DEMO_DIR/household.json" "$SNAPDLY_DEMO_DIR/evidence"
npm run test:browser:games -- "$SNAPDLY_DEMO_DIR/household.json" "$SNAPDLY_DEMO_DIR/game-evidence"
```

Use a newly generated household for each browser acceptance run. It expects zero prior reports. Terminal test counts include files with their own internal assertions. Runtime storage, credentials, mail and screenshots belong outside source control.

For the deeper activity checks, run these against fresh households. The optional WebKit run has the same acceptance assertions as Chromium.

```sh
npm run test:browser:paint -- "$PAINT_FIXTURE" "$SNAPDLY_DEMO_DIR/paint"
SNAPDLY_TEST_BROWSER=webkit npm run test:browser:paint -- "$WEBKIT_FIXTURE" "$SNAPDLY_DEMO_DIR/paint-webkit"
npm run test:browser:crayon -- "$CRAYON_FIXTURE" "$SNAPDLY_DEMO_DIR/crayon"
npm run test:browser:curriculum -- "$CURRICULUM_FIXTURE"
node test/browser-activity-runs.cjs "$PICNIC_FIXTURE" "$SNAPDLY_DEMO_DIR/picnic" picnic
node test/browser-activity-runs.cjs "$SOUND_FIXTURE" "$SNAPDLY_DEMO_DIR/sound" sound
node test/browser-activity-runs.cjs "$BOARDS_FIXTURE" "$SNAPDLY_DEMO_DIR/boards" boards
node test/browser-activity-runs.cjs "$ADAPTIVE_FIXTURE" "$SNAPDLY_DEMO_DIR/adaptive" adaptive
node test/browser-activity-runs.cjs "$PUZZLE_FIXTURE" "$SNAPDLY_DEMO_DIR/puzzle" puzzle
```

See the [operations runbook](pilot-operations.md) for the authenticated local model and relay services, the synthetic benchmark and release data-flow review.

## Build the tablet apps

The app bundles the activity engine, fonts, art and Sound Hunt clips inside each Capacitor project. The native bridge sends API requests to the configured HTTPS origin. iPad keeps its session and queue encryption key in the device-only Keychain. Browser and Android packages use a non-exportable Web Crypto key for queued gameplay. Completed drawings stay encrypted on the tablet. Gameplay uses a public encryption key scoped to the child and device. Export and deletion require a live caregiver unlock. Opening a drawing releases an individual key to that enrollment. During native export, the app asks for a destination first. On iPad, choose a writable folder. After selection the app rechecks the original unlock deadline and obtains a fresh online authorization before decrypting the PNG. The completed copy belongs to its selected destination. Eligible drawings saved by earlier versions are re-encrypted locally before child handoff. Close older browser tabs if they hold the storage upgrade open. Clearing site storage, uninstalling the app, or deleting its data through device administration erases the only copy of its drawings. A browser process with direct access to the origin’s IndexedDB can likewise erase ciphertext. Decrypting it requires the separate caregiver authorization. For a physical synthetic check, bind the backend to loopback behind a private HTTPS reverse proxy that uses a certificate trusted by both devices. Set `SNAPDLY_ORIGIN` and `SNAPDLY_SYNTHETIC_HTTPS_ORIGIN` to that exact origin, leave mail in preview mode, and generate a fresh synthetic household there. The default `pilot.example.test` bundle is for source and asset inspection.

The `com.snapdly.app` build installs separately from earlier development builds. Sign in after installing it. Sync pending play in the earlier build before retiring it. Drawings stay in the app installation where they were created.

```sh
npm ci
export SNAPDLY_API_ORIGIN=https://YOUR-CONTROLLED-TEST-ORIGIN
npm run tablet:sync
```

For iPad, install Xcode 27 or later with the iOS SDK and select it with `xcode-select`. Verify the available simulator devices and build a simulator app. For physical devices, use an authorized signing team and device in the App scheme. [Capacitor native tooling requirements](https://capacitorjs.com/docs/getting-started/environment-setup)

```sh
xcrun simctl list devices available
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$PWD/.snapdly/ios-build" CODE_SIGN_IDENTITY=- build
open ios/App/App.xcodeproj
```

Simulator output is under `.snapdly/ios-build/Build/Products/Debug-iphonesimulator/`. To install it on a booted test iPad simulator, run the commands below with its UUID. Use a separate, disposable simulator for a private HTTPS test, and import the synthetic CA into that simulator's keychain. Open the caregiver portal separately to confirm the report after reconnecting.

```sh
xcrun simctl boot "$TEST_IPAD_UUID"
xcrun simctl bootstatus "$TEST_IPAD_UUID" -b
xcrun simctl keychain "$TEST_IPAD_UUID" add-root-cert /path/to/local-test-ca.pem
xcrun simctl install "$TEST_IPAD_UUID" .snapdly/ios-build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch "$TEST_IPAD_UUID" com.snapdly.app
```

The Android project uses JDK 21 and Android SDK Platform 37. Configure `JAVA_HOME` and `ANDROID_HOME` for those installations.

```sh
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "build-tools;37.0.0" "platforms;android-37.0"
(cd android && ./gradlew :app:assembleDebug)
"$ANDROID_HOME/platform-tools/adb" install -r android/app/build/outputs/apk/debug/app-debug.apk
```

For the isolated Android check, boot a Pixel Tablet AVD using the Android 17 ARM64 image. Build a debug APK for the local TLS endpoint using a certificate trusted only by the test build, or use a device-trusted test endpoint. The WebView harness disconnects and reconnects an ADB reverse mapping, then validates the saved report from a separate host API session. Run it from the signed-out app with a new synthetic household.

```sh
export SNAPDLY_ADB="$ANDROID_HOME/platform-tools/adb"
export SNAPDLY_EMULATOR_SERIAL=emulator-5560
export NODE_EXTRA_CA_CERTS=/path/to/local-test-ca.pem
node test/android-paint.cjs "$ANDROID_FIXTURE" "$SNAPDLY_DEMO_DIR/android"
```

Use the web caregiver portal for photo upload. The tablet supports account setup, child profiles and caregiver access to local drawings.

## Configuration

| Variable | Purpose |
| --- | --- |
| `SNAPDLY_PILOT` | Set to `1` to enable the pilot accounts, sync, reports, and consent rules. |
| `SNAPDLY_CONSENT_METHOD`, `SNAPDLY_EMAIL_PLUS_DELAY_HOURS` | Consent defaults to `signed-form`. Select `email-plus` and set the approved positive delay in hours to enable delayed caregiver confirmations. |
| `SNAPDLY_SYNTHETIC` | Set to `1` for a synthetic fixture with preview mail. It disables production relay settings. |
| `SNAPDLY_SYNTHETIC_HTTPS_ORIGIN` | Exact private HTTPS origin for installed synthetic tests through a reverse proxy. The backend must bind to loopback. |
| `PORT`, `HOST`, `SNAPDLY_ORIGIN` | Local bind and browser origin. Use HTTPS for a hosted service and set the exact public origin. |
| `SNAPDLY_DB` | App SQLite database. |
| `SNAPDLY_REMOVAL_ORIGIN`, `SNAPDLY_REMOVAL_ID`, `SNAPDLY_REMOVAL_READ_TOKEN` | Loopback tunnel, ledger ID and app read credential for the off-host removal authority. A synthetic run can use the local ledger instead. |
| `SNAPDLY_ACCOUNT_MAIL_KEY` | Separate 32-byte account-mail key encoded as 64 hexadecimal characters. Set a stable key for a rehearsal covering process restarts. |
| `SNAPDLY_BACKUP_DIR`, `SNAPDLY_BACKUP_KEY` | Restricted backup destination and 32-byte encryption key encoded as 64 hexadecimal characters. Supply the key from secure configuration. |
| `MAIL_PREVIEW_DIR` | Local file-only mail for preview runs. |
| `SNAPDLY_MAIL_ORIGIN`, `SNAPDLY_MAIL_TOKEN` | Authenticated numeric-loopback mail adapter for hosted pilot delivery. The adapter must persist idempotency by delivery ID across process restarts. |
| `SNAPDLY_AVATARS` | `off` for the default character, `sample` for synthetic assets, or `local` for an approved snapdly-controlled service. |
| `SNAPDLY_INFERENCE_ORIGIN`, `SNAPDLY_INFERENCE_TOKEN` | Numeric-loopback origin and authentication token for the controlled inference service. Configure the service before enabling live illustration or model interpretation. |
| `SNAPDLY_SYNTHETIC_MAIL_RELAY` | Enables the authenticated preview relay for a synthetic pilot with reserved test addresses. |
| `SNAPDLY_API_ORIGIN` | HTTPS endpoint compiled into the tablet bundles. |
| `SNAPDLY_DEMO_EMAIL` | Optional unique address under a reserved `.test` domain for the synthetic command. |

The mail adapter uses `GET /v1/mail/:deliveryId` to reconcile acceptance and `PUT /v1/mail/:deliveryId` to submit a delivery. The inference adapter sends structured observations to `POST /v1/brief` and offers validated lesson options to `POST /v1/recommendation`. The local photo adapter posts a normalized JPEG to `POST /v1/avatar` and expects a PNG. snapdly still needs to provision and validate these services, their network boundaries, storage encryption, scheduled backup rotation, and operational ownership. The pilot uses the signed-form method until production email-plus eligibility and follow-up delivery are approved.

Create and prune encrypted backups through the backup CLI. Follow the removal checkpoint, receipt canary, and new database path workflow in the [pilot operations runbook](pilot-operations.md#schedule-backups-and-restore).

```sh
node --env-file-if-exists=.env server/pilot-backup.js create
node --env-file-if-exists=.env server/pilot-backup.js prune
node --env-file-if-exists=.env server/pilot-backup.js restore BACKUP_PATH NEW_TEST_DB_PATH
node --env-file-if-exists=.env server/operator.js privacy-queue
node --env-file-if-exists=.env server/operator.js fulfill REQUEST_UUID
```

### Integration identifiers

- A device UUID identifies an enrollment independently of the rotated session cookie. Revocation removes that enrollment, and sync checks it before writing attempts.
- A child UUID belongs to one household. Each queued attempt retains the originating child across a sibling switch. The server checks that the device selected that child and that core consent remains confirmed.
- Attempt, gameplay event, and Crayon page IDs are stable UUIDs. Picnic and Sound Hunt derive a shared logical run UUID from child, activity, and run number. Crab Path groups its nine attempts under one playthrough UUID. Tidy credits the unique group-and-slot pair while preserving individual attempts.
- An activity report has a unique child, activity, and completion key. A weekly report has a child and household-local week start. The archive and delivery intent are created together. The report UUID in an email opens the saved version after caregiver sign-in. Delivery retries keep the same delivery ID.
- Original UTC play and preference timestamps travel with the queue. Preference ties use device UUID and per-device sequence. The server checks timestamp bounds and assigns the play date using the applicable household time zone. Weekly close uses Monday through Sunday in civil time. Late evidence updates the live brief without changing a saved week.

The tablet sends ordinary sync batches of up to 512 KiB. A larger individual board goes in a single authenticated JSON upload, with a 12 MiB UTF-8 request limit and up to 10,000 events. The server checks the byte limit as it reads, then validates the complete attempt and commits its events, progress, report and delivery intent atomically. It stores no temporary upload. A lost acknowledgement retries the same attempt and event IDs. A request exceeding the byte limit stays on the tablet while other records continue to sync. Attempts exceeding the event limit are rejected by validation.

## Demo in under two minutes of play

1. On the tablet entry, sign in to a fresh synthetic household, choose **Play with default** for Sunny, then open **Paint by Number** and choose **Sun**. Keep the caregiver portal open to Sunny’s **Reports** on a separate browser or device.
2. With the picture open, disconnect the tablet. Pick a pot, tap a different mark, then switch to the matching pot and correct it. Tap the character and finish the highlighted match. Fill the remaining regions until **Pick a picture** and **More games** appear.
3. Reconnect. Within 60 seconds of backend acceptance, Sunny’s brief shows the original play date, the correction and the hint. Open the new saved report in the archive or use the link in the local preview inbox.
4. Disconnect and reconnect once more, then reload the caregiver archive and preview inbox. The same report and one email remain. To replay an actual lost acknowledgement with the exact original attempt, use the browser acceptance command above. It interrupts the first response after server acceptance and verifies the retried upload.

In **Reports → Saved reports**, open a weekly or activity-completion report to download a PDF or print the archived version. The web view and both PDF paths use the same saved evidence, dates and caregiver suggestions. Device printing supports names in scripts outside the downloadable PDF’s embedded fonts. To check both reports on desktop and mobile web with Chromium and Poppler’s `pdftotext` installed, run:

```sh
SNAPDLY_CHECK_REPORT_BROWSER=1 node --test --test-name-pattern='Archived weekly and activity templates' test/pilot-backend.test.js
```

## Acceptance matrix

**Passed** means the named check ran in the stated environment. **Unverified** means the release check still needs evidence. Browser tablet contexts exercise touch input and separate sessions. Run `npm test` for the current unit and API results.

| Activity or workflow | Result | Evidence and remaining gate |
| --- | --- | --- |
| Paint by Number | Passed, Chromium, WebKit and API | The [offline journey](../test/browser-pilot.cjs) covers lost acknowledgement, sibling switch and revocation. The [progression fixture](../test/browser-paint-progression.cjs) plays five pictures offline, verifies all eight scenes with mixed labels, checks gallery resume and rejects a shared-border tap. The [API suite](../test/pilot-backend.test.js) covers both threshold upload orders and date-filtered stage evidence. |
| Beach Picnic · Set a Place | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) covers both upload orders, both tablets’ evidence, one report and delivery, interrupted acknowledgement and a new full run. It also exercises accepted readiness and a hinted return to the source round. |
| Beach Picnic · Serve the Guests | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) completes the four-round progression. The [API suite](../test/pilot-backend.test.js) verifies separate completion credit. |
| Beach Sound Hunt · Pictures | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) completes six levels with an offline finish, both tablets’ evidence and a terminal replay without duplicate credit. The current 127 picture/name pairs are approved for family play. [Release decision](open-items.md#family-play-approval) |
| Beach Sound Hunt · Letters | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) covers six levels, offline finish, terminal replay, two tablets and both supported and unsupported recommendation paths. The current 26 letter cues are approved for family play. [Release decision](open-items.md#family-play-approval) |
| Tide Pool Tidy | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) completes three circuits, exercises mandatory practice after two errors and finishes the third circuit offline. [Collection and practice fixtures](../test/pilot-board-content.test.js) cover the rule and photo fixtures. |
| Crab Path | Passed, Chromium, model and API | The [full activity run](../test/browser-activity-runs.cjs) traverses all nine rounds, including the last two offline. [Route fixtures](../test/pilot-board-content.test.js) cover transition cuts, guided practice and the harder check. |
| Beach Puzzle | Passed, Chromium, model and API | The [browser run](../test/browser-activity-runs.cjs) finishes the 9-, 16- and 25-piece boards offline through the drag handlers and verifies the two timed advances, one completion report, and earned level on gallery replay. [Puzzle rules](../test/puzzle.test.js) and [layout tests](../test/puzzle-layout.test.js) cover neighbor joins and geometry. Installed-app drag and physical timing are unverified. |
| Crayon | Passed, Chromium and API | Signed-in caregiver exported a local PNG. The [recovery fixture](../test/browser-crayon.cjs) injects a failed receipt, failed PNG save and lost receipt acknowledgement. The [API suite](../test/pilot-backend.test.js) verifies date-sliced foreground time and a page receipt without art data. |
| Caregiver portal, consent and recovery | Passed, Chromium and API | Separate desktop, phone and tablet browser sessions verified invite, recovery, signed core consent with optional photo consent unset, live and saved reports, original-date filters, device sign-out and protected links. |
| Weekly close and mail retries | Passed, API and file preview | [Calendar and worker fixtures](../test/pilot-backend.test.js) cover late Sunday upload after zero-play close, zone changes, provider acceptance before worker stop, failure retry and immutable reports. Live provider behavior is unverified. |
| Deletion and backup restore | Passed, synthetic API fixture | [Restore fixture](../test/pilot-backend.test.js) holds gameplay, avatar and mail during removal, restores a prior database with the ledger, and verifies sibling access. Encrypted production backups and external adapter cancellation remain unverified. |
| Android debug app | Passed, Android 17 Pixel Tablet emulator | The [installed-app test](../test/android-paint.cjs) covers landscape sign-in, offline Paint, app termination, sync to one report and offline playback of a Sound Hunt cue. Physical-device and store distribution checks are unverified. |
| iPad debug app | Passed, iPadOS 27.2 simulator and physical iPadOS 27.2.1 Paint tutor check | On the iPad Pro 11-inch (M5) simulator, WebKit Inspector covered landscape sign-in, a Paint correction and hint, offline finish, process termination, and reconnection to one immutable saved report and preview delivery. On a physical iPad mini, **Show me** opened the model-selected example on the second Sun board. Broader physical testing and store distribution remain open. [Physical iPad evidence](tutor-native-verification.md#physical-ipad-paint-by-number) |
| Local inference, avatars and mail | Passed, synthetic integration | The authenticated services ran a real local text model and an image-model benchmark using fictional art. The [operations suite](../test/pilot-operations.test.js) checks payload validation, draft expiry, failed replacement and restart-safe delivery. The project owner approved personalized avatars for beta use. Per-child photo consent and caregiver approval apply. Production host, provider and store checks have separate acceptance records. [Release decision](open-items.md#family-play-approval) |

Use the [store listing drafts and reviewer walkthrough](store-review.md) to prepare a signed candidate for review. Use only synthetic families until all release gates are verified and invitations are authorized.

## Optional post-pilot family picnic

Set `SNAPDLY_FAMILY_PICNIC=1` on a pilot server to enable caregiver-created co-play invitations. The feature defaults to off. Under **Children**, the verified caregiver selects **Family picnic** for an eligible child and creates a link for one trusted family member. The child opens **Join family picnic** in Games. The invited person joins from a second device using the link. Both players set the same table together. The child contributes the plate and cup and the guest contributes the fork and napkin.

The guest receives temporary access to the room’s table state. Invitations can be redeemed once and the room expires 30 minutes after creation. Either player can end it. The caregiver can revoke it from Children, and creating a replacement closes the preceding room. Consent withdrawal, loss of the caregiver’s issuing device session or loss of the selected tablet’s session ends access. Room state stays in server memory and restarting the server closes existing rooms. Co-play needs a live connection. Only the child’s own placements are recorded as Picnic practice, separate from solo progression and completion reports.

For a local acceptance run, start a fresh loopback synthetic pilot with the feature enabled, create a synthetic household, and run `node test/browser-family-picnic.cjs /path/to/household.json`. The browser test uses separate caregiver, child and guest sessions and checks report attribution and revocation. Invite expiry and sibling isolation are covered in the API unit suite.
