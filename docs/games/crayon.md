# Crayon

**Snapdly private pilot · Age four · Implementation requirements**

Crayon is open-ended art in the Beach Day unit. The child picks a picture, makes any marks they like and decides when it is finished. On the shell page, an optional illustration invites the child to look at a detail in nature. An observer can see whether the child chooses a detail and expresses it through drawing, pointing or conversation. The app measures visits and foreground time.

## Gallery and drawing

Open directly to an illustrated gallery with all eight scenes available on the first visit. Use the existing sun, crab, sandcastle, fish, starfish, boat, shell and bucket illustrations. Thumbnails must distinguish the subjects at landscape tablet size. Each page has recognizable outlines and broad areas for drawing.

| Action | Required result |
| --- | --- |
| Choose a picture | Open a clear page with the first crayon selected. Use the scene’s palette and indicate the current tool visibly. A single tap on the canvas leaves a dot. Dragging draws one continuous stroke beneath the outlines and across region boundaries. Drawing is silent. |
| Draw, erase or undo | Follow one primary contact at a time. On lift or cancellation, end that stroke at its last received point. A later touch starts a separate stroke. Erase removes the child’s marks under the finger. Undo reverses one completed drawing or erase gesture in reverse order. Disable Undo when empty. Choosing a color exits erase mode. Preserve alignment of marks and outlines across a resize or return to landscape. |
| Tap the child’s character | Briefly highlight a crayon and the canvas together. The child can draw immediately. A repeated tap can replay the cue. The cue adds no marks and leaves the selected tool unchanged. Both the approved and default characters support it. |
| Inspect the shell | Show an illustrated scallop-shell detail with visible ridges beside the shell page, behind an optional shell thumbnail. Tapping the thumbnail opens the enlarged detail and an obvious close control returns to drawing. Preserve the marks, tool and undo history. Free drawing, including on this page, requires no use of the reference. |
| Open the gallery during drawing | Closing the gallery or choosing the same unfinished picture resumes that page with its marks, selected tool and undo history. Choosing a different scene discards the unfinished page and opens a clear new one. After a finish, **Pick a picture** opens the gallery. Choosing any picture, including the one just finished, starts fresh. |
| Leave or interrupt | **More games** returns to the games menu. Leaving Crayon, switching profiles or terminating the app ends the visit and discards unfinished drawing state. Backgrounding and foregrounding the same running app restores the page and tool state. A new visit opens the gallery. |

Use understandable pictures on actionable controls, including a save icon for **Done**, with accessible names and selected/disabled states. Keep the controls and shell reference outside the drawable area. All required actions and feedback are available with sound off. The child never has to read, select a difficulty, follow a suggested color, or pass a drawing test.

## Finish, save and replay

**One full Crayon activity is one page the child explicitly finishes with Done.** A blank page, a partly colored page, and a page with free marks outside the lines all qualify. Changing scenes, closing the app, returning to Games or simply opening the gallery does not finish a page.

On the first Done tap, freeze the rendered page and commit the completion receipt to the protected local queue. Use a unique opaque page ID for the receipt and file. Retain the original Done time for retries. Duplicate taps, re-entry to a finish screen, interrupted work and retries reuse that ID. A fresh page receives a new ID, including when the child chooses the same scene twice.

1. If the receipt write fails, retain the frozen page and its ID in memory and offer **Retry finish** or **More games**. Show the finish screen and initiate the PNG save only after a confirmed durable receipt. A retry checks that ID for an existing receipt before inserting, including when the previous write result was uncertain. Leaving before a receipt was committed discards the pending page without producing a PNG or report.
2. Once the receipt is committed, show **Pick a picture** and **More games** and initiate one local PNG save. A PNG failure can be retried independently and leaves the committed completion valid for reporting.

- Save one PNG of the page with its background, remaining marks and outlines at the drawing surface’s native resolution and aspect ratio. Exclude controls, avatar, shell reference, names and identifying metadata. The child can finish offline.
- On both installed tablet platforms, one tap saves automatically to the active profile’s on-device Snapdly **Downloads** area. A signed-in caregiver can open that area on the same tablet and save a copy to a destination they choose. Child play has no external share sheet or Photos access prompt. No drawing file is sent to the web portal, email, models or backend.
- Write the PNG to a temporary file and expose the completed file only after the write succeeds. If saving fails, show a quiet failure state with **Retry save**, **Pick a picture** and **More games**. Retain the frozen image for retry while that finish screen remains open. Retry the same filename. Leaving after a failure discards the failed image and any partial file. A saved completion receipt still produces its report. On restart, remove incomplete temporary files.
- Keep app-managed drawings private to that profile on that tablet and exclude them from device cloud backup. A caregiver can delete an individual local download. Clear app-managed copies when the profile or household is removed or its local session is cleared, including verified revocation on reconnect. A caregiver-exported copy belongs to the caregiver at the destination they chose.

## Visits, reporting and offline sync

Crayon’s two learning-report measures are **visits opened** and **time visible in the foreground**. For example, “Opened Crayon 3 times for a total of 12 minutes.” Reading, coloring and idle time cannot be distinguished by these measures. Do not assign a skill score, label play independent or assisted, or infer what the child drew, observed or learned.

