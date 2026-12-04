# Snapdly open items

This table follows the December 1 Snapdly checklist. “Built” describes the implementation in this branch. Store publication, real household enrollment and production approval have separate acceptance steps. [Saved project checklist](https://chatgpt.com/library?file_id=libfile_fde3_f-b2c9bb9431a881919e0456efdeab54a3_b5312dcf8c008191b7a7585ac46b3eee&account_id=personal)

| # | Item | Current result |
| --- | --- | --- |
| 1 | Physical iPad and Android testing | Open. Run all ten activity identities with touch, sound, loss of connectivity, profile handoff and remote sign-out on physical tablets. Record models, OS versions and observation results. [Device checks](pilot-build.md) |
| 2 | Interactive curriculum map | Built in the caregiver portal. It displays verified progress for the selected child, suggestions, and reviewed future content when present. [Parent portal](parent-portal.md) |
| 3 | Learning content review | The [curriculum](preschool-curriculum.md) records sources and permission status. The [Sound Hunt approval list](../assets/sound-hunt/ATTRIBUTION.md) links approval to the exact media files. The project owner approved all 153 Sound Hunt clips for family play. Independent educator and audio reviews remain open. |
| 4 | Pilot hosting and operations | Built local services, signed and email-plus consent paths, backup and recovery tooling, operator access and deployment files. Production hosting, mail provider selection and reconciliation, avatar model provenance, removal-authority setup and named operational owners remain open. [Host services](../infra/pilot-host/README.md) · [Operations](pilot-operations.md) |
| 5 | Store release and first cohort | Store listing drafts, a reviewer walkthrough and synthetic fixtures are ready. Signing and submission, a six-to-eight-household cohort and the one-week caregiver follow-up remain open. [Store review](store-review.md) |
| 6 | Subscription pricing | Awaiting the owner's monthly price and annual discount. |
| 7 | Invited family co-play | Built opt-in Family Picnic. A caregiver can invite one guest to join a child on a shared place setting. Co-play stays disabled by default pending its post-pilot release review. |
| 8 | More topics and age groups | The map can publish approved future lessons. No first-cohort feedback or approved additional topics and ages were available for this build. The released catalog covers the age-four pilot. |
| 9 | App landing and sign-in | Built the neutral caregiver entry, sign-in, recovery, and reconnect path. |
| 10 | Invited registration | Built invitation redemption from web and tablet through email verification and per-child consent. |
| 11 | Theme selection | Built a persistent in-app selector. Beach Day is the available theme in this release. |
| 12 | Per-child artwork in puzzles | Built separate scene backgrounds and per-profile avatar composition for all twelve puzzles, including the gallery and completed image. |
| 13 | Private inference and personalized learning | Built private model hosting, local avatar isolation and Amazon Ergo support for synthetic progress briefs and adaptive practice. The activity tutor passed the signed live Ergo check for Paint and both Sound Hunt histories. A physical iPad opened the live Paint teaching example. Personalized avatars are approved for the live beta. Broader physical tablet checks remain open. [Release decision](#family-play-approval) [Physical iPad evidence](tutor-native-verification.md#physical-ipad-paint-by-number) · [Activity tutor verification](activity-tutor-verification.md) · [AWS guide](../infra/aws/README.md) · [Ergo rehearsal](../infra/aws/bedrock/README.md#rehearse-progress-and-adaptive-play-with-ergo) |
| 14 | Branding | Applied the snapdly identity to the tablet, caregiver portal and marketing site. The platform launchers use the same neutral mark. [Brand reference](store-review.md#snapdly-visual-identity) |
| 15 | Marketing site | Built the public game tour at `/discover`, with invitation entry at `/join`. |
| 16 | Staff dashboard | Built a separate, loopback-only staff service for named operators to handle invites, household support, consent and verified privacy cases. [Staff access](pilot-operations.md) |
| 17 | Parent dashboard | Built child and device management, live and archived reports, curriculum navigation and privacy controls. |
| 18 | PDF and web reports | Built shared weekly and activity-completion templates, authenticated PDF downloads and print layouts. Reports use the archived snapshot. |

## Family play approval

On December 3, 2026, the project owner approved the current age-four activities for live beta play, including the Sound Hunt bank from revision `578c6f7`, Sand Letters handwriting recognition, and personalized avatars. Family Picnic co-play is excluded. Ordinary single-player Beach Picnic is included. Each child's core consent, separate photo consent, and caregiver approval of their individual avatar still apply.
