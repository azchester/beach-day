# Pilot host services

Run the household app, mail relay and TLS ingress on the approved Linux application host. Run the removal authority on an independent host with a separate durable witness volume. The app reaches the authority over a pinned SSH tunnel. The service units use systemd and a supported Node.js release (22.16 or later). The release owner supplies the hosts, encrypted storage, DNS name, certificates, mail adapter and private configuration.

| Process | Account | Listener | Durable files |
| --- | --- | --- | --- |
| Caddy | Distribution’s Caddy service account | Public HTTPS | Certificate chain and key accessible to Caddy |
| Household app | `snapdly` | `127.0.0.1:8766` | `/var/lib/snapdly/households.sqlite` and its journal files |
| Mail relay | `snapdly-mail` | `127.0.0.1:8770` | `/var/lib/snapdly-mail/receipts.sqlite` and its journal files |
| Removal tunnel | `snapdly-tunnel` | `127.0.0.1:8771` on the app host | Private forwarding key and pinned authority host key |
| Removal authority | `snapdly-removals` | `127.0.0.1:8771` on the independent host | `/var/lib/snapdly-removals/ledger.sqlite` and `/srv/snapdly-witness/checkpoint.sqlite` on independent recovery volumes |

## Prepare a release

1. Install the reviewed source revision at `/opt/snapdly/app` on both hosts. Install its locked production dependencies with `npm ci --omit=dev` before making the release tree read-only to service accounts. Supply the approved Node binary in `/usr/local/bin` or `/usr/bin`. Create the role-specific system users and groups in the table with no interactive login shell. Configure encrypted durable storage and mount the separate witness volume at `/srv/snapdly-witness`.
2. Install the corresponding example environment files under `/etc/snapdly`, dropping the `.example` suffix. Keep them root-owned with mode 0600. Use `pilot.env` and `mail.env` on the application host and `removals.env` on the authority. Fill every blank with the approved input. Generate distinct high-entropy credentials. The app and relay share only the client mail token. The app receives only the removal read token. The operator's separately controlled environment adds the removal write token and staff policy when needed. Keep the backup key outside the runtime environments.
3. On the authority host, provision `/var/lib/snapdly-removals` and the mounted witness directory as mode 0700, owned by `snapdly-removals`. Initialize the authority once with the service identity and its private environment. For a migration, use the documented import of the existing ledger. Record the printed ledger UUID, sequence and head in the release record, then set `SNAPDLY_REMOVAL_ID` on the app host. Install and start `snapdly-removals.service`. Its startup check requires a mounted witness volume. [Removal initialization and restore procedures](../../docs/pilot-operations.md#establish-the-removal-authority)
4. Install the tunnel's reviewed SSH configuration as `/etc/snapdly/tunnel/ssh_config`. Replace the example authority name and provision the key and verified host-key entry in the paths shown in `removals.ssh.example`. Restrict the authority login to local TCP forwarding to `127.0.0.1:8771` with the SSH server's `AllowTcpForwarding local`, `PermitOpen`, `MaxSessions 0` and a dedicated key. Give the tunnel identity read access only to its own credential. The read and write tokens independently authorize calls across that tunnel.
5. Set the relay's `SNAPDLY_RELAY_UPSTREAM_ORIGIN` to the approved adapter's numeric loopback origin. The adapter must provide durable UUID-keyed acceptance and status lookup across restarts. Its implementation and actual provider acceptance are provider-specific. Keep the receipt database outside application snapshots. Supply a separate upstream token and verify the provider's bounce workflow. [Provider acceptance contract](../../docs/pilot-operations.md#connect-an-approved-mail-provider)
6. Set the app's `SNAPDLY_ORIGIN` to the final HTTPS origin. The sample config enables signed-form consent and the default avatar. To enable local inference after model approval, add `SNAPDLY_INFERENCE_ORIGIN` and `SNAPDLY_INFERENCE_TOKEN` and select `SNAPDLY_AVATARS=local` on the app host. Run migration under the app service identity during the controlled cutover described in the operations guide. Install the three app-host units into `/etc/systemd/system`, run `systemctl daemon-reload` and start the tunnel, relay and app. Enable the units for startup after the synthetic canary passes. The app retries startup when it cannot verify the removal authority. [Migration and rollback](../../docs/pilot-operations.md#migrate-and-roll-back)
7. Install the supplied Caddyfile using the approved Caddy distribution service. Set `SNAPDLY_PUBLIC_HOST`, `SNAPDLY_TLS_CERT` and `SNAPDLY_TLS_KEY` in that service's environment. The host must match the app's public origin. Put the chain and key at the supplied absolute paths with appropriate Caddy access. Validate with `caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`, then reload during the release window. Caddy forwards the app routes, including WebSocket upgrades where supported. Open only the approved public TLS/redirect ports and restrict administration to authorized staff networks.
8. Monitor the public HTTPS panel, authenticated relay `/health`, receipt lookup by a known accepted canary UUID and authenticated removal snapshot with a fresh nonce. Monitor the tunnel process, database volumes, backup age, provider failures and authority/witness availability. The release owner records real results on the selected host. [Backup and restore](../../docs/pilot-operations.md#schedule-backups-and-restore)

## Rehearse without contacting a provider

From the repository with dependencies installed, run:

```sh
node --test infra/pilot-host/verify.test.js
```

The checks validate missing release settings, start the app, a separate removal authority and a file-only mail relay on temporary loopback ports, register one synthetic household and capture its account email. The rehearsal verifies receipt lookup across relay restart, read-only authority credentials, and refusal of caregiver access while the authority is offline. It deletes its temporary files on exit.

To also verify the TLS proxy route and certificate hostname with an installed Caddy executable and OpenSSL:

```sh
SNAPDLY_TEST_CADDY=/usr/bin/caddy node --test infra/pilot-host/verify.test.js
```

The TLS check uses the supplied proxy configuration, an ephemeral local certificate and a reserved test hostname. Test the real public hostname, certificate rotation, approved provider acceptance, encrypted mounts, reboot recovery and off-host restore in the release environment.
