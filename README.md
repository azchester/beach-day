# snapdly

A preschool tablet game collection with a caregiver portal. The [project checklist](docs/open-items.md) tracks the product backlog and pilot release dependencies.

For the family pilot on Render, use the [pilot hosting guide](infra/render/README.md) and its Blueprint at `infra/render/render.yaml`. The root `render.yaml` describes the earlier household beta.

Curriculum authors can draft general lesson text with a dedicated zero-data-retention Bedrock project. [Workstation and AWS setup](infra/aws/bedrock/README.md)

Start with the [pilot build and verification guide](docs/pilot-build.md) to run the installed-app projects or review the synthetic household demo. The [implementation plan](docs/implementation-plan.md) and [approved handoff](docs/pilot-handoff.md) link the requirements. The setup below remains available for the original browser prototype.

## Household playtest

Install dependencies with `npm ci` using Node.js 22.16 or newer. Start the local preview and capture deletion requests as email files without delivering them over the network.

```sh
MAIL_PREVIEW_DIR=.snapdly/outbox npm start
```

Configure an SSO provider before signing in. Run `npm run --silent invite -- caregiver@example.test` and deliver the printed link to that address. The link can be used once within seven days. The caregiver signs in with the provider account for that address, sets a six-digit caregiver PIN, and adds child profiles.

Children choose a profile by picture. The **Profiles** button on the games menu returns to the family picker. Use the caregiver PIN to reopen caregiver controls after handoff or after the 15-minute unlock expires. In the installed tablet app, choose **Connect with single sign-on** and complete the connection using a browser.

### SSO configuration

Set the client ID and secret for each provider you want to offer. Register the exact redirect URL under your `SNAPDLY_ORIGIN`.

| Provider | Environment variables | Redirect path |
| --- | --- | --- |
| Google | `SNAPDLY_SSO_GOOGLE_CLIENT_ID`, `SNAPDLY_SSO_GOOGLE_CLIENT_SECRET` | `/api/auth/google/callback` |
| Microsoft | `SNAPDLY_SSO_MICROSOFT_CLIENT_ID`, `SNAPDLY_SSO_MICROSOFT_CLIENT_SECRET` | `/api/auth/microsoft/callback` |
| Facebook | `SNAPDLY_SSO_FACEBOOK_CLIENT_ID`, `SNAPDLY_SSO_FACEBOOK_CLIENT_SECRET` | `/api/auth/facebook/callback` |

Use a Google web OAuth client, a Microsoft web registration that accepts organizational and personal accounts, or a Meta app with Facebook Login and email access enabled. Keep client secrets in the server environment. Send invitations only to the intended caregiver address. First sign-in requires the provider to share the invited address. Subsequent sign-ins use the linked provider account. Tablet connection codes expire after 10 minutes.

For live deletion-request delivery, start the server with these settings in the environment or an untracked `.env` file.

```dotenv
SNAPDLY_ORIGIN=https://snapdly.example.com
SNAPDLY_DB=/path/to/persistent/households.sqlite
SMTP_URL=smtps://username:password@smtp.example.com:465
MAIL_FROM=snapdly@example.com
DELETION_REQUEST_TO=pilot-organizer@example.com
```

Set the origin to the public HTTPS address before issuing links for remote families. Run the same invite command with settings for that deployment so invitations are written to its database. Use a persistent writeable directory for SQLite. The server defaults to `127.0.0.1:8766`. Configure `HOST` and `PORT` for the deployment or reverse proxy. Use URL-encoded SMTP credentials and keep the database, outbox, and mail settings private. The development outbox is available on loopback only.

From the caregiver profile, **Request profile deletion** and **Request account deletion** email the organizer with the caregiver’s contact and the relevant IDs. The organizer verifies and processes the request and confirms completion. Local preview requests appear as `.eml` files in `.snapdly/outbox`.

### Avatar generation

Start the local preview with sample illustrations to test the full caregiver flow without sending a photo to an image service.

```sh
SNAPDLY_AVATARS=sample MAIL_PREVIEW_DIR=.snapdly/outbox npm start
```

From the PIN-protected caregiver profile, choose **Create avatar** for a child. Upload a still JPEG, PNG, or WebP (up to 10 MB), review the illustration, and select **Approve and save**. Regenerate uses the same draft photo. **Manage avatar** lets you replace or delete the saved illustration, and the games use the default character whenever a profile has no saved avatar.

The server strips photo metadata and holds draft photos and previews in memory. It clears the draft on approval, discard, deletion, or after 20 minutes. Restarting the server clears unfinished drafts. Only approved illustrations are stored in SQLite. Avatar URLs require a caregiver session or the corresponding active child profile.

For generated avatars, set `SNAPDLY_AVATARS=local` and configure the authenticated loopback inference gateway on Snapdly infrastructure. Test the illustrator with synthetic images before enabling it for families. Existing installations using `SNAPDLY_AVATARS=openai` must switch to `off` or configure `local` before restarting. [Local image processing](docs/pilot-operations.md#use-local-models-on-the-approved-inference-host)

## Play

1. For standalone game development, open `index.html` (double-click it, or drag it onto a browser window).
2. Tap a game.

For tablet play, hold the screen in landscape. The first time you open Tide Pool Tidy, Beach Puzzle, or Crab Path, choose one, two, or three stars. This browser remembers the choice for each game. Tap the stars during play to change the difficulty and restart the current round. If you leave a game and come back, a fresh round starts at the saved difficulty.

Short sound effects play in response to actions such as sorting, snapping puzzle pieces together, and coloring. The speaker button in the top-right corner turns all sound on or off and remembers the setting on that device. Audio pauses when you leave the app, and every activity remains playable with sound off. Sounds are generated locally with Web Audio, with no audio downloads or external services.

### Tide Pool Tidy

Tap Tide Pool Tidy to start sorting.

Tap a thing, then tap its pool (or drag). Wrong pool? It wiggles back. No timer, no score.

In the last three-star round, the shell pool wants **orange shells**. An orange castle still goes with the castles.

### Beach Puzzle

Tap Beach Puzzle and choose one of twelve beach pictures. One star has 9 pieces, two stars has 16, and three stars has 25. Drag a piece next to its neighbor. If they belong together they snap. No timer, no score.

Tap the gallery icon during play or **Play again** after finishing to pick a picture. Changing stars starts a fresh round with the same picture.

Tap the small picture in the corner to peek at the finished scene. Tap X to close it.
Tap the broom button to line clumps along the top and leftover pieces along the bottom.
Pieces stay on the sand. The sand itself does not slide.

### Crab Path

Tap Crab Path and help the crab hop to the bucket. Only the glowing squares next door are safe. Rocks and water are stuck. Each game has six paths. One star stays short and open. Three stars has bigger boards with more to walk around.

### Paint by Number

Tap Paint by Number and pick a beach picture. Tap a numbered pot, then tap every blob with that number, including the sky, water, and sand. A wrong number wiggles and stays empty. No timer or score.

### Crayon

Tap Crayon and pick a beach picture. Tap a color pot (the first one is already picked), then drag to crayon the picture. The outlines stay on top of the marks. Tap **Done** when you are finished.

In either game, tap the gallery icon to choose another scene and start a fresh page.

Tap the home icon at the top of any game to return to the menu.

## Tests

Run `npm test` for the game tests and household integration checks. The latter use a local loopback server, in-memory SQLite, and a temporary mail outbox.

## License

[MIT](LICENSE) — free to use, modify, and share.
