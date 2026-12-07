# Pop-ups on Class Schedules, and one page for teachers (design)

Agreed with the user on 2026-12-07, two days before the final defense. Built on branch `worktree-overview-popups`
from main 8bfda15; main stays the presented version until the user says merge.

## Why

The Super Admin's Class Schedules page is long: the Excel importer opens its steps inside the page, "What changed in
this update" is a big box, and the GA chart is a wide block. Teachers have the same request window behind four
buttons, and a Class Schedules page that repeats what their Overview shows.

## Super Admin (everyone who sees Class Schedules)

- **Excel importer:** the card "Set up with your school's data" stays small. "Upload school data" opens steps 1–3
  (template, upload, check, replace) in a pop-up. Same for IT staff, whose card is in Settings.
- **What changed in this update:** one line on the page ("This update moved 4 classes.", a warning when an approved
  request still clashes) with "See what changed", which opens the full list in a pop-up. Deans and Program Chairs
  get the same, as they share the page.
- **GA chart:** a compact card, "How the AI improved this schedule": the best and average scores (first → last),
  how many generations ran, a smaller line chart with its legend, and "How to read this chart". No Hide/Show button.
  **Not a pie:** the chart shows the score rising over the generations; a pie shows parts of one whole. The user
  was told and went ahead without it; a donut of "classes on preferred days" can be added later if wanted.

## Faculty Member

- **Menu:** Overview and Settings. Class Schedules is no longer a page for teachers (the permission table).
- **Overview, top to bottom:** greeting with the only "Request Availability Change / Leave" button; the notice;
  "This week" (left) and "Next class" (right, still the wide one); "My requests" and "My details" (no buttons);
  "My week" (kept as it is).
- **My week's button** is "View My Full Schedule" (was "Open Class Schedules"; "This week" loses its button of that
  name). It opens a pop-up, "My Full Schedule", with what Class Schedules showed a teacher: Weekly Grid and
  My Schedule tabs (the class codes with Copy buttons live there), what changed (in the window, not a second
  pop-up), the approval status, Export CSV and Print / Save PDF.
- **Search** ("Search my classes...") opens the same window on My Schedule.
- **Printing** from the window prints only the grid (landscape), not the Overview behind it.
- **"My Availability & Leave"** goes: My details shows the unavailable times, My requests each request and status.

## Approaches considered

1. Pop-ups using the app's own `Modal` and moving existing parts (chosen: least new code, same look).
2. A new Overview section with the whole grid inline (the first proposal; the user preferred keeping the
   My week strip and a pop-up).
3. Re-styling the cards side by side (more layout work, no gain the user asked for).

## Left to the builder

Wording of the one-line update summary, the card's exact layout, and the print rules that turn the pop-up into the page.

## Costs the user knows

The video script pictures and the testing guide show the old screens. The Railway site runs its own branch.
