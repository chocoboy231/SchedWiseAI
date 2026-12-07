# Class Schedules: timetable on the left, cards on the right (design)

Date: 2026-12-07. Status: approved by the user ("proceed"). Size: a small change (one page; it mostly moves parts that exist).

## Why

The user's request: turn the Excel importer "in card form", turn "What changed in this update" into a pop-up, and turn the AI chart "into a pie chart" in card form.
The first redo (main f305357) kept everything as full-width strips above the timetable and put the importer itself in a pop-up.
The user said that is "not what i imagined". From three mockups they picked **B**.

## Approaches (mockups shown 2026-12-07)

- **A:** a row of four cards above a full-width timetable. Everything is on one screen, but the cards and the pie are small.
- **B (picked):** the timetable on the left, the four cards stacked in a column on the right. The timetable comes first and the status and Approve stay in view, but the timetable gets narrower.
- **C:** the cards on their own "Summary" tab. The cards are roomy, but the timetable is a click away.

## What gets built

The layout applies to everyone who sees the whole timetable: the Super Admin, Deans and Program Chairs.

- **Above both columns:** the "a change is waiting" banner, as today.
- **Left column:**
  - the Weekly Grid / By Faculty tabs, with Class codes…, Schedule history (N), Export CSV and Print / Save PDF beside them;
  - the Online/Laboratory key;
  - the course and section bar;
  - the conflict bar;
  - the grid, or the By Faculty list.
- **Right column** (about 18rem wide), top to bottom:
  1. **Schedule status.** It holds:
     - Full Regenerate;
     - the approval badge, with who approved, when, and the comment;
     - Conflict-free or "N conflicts", and the over-maximum, removed and waiting chips;
     - "Score 96.4 after 120 generations". A Dean or Program Chair sees their department and its class count instead.
     - While the schedule is pending: the comment box with Approve and Reject. Once approved: Unlock….
  2. **How the AI did.** Super Admin only; a department view does not show it, as today.
     - A pie of the placed classes: on the teacher's preferred days, and on other days, with counts and percentages. It uses the existing PieChart.
     - "See the learning curve" opens today's chart card in a pop-up.
  3. **What changed.** Only after an update or Give classes, as today.
     - How many classes moved and how many stayed, or "N classes given to X".
     - The clash warning.
     - "See what changed" opens today's pop-up.
  4. **Excel importer.** Super Admin only. It holds:
     - what is loaded now;
     - a drop area: drop the filled .xlsx on it, or choose the file;
     - Download blank template and Download current data.

     Once a file is read, its check opens in a pop-up: the errors, the warnings and "Replace my data with this file". Then "Replace your data?" opens, as today.

Other places:

- **IT staff's Settings:** the same importer card, full width.
- **"Upload school data" buttons elsewhere** (the Overview, the sample-data banner, the "needs a workbook" note): they open Class Schedules and move the focus to the importer card.
- **Windows under 1280 px wide:** the cards go under the timetable, in one column.
- **Printing:** the cards never print, and the timetable prints full width, as today.
- **A Faculty Member's My Full Schedule window:** unchanged, with no side column.

## Constraints

- **Unchanged:** the permissions, which stay in the accounts.js table. Nothing new is saved and the server does not change.
- **Preferred days:** the pie and the AI count them the same way, through one helper in engine.js that both the fitness and the card use. A teacher with no preferred days has every day preferred (the importer's rule), so their classes count as on preferred days.
- **Where the work happens:** main stays the presented version. The work happens on a branch, and commit and merge happen only on the user's word.

## Non-goals

- No change to the grid itself, the Overviews, Conflict Detection or the teacher's window.
- No new tabs, and no button to hide the column.

## Calls made without the user (please check)

1. **The importer's check opens in a pop-up.** A file's errors (up to 19 in the test workbook) do not fit a narrow column.
2. **Deans and Program Chairs get the same layout,** with only the cards they may use: Status (no buttons) and What changed.
3. **Full Regenerate moves into the Status card,** at the top right, where the mockup had it.
4. **The timetable may scroll sideways on the user's screen.** The screen is 1536 px wide, so the timetable gets about 890 px. Mon–Sat fit at their smallest. A period with several classes side by side makes it scroll sideways inside its box, which can already happen today. The browser check measures this.

## Left to the builder

- **Look:** spacing, icons and the cards' styling, following the app's look (white rounded cards, amber buttons).
- **Tests:**
  - the preferred-day helper in tests/engine.test.js;
  - all 356 tests stay green.
- **Docs:** the README and TESTING_GUIDE steps that describe this page.
