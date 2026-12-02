# Installed tablet verification

## Physical iPad Paint by Number

**Passed on December 2, 2026.** On an iPad mini (6th generation) running iPadOS 27.2.1, the tester tapped **Show me** and confirmed that **Match the mark** opened on the Sun board. Xcode installed the development-signed App scheme, version 1.0 (1), from commit `d51a892`.

The app bundled the private HTTPS origin for an isolated synthetic backend with its own SQLite database and file-only preview mail. The player API confirmed `tutor=true` and `remoteTeaching=true` for Sunny under the current `snapdly-pilot-2` core consent. Before installation, a separate synthetic household received a model decision from the same backend using the curriculum role and `us.amazon.ergo-1.0` in `us-east-1`. [Bedrock configuration and CloudShell rehearsal](activity-tutor-verification.md#live-teaching-rehearsal-and-operational-controls)

On each fresh Sun board, the tester selected pot **2**, tapped two different untouched regions marked **5**, then tapped **Show a match** and left the board still. Both requests were eligible for `match-mark` and `compare-marks`.

| iPad attempt | Decision source | Strategy | Reason | Server latency | On the iPad |
| --- | --- | --- | --- | ---: | --- |
| First Sun board | `unavailable` | `continue` | `ordinary_practice` | 1,954 ms | The request timed out. Play continued without an offer. |
| Fresh Sun board | `model` | `match-mark` | `repeated_error` | 1,645 ms | **Show me** opened **Match the mark**. |

The app recorded the second offer as `offered`, `accepted` and `delivered`. After **Keep playing**, the tester selected pot **5** and filled a third untouched **5**. The saved board recorded a correct first response on that region with no cue.

## Simulator and emulator verification

On December 2, 2026, the activity and tutor build based on `bf67308` ran on the Android 17 Pixel Tablet emulator and the iPad Pro 11-inch (M5) iPadOS 27.2 simulator. The apps used separate invited synthetic households with approved core consent, default avatars, a loopback HTTPS backend, temporary SQLite storage and file-only mail. Xcode 27.2 built the iPad app. The Android debug build used API 37 and a test-only CA.

| Flow | Observed result |
| --- | --- |
| Installed Android Paint | A finger tapped a wrong mark, corrected it and used a region hint with the reverse mapping removed. Finishing all 20 regions, stopping the process and reconnecting produced one dated caregiver report. |
| Android teaching boundary | Two errors on distinct regions showing the same mark caused a decision request. With remote decisions disabled, the server returned ordinary play. The child then filled a fresh uncued region and finished offline. The report counted the mistakes, corrections and hints. |
| Installed iPad Paint | WebKit Inspector dispatched game UI events. The local HTTPS proxy was suspended while the child corrected a mismatch, saw the region hint and finished the Sun picture. There were zero reports before reconnection. The app was terminated and relaunched. The separate caregiver session received one saved report and one sent preview delivery. A further sync preserved the archived report. |
| Bundled Sound Hunt media | The Android app played a letter cue with its backend connection removed. |
| Installed Android Sand Letters | Simulated finger input traced capital L on the writing surface. The bundled worker recognized it and the pending journal held one independent trace while the HTTPS proxy was suspended. The backend accepted the trace after reconnection. |
| Installed iPad Sand Letters | The app opened the capital-L writing board. With the HTTPS proxy suspended, its bundled worker returned a high-confidence match for a synthetic L. |
| Free profiles | On Android the fixed L sample advanced from tracing to copying. The iPad opened the fixed trace. Both apps kept the letter picker unavailable and showed zero active or pending gameplay records for the free profile. SQLite contained zero accepted attempts, skill facts and tutor decisions for each free sibling. |
| Active entitlement downgrade | An entitled Android profile was changed to free in the disposable test database. Refreshing the installed app cleared the active lesson state and opened the fixed L sample. The accepted attempt, skill fact and decision counts stayed at their previous totals. |
| Selection timing on the Android emulator | Selecting among all 26 capitals took 0.10 ms at p95 for 1,000 measured draws after 100 warm-up draws, using the offline trace projection. The plan's performance gate requires the oldest supported physical tablet. |

The Android APK that passed the optional fallback and offline/restart harness had SHA-256 `56bef83e14d858eedc0511f9e6fbcd45f0dd57c659e436d5ed16925b05c15c92`. The subsequent Android entitlement refresh ran with APK `a996be956e79f5230ea90d562b73eaf842ae356e4b11d530fd723fca49330d9b`. On the iPad, the offline Sand check also passed after splitting the authored letter content from the worker-loaded scorer. The installed content hash was `22a49bdebd56a923fa251207e31ec5453137b8651f9ea7be54dfca503f568d0f` and the scorer hash was `4094e2ce4a74c7c8a7c856e0ff7bfc42c176b7c572d1527b7372df2930468938`.

The reproducible Android harness is `test/android-paint.cjs`. Follow the installed-app setup in `docs/pilot-build.md` with a fresh synthetic household and set `SNAPDLY_TEST_LESSON=fallback` for the disabled-inference boundary. The optional `live` mode requires a configured, verified Bedrock project. It checks the model-sourced response, accepts a returned instructional strategy, and exercises a fresh uncued region. The approved model may choose ordinary play. The harness writes a short decision summary and screenshots alongside the device evidence.

The Paint, Sound and Sand results above establish installed simulator and emulator behavior for the exercised scenarios. Representative child handwriting, stylus behavior on physical hardware, device latency and public distribution require separate evidence.

### Final debug builds

After the consent, free-play and cache changes, Gradle and Xcode rebuilt the apps and both installed on the dedicated tablets. All 508 generated web assets matched byte for byte inside the APK and the iPad app. The final emulator APK had SHA-256 `37ed3c2adfcea18df57b61ccc20aa193458ab619874423c98006a57b9b566004`. The shared web manifest had SHA-256 `1563c8bd18bfa25988de6bac08b196ca3427482a1c547049be7449c7b109dff0`, calculated from sorted relative paths, a zero byte and each file's binary SHA-256 digest.

Both installed apps connected to a restarted local backend with separate, newly approved v2 synthetic households. Each paid profile received `tutor: true` and `remoteTeaching: true`. Each free sibling received both flags as false, played the three-piece Tidy board with the difficulty control hidden and opened the fixed Sand trace. Both free profiles kept the local journal closed. Their database counts for attempts, skill facts and teaching decisions stayed at zero. The final build used the disabled inference configuration.

## Rebuilding for a device

Run `npm run tablet:sync` after editing the web assets. The bundler copies the authored files to `mobile/www` and Capacitor copies them into the Android and iOS projects. All three copies are generated and Git-ignored. The baseline build already includes all root game scripts, styles and non-marketing assets. This change uses that path for the engine, lesson client, Sand Letters worker, content, sounds and stylesheet.

Set `SNAPDLY_API_ORIGIN` to the intended HTTPS backend while building. The default is the example host `https://pilot.example.test`. The simulator and emulator used a private loopback origin. The Android fixture added the private CA to a temporary debug-only copy of the native project. The physical iPad used a trusted private HTTPS endpoint. Physical Android testing, distribution signing, store installation and production certificate trust remain release checks.
