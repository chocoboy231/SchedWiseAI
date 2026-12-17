# Plan: calmer Faculty, Subjects, Departments and Reports

Design: `docs/superpowers/specs/2026-12-17-calmer-faculty-subjects-departments-reports-design.md`.
Branch `worktree-calmer-lists` in `.claude/worktrees/calmer-lists`, based on `main` 7bc478b.

Each task ends with the suites green and a commit on the branch (only after the user's go-ahead to build). `app.js` is rebuilt after `app.jsx` changes, never edited by hand.

## Task 1: Departments for Deans and Program Chairs

- `accounts.js`: add `"departments"` to `DEPARTMENT_ROW.pages` (after `rooms`, keeping `PAGES` order).
- `tests/accounts.test.js` "each role sees only the pages it needs": the chair line gains `departments`.
- `app.jsx` (page switch near `onPage("departments")`): pass `department={chair ? chair.department : null}`.
- `DepartmentsPage`: with a department, use only the subject areas of the sections it receives (`sections.map(s => s.requiredSpecialization)`), not every teacher's areas.
- Check the Dean/Chair Overview "Open departments" link now lands on a page they can see.

## Task 2: Faculty cards (`FacultyPage`, `FacultySummary`, `FacultyProfileModal`)

- Replace the summary cards with one row of chips (`FacultySummary` becomes the chip row; keep its `pick` logic and counts).
- Move Subject area / Teaching time / Employment / Load status / Sort into a `FiltersModal` (small shared pop-up, reused by Subjects). Search box stays on the page.
- Replace the table with a card grid; the card reuses `LoadBar`, `EmploymentPill`, `SharedBadge`, `initials`.
- Header: `More` menu (Upload from CSV, Download CSV with today's columns) beside Add Faculty, instead of `TableShell`.
- `FacultyProfileModal`: optional `actions` row (See schedule, Give classes, Edit, Delete; Edit/Delete not for Shared).
- Dean/Chair: the note box becomes the header's subtitle line.

## Task 3: Subjects board (`SubjectsPage`)

- Group `shown` sections by program + subject code + year level into subjects; columns by year level (+ "Other" when needed).
- Search box (code, name, section) and the Filters pop-up (School Year, Program, Category).
- Prerequisite issues: one orange line + pop-up with today's list.
- `SubjectModal` (new, small): shared details + one row per section with today's per-section fields and Edit / Delete.
- `More` menu: Upload from CSV, Download CSV (today's columns), Class codes.

## Task 4: Department cards (`DepartmentsPage`)

- Three tiles, then cards sorted problem-first; status from `computeAllDepartments` issues.
- Card pop-up: per-teacher bars (today's `BarChart` data) and statuses, plus the issue texts as "What to do".
- Download CSV in the header (today's Department Summary columns).
- Remove the issues box and the expandable table.

## Task 5: Report tabs (`ReportsPage`)

- Tabs (same look as Class Schedules' tabs); one `ReportCard` visible on screen.
- All four rendered; inactive ones get a screen-only hide class that the print CSS (`styles.css` `@media print`) shows, so Print still prints all four.
- Conflict counts as a two-column table.

## Task 6: Finish

- Rebuild `app.js` (same Node build as the last rounds, matching `tools/build.html`).
- `docs/TESTING_GUIDE.md`: sections A, E, F, H, J; update the total.
- Run all six suites.
- Browser check on a trial server (port 8095, temp database) as Super Admin and as a Dean: chips, filters, pop-up actions, CSV, print preview, a Dean's Departments shows only their areas, no console errors. Stop the trial server and delete its files.
- Update the "Where the work stands" section of `AGENTS.md`.
