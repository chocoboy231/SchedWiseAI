# Printing the weekly grid on landscape paper — short design

**Date:** 2026-11-30. **Branch:** `print-grid` (from `main` 3135904).

**Why:** Class Schedules → **Print / Save PDF** cuts the weekly grid off on the right. A day column is at least 140 px wide, so the grid is 1,000 px wide. It sits in a box that scrolls sideways (`overflow-x-auto`), and a scroll box is clipped on paper. In a test print (A4 upright, 100%, headless Edge) it showed Monday to Thursday and a sliver of Friday. The line with the conflict badge, the fitness score and the **Full Regenerate** button prints above the grid; the banners, the "What changed" panel, the approval panel, the chart and the filters are already screen-only.

**Approaches:**
1. **Landscape, fitted to the page** (the user chose this). The week stays on one sheet, at close to normal text size.
2. Upright in two halves (Monday–Wednesday, Thursday–Saturday): twice the pages, and days cannot be compared side by side.
3. Everything on one upright page: about 7 px text, too small to read.

**Design:**
- While the Weekly Grid is open, printing uses landscape paper with 10 mm margins (`@page { size: landscape }`, so the person's own paper size, A4 or Letter, is kept). The section timetables, By Faculty and the Reports pages print as before.
- On paper the grid is drawn separately (`WeeklyGridPrint`): one row per period, Monday to Saturday across (there are no classes on Sunday), each class a card with its time, columns sharing the page's width, a card never split, the header repeating on each page. It exists only while the browser is printing (`beforeprint`, drawn at once with `flushSync`), so a big timetable is not drawn twice on screen; the screen's half-hour grid is unchanged. *(Found while building:)* a cell that covers the three half-hour rows cannot grow when a card moves to the next page, so cards slid under the next period's and were hidden on busy pages. A plain row per period does not have that problem.
- The status line with the **Full Regenerate** button is left off. *(My call:)* its useful part moves into the printed heading as text: the approval status, and "N conflicts remaining" when there are any, so a printed timetable never hides that it is unfinished. The heading also appears for all courses ("Class schedule — all courses") and for a Faculty Member ("Class schedule — their name"); today only a chosen course or section has one.
- Nothing changes on screen.

**Checked by:** a print check written first and seen failing: at the width of a landscape A4 sheet and a landscape Letter sheet, every day column, Sunday included, lies inside the page, no card is wider than its cell, and only the heading and the grid are visible. Then real PDFs (A4 and Letter) of the school-sized and the one-section grid: page orientation, every day present, no card split. Also that the section timetables and Reports stay upright, which I had not yet printed.

**Checked (2026-11-30):**
- The print check failed on the old version (no landscape, the right side cut off, the buttons and status line on paper, no heading) and passes now, at the widths of landscape A4 and Letter. The time column first spilled into Monday ("11:30 AM-1:00 PM" needed 96 px of 81); it is 12% wide now and fits.
- Real PDFs (headless Edge): the school-sized grid (624 classes) prints on 13 landscape pages, A4 and Letter, every class title exactly once and no text on top of other text. The first design had 32 and 38 overlapping pairs of lines; the checker that found them reads the text positions from the PDF.
- The app itself printed by a real headless browser against a throwaway server (20 checks): all courses, one section (one landscape page, its heading), By Faculty, Reports and section timetables (upright as before), a schedule with conflicts ("⚠ 1 conflict remaining in the schedule"), and a Faculty Member's grid (headed with the teacher's name, only their own classes, no conflict note). Pressing **Print / Save PDF** draws the paper grid in the same moment (624 cards) and the screen grid returns, without React errors.
- On screen nothing changed: the earlier grid check still passes (624 cards).
- All suites: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 79, and `tests/run.html`; `app.js` rebuilt and up to date.
- Not tested: printing from Chrome, Firefox or Safari (Chrome uses the same engine as Edge). A browser that does not read `size: landscape` from CSS would print upright. Measured only, at the width of upright A4 paper: every column is on the sheet, and the times wrap instead of spilling over (they first spilled by up to 22 px). In the print window a person can also pick Landscape.
- Noticed, not changed: the section timetables' "11:30 AM-1:00 PM" just touches its column's line; the teacher names under the Reports bar chart run together when there are many teachers.
