# Printing the weekly grid on landscape paper — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Class Schedules → Weekly Grid prints on landscape paper with all days on the sheet, no buttons, a heading that says what it is and whether it is approved, and no card split across pages.

**Architecture:** `app.jsx` (`SchedulesPage`): an `@page { size: landscape; margin: 10mm }` style rendered only while `tab === "grid" && !printingSections`; `no-print` on the status row; the print-only heading for every view; marker classes on the grid (`grid-wrap`, `grid-table`, `grid-day`, `grid-sun`). `styles.css` (`@media print`): the rules for those classes and `break-inside: avoid` on `.grid-class`. `app.js` is rebuilt.

**Spec:** `docs/superpowers/specs/2026-11-30-print-grid-design.md`

## Global constraints

- Screen layout unchanged. Section timetables, By Faculty and Reports print as before.
- The heading's status text: the approval status (`Pending Review` when there is none) and, when there are conflicts, `⚠ N conflicts remaining`.
- `app.js` is rebuilt with `tools/build.html` and checked up to date. Suites stay green.
- Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. **The other prints are still upright** (section timetables, Reports): the landscape rule must not leak.
2. **A busy school-sized grid** (up to 13 cards in a period): every day on the sheet, no card cut in half.
3. **A Faculty Member's printout** and the **all-courses** printout have a heading.
4. **A schedule with conflicts** says so on paper.

---

### Task 1: The print

- [x] In-page print check, written first, run on the current version and failing: with the page's print rules applied, at landscape A4 and Letter widths: every day column inside the page, no card wider than its cell, only the heading and the grid visible.
- [x] Implement in `app.jsx` and `styles.css`.
- [x] The check passes; real PDFs (A4 and Letter; school-sized, one section, conflicts, a Faculty Member) looked at.
- [x] Section timetables and Reports printed to PDF: still upright, looked at.

### Task 2: Build, docs, regression

- [x] Rebuild `app.js`; the build page says it is up to date.
- [x] README (course and section schedules; AI schedule generation) and `docs/TESTING_GUIDE.md` (B10, B11, and L where printing is tested); `docs/VIDEO_SCRIPT.md` (the note about the cut-off).
- [x] All suites; `tests/run.html`.
- [ ] Ask the user for "commit and merge it".
