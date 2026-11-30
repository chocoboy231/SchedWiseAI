# Time labels on the grid's lines — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** In Class Schedules → Weekly Grid, every time label sits on the line it names and every card runs exactly from its start line to its end line.

**Architecture:** only the Weekly Grid in `SchedulesPage` (`app.jsx`) changes. Each half-hour row's label is drawn on the row's top line (absolutely placed in its cell); a thin row above the first line makes room for 7:00 AM, and a thin row below the last line holds 8:30 PM. The class cells lose their padding up and down.

**Spec:** `docs/superpowers/specs/2026-11-30-grid-lines-design.md`

## Global constraints

- Nothing else changes: side-by-side cards (at least 120 px wide), the time in each card, "Moved", clicking to edit, the filters, a Faculty Member's own grid, Sunday, sideways scrolling, printing.
- The label texts are the engine's own (`E.halfHourRows()` and `E.clockLabel`), never written by hand.
- `app.js` is rebuilt with `tools/build.html` and checked up to date. Existing suites stay green (56/20/6/28/10/79).
- Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. **A busy period taller than its three rows** (a long title that wraps in a 120 px card): the lines, labels and cards still line up.
2. **The first and the last label** are fully visible, not covered by the header or cut off at the bottom of the box.
3. **A school-sized grid** (153 teachers, 624 classes): labels stay on their lines and only the box scrolls sideways.
4. **A Faculty Member's grid** with few classes: free half-hours keep their height.
5. **Printing** is unchanged (same pages, same texts).

---

### Task 1: The grid

- [x] In-app check (written first; run on the current version: it fails). With the expanded sample generated, in the Weekly Grid, with `line(t)` = the top edge of the row that starts at time t:
  - every label of a half-hour row: |middle of the label − its line| ≤ 1.5 px;
  - a label "8:30 PM" whose middle is on the bottom edge of the last row (≤ 1.5 px);
  - "7:00 AM" starts below the header row and is fully inside the white box, and so is "8:30 PM";
  - every card: |top − line(start)| ≤ 2 px and |bottom − line(end)| ≤ 2 px;
  - the labels in order are 7:00 AM … 8:00 PM, 8:30 PM (28 labels), and P1 … P9 are there.
- [x] Implement in `app.jsx`.
- [x] Run the check: green. Then the earlier grid check (times in cards, side by side, "Moved" fits) and the school-sized sample.

### Task 2: Build, docs, regression

- [x] Rebuild `app.js`; the build page says it is up to date.
- [x] README, Features (AI Schedule Generation) and the `SchedulesPage` row: labels on the lines.
- [x] `docs/TESTING_GUIDE.md`, B11: what to expect now (cards run from line to line; the last label).
- [x] All suites; `tests/run.html`; the 20 checks of the printed pages from the landscape-printing feature. (A page-by-page comparison with main's is not possible: every generated schedule is different.)
- [ ] Ask the user for "commit and merge it".
