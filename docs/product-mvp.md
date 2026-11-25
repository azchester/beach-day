# Beach Day product brief and MVP requirements

## Product brief

Beach Day is a Montessori-inspired collection of touch games for children ages 3–5. A caregiver sets it up on a family tablet. After setup, the child can choose a game, understand what to do, and get back to the menu independently. The games give children practice with skills they can use away from the screen. Educational value is the priority when choosing what to build and sell.

Each child can play as the protagonist. A caregiver can upload a photo and approve an illustrated avatar that the child recognizes as themselves. A default character is ready to play immediately, and every activity is available with it.

### Commercial direction

- Beach Day remains the free starting theme. Future paid themes change the setting and artwork of the same activities. A theme can evoke a season, a familiar setting, or the visual style of a popular show. Packs use original artwork, names, and characters.
- Paid activity packs add learning activities. Initially, families can use purchased activities in any theme they own, including Beach Day. Theme-exclusive activities are a later option.
- Each theme includes a matching version of the child's avatar. Selecting a theme changes the avatar automatically. Future packs can re-render the saved illustration without getting the original photo again.
- Later, caregivers can add familiar people from the child's life as other characters. A broader caregiver dashboard and public app store releases are also future work.
- Pricing, the first paid assortment, and app store launch sequencing are deferred. At commercialization, bring a children's education professional onto the team to help design and review activities.

## MVP scope

Run an invite-only browser playtest in landscape on family iPads and similar touch tablets. The founder sends a separate private signup link to each invited U.S. household. The pilot includes one theme, Beach Day, all five existing games adapted around explicit learning goals, linked child profiles, and working caregiver avatar controls. Families keep access after the playtest.

Checkout, the pack store, additional themes, native distribution, and a broader caregiver dashboard are future work. The playtest measures whether children can play independently, choose to return, and use the same skills in everyday activities.

## Learning design

