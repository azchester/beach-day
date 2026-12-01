# Resend adapter for the private mail relay

The adapter implements the mail relay's UUID-keyed acceptance API on `127.0.0.1:8774`. It stores delivery IDs, request digests, Resend IDs and acceptance and bounce times in its own durable SQLite database. A successful API response or a verified Resend event supplies acceptance evidence. If the send outcome is unknown, the adapter waits for evidence and returns a retriable error. Resend's 24-hour idempotency window is shorter than the backup recovery window. [Provider contract](../../docs/pilot-operations.md#connect-an-approved-mail-provider) · [Resend idempotency](https://resend.com/changelog/idempotency-keys)

1. Verify a sender domain in Resend. Issue a sending-only key scoped to that domain. Keep it in the mail host's secret store. [Resend domains](https://resend.com/docs/dashboard/domains/introduction)
2. Install the reviewed release and locked production dependencies. Create the dedicated `snapdly-resend` service identity and its private directory on the mounted mail data volume. Install [resend.env.example](resend.env.example) as the root-owned, mode-0600 file `/etc/snapdly/resend.env`. Set the verified sender, API key, signing secret and upstream token. Share only the upstream token with the relay.
3. On first deployment, use the dedicated service identity to run `node services/resend-mail.js initialize` with `SNAPDLY_RESEND_DATABASE` set to the full receipt database path. The command refuses an existing file. On recovery, preserve the latest authoritative receipt database and verify the known accepted canary UUID before allowing sends. Restore an older app snapshot only after verifying the current mail receipts.
4. Install [snapdly-resend.service](snapdly-resend.service) and direct the relay to `http://127.0.0.1:8774` with the shared upstream token. If the relay database lives at `/srv/snapdly-mail/relay/receipts.sqlite`, add a systemd drop-in for the relay with `RequiresMountsFor=/srv/snapdly-mail` in `[Unit]` and `ExecStartPre=/usr/bin/mountpoint -q /srv/snapdly-mail` plus `ReadWritePaths=/srv/snapdly-mail/relay` in `[Service]`.
5. Give the mail host a DNS name and a TLS proxy. Expose only `POST /webhooks/resend` to the adapter. Forward the raw body and Svix signature headers. Disable request logging for this route. Register that HTTPS endpoint in Resend for `email.sent`, `email.delivered` and `email.bounced`. [Webhook signature verification](https://resend.com/docs/webhooks/verify-webhooks-requests)
6. Start the adapter and relay. Check delivery and bounce handling with Resend's test recipients. Record an accepted canary UUID, verify the relay resolves it after a restart, and confirm a simulated bounce appears in the operator review. [Resend test addresses](https://resend.com/docs/dashboard/emails/send-test-emails)

An example Caddy configuration for the mail host follows. Replace the hostname with the mail host's DNS name.

```caddyfile
events.example.com {
    @resend {
        method POST
        path /webhooks/resend
    }
    handle @resend {
        reverse_proxy 127.0.0.1:8774
    }
    handle {
        respond 404
    }
}
```

The private command `node services/resend-mail.js bounces START_ISO_TIMESTAMP` reads the same configured database and lists bounced delivery UUIDs and timestamps. Review the delivery and pass the relevant UUID to the restricted consent operator when it affects consent. For an indeterminate delivery, reconcile by the `snapdly_delivery` tag in Resend and recover the verified event before closing the incident. Keep both receipt databases available for the full retry and restore window. [Consent bounce workflow](../../docs/pilot-operations.md#release-data-flow-review)
