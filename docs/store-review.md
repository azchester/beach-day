# Tablet store listing and review

## Listing copy

| Field | App Store | Google Play |
| --- | --- | --- |
| Name | snapdly | snapdly |
| Subtitle or short description | Beach games for preschoolers | Set a picnic, match sounds and make art in seven preschool tablet games. |

**Description for both stores**

snapdly is a beach playground for four-year-olds in invited households. Children can set a place at a picnic, match the first sounds of words, sort shells and rocks, find a path for a crab, fit puzzle pieces together, match paint pots to printed marks, and draw with crayons.

A caregiver signs in, sets up a child profile, and gives permission for play and progress reporting. Children can play with the default character. A caregiver can read about their child's play in the parent website, open saved reports, and try a related activity together at home.

An internet connection is needed for setup and to open a game. A child can keep playing the open game offline. Progress syncs when the tablet reconnects. Drawings stay on the tablet and a caregiver can export them there.

New households need an invitation to create an account. This pilot is designed for children who are four at enrollment.

## Prepare reviewer access

The release owner should test the exact signed candidate against its configured HTTPS backend. The bundled API origin is fixed at build time. Give reviewers the caregiver portal URL on that backend and a staffed support contact in the store's private review fields. Provide the full public URLs for the privacy notice at `/privacy` and account deletion at `/account-deletion`. Open both while signed out.

Provide a dedicated reviewer login for each store. Use fictional profiles, verified caregiver access, and confirmed core consent so reviewers can enter the game immediately. Supply a separate disposable household for testing removal. Put credentials in the store's private access fields and keep those accounts available throughout review. Include any disposable invitation, verification access, and synthetic image needed to exercise the setup or optional avatar flow on the candidate.

The [synthetic household instructions](pilot-build.md#run-a-synthetic-household) create two players, Sunny and Shelly, and a private credentials file on a synthetic backend with preview mail. On a release backend, provision the review accounts through its normal invitation and verification process. Check the approved avatar separately with a fictional image and a review profile with confirmed photo consent. The [operations runbook](pilot-operations.md#release-data-flow-review) identifies the data flows to check when completing the stores' privacy disclosures for the signed build.

## Reviewer walkthrough

1. Open snapdly on a tablet in landscape. Sign in with the supplied caregiver credentials. Choose Sunny from **Who's playing?** or choose **Play with default** beside the profile in caregiver setup. An existing reviewer account can sign in directly.
2. Open **Paint by Number**, choose the Sun picture, and match each printed mark to its paint pot. Tap the character for a hint. You can disconnect after opening the picture, finish it, and reconnect.
3. In a separate browser, sign in to the supplied caregiver portal. In **Reports**, select Sunny and today's date. Once the tablet syncs, the live brief shows the activity within 60 seconds of acceptance. Open the completion in **Saved reports**. Switch to Shelly to see her separate history.
4. On the tablet, return to the menu and open **Crayon**. Choose a page and tap **Done**. Return to **Profiles**, open **Caregiver profile**, and enter the caregiver password. Use **Crayon downloads** to export the local PNG.
5. On the portal, use **Children** to inspect each child's consent and avatar controls. With photo consent confirmed and avatar generation enabled, choose the supplied synthetic image, generate a preview, and select **Approve and save**. Return to the child's tablet profile to see the saved character.
6. Use the disposable household to exercise deletion. From the tablet menu choose **Profiles**, then **Caregiver profile**, unlock it, and select **Request account deletion**. On the website, open **Account**, choose **Household account** and **Request removal**, and select **Review request**. The confirmation names the scope. Submitting starts a request for operator verification.

For store screenshots, use the candidate on each supported tablet platform with fictional profiles. Capture the game menu, a child playing Beach Picnic or Sound Hunt, and a Paint or Crayon page. Provide the web learning brief separately in the review notes so reviewers know where to find the caregiver view.

## snapdly visual identity

Use the lowercase **snapdly** wordmark in Fredoka with the rounded plum, lilac and yellow mark. The neutral identity belongs to the public website, sign-in, caregiver portal and theme selection. Beach Day supplies its own character, illustrations, colors and sounds inside play. The shared [brand stylesheet](../brand.css) defines the palette and wordmark.

| Role | Value | Use |
| --- | --- | --- |
| Ink | `#292443` | Main text and high-contrast controls |
| Plum | `#5e3cab` | Primary caregiver actions and emphasis |
| Paper | `#fcf9f1` | Neutral app and site surfaces |
| Lilac | `#ece6fa` | Activity-tour and selection surfaces |
| Sun | `#ffd161` | Mark detail and illustration accents |

Use Fredoka for brand headings and Nunito for body text, forms and instructions. The caregiver report templates have their own reading and print styles. Keep text readable over solid surfaces.

| Surface | Voice and example |
| --- | --- |
| Tablet app | Use short, concrete choices that a caregiver can read aloud. Pair the child’s choice with recognizable artwork. Use “Choose a theme” and “Beach Day.” |
| Caregiver portal | Describe an observed action and give a clear next step. Use “Choose a child” and “Open the verification link sent to your caregiver email.” |
| Public site | Describe what children can actually try in warm, everyday language. Use “Set a place for a guest” and “Explore the games.” |

The public tour at `/discover` uses captures from an invited synthetic household playing the seven activities. Caregivers with an invitation can paste its link at `/join`. Existing caregivers sign in at `/`, and the browser tablet entry is `/?tablet=1`. Keep public screenshots free of caregiver details, profile identifiers and reports.
