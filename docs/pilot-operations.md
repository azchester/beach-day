# Pilot operations

Use the signed-form consent flow on the current pilot. Inference and mail run through authenticated loopback services. The web process is the public TLS entry point. Keep the model and mail listeners private and provision them independently of the web service.

## Synthetic rehearsal

Use a private directory and export the same tokens in the terminals running each component. These examples generate local tokens for an isolated rehearsal. Use a secret manager on the approved host.

```sh
umask 077
export SNAPDLY_RUN_DIR="$(mktemp -d)"
export SNAPDLY_SYNTHETIC=1
export SNAPDLY_INFERENCE_TOKEN="$(openssl rand -hex 32)"
export SNAPDLY_MAIL_TOKEN="$(openssl rand -hex 32)"
```

Start inference with the local synthetic renderer and constrained text selector.

```sh
SNAPDLY_INFERENCE_MODE=synthetic node services/inference.js
```

Start the relay in another terminal with the shared environment. Only addresses under a reserved `.test` domain are accepted in this mode.

```sh
SNAPDLY_RELAY_MODE=preview \
SNAPDLY_RELAY_DATABASE="$SNAPDLY_RUN_DIR/receipts.sqlite" \
MAIL_PREVIEW_DIR="$SNAPDLY_RUN_DIR/mail" node services/mail-relay.js
```

Start the normal app in another terminal with the same environment. Keep `MAIL_PREVIEW_DIR` unset for this process to route mail through the preview relay.

```sh
export SNAPDLY_PILOT=1
export BEACH_DAY_DB="$SNAPDLY_RUN_DIR/household.sqlite"
export SNAPDLY_INFERENCE_ORIGIN=http://127.0.0.1:8769
export SNAPDLY_MAIL_ORIGIN=http://127.0.0.1:8770
export SNAPDLY_SYNTHETIC_MAIL_RELAY=1
export BEACH_DAY_AVATARS=local
npm run pilot:migrate
npm start
```

Issue a local invitation with `npm run invite -- caregiver@example.test`. Redeem it at the printed address and use the verification link in the relay's preview directory. The automatic fixture command in the [build guide](pilot-build.md) expects the app's in-process inbox configuration by default. For automated relay tests, run `node --test test/pilot-operations.test.js`.

Approve core and optional photo consent separately using the operator CLI and synthetic forms. Use a rendered synthetic PNG as the photo. Confirm image availability, caregiver-only preview, approval, retry after generation failure, draft deletion, and default-character fallback. Measure and retain only synthetic timings, counts, pass/fail status, runtime version and hardware identification.

## Use local models on the approved inference host

