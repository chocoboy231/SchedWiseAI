# Class times in the weekly grid — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** In Class Schedules → Weekly Grid, every class card shows its time and covers its whole period; classes in the same period sit side by side on screen and stack when printed.

**Architecture:** only the Weekly Grid in `SchedulesPage` (`app.jsx`) and one print rule in `styles.css` change. The grid already spans each period's three half-hour rows with one cell (`rowSpan`). Its list of cards turns from a column into a row, each card the full height and at least 120 px wide, with the time (`slot.time`) as its first line.

**Spec:** `docs/superpowers/specs/2026-11-30-grid-class-times-design.md`

## Global constraints

- Nothing else changes: the colours, "Moved", clicking to edit, the filters, the Faculty Member's own-classes view, and the section timetables for students.
- The time text is the slot's own (`E.buildTimeSlots()` → `time`, e.g. "2:30-4:00 PM").
- `app.js` is rebuilt with `tools/build.html` and checked up to date. Existing suites stay green.
- Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. **A school-sized grid** (153 teachers, 624 subjects, about 11 classes per period and day) still draws, and scrolls sideways.
2. **Printing** stacks the cards and keeps them inside the page.
3. **The Faculty Member's grid** (one class per period) looks as before, plus the time.

---

### Task 1: The grid

- [x] In-app check (written first, run on the current version: it fails). With the expanded sample generated, in the Weekly Grid:
  - every card's text includes the time of its period;
  - every card is as tall as its period's cell (within 14 px for padding);
  - cards in the same cell share the same top.
- [x] Implement in `app.jsx` (the grid's cell list and card), and a `@media print` rule in `styles.css` that stacks them.
- [x] Run the check: green. Then on a school-sized sample: green, and the grid scrolls sideways.

### Task 2: Build, docs, regression

- [x] Rebuild `app.js`; the build page says it is up to date.
- [x] README, Features (AI Schedule Generation): the weekly grid's cards show their time, side by side when they share a period.
- [x] `docs/TESTING_GUIDE.md`: a new test in B for the times and side-by-side cards; the totals.
- [x] All suites; `tests/run.html`.
- [ ] Ask the user for "commit and merge it".
