# Family pilot on Render

The family pilot Blueprint is [infra/render/render.yaml](render.yaml). It runs one household web service with signed-form consent and the default avatar. The root `render.yaml` belongs to the earlier beta. Leave that Blueprint unapplied.

Render terminates HTTPS for `beta.snapdly.com` and forwards to nginx on the public service port. The Node app listens on loopback and keeps the household SQLite database and its journals under `/var/data`. Two SSH forwards connect the app to a private mail relay and an independent deletion-record service (the *removal authority*).

## Prepare the two private services

1. **Removal authority.** On an independently operated host, install the approved revision, give the ledger and checkpoint witness separate durable volumes, and provision distinct read and write tokens. With writers paused, initialize the authority once and record its UUID and checkpoint. Start the authority on `127.0.0.1:8771`. Preserve the live witness through restores. [Authority setup](../pilot-host/README.md) · [Initialization and recovery](../../docs/pilot-operations.md#establish-the-removal-authority)
2. **Mail.** Run the relay on `127.0.0.1:8770` with its own durable receipt database. The Resend adapter records acceptance by delivery UUID and reconciles signed events. Test delivery to a reserved recipient, acceptance lookup and bounce handling. Keep provider credentials on the mail host. [Resend setup](../pilot-host/resend.md) · [Provider contract](../../docs/pilot-operations.md#connect-an-approved-mail-provider)
3. **SSH.** Give each forward its own key and restricted account. On each SSH server, allow local forwarding only to the matching loopback port. Disable sessions, remote forwarding, and agent and X11 forwarding for that account. Allow inbound TCP 22 from the Render service's applicable outbound addresses. Verify the server key through an independent trusted channel before recording its OpenSSH `known_hosts` entry. Confirm each destination is reachable from Render.

The [AWS dependency stack](../aws/pilot-dependencies/README.md) can provision the two private-service hosts. Enter these values in Render's secret fields. Keep private keys and tokens out of commits, tickets, and chat.

| Input | Source |
| --- | --- |
| `SNAPDLY_ACCOUNT_MAIL_KEY` | Dedicated 32-byte encryption key encoded as 64 hexadecimal characters. Manage rotation separately from backups. |
| `SNAPDLY_MAIL_TOKEN` | Client token configured on the mail relay. |
| `SNAPDLY_REMOVAL_ID`, `SNAPDLY_REMOVAL_READ_TOKEN` | UUID recorded at initialization and the authority's read-only credential. |
| `SNAPDLY_MAIL_SSH_HOST`, `SNAPDLY_MAIL_SSH_USER`, `SNAPDLY_MAIL_SSH_PRIVATE_KEY`, `SNAPDLY_MAIL_SSH_KNOWN_HOSTS` | Mail SSH hostname, restricted login, its multiline private key and verified host entry matching that hostname. |
| `SNAPDLY_REMOVAL_SSH_HOST`, `SNAPDLY_REMOVAL_SSH_USER`, `SNAPDLY_REMOVAL_SSH_PRIVATE_KEY`, `SNAPDLY_REMOVAL_SSH_KNOWN_HOSTS` | Corresponding values for the independent authority. |

## Plan and verify the deployment

Use the pilot workspace and the GitHub repository `azchester/beach-day`. Merge the reviewed pilot deployment revision before asking Render to plan from `main`. In the Blueprint settings, select `infra/render/render.yaml` as the file path and keep automatic sync off during bring-up. Review the plan before applying it. One Starter instance and its 1 GB disk have a base compute and disk cost of about $7.25 per month. Budget separately for usage, the mail service, the authority and off-host backups. [Render pricing](https://render.com/pricing)

After approval, wait for the deploy to go live. Add the DNS record Render provides for the custom domain and verify its certificate and the configured public origin match before running account flows. The disk attaches to a single instance. Run any migration against the mounted disk during a controlled cutover. A build, pre-deploy step or separate Render job cannot access that disk. [Disk behavior](https://render.com/docs/disks) · [Migration and rollback](../../docs/pilot-operations.md#migrate-and-roll-back)

Verify the deployed revision with reserved test identities. Open the caregiver portal, check that signed-out `GET /api/session` returns HTTP 200 with `{"signedIn":false,"pilot":true}`, redeem a test invitation, and check the test household survives a restart. Reconcile one accepted test message across a relay restart. In an isolated rehearsal, interrupt the authority connection and confirm authenticated household requests fail closed. Restore the connection and verify recovery before allowing traffic. Run the local dependency rehearsal before the deployed-host tests.

```sh
node --test infra/pilot-host/verify.test.js
```

## Before inviting families

- **Recovery.** Implement a restricted backup runner with access to the mounted app database and a separate backup key. Run `server/pilot-backup.js create` and `prune` with an approved off-host destination. The existing AWS example assumes a Linux host with systemd and a mounted EFS share. Provision the backup runner and its destination separately for Render. Rehearse restoration into a fresh database with live deletion records and durable mail receipts. Test the approved retention window and snapshot interval. [Backup and restore procedure](../../docs/pilot-operations.md#schedule-backups-and-restore) · [Off-host backup example](../aws/README.md#run-off-host-backups)
- **Staff access.** Provide a restricted maintenance path with direct access to the mounted database, individual staff identities, role checks and a separate durable audit trail. The repository's Linux operator wrapper checks the sender's named sudo identity. A shared Render Shell login cannot establish individual staff identity. Verify invite, signed-form review and deletion using their assigned roles. Give the removal write token only to the authorized operator process. Keep the staff dashboard private. [Named operator and audit procedure](../../docs/pilot-operations.md#authenticate-and-audit-staff-operations)
- **Ingress.** Verify access-log and data retention behavior at the Render edge, in the container and at the private hosts. The app uses the socket address for several account rate limits. Behind nginx, families share a loopback address and can exhaust the same registration or sign-in allowance. Verify rate limits for the expected cohort and establish a trusted client-IP policy at ingress before enrollment.
- **Release sign-off.** Run `node scripts/check-sound-approvals.js --release` to check the reviewed Sound Hunt assets. The production app filters out unapproved cues. Review outstanding pilot security fixes, device acceptance and the deployed data flows with the release owner before issuing household invitations. [Pilot release requirements](../../docs/open-items.md) · [Data-flow review](../../docs/pilot-operations.md#release-data-flow-review)