Start Ollama on numeric loopback with cloud inference disabled. Install and review a local model tag before allowing inference traffic. Record its model digest, runtime version, available memory and license. Run with outbound network access denied once weights are present. [Ollama local settings](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) · [Generation API](https://docs.ollama.com/api/generate)

```sh
OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 ollama serve
```

The gateway accepts `SNAPDLY_OLLAMA_ORIGIN` and `SNAPDLY_OLLAMA_MODEL`. The origin defaults to `http://127.0.0.1:11434` and has to be numeric loopback. Use `SNAPDLY_IMAGE_COMMAND` to point at an approved worker as a JSON argument array. The executable must be an absolute path. The worker receives one normalized JPEG on binary stdin and emits one transparent PNG on stdout. The gateway uses an isolated process, bounds input and output, and kills the process on timeout or client cancellation. Keep the executable and model weights read-only to the service account and deny image workers network access.

An optional local worker uses a Stable Diffusion-compatible Diffusers image-to-image checkpoint and Torchvision DeepLabV3 person weights. Supply approved local safetensors weights and pin compatible `torch`, `torchvision`, `diffusers`, `transformers`, `accelerate`, `safetensors` and `Pillow` releases for the selected hardware. Test foreground isolation and illustration quality on synthetic photos first. [Diffusers image-to-image pipeline](https://huggingface.co/docs/diffusers/using-diffusers/img2img) · [Torchvision DeepLabV3 weights](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.segmentation.deeplabv3_resnet50.html)

```sh
export SNAPDLY_OLLAMA_MODEL=YOUR_APPROVED_LOCAL_MODEL_TAG
export SNAPDLY_IMAGE_COMMAND='["/opt/snapdly/model-env/bin/python","/opt/snapdly/beach-day/services/diffusers-avatar.py","--model","/opt/models/beach-illustrator","--person-weights","/opt/models/person-segmentation.pth","--device","cuda"]'
node services/inference.js
```

Omit either model setting to keep that capability unavailable. Text and image have separate admission limits, currently two text calls and one image call. The text model receives only whitelisted activity names, option strings and aggregate counts. The server converts accepted selections into factual copy and validates lesson options independently of the model. If a call times out, fails or returns an unsupported choice, factual reporting and standard lesson progression continue. Keep default avatars available through the same failure path.

Measure cold and warm performance on the intended host. Run several simultaneous caregiver reports and lesson recommendations during generation. Stop a render while a brief is being read. Check that the process exits, no image or payload is written to service logs or temporary storage, and canceled or removed profiles cannot receive a late result.

On the development Mac with an Apple M3 Pro, the loopback gateway ran Ollama 0.40.19 with cloud features disabled and Qwen2.5 0.5B, digest `a8b0c51577010a279d933d14c2a8ab4b268079d44c5c8830c0a93900f1827c67`. Five warm brief and readiness pairs completed while a synthetic image job held the image slot. The longest model call in that run took 225 ms. A separate simultaneous run used ONNX Runtime 1.32.0 and the small Mosaic-9 model to style the bundled fictional Beach Day avatar. The alpha PNG returned in 1.28 seconds, while the factual brief and readiness choice returned in 297 and 448 ms. [Qwen2.5 model card](https://ollama.com/library/qwen2.5:0.5b) · [Mosaic-9 model card and declared license](https://huggingface.co/onnxmodelzoo/mosaic-9)

The normal app process also completed the invited synthetic flow with both model processes and the preview relay behind the authenticated gateways. In that run the interpreted Paint brief became ready in 164 ms from upload acknowledgement. The synthetic avatar was ready for approval in 661 ms from submission. The relay captured one report email without a child name. These measurements establish the local integration with synthetic inputs. They are separate from sizing and testing the approved release host.

The Mosaic output shows stained-glass lines across the face and residual background around the subject. Use it only as a local transport and performance reference. Avatar release still requires an approved beach-style image-to-image checkpoint, a reliable foreground model, documented licenses and digests, and approved synthetic results for likeness, full-body framing, transparency, replacement and cancellation on the intended host. The optional Diffusers worker establishes the process contract. Its production model weights and illustration quality remain to be validated.

## Connect an approved mail provider

The app's delivery worker and the relay both retain the same UUID through a retry. Configure `SNAPDLY_MAIL_ORIGIN` and `SNAPDLY_MAIL_TOKEN` in the app. Configure the relay's `SNAPDLY_RELAY_UPSTREAM_ORIGIN` and `SNAPDLY_RELAY_UPSTREAM_TOKEN` for a Snapdly-controlled loopback provider adapter. The provider adapter has two requirements.

- `PUT /v1/mail/<uuid>` accepts the verified caregiver destination, subject and minimal message. Persist ledger acceptance before returning success. A repeated exact delivery ID must reuse its acceptance regardless of process restarts.
- `GET /v1/mail/<uuid>` returns success only for durable provider acceptance and 404 for a known unaccepted key. Use a retriable error when acceptance cannot be established. Preserve the actual upstream delivery ID, timestamp and bounce events in the provider adapter's restricted records.

Use the approved provider's persisted reconciliation contract when authoring that adapter. An SMTP `Message-ID` alone does not establish safe retry behavior. The Snapdly relay stores only the UUID, request digest and acceptance timestamp after validation. It keeps the message in memory while forwarding. Its ledger remains available across application backup restores so a recovered queued attempt can reconcile with previous acceptance. Restrict access, keep it outside app snapshots, and verify the host's storage and log policy.

In synthetic rehearsal, stop the sender after the preview provider accepts a message, restart the relay with the same receipt database, and confirm the message remains a single file. On the selected production provider, repeat with a reserved test recipient accepted by the provider, check its delivery evidence and verify bounce routing before enabling real pilot mail.

## Release data-flow review

| Surface | Intended data | Verify on the actual release |
| --- | --- | --- |
| iPad and Android app | Profile selector, approved avatar, child-scoped play queue, local Crayon images and session credentials | Inspect the signed package and installed network destinations. Verify backup exclusions and the secure local session and deletion flows. |
| Caregiver web and Snapdly server | Household contact, account and consent evidence, child profiles, play and reports, private photo drafts and approved avatars | Record TLS termination, storage volumes, operator access, retention jobs and encryption. Review whether hosting staff, observability agents or media proxies can receive child information. |
| Local inference | Normalized, consented photo or bounded activity counts with permitted choices | Verify approved model licenses, no network egress, no payload logging or training, cancellation and the absence of source images from backups. |
| Mail provider | Caregiver address, account notices and signed-in report links | Verify mail contents omit child labels and activity descriptions. Record subprocessors, logs, bounce events, retention, and durable delivery evidence. |
| App stores and support | Public app listings, synthetic review access, caregiver-initiated support requests | Inspect bundled SDKs, privacy labels, reviewer workflow, deletion page and store account ownership before submission. |

The repository inventory is a starting point. Signed forms remain the configured fallback until the release owner and privacy reviewer evaluate the deployed build and its processors. An approval must record the notice and authorized uses for each scope. Keep signed forms and case exports in private storage. [Parental consent regulation](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312/section-312.5) · [FTC COPPA guidance](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions)

Start the inventory with the Capacitor core/native bridge, the Android and iOS dependency locks, bundled web resources, local SQLite and Sharp, and the mail, model and backup declarations. The repository's Render blueprint covers the earlier beta web service. Verify the actual pilot host, TLS terminator, volume settings and independent removal ledger before using its configuration as release evidence. Retain the build identifier, bundle hashes, software inventory, synthetic traffic captures with credentials removed, approved processor list, retention settings and sign-off with the release. Test traffic during install, sign-in, report viewing, avatar upload, offline play, sync and deletion to catch destinations that a source-only review would miss.

If the actual production configuration qualifies for email-plus, record the approved follow-up delay, notice revision, scope and dispatch evidence before enabling it. Use an explicit pending state until acceptance. A failed send keeps that scope pending and reuses its delivery ID. Route a late bounce to the operator so they can restrict affected collection, verify the caregiver's address and confirm again or use the signed-form path. Run pending, failure, bounce and sibling-isolation cases with synthetic households before changing the consent method.

Use `server/operator.js consent-queue`, `export-form`, `approve`, `privacy-queue`, `export-data` and `fulfill` for the restricted consent and request workflows. Record verification, request scope, the receipt, the due date within the approved retention policy, resolution and caregiver confirmation. Assign named release, inference, mail and privacy owners before external rollout so every workflow has staffed coverage.
