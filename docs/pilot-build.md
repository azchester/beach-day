# Beach Day pilot build and verification

The implementation is based on approved plan commit `efed2891eb1abfccecb2b6a7adc6ccd6fcb1d910`. The [implementation plan](implementation-plan.md) sets the delivery order. The [product brief](product-mvp.md), [parent portal PRD](parent-portal.md), [curriculum](preschool-curriculum.md), and [game PRDs](games/) define release acceptance.

## Run a synthetic household

Node.js 22.16 or newer is required by the backup command. Use a fresh private directory each time you want a clean fixture. These commands use loopback HTTP and deliver email to files. [Node.js SQLite backup API](https://nodejs.org/download/release/v22.18.0/docs/api/sqlite.html#sqlitebackupsource-db-destination-options)

```sh
npm ci
export SNAPDLY_PILOT=1 SNAPDLY_SYNTHETIC=1
export PORT=8767 HOST=127.0.0.1 BEACH_DAY_ORIGIN=http://127.0.0.1:8767
export SNAPDLY_DEMO_DIR="$(mktemp -d)"
export BEACH_DAY_DB="$SNAPDLY_DEMO_DIR/households.sqlite"
export MAIL_PREVIEW_DIR="$SNAPDLY_DEMO_DIR/mail"
npm run pilot:migrate
npm start
```

In a second terminal with the same variables, run the fixture command. It redeems an email-bound invitation, verifies the caregiver through the preview inbox, submits synthetic signed-form fixtures, confirms core consent, and leaves photo consent unset. It writes two test child profiles and generated credentials to a private file.

```sh
npm run pilot:synthetic -- "$SNAPDLY_DEMO_DIR/household.json"
```

Open the [caregiver portal](http://127.0.0.1:8767/) and [tablet browser entry](http://127.0.0.1:8767/?tablet=1) in separate browser profiles. Use the credentials in the private JSON. Use `npm run invite -- caregiver@example.test` to exercise manual setup. Redeem the printed link, open the verification link from the corresponding `.eml`, add a child, submit a synthetic PDF for core consent, and approve the pending form through the operator CLI.

```sh
node --env-file-if-exists=.env server/operator.js consent-queue
node --env-file-if-exists=.env server/operator.js approve CHILD_UUID core SYNTHETIC-001
npm test
npx playwright install chromium
npm run test:browser -- "$SNAPDLY_DEMO_DIR/household.json" "$SNAPDLY_DEMO_DIR/evidence"
npm run test:browser:games -- "$SNAPDLY_DEMO_DIR/household.json" "$SNAPDLY_DEMO_DIR/game-evidence"
```

Use a newly generated household for each browser acceptance run. It expects zero prior reports. Terminal test counts include files with their own internal assertions. Runtime storage, credentials, mail and screenshots belong outside source control.

## Build the tablet apps

The app bundles the activity engine, fonts, art and Sound Hunt clips inside each Capacitor project. The native bridge sends API requests to the configured HTTPS origin. For a physical synthetic check, bind the backend to loopback behind a private HTTPS reverse proxy that uses a certificate trusted by both devices. Set `BEACH_DAY_ORIGIN` and `SNAPDLY_SYNTHETIC_HTTPS_ORIGIN` to that exact origin, leave mail in preview mode, and generate a fresh synthetic household there. The default `pilot.example.test` bundle is for source and asset inspection.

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
  -derivedDataPath "$PWD/.beachday/ios-build" CODE_SIGNING_ALLOWED=NO build
open ios/App/App.xcodeproj
```

Simulator output is under `.beachday/ios-build/Build/Products/Debug-iphonesimulator/`. The Android project uses JDK 21 and Android SDK Platform 37. Configure `JAVA_HOME` and `ANDROID_HOME` for those installations.

```sh
"$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-37"
(cd android && ./gradlew :app:assembleDebug)
"$ANDROID_HOME/platform-tools/adb" install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Use the web caregiver portal for photo upload. The tablet supports account setup, child profiles and caregiver access to local drawings.

## Configuration

| Variable | Purpose |
| --- | --- |
| `SNAPDLY_PILOT` | Set to `1` to enable the pilot accounts, sync, reports, and consent rules. |
| `SNAPDLY_SYNTHETIC` | Set to `1` for a synthetic fixture with preview mail. It disables production relay settings. |
| `SNAPDLY_SYNTHETIC_HTTPS_ORIGIN` | Exact private HTTPS origin for installed synthetic tests through a reverse proxy. The backend must bind to loopback. |
| `PORT`, `HOST`, `BEACH_DAY_ORIGIN` | Local bind and browser origin. Use HTTPS for a hosted service and set the exact public origin. |
| `BEACH_DAY_DB`, `SNAPDLY_REMOVAL_LEDGER` | App database and separate restore ledger. Put the ledger on a durable restricted volume excluded from app snapshots. Reuse the ledger when testing an older database. |
| `SNAPDLY_BACKUP_DIR`, `SNAPDLY_BACKUP_KEY` | Restricted backup destination and 32-byte encryption key encoded as 64 hexadecimal characters. Supply the key from secure configuration. |
| `MAIL_PREVIEW_DIR` | Local file-only mail for preview runs. |
| `SNAPDLY_MAIL_ORIGIN`, `SNAPDLY_MAIL_TOKEN` | Authenticated numeric-loopback mail adapter for hosted pilot delivery. The adapter must persist idempotency by delivery ID across process restarts. |
| `BEACH_DAY_AVATARS` | `off` for the default character, `sample` for synthetic assets, or `local` for an approved Snapdly-controlled service. |
| `SNAPDLY_INFERENCE_ORIGIN` | Numeric-loopback origin for the controlled inference service. Configure the service before enabling live illustration or model interpretation. |
| `SNAPDLY_API_ORIGIN` | HTTPS endpoint compiled into the tablet bundles. |
| `SNAPDLY_DEMO_EMAIL` | Optional unique address under a reserved `.test` domain for the synthetic command. |

The mail adapter uses `GET /v1/mail/:deliveryId` to reconcile acceptance and `PUT /v1/mail/:deliveryId` to submit a delivery. The inference adapter sends structured observations to `POST /v1/brief` and offers validated lesson options to `POST /v1/recommendation`. The local photo adapter posts a normalized JPEG to `POST /v1/avatar` and expects a PNG. Snapdly still needs to provision and validate these services, their network boundaries, storage encryption, scheduled backup rotation, and operational ownership. The pilot uses the signed-form method until production email-plus eligibility and follow-up delivery are approved.

Create and prune encrypted backups through the backup CLI. Restore into a new path with the original deletion ledger available. The restore command applies the ledger before the restored database can serve requests.

```sh
node --env-file-if-exists=.env server/pilot-backup.js create
node --env-file-if-exists=.env server/pilot-backup.js prune
node --env-file-if-exists=.env server/pilot-backup.js restore BACKUP_PATH NEW_TEST_DB_PATH
node --env-file-if-exists=.env server/operator.js privacy-queue
node --env-file-if-exists=.env server/operator.js fulfill REQUEST_UUID VERIFIED_REFERENCE
```

### Integration identifiers

- A device UUID identifies an enrollment independently of the rotated session cookie. Revocation removes that enrollment, and sync checks it before writing attempts.
- A child UUID belongs to one household. Each queued attempt retains the originating child across a sibling switch. The server checks that the device selected that child and that core consent remains confirmed.
- Attempt, gameplay event, and Crayon page IDs are stable UUIDs. Picnic and Sound Hunt derive a shared logical run UUID from child, activity, and run number. Crab Path groups its nine attempts under one playthrough UUID. Tidy credits the unique group-and-slot pair while preserving individual attempts.
- An activity report has a unique child, activity, and completion key. A weekly report has a child and household-local week start. The archive and delivery intent are created together. The report UUID in an email opens the saved version after caregiver sign-in. Delivery retries keep the same delivery ID.
- Original UTC play and preference timestamps travel with the queue. Preference ties use device UUID and per-device sequence. The server checks timestamp bounds and assigns the play date using the applicable household time zone. Weekly close uses Monday through Sunday in civil time. Late evidence updates the live brief without changing a saved week.

## Demo in under two minutes of play

1. On the tablet entry, sign in to a fresh synthetic household, choose **Play with default** for Sunny, then open **Paint by Number** and choose **Sun**. Keep the caregiver portal open to Sunny’s **Reports** on a separate browser or device.
2. With the picture open, disconnect the tablet. Pick a pot, tap a different mark, then switch to the matching pot and correct it. Tap the character and finish the highlighted match. Fill the remaining regions until **Pick a picture** and **More games** appear.
3. Reconnect. Within 60 seconds of backend acceptance, Sunny’s brief shows the original play date, the correction and the hint. Open the new saved report in the archive or use the link in the local preview inbox.
4. Disconnect and reconnect once more, then reload the caregiver archive and preview inbox. The same report and one email remain. To replay an actual lost acknowledgement with the exact original attempt, use the browser acceptance command above. It interrupts the first response after server acceptance and verifies the retried upload.

## Acceptance matrix

**Passed** means the named check ran in the stated environment. **Unverified** means the release check still needs evidence. Browser tablet contexts exercise Chromium touch input and separate sessions. They are distinct from operating-system emulators and real tablets.

| Activity or workflow | Result | Evidence and remaining gate |
| --- | --- | --- |
| Paint by Number | Passed, Chromium and API | [Browser journey](../test/browser-pilot.cjs) exercises offline finish, correction, hint, original child, lost acknowledgement, cold restart and revocation. Factual report refreshed in 12.6 seconds. Physical touch and all mixed-label stages remain unverified on tablets. |
| Beach Picnic · Set a Place | Passed, model and API | [Game scenarios](../test/picnic.test.js) and [concurrency fixtures](../test/pilot-backend.test.js) cover round and run credit, both upload orders, new runs and partial visits. Physical two-tablet play is unverified. |
| Beach Picnic · Serve the Guests | Passed, model and API | [Game scenarios](../test/picnic.test.js) and [completion fixture](../test/pilot-backend.test.js) cover separate activity credit. Physical coverage and drag behavior are unverified. |
| Beach Sound Hunt · Pictures | Passed, model and API | [Content and board fixtures](../test/pilot-board-content.test.js) validate the content roster, audio files and picture-mode boards. Content audition, image recognition and physical offline playback are unverified. |
| Beach Sound Hunt · Letters | Passed, model and API | [Content and board fixtures](../test/pilot-board-content.test.js) validate letter boards, cues and the X exception. Pronunciation approval and physical offline playback are unverified. |
| Tide Pool Tidy | Passed, model and API | [Collection and practice fixtures](../test/pilot-board-content.test.js) and [completion fixture](../test/pilot-backend.test.js) cover pair rules and three-slot credit. Physical size/color readability and full progression are unverified. |
| Crab Path | Passed, model and API | [Route fixtures](../test/pilot-board-content.test.js) cover all bundled transition cuts, guided practice and the nine-round path. Physical playthrough and cross-device readiness UI are unverified. |
| Beach Puzzle | Passed, model and API | [Puzzle tests](../test/puzzle.test.js), [layout tests](../test/puzzle-layout.test.js), and [completion fixture](../test/pilot-backend.test.js) cover neighbor joins and 25-piece report qualification. Full timed progression and drag behavior on installed apps are unverified. |
| Crayon | Passed, Chromium and API | Signed-in caregiver exported one local PNG, and the [completion fixture](../test/pilot-backend.test.js) verifies a page receipt without art data. Physical export and injected receipt/PNG file failures are unverified. |
| Caregiver portal, consent and recovery | Passed, Chromium and API | Separate desktop, phone and tablet browser sessions verified invite, recovery, signed core consent with optional photo consent unset, live and saved reports, original-date filters, device sign-out and protected links. |
| Weekly close and mail retries | Passed, API and file preview | [Calendar and worker fixtures](../test/pilot-backend.test.js) cover late Sunday upload after zero-play close, zone changes, provider acceptance before worker stop, failure retry and immutable reports. Live provider behavior is unverified. |
| Deletion and backup restore | Passed, synthetic API fixture | [Restore fixture](../test/pilot-backend.test.js) holds gameplay, avatar and mail during removal, restores a prior database with the ledger, and verifies sibling access. Encrypted production backups and external adapter cancellation remain unverified. |
| Native build and distribution | Unverified | Capacitor assets synchronized into both native projects. This Mac lacks Xcode and JDK/Android SDK. No binaries, OS-simulator sessions or physical-device runs exist. |
| Hosted inference, release consent and stores | Unverified | The fallback and synthetic adapters were exercised. Provision controlled inference and mail, verify consent eligibility and storage policies, and complete store checks after approval. |

Use only synthetic families until all release gates are verified and invitations are authorized.
