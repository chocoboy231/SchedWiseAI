# Class times in the weekly grid — short design

**Date:** 2026-11-30. **Branch:** `grid-times` (from `main` 3a7d674).

**Why:** on Class Schedules → Weekly Grid, a class card does not say its time, and when several classes share a period on one day they are stacked, so each card covers only part of its 1.5 hours. A class at 2:30–4:00 PM can look as if it ended at 3:15. The user wants every card to say its time and to be as long as its time on the grid.

**Approaches** (the user chose 1):
1. **Side by side, as in a calendar app.** Classes in the same period sit next to each other, and each card covers the whole period, lined up with the grid's time rows. A busy period makes that day's column wider, so the grid scrolls sideways more. The Course and Section filter keeps it compact: one section never has two classes at once.
2. Keep stacking, add the time only. Rejected: cards in busy periods would still look shorter than their time.

**Design:**
- Every class card starts with its time, as the app writes times elsewhere ("2:30-4:00 PM").
- The classes of a period sit side by side, each the full height of the period's three half-hour rows. *(My call:)* each card is at least 120 px wide; a lone class fills its cell as today.
- *(My call:)* **printing** stacks the classes again, so the printed grid keeps its old width (side by side, a busy day would need a column per class). Every card states its time, so the printout stays correct. The section timetables for students are unchanged: they have one class per period anyway.
- Nothing else changes: the colours, the "Moved" mark, clicking a card to edit it, the filters, what a Faculty Member sees.

**Checked by:** an in-app check, written first and seen failing on the version before. In the weekly grid, every card shows its period's time, every card is as tall as its period, and cards in the same period are side by side. Also checked on a school-sized sample (153 teachers, 624 subjects), and that printing stacks them.

**Checked (2026-11-30):**
- The in-app check failed on the version before (a card without its time; a 66 px card in a 150 px period; shared cards stacked) and passes now: on the expanded sample (48 classes), and on a school-sized one (153 teachers, 624 classes, all 54 periods shared, up to 13 classes in one). The grid is then 9,526 px wide and scrolls sideways inside its 696 px box; the page itself does not.
- One section's timetable (BSIT-2B): one card per period, each filling its cell; the grid keeps its old width (1,000 px).
- A moved class in a shared period: the "Moved" mark first stuck out of narrow cards (up to 25 px, 27 of 54 cases). Now it moves under the time when there is no room (no card overflows).
- Printing, in a real PDF (A4): the classes of a period are stacked again and each shows its time. **Found, not changed** (it was there before; the columns are as wide as before, 140 px a day): on portrait paper the printed grid is cut off at the right; at 100% scale on A4 it showed Monday to Thursday. A fix (for example printing the grid in landscape, scaled to fit) is for the user to decide.
- Suites: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 72, and `tests/run.html`, all passed; `app.js` rebuilt and up to date.
