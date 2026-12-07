# Pop-ups and the teacher's one-page Overview: implementation plan

**Goal:** the Class Schedules pop-ups (importer, what changed), the compact GA card, and a teacher's Overview that
replaces their Class Schedules page with a "My Full Schedule" pop-up.

**Spec:** `docs/superpowers/specs/2026-12-07-popups-and-teacher-overview-design.md`

**Architecture:** only the existing pieces: `Modal`, `SchedulesPage`, `SchoolDataCard`, `UpdateSummary`,
`ConvergenceChart`. The window renders the same `SchedulesPage` element the page uses. No new dependency.

## Global constraints

- Branch `worktree-overview-popups`; nothing is committed, merged or pushed without the user's word.
- Never touch `data\schedwiseai.db` or the user's server on port 8080; browser checks use a temporary database.
- Made-up sample data only. `app.js` is rebuilt from `app.jsx` with the same Babel settings as `tools/build.html`.

## Review focus

1. Printing from the window: only the grid, landscape, nothing of the Overview, no cut-off box.
2. A teacher with no schedule yet, or with no classes: no broken window, no dead button.
3. Esc and the backdrop close only the top pop-up (importer → "Replace your data?").
4. A Super Admin after replacing data: the importer pop-up closes (the shell already folds it).
5. Deans and Program Chairs: same line and pop-up for what changed; their page otherwise unchanged.

### Task 1: Teachers lose the Class Schedules page

- Test: `tests/accounts.test.js` expects `pages("faculty")` to be `"dashboard settings"`; run, watch it fail.
- Code: `accounts.js` faculty row `pages: ["dashboard", "settings"]`; run `node tests/accounts.test.js` → 69 passed.

### Task 2: Super Admin pop-ups (app.jsx)

- `SchoolDataCard`: the steps render inside `<Modal title="Upload school data" wide onClose={onToggle}>`; the header
  button always reads "Upload school data".
- `UpdateSummary` gets `inWindow` (no card, no heading); new `UpdateSummaryLine` (one sentence, clash warning,
  "See what changed" → `Modal` with `UpdateSummary inWindow`). `SchedulesPage` shows the line when `seeWhole`,
  the card otherwise.
- GA card: title "How the AI improved this schedule"; numbers column (`ConvergenceCaption` reshaped) beside the
  legend and `ConvergenceChart height={120}`; `showChart` state removed.

### Task 3: The teacher's Overview and window (app.jsx, styles.css)

- Shell: `myScheduleOpen` state; the `SchedulesPage` element kept in `schedulesPage` and rendered by the page and by
  `<div className="print-window"><Modal title="My Full Schedule" wide="table">` after `<main>`, which gets
  `no-print` while the window is open. Search: `setScheduleTab("faculty")` and open the window.
- `FacultyOverview`: This week | Next class (`lg:grid-cols-[1fr_1.55fr]`), then My requests + My details, then
  My week with `action={hasSchedule ? "View My Full Schedule" : null}` → `onOpenMySchedule`. Panel buttons and
  WeekSummary's button removed. `MyAvailabilitySection` deleted with its two uses.
- `Modal` header `no-print`; styles.css print rules make `.print-window`'s backdrop and dialog plain blocks.

### Task 4: Build and check

- Rebuild `app.js`; run all six `node tests/*.test.js` (80, 46, 12, 69, 10, 139 passed).
- Browser, temporary server and database: Super Admin (importer pop-up and its confirm, update line and pop-up,
  GA card), teacher (Overview order, one request button, window tabs and codes, search, print simulated with
  the print rules applied). Downloads folder count unchanged.
- Update the README and testing guide lines that describe the changed screens.
