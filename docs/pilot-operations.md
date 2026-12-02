# Pilot operations

Use the signed-form consent flow on the current pilot. Inference and mail run through authenticated loopback services. The TLS ingress is the public entry point. Keep the model and mail listeners private and provision them independently of the web service.

## Synthetic rehearsal

Use a private directory and export the same tokens in the terminals running each component. These examples generate local tokens for an isolated rehearsal. Use a secret manager on the approved host.

```sh
umask 077
export SNAPDLY_RUN_DIR="$(mktemp -d)"
export SNAPDLY_SYNTHETIC=1
export SNAPDLY_INFERENCE_TOKEN="$(openssl rand -hex 32)"
export SNAPDLY_MAIL_TOKEN="$(openssl rand -hex 32)"
export SNAPDLY_ACCOUNT_MAIL_KEY="$(openssl rand -hex 32)"
```

Start inference with the local synthetic renderer and constrained text selector.

```sh
SNAPDLY_INFERENCE_MODE=synthetic node services/inference.js
```

Use the [Ergo rehearsal](../infra/aws/bedrock/README.md#rehearse-progress-and-adaptive-play-with-ergo) to run the same caregiver brief and adaptive progression workflows against the zero-retention Bedrock project with synthetic gameplay.

Start the relay in another terminal with the shared environment. Only addresses under a reserved `.test` domain are accepted in this mode.

```sh
SNAPDLY_RELAY_MODE=preview \
SNAPDLY_RELAY_DATABASE="$SNAPDLY_RUN_DIR/receipts.sqlite" \
MAIL_PREVIEW_DIR="$SNAPDLY_RUN_DIR/mail" node services/mail-relay.js
```

Start the normal app in another terminal with the same environment. Keep `MAIL_PREVIEW_DIR` unset for this process to route mail through the preview relay.

```sh
export SNAPDLY_PILOT=1
export SNAPDLY_DB="$SNAPDLY_RUN_DIR/household.sqlite"
export SNAPDLY_INFERENCE_ORIGIN=http://127.0.0.1:8769
export SNAPDLY_MAIL_ORIGIN=http://127.0.0.1:8770
export SNAPDLY_SYNTHETIC_MAIL_RELAY=1
export SNAPDLY_AVATARS=local
npm run pilot:migrate
npm start
```

Issue a local invitation with `npm run invite -- caregiver@example.test`. Redeem it at the printed address and use the verification link in the relay's preview directory. The automatic fixture command in the [build guide](pilot-build.md) expects the app's in-process inbox configuration by default. For automated relay tests, run `node --test test/pilot-operations.test.js`.

Approve core and optional photo consent separately using the operator CLI and synthetic forms. Use a rendered synthetic PNG as the photo. Confirm image availability, caregiver-only preview, approval, retry after generation failure, draft deletion, and default-character fallback. Measure and retain only synthetic timings, counts, pass/fail status, runtime version and hardware identification.

## Use local models on the approved inference host

The [AWS deployment guide](../infra/aws/README.md) includes a private model host, image preparation and synthetic retention checks, plus off-host storage for the existing encrypted backup worker.

Start Ollama on numeric loopback with cloud inference disabled. Install and review a local model tag before allowing inference traffic. Record its model digest, runtime version, available memory and license. Run with outbound network access denied once weights are present. [Ollama local settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) · [Generation API](https://docs.ollama.com/api/generate)

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve
```

The gateway accepts `SNAPDLY_OLLAMA_ORIGIN` and `SNAPDLY_OLLAMA_MODEL`. The origin defaults to `http://127.0.0.1:11434` and has to be numeric loopback. Use `SNAPDLY_IMAGE_COMMAND` to point at an approved worker as a JSON argument array. The executable must be an absolute path. The worker receives one normalized JPEG on binary stdin and emits one transparent PNG on stdout. The gateway uses an isolated process, bounds input and output, and kills the process on timeout or client cancellation. Keep the executable and model weights read-only to the service account and deny image workers network access.

An optional local worker uses a Stable Diffusion-compatible Diffusers image-to-image checkpoint and Torchvision DeepLabV3 person weights. Supply approved local safetensors weights and pin compatible `torch`, `torchvision`, `diffusers`, `transformers`, `accelerate`, `safetensors` and `Pillow` releases for the selected hardware. Test foreground isolation and illustration quality on synthetic photos first. [Diffusers image-to-image pipeline](https://huggingface.co/docs/diffusers/using-diffusers/img2img) · [Torchvision DeepLabV3 weights](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.segmentation.deeplabv3_resnet50.html)

On the Snapdly x86-64 Linux host that runs the inference gateway, build and install the offline image worker launcher. It applies an unprivileged seccomp filter before starting Python. The filter blocks new network sockets for the worker and its children. The gateway can still reach its local text model. Run the verification command as the gateway's service user. [Launcher source](../infra/aws/inference/offline-image-worker.c)

```sh
build_dir=$(mktemp -d)
cc -std=c11 -O2 -Wall -Wextra -Werror infra/aws/inference/offline-image-worker.c -o "$build_dir/offline-image-worker"
sudo install -D -o root -g root -m 0755 "$build_dir/offline-image-worker" /opt/snapdly/bin/offline-image-worker
infra/aws/inference/verify-runtime.sh image-worker
```

Start the gateway from the repository root with the shared `SNAPDLY_INFERENCE_TOKEN` in its environment. This example selects CPU; select `cuda` on a provisioned host with a compatible GPU. Configure the app with `SNAPDLY_AVATARS=local`, `SNAPDLY_INFERENCE_ORIGIN=http://127.0.0.1:8769` and the same token.

```sh
export SNAPDLY_OLLAMA_MODEL=YOUR_APPROVED_LOCAL_MODEL_TAG
export SNAPDLY_IMAGE_COMMAND='["/opt/snapdly/bin/offline-image-worker","/opt/snapdly/model-env/bin/python","services/diffusers-avatar.py","--model","/opt/models/beach-illustrator","--person-weights","/opt/models/person-segmentation.pth","--device","cpu"]'
node services/inference.js
```

Omit either model setting to keep that capability unavailable. Text and image have separate admission limits, currently two text calls and one image call. The text model receives only whitelisted activity names, option strings and aggregate counts. The server converts accepted selections into factual copy and validates lesson options independently of the model. If a call times out, fails or returns an unsupported choice, factual reporting and standard lesson progression continue. Keep default avatars available through the same failure path.

Measure cold and warm performance on the intended host. Run several simultaneous caregiver reports and lesson recommendations during generation. Stop a render while a brief is being read. Check that the process exits, no image or payload is written to service logs or temporary storage, and canceled or removed profiles cannot receive a late result.

On the development Mac with an Apple M3 Pro, the loopback gateway ran Ollama 0.40.19 with cloud features disabled and Qwen2.5 0.5B, digest `a8b0c51577010a279d933d14c2a8ab4b268079d44c5c8830c0a93900f1827c67`. Five warm brief and readiness pairs completed while a synthetic image job held the image slot. The longest model call in that run took 225 ms. A separate simultaneous run used ONNX Runtime 1.32.0 and the small Mosaic-9 model to style the bundled fictional snapdly avatar. The alpha PNG returned in 1.28 seconds, while the factual brief and readiness choice returned in 297 and 448 ms. [Qwen2.5 model card](https://ollama.com/library/qwen2.5:0.5b) · [Mosaic-9 model card and declared license](https://huggingface.co/onnxmodelzoo/mosaic-9)

The normal app process also completed the invited synthetic flow with both model processes and the preview relay behind the authenticated gateways. In that run the interpreted Paint brief became ready in 164 ms from upload acknowledgement. The synthetic avatar was ready for approval in 661 ms from submission. The relay captured one report email without a child name. These measurements establish the local integration with synthetic inputs. They are separate from sizing and testing the approved release host.

The Mosaic output shows stained-glass lines across the face and residual background around the subject. Use it only as a local transport and performance reference. Avatar release still requires an approved beach-style image-to-image checkpoint, a reliable foreground model, documented licenses and digests, and approved synthetic results for likeness, full-body framing, transparency, replacement and cancellation on the intended host. The optional Diffusers worker establishes the process contract. Its production model weights and illustration quality remain to be validated.

## Connect an approved mail provider

The app's delivery worker and the relay both retain the same UUID through a retry. Configure `SNAPDLY_MAIL_ORIGIN` and `SNAPDLY_MAIL_TOKEN` in the app. Configure the relay's `SNAPDLY_RELAY_UPSTREAM_ORIGIN` and `SNAPDLY_RELAY_UPSTREAM_TOKEN` for a snapdly-controlled loopback provider adapter. The provider adapter has two requirements.

- `PUT /v1/mail/<uuid>` accepts the verified caregiver destination, subject and minimal message. Persist ledger acceptance before returning success. A repeated exact delivery ID must reuse its acceptance regardless of process restarts.
- `GET /v1/mail/<uuid>` returns success only for durable provider acceptance and 404 for a known unaccepted key. Use a retriable error when acceptance cannot be established. Preserve the actual upstream delivery ID, timestamp and bounce events in the provider adapter's restricted records.

Use the approved provider's persisted reconciliation contract when authoring that adapter. An SMTP `Message-ID` alone does not establish safe retry behavior. The snapdly relay stores only the UUID, request digest and acceptance timestamp after validation. It keeps the message in memory while forwarding. Its ledger remains available across application backup restores so a recovered queued attempt can reconcile with previous acceptance. Restrict access, keep it outside app snapshots, and verify the host's storage and log policy.

In synthetic rehearsal, stop the sender after the preview provider accepts a message, restart the relay with the same receipt database, and confirm the message remains a single file. On the selected production provider, repeat with a reserved test recipient accepted by the provider, check its delivery evidence and verify bounce routing before enabling real pilot mail.

## Release data-flow review

| Surface | Intended data | Verify on the actual release |
| --- | --- | --- |
| iPad and Android app | Profile selector, approved avatar, child-scoped play queue, local Crayon images and session credentials | Inspect the signed package and installed network destinations. Verify backup exclusions and the secure local session and deletion flows. |
| Caregiver web and snapdly server | Household contact, account and consent evidence, child profiles, play and reports, private photo drafts and approved avatars | Record TLS termination, storage volumes, operator access, retention jobs and encryption. Review whether hosting staff, observability agents or media proxies can receive child information. |
| Local inference | Normalized, consented photo or bounded activity counts with permitted choices | Verify approved model licenses, no network egress, no payload logging or training, cancellation and the absence of source images from backups. |
| Mail provider | Caregiver address, account notices and signed-in report links | Verify mail contents omit child labels and activity descriptions. Record subprocessors, logs, bounce events, retention, and durable delivery evidence. |
| App stores and support | Public app listings, synthetic review access, caregiver-initiated support requests | Inspect bundled SDKs, privacy labels, reviewer workflow, deletion page and store account ownership before submission. |

The repository inventory is a starting point. Signed forms remain the configured fallback until the release owner and privacy reviewer evaluate the deployed build and its processors. An approval must record the notice and authorized uses for each scope. Keep signed forms and case exports in private storage. [Parental consent regulation](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5) · [FTC COPPA guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)

Start the inventory with the Capacitor core/native bridge, the Android and iOS dependency locks, bundled web resources, local SQLite and Sharp, and the mail, model and backup declarations. The repository's Render blueprint covers the earlier beta web service. Verify the actual pilot host, TLS terminator, volume settings and independent removal ledger before using its configuration as release evidence. Retain the build identifier, bundle hashes, software inventory, synthetic traffic captures with credentials removed, approved processor list, retention settings and sign-off with the release. Test traffic during install, sign-in, report viewing, avatar upload, offline play, sync and deletion to catch destinations that a source-only review would miss.

The default consent method is signed-form review. After the deployed data flows qualify for email-plus, set `SNAPDLY_CONSENT_METHOD=email-plus` and `SNAPDLY_EMAIL_PLUS_DELAY_HOURS` to the approved delay in hours. Consent stays pending until the mail provider accepts its delayed follow-up. Retries reuse the same delivery UUID. The consent record retains the authorized use, notice version, submission time, delivery UUID and confirmation time. Returning to signed-form mode holds pending email confirmations and lets the caregiver submit a signed form instead.

Route provider bounces with their delivery UUID to the consent operator. After verifying the bounce, run `consent-bounce DELIVERY_UUID CASE_UUID` through the staff wrapper. The removal authority persists the restriction across restores. The portal marks only the affected permission as needing correction and accepts a new signed form. Verify the caregiver’s contact address and review the replacement form before restoring access.

### Open the staff dashboard

The dashboard supports exact household lookup and device sign-out (`support`), caregiver invitations (`invites`), signed-form review (`consent`) and privacy requests (`privacy`). Grant each named operator only their assigned roles in the existing root-owned operator policy. The staff process uses the same audited commands as the CLI. The family web server and tablet bundle do not publish dashboard assets.

For a local synthetic household, use the same pilot configuration as the running app and start a private staff terminal:

```sh
node --env-file-if-exists=.env server/operator.js dashboard
```

For a configured pilot host, launch the restricted sudo wrapper below with the fixed `dashboard` subcommand from a named staff SSH terminal. Forward local port 8773 to the same loopback port on the host (for example `ssh -L 8773:127.0.0.1:8773 STAFF@HOST`). Open `http://127.0.0.1:8773/` and paste the one-time code printed to that terminal. Set `SNAPDLY_STAFF_PORT` in the service configuration for a concurrent operator, using the same local and remote forwarding port. The code expires in five minutes. The browser session ends on sign-out, after 15 minutes idle, after one hour, or when the staff process exits. Restart the process for a new code. Keep codes and downloaded case files out of logs and tickets.

Use the opaque case UUID from the support system for an invitation, device action or consent decision. Look up the exact caregiver email to view verification, time zone and active devices. To sign out a lost tablet, verify the caregiver and select the matching device. For consent, download the specific pending form, review it and record the decision for that child and scope. For privacy requests, verify the requester and scope before exporting or fulfilling. Use the existing private delivery and case-confirmation process for the downloaded files.

Use `server/operator.js consent-queue`, `export-form`, `approve`, `privacy-queue`, `export-data` and `fulfill` for the restricted consent and request workflows. Record verification, request scope, the receipt, the due date within the approved retention policy, resolution and caregiver confirmation. Assign named release, inference, mail and privacy owners before external rollout so every workflow has staffed coverage.

## Prepare the single-host pilot

Install and rehearse the [pilot host services](../infra/pilot-host/README.md) for supervised app, relay, off-host removal authority and TLS ingress.

```text
Caregiver browser and tablet → public TLS ingress → app on 127.0.0.1:8766
                                                    ├── private app SQLite and WAL
                                                    ├── inference on 127.0.0.1:8769 → local models
                                                    ├── mail relay on 127.0.0.1:8770 → provider adapter
                                                    │   └── separate mail receipt SQLite
                                                    └── authenticated SSH tunnel → off-host removal authority
Named staff → named SSH login → restricted sudo wrapper → operator CLI and audit SQLite
App SQLite → encrypted snapshot process → off-host backup storage
Off-host removal authority → removal SQLite + independent checkpoint witness
```

Run TLS ingress, the app, inference, and mail relay as supervised services on the Snapdly-controlled host. Bind every backend to numeric loopback. Expose TLS ingress publicly and restrict SSH to authorized named accounts. Configure the site origin as HTTPS and suppress request query strings, POST bodies, cookies, authorization headers, and account link details in access logs. Review forwarded client address handling and configure rate limits for account endpoints at ingress. Use an encrypted app volume, private directories, a dedicated app service account without interactive login, and least-privilege access for inference and mail. Treat the earlier beta Render blueprint as historical.

Use a separately managed 32-byte `SNAPDLY_ACCOUNT_MAIL_KEY` for account mail. Keep it separate from the backup key and restrict access to app and authorized recovery processes. Verification mail expires after 24 hours and reset mail after 30 minutes. A worker checks durable acceptance before using the encrypted body and clears ciphertext on acceptance. Drain or retire outstanding account jobs before rotating the key. Preview delivery intentionally writes readable mail and is limited to synthetic rehearsal.

Keep `SNAPDLY_RELAY_DATABASE` on a restricted durable volume excluded from app snapshots and preserve the provider's authoritative, UUID-keyed acceptance history independently of the app host. Keep accepted evidence through the entire backup and possible retry window, including queued rows older than a snapshot. A valid 404 means the provider can establish that it did not accept that ID. An unavailable or incomplete acceptance history must result in a retriable error. Keep an accepted synthetic canary delivery UUID in the release record and test lookup across relay replacement. Provider acceptance, bounce handling, retention, and the canary are release gates.

### Establish the removal authority

On an independent Snapdly-controlled storage host, give the removal process exclusive write access to its SQLite database and its witness on a separate durable volume. Keep their recovery lifecycles independent. The authority commits a minimal removal record and its rolling checkpoint in a single SQLite rollback-journal transaction with synchronous writes. Verify the two volumes and filesystem support SQLite locking and crash-safe cross-database commits. Configure encrypted storage, monitoring of both volumes, and tested durable recovery. Preserve the live witness through any ledger recovery. Keep both files outside app snapshots.

Set `SNAPDLY_REMOVAL_LEDGER` and `SNAPDLY_REMOVAL_WITNESS` on the authority. While the app and operators are paused, run `node services/removal-ledger.js initialize [OLD_LEDGER_COPY]` once as the authority service account. Supply a consistent existing ledger copy for pilot migration and capture its row count in the release record. Import preserves replay order and drops legacy free-text references. Provision numeric loopback and separate `SNAPDLY_REMOVAL_READ_TOKEN` and `SNAPDLY_REMOVAL_WRITE_TOKEN` credentials. Record the returned `ID:SEQUENCE:HEAD`. Start `node services/removal-ledger.js` under its supervisor. Missing files, accidental truncation and rollout of a stale ledger fail the witness check.

Forward the authority's loopback service over a supervised SSH tunnel pinned to the authority's host key. Restrict the tunnel credential to local forwarding to the authority port. Set the app's `SNAPDLY_REMOVAL_ORIGIN` to the tunnel's numeric loopback origin and `SNAPDLY_REMOVAL_ID` to the recorded ID. Supply the read token to the app and both tokens to the restricted operator wrapper. The app checks live authority identity and history at startup and checks again before accessing family data. Verified removal returns success after independent durable append and app replay. A ledger outage stops household API access and mail workers until verification succeeds. Monitor this independently of the public TLS endpoint.

The authority retains a request UUID, household UUID, optional child UUID, action and verified timestamp. The witness retains a ledger ID, sequence and digest. Preserve all removal records for the 30-day snapshot window plus a one-day margin. After confirming every affected app backup and legacy copy is gone and current snapshots have replayed the ledger, run `node services/removal-ledger.js prune --backups-expired` on the authority. The command drops the expired prefix and keeps its non-identifying sequence and digest so a database older than retained history fails closed. Give the privacy and release owners joint responsibility for verifying storage lifecycle and prune eligibility.

### Migrate and roll back

1. Pause public traffic, workers and staff changes. Record the installed revision and preserve a consistent encrypted snapshot. For a database that already has a verified ledger checkpoint, use the hardened backup command. For a pre-checkpoint database, use private application-volume snapshot encryption and retain the snapshot for offline assessment. Preserve the independent mail receipts and legacy removal state. Set the account-mail key and connect the initialized authority.
2. Run `npm run pilot:migrate` on the candidate database. SQLite validates existing session and device household associations and rolls back the migration on a mismatch. Keep traffic paused and review mismatching rows under restricted access. For a confirmed invalid session or association, revoke it and re-run validation. Keep immutable household ownership and the four-column saved-report uniqueness rule. Child deletion clears the session selection and device mappings. Routine inactivity expiry preserves archived reports. A profile can expire after 12 months of inactivity and at least 30 days after the mail provider accepts its notice. A caregiver view of a live or saved report renews an active profile. Migration restarts the notice period for older notices whose dispatch cannot be tied to a profile.
3. The migration keeps a single delivery per report. An already-sent row wins. Otherwise, the kept row carries the other UUIDs for lookup before its original message can be sent. Account and privacy notices continue to use null report IDs. Legacy verification and reset jobs lose their plaintext bodies and become lookup-only for up to 24 hours. A positive receipt marks them accepted. An unaccepted job is retired. The upgrade expires outstanding reset and verification tokens, including those already delivered. Caregivers can request a fresh link. Checkpoint the WAL during the migration and let encrypted pre-migration backups age out under restricted access.
4. Verify on synthetic data with the authority, relay and app using separate service credentials. Exercise both consent scopes, report links, receipt reconciliation, tablet revocation, and recovery. Reopen TLS ingress only after the release owner signs off on the gates below.
5. For rollback, stop ingress and senders again. Keep the authority, witness, provider receipts and audit trail current. The predecessor binary expects the earlier outbox shape. Prefer a forward fix on the hardened database. Use the hardened restore workflow with a ledger-bound backup before reopening service. An unbound pre-migration snapshot requires offline assessment. Select the binary with the release and privacy owners after verifying the resulting deployment still enforces removal and outbox guarantees.

### Schedule backups and restore

Set `SNAPDLY_BACKUP_DIR` to restricted off-host storage that supports atomic hard links and the approved 30-day lifecycle. Supply the distinct `SNAPDLY_BACKUP_KEY` through the backup service and recovery role. A configurable timer should run the following commands with the pilot environment. Start the rehearsal at a proposed **one-hour snapshot interval**. Apply the same 30-day limit to replicas and staged copies and monitor snapshot age, off-host readability, independent credentials and expiration. Only sealed data is copied off the app volume. Use a separate maintenance schedule to verify the off-host lifecycle.

Keep the live and restored SQLite files in a private application directory outside the backup destination. The backup process stages a temporary SQLite copy beside the live database. After stopping backup jobs for an upgrade, inspect private `.snapdly-*` staging directories for interrupted jobs, including copies left at older backup destinations. Remove abandoned plaintext snapshots and account for their storage replicas under the retention policy.

After upgrading a pilot that predates ledger checkpoints, reconcile the original live database with its verified removal authority using `npm run pilot:migrate`, then create a fresh encrypted backup. Automated restore requires a checkpoint inside the snapshot and an independently current checkpoint at recovery time. Preserve older unbound backups under restricted access for offline investigation until their scheduled expiry. Application startup requires pilot mode when opening an existing pilot database.

```sh
node --env-file-if-exists=.env server/pilot-backup.js create
node --env-file-if-exists=.env server/pilot-backup.js prune
```

1. Close ingress and stop app writers and senders. Freeze staff removal and consent operations for the cutover. Verify the current signed-off authority, witness and provider at their independently managed locations. Capture `node services/removal-ledger.js checkpoint` from the authority and reconcile it against the independent release record. Export it as `SNAPDLY_RESTORE_CHECKPOINT` and supply `SNAPDLY_MAIL_RECEIPT_CANARY` as a known accepted UUID.
2. Run `node --env-file-if-exists=.env server/pilot-backup.js restore ENCRYPTED_BACKUP NEW_DATABASE`. Use a new path. The command authenticates the backup, checks that the authority exactly matches the independent checkpoint, replays removals, clears sessions, devices, invites, outstanding account tokens and queued account mail, verifies current provider lookup, and reconciles all pending deliveries including aliases. It verifies the removal checkpoint again before publishing the restored database. If the authority advances, refresh the release record and repeat the restore. Any missing or unverified state blocks publishing the candidate.
3. Set `SNAPDLY_DB` to the restored path and start the app with ingress still closed. Check the verification trail, mail receipts and sibling isolation. Caregivers with verified email must request a fresh reset before signing in. They must resubmit pending signed forms and email-plus requests after recovering access. Establish an approved operator-assisted recovery path for accounts whose email was unverified in the snapshot. Re-enroll tablets and verify old cookies and links fail as expected.
4. Record the recovery point, impacted scope, provider evidence and approval before reopening. A snapshot can lose play already acknowledged after its capture. The tablet removes acknowledged attempts from its local queue and discards old-device queued data on reenrollment, so lost progress can require replay. A report present in the snapshot keeps its ID and saved content unless removal revokes it. An already-emailed link to a report created after the snapshot can return 404. A recovered database still publishes reports in the portal and suppresses new automatic report notices while staff choose a publication recovery policy. Existing queued report deliveries are reconciled with the original UUIDs.

Before launch, approve the recovery point objective and alert thresholds. An hourly timer bounds expected snapshot loss only while successful captures are current. Decide how published report IDs and immutable contents survive intermediate snapshot loss, including the fate of links already delivered and when automatic report notifications resume on a recovered database. Repeat the restore drill on the selected storage and mail adapter using fixtures with an accepted delivery, a pending removal, a removed child and an unaffected sibling.

### Authenticate and audit staff operations

Give each operator a named SSH identity with individual keys and role membership. Use a root-owned fixed-path sudo wrapper that changes to the deployed app directory, loads a root-controlled environment and executes the fixed Node binary and `server/operator.js`. Limit the wrapper to `dashboard`, `invite`, `entitlement`, `tutor-health`, `consent-queue`, `consent-bounce`, `export-form`, `approve`, `needs-correction`, `privacy-queue`, `export-data` and `fulfill`. Run it as the dedicated app service UID so SQLite and WAL ownership stay consistent. In sudoers use environment reset and disallow arbitrary environment changes, shells, alternate binaries, and unrelated commands for that identity. Keep sudo operator metadata logging. Exclude command input and output from session recording for this wrapper because they can contain invitation links and case exports.

For example, install this wrapper as a root-owned executable with root-owned parent directories. Store the named operator environment separately from the app environment so it can include the removal write credential. Use restrictive file permissions and a sudoers entry that lets the named staff group run only this wrapper as `snapdly`.

```sh
#!/bin/sh
set -eu
case "${1:-}" in
  dashboard) [ "$#" -eq 1 ] || exit 64 ;;
  invite|entitlement|tutor-health|consent-queue|consent-bounce|export-form|approve|needs-correction|privacy-queue|export-data|fulfill) ;;
  *) exit 64 ;;
esac
cd /opt/snapdly/current
exec /usr/bin/node --env-file=/etc/snapdly/operator.env /opt/snapdly/current/server/operator.js "$@"
```

Point `SNAPDLY_OPERATOR_POLICY` to a root-owned policy file. Its `serviceUser` is the app service login and each `staff` key is a named OS user with their numeric `uid` and assigned `roles` array. Roles are `support`, `invites`, `consent` and `privacy`. The adapter matches both sudo-supplied identity fields against this policy. Run maintenance and backups under separate supervised commands. Verify real UID and role enforcement on the selected host with staff accounts representing each role.

The following examples assume the wrapper is installed as `/usr/local/sbin/snapdly-operator`. Keep the invitation destination and URL in approved private channels and use a random case UUID for each decision. Use shell redirection as the named operator to put exports in an approved private location.

```sh
umask 077
sudo -u snapdly /usr/local/sbin/snapdly-operator invite CASE_UUID < private-address.txt
sudo -u snapdly /usr/local/sbin/snapdly-operator export-form CHILD_UUID core CASE_UUID > private-form.pdf
sudo -u snapdly /usr/local/sbin/snapdly-operator approve CHILD_UUID core CASE_UUID REVIEWED_SUBMISSION_UUID
sudo -u snapdly /usr/local/sbin/snapdly-operator export-data REQUEST_UUID > private-export.json
sudo -u snapdly /usr/local/sbin/snapdly-operator fulfill REQUEST_UUID
sudo -u snapdly /usr/local/sbin/snapdly-operator entitlement HOUSEHOLD_UUID CHILD_UUID pilot on CASE_UUID
sudo -u snapdly /usr/local/sbin/snapdly-operator tutor-health START_ISO END_ISO CASE_UUID
```

Form export writes the PDF to standard output and its submission UUID to standard error. Review that copy and use its UUID for approval or correction. If the caregiver replaces the form, export and review the replacement. Apply the same process separately for photo consent.

The support role can set a confirmed child's activity access to `pilot`, `all-access` or `free`. The final switch enables adaptive tutoring on an eligible paid or pilot profile. Use `free off` for the fixed sample. The tutor health command accepts an inclusive time interval and returns aggregate decisions, offers, deliveries, fallback reasons, latency and subsequent checks by activity and version. Detailed operational decisions are retained for 90 days. [Tutoring configuration and recovery](activity-tutor-verification.md)

New verification and password reset emails carry the secret in the URL fragment.

Each household can have eight unfinished child setups and 20 MiB of pending forms. Each PDF can be up to 5 MiB. Enrollment stores a neutral profile label until core consent is confirmed. An upgrade clears nicknames from unconfirmed profiles and gives those setups a fresh 30-day window. An open privacy request preserves the affected profile for review.

At a reverse proxy, configure `SNAPDLY_TRUSTED_PROXY_IPS` with the literal IP addresses of the ingress hops you control. Each trusted hop must append the actual peer to `X-Forwarded-For` or replace incoming untrusted values. Snapdly walks the chain from the trusted socket inward. Without a trusted client address it uses independent account limits and bounded password work, so a shared proxy connection cannot lock out unrelated households. Configure network-wide abuse controls at the ingress.

Keep `SNAPDLY_OPERATOR_AUDIT` in a separate restricted SQLite database outside app snapshots. Ship or replicate it to approved restricted storage according to the release owner's audit durability plan. The audit records actor, timestamp, action, scope, opaque case or request reference and outcome. For a signed-form decision it also stores the notice revision. An interrupted operation can leave a started row. Review those rows against the live authority and app state before reporting the result to a caregiver.

Current consent state governs use of each scope independently. Pending forms are held for review and expire after 30 days. Approval or correction clears the form from current storage. Photo withdrawal clears consent and avatar artifacts while preserving play and reports. Verified core withdrawal and child removal delete that child's live data, saved reports and queued report mail. Account deletion removes the entire household. Generic mail already handed off to the provider can arrive after removal. Its former report link loses access when replay applies. Delete transient case exports after fulfillment under the approved process. Older encrypted backups containing evidence expire under the backup lifecycle. Choose a retention period for the minimal audit decision evidence, case linkage and any legally required evidence before the pilot reopens. Existing pre-migration consent approvals have legacy notice and decision timing, with staff attribution unavailable.

### Household identity and future access changes

1. Introduce user identities with their own IDs, verified contact and credentials. Backfill one identity per existing caregiver and retain an internal mapping to perform an idempotent backfill and verify counts.
2. Add household memberships with a unique user and household pair. Map the existing caregiver to the initial household owner. Migrate session identity in stages and verify each household read still requires an active membership. Design removal and ownership transfer before enabling additional caregivers.
3. Model staff identities and staff role grants separately from household memberships. Carry the authenticated staff identity into audit records and require explicit scoped authorization for exports, approvals and fulfillment. Reconcile staff roles and service identities during rollout.
4. Model household entitlements as a separate association with capability, status and effective dates. Seed current eligible pilot households with pilot access. Change entitlement evaluation independently of identity and consent. Review authorization and data migrations before exposing additional caregivers or paid entitlements.
