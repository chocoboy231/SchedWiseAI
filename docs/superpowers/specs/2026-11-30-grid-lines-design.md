# Time labels on the grid's lines — short design

**Date:** 2026-11-30. **Branch:** `grid-lines` (from `main` 72747b4). Piece 1 of four (order: 1 grid lines, 4 subject in requests, 2 ID numbers and accounts, 3 locked schedule and new teachers).

**Why:** the user's words: "one member is timed in 7:00 - 8:30, but the cell only reaches to 8:00 so its a bit off". A card does cover its three half-hour rows, but each time label is written inside its row, below the line it names. So the last label beside a 7:00–8:30 card is 8:00 AM, and the card also stops a few pixels before its lines.

**Approaches** (the user approved 1):
1. **Labels on the lines, as in a calendar.** Each label sits on the line it names, the last line is labelled 8:30 PM, and each card runs from its start line to its end line.
2. Ranges in every row ("7:00–7:30"). Rejected: twice as much text, and harder to read.
3. One row per period. Rejected: it loses the half-hour lines.

**Design:**
- In the Weekly Grid, every time label (7:00 AM, 7:30 AM … 8:00 PM) is centred on its line, and a last label, **8:30 PM**, is on the bottom line. The first label has room above it, so the header does not cover it.
- A card starts on the line of its start time and ends on the line of its end time (a thin gap of about a pixel keeps neighbouring cards apart).
- *(My call:)* the P1 … P9 marks stay in the Time column, just under the line their period starts on; the lines between periods are a little darker than the half-hour lines, so the end of a class is easy to follow across the grid.
- Nothing else changes: side-by-side cards, the time in each card, "Moved", clicking to edit, the filters, a Faculty Member's own grid, Sunday, sideways scrolling. Printing does not change: on paper the grid has one row per period, named by its whole time (7:00–8:30 AM).

**Checked by:** an in-app check, written first and seen failing on the version before. It measures, on the real page, that every label's middle is on its line, that the last label is 8:30 PM on the bottom line, that the first label is fully visible, and that every card starts and ends within 2 px of its lines. Also on a school-sized grid (153 teachers, 624 classes), as a Faculty Member, and that the printed pages are the same as before.

**Checked (2026-11-30), in a real browser (headless Edge) on throwaway servers:**
- The check failed on the version before for the right reasons (27 labels, each 12 px below its line; every card 6.5 px short at both ends) and passes now: 19 of 19 on the expanded sample (all courses, and one section).
- Found by looking at the picture, not by the first numbers: with the labels lifted out of the flow, the Time column shrank to 46 px on a busy grid and the labels covered Monday's cards. A check for it was added and seen failing; the column keeps 96 px now.
- A school-sized grid (576 cards from the college workbook) and a Faculty Member's own grid: 19 of 19.
- Printing: the 20 checks of the printed pages (landscape, every class once, no overlaps, section timetables, By Faculty and Reports upright) pass as before.
- Suites: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 79, and `tests/run.html`; `app.js` rebuilt and up to date.
