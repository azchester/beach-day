# Family pilot on Render

The [family pilot Blueprint](render.yaml) uses one Starter web service and a 1 GB disk. Render terminates HTTPS for `beta.snapdly.com`. Inside the container, nginx forwards to the Node app on loopback. The app sends transactional mail directly through Resend from `pilot@notify.snapdly.com`. Signed-form consent and the default avatar are enabled.

## Deploy the existing service

1. Merge the reviewed revision to `main`. The Render service already builds from `main`. The original Blueprint approval created the web service and disk. Set the mail secrets in the service's **Environment** panel. Confirm that Firebase Authentication authorizes `beta.snapdly.com` for Google sign-in, then deploy the reviewed commit. [Caregiver sign-in settings](../../README.md#sso-configuration)

   | Secret | Purpose |
   | --- | --- |
   | `SNAPDLY_ACCOUNT_MAIL_KEY` | Existing account-mail encryption key. Use 32 random bytes encoded as 64 hexadecimal characters for a fresh install. Preserve this key across deploys. |
   | `RESEND_API_KEY` | Resend key with sending access scoped to `notify.snapdly.com`. |

2. Confirm the deployment is live. Verify the custom domain's DNS and certificate in Render. From the configured public origin, check that the caregiver portal and privacy page load and that `GET /api/session` returns a signed-out pilot session. Check that `GET /api/auth/providers` lists the expected providers as enabled. Check one actor-authorized test mail from the verified sender before enrollment. [Render custom domains](https://render.com/docs/custom-domains)
3. Use the private, role-checked staff workflow to manage invitations, signed forms and verified deletion requests. Establish and test operator access on the deployed service before inviting families. Review bounced mail in Resend. If a send times out after submission, reconcile it using the `snapdly_delivery` tag before attempting another send. [Staff access](../../docs/pilot-operations.md#authenticate-and-audit-staff-operations)

## Caregiver invitations

From Aaron’s authenticated Render service shell, run the following command with a fresh case UUID. It prompts for the caregiver email on standard input. Use the returned single-use link in the invitation email. The named operator has only the invitations role. The pilot records the case and outcome in the operator audit database on the persistent disk.

```sh
runuser -u aaronchester -- sudo -n -u snapdly /usr/local/sbin/snapdly-operator invite CASE_UUID
```

Enter the address, press Return, then Control-D. For scripted delivery, pipe the address into the command and capture its output privately.

## Data and recovery

The mounted disk holds SQLite databases for the app, local removal records and Resend acceptance receipts. Keep the three databases together across ordinary deploys. The production backup restore command requires an independent source of current removal records. Restoring an older Render disk snapshot would roll back those records and mail receipts alongside the household database. Use a fresh pilot database after unrecoverable disk loss until independent recovery is available. [Render disk snapshots](https://render.com/docs/disks)