| Record | Counting rule |
| --- | --- |
| Visit | Open one stable visit ID when the child enters Crayon from Games, including visits that end in the gallery. Pages, the reference, finish screens and foreground returns in that visit share this ID. Store the child profile, activity, visit ID, original start instant and accumulated foreground duration. |
| Foreground time | Count time while Crayon is visible in child play, including the gallery, a still canvas, the optional reference and the finish screen. Pause in the background or when another app, the lock screen or caregiver controls take over. Checkpoint on pause, exit and completion and periodically while visible. A process kill closes the visit at the last durable checkpoint. Never charge the intervening wall-clock gap. Split accumulated time at household-local midnight for date-filtered reports and count the visit opening on its start date. |
| Full-activity receipt | Persist the opaque page ID, visit ID, profile and activity IDs, and original Done time for report generation. This administrative receipt establishes that the child chose Done. It carries no scene selection, reference or hint usage, colors, strokes, coordinates, drawing image or achievement score. No separate page, drawing or tool events are collected. |
| Sync and reports | Keep receipts and visit snapshots in the profile’s protected local queue. Validate the device session before uploading on reconnect. Deduplicate a receipt by profile, activity and page ID. Merge cumulative visit snapshots by visit ID using the highest recorded duration for each play date. Keep distinct visits from both tablets. Discard queued records and clear the revoked local session before upload when the device has been signed out. |

Apply the [shared report requirements](../product-mvp.md#parent-briefs). A synced receipt creates one static activity report and one emailed sign-in link per page. The report can say the child chose Done and give a fixed invitation to look at a shell or leaf together. Live and weekly learning summaries use the two visit measures. A weekly summary includes gallery-only visits. Show synced evidence within the shared 60-second live-update window. Offline records retain the original play date and previously issued static reports stay fixed. Child-by-child report access, consent, retention and removal use the [shared product requirements](../product-mvp.md). The app keeps drawings out of assessment, logs and telemetry.

## Acceptance checks

Run the interaction and export checks on installed iPad and Android tablet builds in landscape.

| ID | Test | Expected result |
| --- | --- | --- |
| CR-01 | On a new profile, choose each of the eight thumbnails. With sound off, tap, drag, switch colors and draw across a boundary. | Every scene opens with a crayon selected. Dots and strokes appear immediately beneath the outlines, with no prerequisite or scoring. |
| CR-02 | Draw two strokes, partially erase a stroke, undo twice, change color and draw again. Cancel a drag and touch elsewhere. Resize the surface. | The first Undo restores the erased section. The next removes the last drawing stroke. The new mark uses the chosen crayon. The canceled drag ends cleanly and the outlines stay aligned. |
| CR-03 | Tap both avatar variants, open and dismiss the shell reference and reselect the current unfinished scene. Then choose a different scene. | The cue preserves the tool, marks and undo history. The shell can be inspected or ignored. Only the change to a different scene clears the unfinished page. |
| CR-04a | Finish a blank page and a partly erased drawing, double-tap Done on each, and replay the same scene. Force a receipt write failure on the next page. Retry after space becomes available. Also simulate a committed write whose success response was interrupted. | Successful pages each have one receipt and one PNG with the final marks and outlines. The failed write keeps the frozen page and offers Retry finish without a completion acknowledgement, PNG or report. A retry reuses the ID and original Done time. Both the definite and uncertain failure cases lead to exactly one committed completion. Leaving before a successful commit produces none. |
| CR-04b | Commit a receipt, then force the PNG write to fail or stop midway. Retry after freeing space. Separately leave from the failure state. | The finish screen remains available and the committed receipt produces one report after valid sync. Retry save uses the same filename, creates one intact PNG in the caregiver’s on-device Downloads area and creates no new receipt. Leaving cleans up partial files and the next page is clear. |
| CR-05 | Open Crayon, finish two pages, leave to Games, then visit the gallery alone. In one visit spend 30 seconds in the gallery, 60 seconds drawing, 20 seconds on the finish screen and two minutes backgrounded. | That first visit contributes one open and 110 seconds. The gallery-only visit adds one open. There are exactly two activity reports for the two finished pages. Check the protected report link, duplicate delivery suppression and absence of page content from the backend. |
| CR-06 | Disconnect after opening Crayon, draw and finish, leave the game, reconnect and interrupt upload. Repeat with a remotely signed-out device and with an independent visit on another tablet. | Valid play syncs once under the original child and date. A held or retried visit snapshot cannot double its duration. Both valid visits survive. A revoked tablet clears local session data before upload and generates no report from its queued receipt. Opening a different game offline follows the shared connection rule. |
| CR-07 | Background then return to an unfinished page. Separately kill and reopen the app, switch to a sibling and remove the first profile on reconnect. | The running page survives backgrounding with no extra open. A new process starts fresh. The sibling cannot open the first child’s drawings or reports. Removed data, including app-managed PNGs on that tablet, is cleared under the shared removal rules. |

## Pilot observation

Watch whether a four-year-old recognizes a thumbnail, starts a mark without prompting, discovers the finish icon and chooses another picture or returns to Games. A child can use a shell reference, draw freely or finish a blank page. Ask the child to show a detail only if they want to share. Keep in-person observations separate from the two reported measures.

[Drawing state](../../crayon.js) · [Shared pilot requirements](../product-mvp.md)