Use Association Montessori Internationale guidance for ages 3–6 to design for independence, meaningful activity, free choice, and a pace the child controls. Work from a clear example the child can recognize. For activities with a correct answer, show feedback in the objects, positions, or moves so the child can notice and correct an error. Keep Crayon open-ended. Multiple activities can practice the same goal. [AMI Montessori 3–6](https://montessori-ami.org/about-montessori/montessori-3-6), [AMI on control of error](https://montessori-ami.org/node/7331)

| Game | Learning goal | MVP activity and feedback | What a caregiver could observe away from the screen |
| --- | --- | --- | --- |
| Tide Pool Tidy | Sort objects using a rule and put them where they belong | Pack away recognizable beach items. Show an example in each container. An item in the wrong place can be moved and tried again. | The child groups toys or laundry and puts them in the intended places. |
| Beach Puzzle | Use visual clues to fit parts together | Reassemble a picture from pieces. Fitting edges snap together. The child can reference the finished picture and move pieces freely. | The child uses an edge, shape, or part of a picture to place a physical puzzle piece. |
| Crab Path | Plan a short route around obstacles using familiar landmarks | Help the crab reach a visible destination. Show possible next moves and let the child try a different route. | The child follows or explains a short route between familiar spots. |
| Paint by Number | Match symbols to select the right material | Match the number shown on a paint pot to the same symbol on a region. Preserve the region when a different pot is selected so the child can try again. | The child matches an object or container to a corresponding label or symbol. |
| Crayon | Use drawing to communicate an observation or idea | Offer an optional visual prompt to draw something seen at the beach. Let children choose colors, draw freely, and decide when the picture is done. | The child draws something they saw or imagined and shows or tells a caregiver about it. |

### Child experience

- Design for touch in landscape and verify on a real tablet in its browser. Menus, activity controls, and difficulty choices must be usable by touch and understandable without reading.
- After setup, the child can choose an activity, start exploring as soon as it opens, try again, and return to the games menu without caregiver help. Let visible cues and feedback within the activity teach the interactions. Keep feedback calm and leave the child in control of when to repeat or stop.
- Show the selected child's character beside the activity during play. The character reacts to the child's actions or the outcome. In Crab Path, the child moves the crab and sees their avatar celebrate when it reaches the bucket. Use the default character when the profile has no approved avatar. Keep the existing touch interactions for both characters.

## Requirements for the first build increment

Start with the journey from the activity menu to playing, correcting a mistake, and choosing what to do next. Check the journey with the default character before building household sign-in and avatar generation. Each requirement pairs expected behavior with a check that can be run on a tablet.

| ID | Required behavior | Acceptance check |
| --- | --- | --- |
| PLAY-1 | From the games menu, a child can tell the five activities apart and open each one by touch. The cues needed to begin play work for a child who cannot read. | Starting at the games menu, open each activity by touch. Confirm that its visual entry and first actionable control identify what to do. Observe during the pilot whether children can take that first action on their own. |
| PLAY-2 | Tide Pool Tidy supports sorting by a visible rule. Each container shows an example. An incorrect placement leaves the item available to try again. | Move an item to a mismatched container. Confirm that the container rejects it and the child can immediately try again. Put the same item in its matching container and confirm that it stays there. |
| PLAY-3 | A child can return to the games menu during play or after finishing. From the menu they can play the same game again or choose a different one. | In each game, use the Games control before and after finishing. Confirm that both paths return to the menu and the child can choose an activity from there. |
| PLAY-4 | The default character is available during all five games and supports the complete play experience. | With no approved avatar, play through each activity by touch and confirm that the default character appears during play and all actions needed to finish are available. |
| PLAY-5 | On first entry to Tide Pool Tidy, Beach Puzzle, or Crab Path, show one-, two-, and three-star difficulty choices. Save the selection per child profile and game, and use it automatically on later visits. Paint by Number and Crayon open directly. | On a fresh profile, choose different star levels in two games. Reopen both after refreshing and confirm that each starts at its saved level. Switch to another profile and confirm that its choices are independent. Open Paint by Number and Crayon and confirm both are ready to play. |
| PLAY-6 | Once the game opens, the child can explore immediately. Guidance comes from the board, objects, and their responses to touch. | Open each activity on a new profile. Complete the first action by touch on the game itself, with the sound off. Confirm that play begins directly from the activity screen. |
| PLAY-7 | Returning to a game after leaving it starts a fresh round. The child's profile, avatar, and difficulty choices persist. | Make progress in a game, return to the menu, and reopen it. Confirm that the game starts from its initial state with the same profile, character, and selected difficulty when applicable. |
| PLAY-8 | The pilot supports touch play in landscape on a tablet browser. | Verify the menu, star selector, in-game actions, and Games control on a real tablet in landscape. Confirm that all five boards and their required controls fit and can be reached by touch. |
| PLAY-9 | In any activity with star levels, the child can open the difficulty selector during a round. Choosing a different level restarts the round at that level and saves the choice for that profile and activity. Dismissing the selector keeps the current round. | Make progress at one level, then change the level using the star control. Confirm that the round starts fresh at the new level. Reopen the game and confirm that it uses the new setting. Open and dismiss the selector and confirm that the current round continues. |

### Game-specific requirements

Use the learning goals above to review the objects, artwork, and feedback in each board. The first pass uses the existing game rules and controls as the starting point.

| ID | Required behavior | Acceptance check |
| --- | --- | --- |
| TIDY-1 | The child can drag an object into a container or tap the object and then the container. Use recognizable items and show the sorting rule in the examples. When a level combines attributes such as type and color, every item has a valid destination. Completing the current set advances the game. | Complete a sorting set at each star level. At the highest level, test a matching item and a distractor that shares only one attribute. Confirm that the displayed examples explain the correct destinations and all items can be sorted. |
| PUZZLE-1 | One, two, and three stars deal 9, 16, and 25 pieces, respectively, in a loose pile along the bottom. The child can drag pieces or connected groups, use Tidy to organize the board, or peek at the finished picture. Valid neighbors snap together. Connecting all pieces hides the top bar, picture preview, and Tidy and shows Play again and More games. | Verify the piece count and bottom pile at each level. Drag a piece out of the pile, tap Tidy, and check that the pieces line up. Preview the target picture mid-game and close it. Try a pair that does not belong together, join a correct pair, and complete the picture. Confirm the top bar, preview, and Tidy disappear, then replay and verify they return. |
| PATH-1 | Show the crab, its destination, and the available next steps. Tapping a legal neighboring space moves the crab. An invalid tap leaves it in place. Reaching the destination completes that path and lets the child continue. | Follow the visible route and try an obstacle or a space that is too far away. Confirm that legal moves advance the crab, invalid taps leave it in place, and reaching the bucket completes the path. |
| PAINT-1 | The child taps a numbered paint pot and then a region. The region fills when the visible symbols match. An incorrect match leaves the region available to try again. Filling all regions finishes the picture. | Pick a pot and tap one mismatched region, then a matching region. Confirm that only the matching region fills. Fill the picture, then replay and confirm the next picture begins unfilled. |
| CRAYON-1 | Begin with a color selected so a child can draw immediately. The child can change colors, draw while the scene outlines remain visible, and tap Done whenever satisfied. Replay starts with a clear drawing surface. | Draw with the initial color, change colors and draw again, then tap Done while part of the scene is blank. Confirm that the child can finish and that replay clears the earlier marks. |

## Family accounts and avatar management

### Shared sign-in and separate profiles

- Each invited household uses one caregiver login. The caregiver can create a separate child profile for each participating child. Children choose their profiles without entering credentials.
- On the shared tablet, use a visual profile picker so siblings can select their own profile. Child profiles may have a caregiver-chosen nickname and a recognizable icon or avatar. Each profile has its own saved avatar. Switching profiles must switch the character used in play.
- The caregiver profile requires the caregiver's password to enter, including when the household is already signed in for child play. Create and manage child profiles and avatars through this password-protected flow. Returning to a child profile ends access to caregiver controls.
- Enforce access on the server. A child play session can read the approved character for the active profile. Changes to profiles and avatars require caregiver authorization. Profiles, images, and account controls are scoped to the signed-in household.

| ID | Required behavior | Acceptance check |
| --- | --- | --- |
| FAMILY-1 | The founder can issue an individual private signup link for a household to redeem. The caregiver opens it and sets up one household login with a password. | Redeem an unused invitation and create a household login. Open the same link in another browser and verify that it cannot create another account or grant access to the original household. |
| FAMILY-2 | The caregiver can sign in again and add separate profiles for participating children. The visual picker lets children select their profile without credentials. | Create two child profiles, sign out and sign back in, and select each profile in turn. Confirm that each opens with the right character and remembered difficulty choices. |
| FAMILY-3 | The caregiver profile requires password verification, including after returning from a child profile. Child play can read the active character and save the active profile's game preferences. Profile and avatar management require caregiver access. | From a child profile, try to open caregiver settings with an incorrect password. Confirm the settings remain inaccessible. Enter the correct password and make a change, then return to child play and verify the caregiver controls are locked again. Verify that a separate household cannot access the profiles or images. |
| FAMILY-4 | From the protected caregiver profile, a caregiver can request deletion of a child profile or the entire household account. The app emails the request to the founder for manual processing and confirms submission to the caregiver. The email carries the caregiver contact and the IDs needed to identify the request, with photos and avatar files kept private. If submission fails, show a retry option. | Submit a profile request and a household request from test accounts. Confirm that the request emails reach the configured test inbox, identify the requested scope and account, and contain no images. Verify the caregiver sees a confirmation on success, can retry after a failed submission, and child play cannot submit a request. |

### Avatar lifecycle

1. **Offer a choice at setup.** After adding a child, offer **Create avatar** or **Play with default**. A child can play with the default immediately while the caregiver skips avatar setup or an illustration is being generated. The caregiver can create an avatar later from the password-protected caregiver profile.
2. **Upload and approve.** From the caregiver profile, upload a photo of the child for illustration in Beach Day's art style. Show one private preview at a time. Before saving, the caregiver can regenerate from the same upload, choose a different photo, discard the preview, or approve it. A failed or abandoned generation leaves the existing character available.
3. **Keep the approved illustration.** Save the illustrated avatar to the child profile and delete the source photo after the save. Use the approved illustration as the source for future themed renders. Purge temporary uploads and unused previews after rejection, cancellation, or a defined expiry if the flow is abandoned.
4. **Replace.** Keep the current approved avatar active until the replacement is saved. On success, use the new avatar and remove the superseded artwork and its derived versions.
5. **Delete.** Remove the approved avatar and all derived versions, switch the child to the default character, and prevent an earlier render still in progress from reappearing. Clear temporary photo or preview material associated with the deletion.

| ID | Required behavior | Acceptance check |
| --- | --- | --- |
| AVATAR-1 | An illustration is private to the caregiver until they approve it. The existing character stays active while generation is pending, fails, or is canceled. | With two child profiles, generate a preview for one using a test image. Verify that neither child sees the preview in play. Cancel or simulate a failure and confirm both profiles retain the characters they had. |
| AVATAR-2 | An approved illustration belongs to one child profile. After saving, the original photo is deleted. | Approve a test illustration and sign in again. Confirm that the correct child has the illustration in all five games and the other child is unaffected. Verify deletion of the test upload through the documented storage and processor checks. |
| AVATAR-3 | Replacing or deleting a saved avatar updates the selected child's character and removes obsolete artwork. A late generation result cannot restore a deleted avatar. | Replace an approved avatar and verify the old image is removed after saving. Start another generation and delete the avatar before the result returns. Confirm the default remains active and the old assets are removed. |
| AVATAR-4 | Setup offers immediate default play and optional avatar creation. Caregivers can preview successive generations of the same upload one at a time. | Add a child, choose Play with default, and open a game. Return to the caregiver profile and upload a test photo. Regenerate from that upload without selecting a new file. Confirm that only the current result can be approved, then save it and verify that the source photo and discarded previews are deleted. |

### Photo and profile data

- Limit the pilot to the data needed for the invitation, caregiver account, child profiles, and avatar flow. Use internal profile IDs and optional nicknames. Keep photos, previews, and avatars private to the household.
- Before enabling real uploads, document what the browser, hosting service, and image processor receive, where they store it, and how deletion works. Include file metadata, session identifiers, logs, existing external font requests, retries, and backup retention. Use test images to verify the lifecycle. Choose a processor whose terms and settings support the intended use and retention, including excluding independent reuse or training on uploaded photos.
- Confirm which U.S. children's privacy obligations apply to the implemented data flows and implement the required notices, consent, and access and deletion procedures before collecting real data. FTC guidance distinguishes information supplied by adults in a caregiver-only area from information collected during child play. The password protects caregiver controls. Any applicable consent verification is a separate requirement. [FTC COPPA FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions), [Current COPPA Rule](https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-312)
- Keep pilot accounts usable after the playtest. Handle profile and account removal through the caregiver's deletion request email. The founder verifies and fulfills the request and confirms when it is complete. Collect playtest feedback from caregivers through observation and follow-up without building a child analytics system for the pilot.

## Build sequence

1. **Adapt the games.** Reuse the current browser app and game logic. Implement the learning examples and feedback, then verify independent navigation on a family tablet with the default character.
2. **Add household access.** Build private invitations, shared caregiver sign-in, password-protected caregiver profile, child profile selection, and removal request emails. Verify access boundaries before connecting an image processor.
3. **Add the avatar flow.** Implement generation, caregiver approval, private storage, character rendering during play, and cleanup. Verify success, replacement, deletion, and failure with test images before accepting photos from families.
4. **Run the pilot.** Invite families after verifying the build criteria below. Use what caregivers and children do to choose the next product and learning improvements.

The [household playtest setup](../README.md#household-playtest) uses the existing browser games, server-side sessions, and SQLite for invitations, accounts, child profiles, preferences, and approved avatars. Deletion requests use a configurable SMTP relay with a local email outbox for testing. The [avatar flow](../README.md#avatar-generation) supports local sample illustrations and OpenAI Images Edits on a verified Zero Data Retention project for live generation. Draft photos stay in server memory until approval, discard, deletion, or expiration.

## Acceptance criteria and playtest

### Build ready for invitations

| Area | Acceptance check |
| --- | --- |
| Invitation and profiles | A caregiver can accept a private invite, sign in, and create two child profiles. Each can be selected visually on the same tablet and displays the right character. |
| Caregiver access | Opening the caregiver profile requires the parent password. A child session cannot reach profile or avatar management or read another household's images through the browser or a direct request. |
| No-photo path | A caregiver can choose Play with default during setup. The child can choose, play, replay, and leave each of the five games on a touch tablet. Each game has a named learning goal and the agreed visual feedback or open-ended behavior. |
| Photo path | A caregiver can upload a test photo, preview one illustration at a time, regenerate, and approve the illustration. The approved avatar appears in all five games and survives refresh. The original is deleted after the avatar is saved. |
| Replacement and deletion | Failed generation leaves the prior character usable. A saved replacement supersedes it. Deletion restores the default, removes saved versions, and prevents an in-flight render from restoring a deleted avatar. |
| Profile and account removal | A caregiver can request either kind of removal from their protected profile. The pilot owner receives the email and can verify and complete the requested removal. |
| Continued access | Enrolled families retain access when the observation window closes. The caregiver can still sign in and manage the child's avatar. |

### Signals to observe

| Signal | What to watch for |
| --- | --- |
| Independent play | After the caregiver sets up the tablet, can the child pick an activity, understand the first action, recover from a mistake when relevant, and return to the menu? Note where the child asks for help or gets stuck. |
| Voluntary return | Does the child ask for Beach Day or choose it again on a different day? For children with an avatar, note whether they recognize themselves and whether they bring it up while playing. |
| Skill use away from the screen | Ask the caregiver to observe one everyday task linked to a game the child played. Note what the child tried and how much prompting they needed. |

Start with one observed session and a caregiver follow-up after roughly a week. If practical, invite six to eight families across ages 3–5. Treat this small friends-and-family pilot as directional evidence. Look at all three signals together, with independent play and educational value guiding what earns further investment.
