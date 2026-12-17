# Calmer Class Schedules (round 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Class Schedules page easier for non-technical Deans, Program Chairs and teachers: plain tab names,
a Class details pop-up, one "Print or download…" pop-up, side cards as accordions, and a day-by-day Faculty view,
without changing colours, icons, permissions or printouts.

**Architecture:** All changes are in `app.jsx` (`SchedulesPage`, `CourseViewBar` and the side cards it shows), plus
three small shared components next to `Modal`: `Accordion`, `PageHeader`, `MenuButton`. Existing behaviour (editing,
approving, printing, exporting) is reused as it is; only how it is reached changes. `app.js` is rebuilt once at the end.

**Tech Stack:** React 18 (UMD, no build step), Tailwind 3 (vendor), plain Node test scripts. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-calmer-ui-class-schedules-design.md` (approved 2026-12-17). The
clickable preview the user approved is `downloads/class-schedules-preview.html` (git-excluded; look, don't copy its
plain-JS code).

## Global Constraints

- Keep the colours (navy `#0b1d4a`, amber-400 main buttons, the class-card colours), the icons and every button's job.
- Printed output (Weekly Timetable print, section timetables, By-teacher print) must look as it does now.
- Tab names, exactly: Super Admin `Weekly Timetable` / `Faculty`; Dean and Program Chair `Weekly Timetable` /
  `My Faculty`; Faculty Member `Weekly Timetable` / `My Schedule`. The internal tab keys `"grid"` / `"faculty"` stay.
- "Weekly Grid" becomes "Weekly Timetable" everywhere user-facing and in comments; `README.md` is NOT edited (the user
  said not to for now).
- Faculty Members (teachers): their view stays as today except the tab rename and the Class details pop-up (no
  accordions, no day list, no PageHeader, no tool changes for them).
- Pop-ups use the existing `Modal`; no second modal component. No new top-level `const` that `engine.js` also has.
- Work in a worktree: `.claude/worktrees/calmer-schedules`, branch `worktree-calmer-schedules`, from `main` e3372ae.
  Commit per task with the user's git identity and NO Co-Authored-By line. Do not merge or push.
- Never touch `data/`. Trial server only: `node server/server.js --port 8095 --db <temp file>`, password (12+
  characters, generated, never printed) piped from an ASCII file via `cmd /c "... < pw.txt"` (twice for a new
  database), file deleted afterwards. Load a sample from Settings → Testing tools and Generate.
- Each behaviour change updates `docs/TESTING_GUIDE.md` in the same task.

## Review Focus

1. **Printing from the pop-up:** pressing a print choice must close the pop-up first, or the pop-up prints. Ctrl+P on
   the page must still print the landscape timetable. (Task 3 browser check.)
2. **Locked schedule:** the Class details pop-up opens, but has no Change button; the conflict banner's "Unlock…
   first" advice still holds. (Task 2.)
3. **Nested pop-ups for teachers:** Class details opens inside the My Full Schedule window; Escape closes only the
   top one. (Task 2.)
4. **Dean/Chair scope:** the My Faculty list, Print section timetables and Export CSV still show only their
   department's classes. (Tasks 3 and 5.)
5. **A conflict picked on Conflict Detection** still opens the Weekly Timetable with the red outlines in view, and
   clicking a red class still leads to editing (now via Class details → Change). (Task 2.)

---

### Task 1: Worktree, tab names and "Weekly Timetable"

**Files:**
- Modify: `app.jsx` (`SchedulesPage` tab buttons ~line 7218; comments naming "Weekly Grid")
- Modify: `docs/TESTING_GUIDE.md` (every "Weekly Grid", "By Faculty" as a tab name)

**Interfaces:**
- Produces: `secondTabLabel(role: string): string` in `app.jsx` → `"Faculty"` for `admin`, `"My Faculty"` for `dean`
  and `chair`, `"My Schedule"` for `faculty`.

- [ ] **Step 1:** Create the worktree and branch from `main` (superpowers:using-git-worktrees; path and branch above).
- [ ] **Step 2:** Run all six suites in the worktree to record the baseline: `node tests/engine.test.js`, then
  importer, datacheck, accounts, cipher, server. Expected: all pass (main: engine 115, importer 58, datacheck 18,
  accounts 80, cipher 10, server 170; a rare random GA/locked-schedule failure passes on rerun).
- [ ] **Step 3:** Add `secondTabLabel` and use it for the second tab; first tab text `Weekly Timetable`. Replace
  "Weekly Grid" with "Weekly Timetable" in `app.jsx` comments (13 mentions; leave identifiers like `WeeklyGridPrint`).
- [ ] **Step 4:** In `docs/TESTING_GUIDE.md`, rename "Weekly Grid" → "Weekly Timetable" and the tab "By Faculty" →
  "Faculty" (Super Admin) / "My Faculty" (Dean, Program Chair) as each test's role requires.
- [ ] **Step 5:** `node tests/engine.test.js` → PASS (includes the top-level-name clash check).
- [ ] **Step 6:** Browser, trial server: tabs read as above for `admin`, a chair account and a teacher (View My Full
  Schedule). No console errors.
- [ ] **Step 7:** Commit `app.jsx docs/TESTING_GUIDE.md`: "Class Schedules: Weekly Timetable and plain tab names".

### Task 2: Class details pop-up for everyone

**Files:**
- Modify: `app.jsx` (new `ClassDetailsModal` near `AssignmentModal`; `SchedulesPage` grid card and list-row clicks)
- Modify: `docs/TESTING_GUIDE.md` (B3, C8, and every step that says "click a class" opens the edit window)

**Interfaces:**
- Consumes: `E.meetingsOf`/`shownMeetings`, `E.timeText`, `roomLabel`, `yearLabel`, `ClassCodes`, `Modal`,
  `onEditAssignment(index, gene)`.
- Produces: `ClassDetailsModal({ section, gene, faculty, roomById, canChange: boolean, onChange: () => void,
  onClose })`.

- [ ] **Step 1:** Write `ClassDetailsModal`: title `<code> · <section>`; rows Subject, Section (with program and
  year level), Teacher (or "No teacher yet"), Room (with seats used/capacity when a room), When (one line per meeting,
  `E.timeText` style), Class codes (`ClassCodes`, only when the class has codes). Footer: when `canChange`, `Close`
  and an amber `Change time, room or teacher…` that calls `onChange`; otherwise the line "Something wrong with this
  class? Tell your Dean or Program Chair." for a Faculty Member, nothing for others.
- [ ] **Step 2:** In `SchedulesPage`, a click on a grid card or a Faculty-tab row opens it for every role (state
  `detailsIndex`). `canChange = canEditClass` (edit permission and not locked). `onChange` closes it and calls
  `onEditAssignment(index, gene)` (so `refuseHeld` still applies). Cards get `cursor-pointer` for everyone.
- [ ] **Step 3:** Testing guide: describe the pop-up and the new path (class → Class details → Change…).
- [ ] **Step 4:** `node tests/engine.test.js` → PASS.
- [ ] **Step 5:** Browser: as `admin` click a card → details → Change… opens the edit window, save works; lock the
  schedule (approve) → details show, no Change button; Conflict Detection → Show on the grid → click a red class →
  details → Change… opens the edit window; as a teacher in My Full Schedule → details open over the window, Escape
  closes only the details. No console errors.
- [ ] **Step 6:** Commit: "Class details pop-up on Class Schedules".

### Task 3: Page header, timetable bar, Print or download, More

**Files:**
- Modify: `app.jsx` (new `PageHeader`, `MenuButton`, `PrintDownloadModal`; `SchedulesPage` toolbar; `CourseViewBar`)
- Modify: `docs/TESTING_GUIDE.md` (Export CSV, Print, Print section timetables, Class codes, Schedule history steps)

**Interfaces:**
- Produces: `PageHeader({ title, sub, actions })`; `MenuButton({ label, items: [{ label, icon, onClick }] })` (button
  with `aria-haspopup="menu"`, closes on Escape, outside click and after a choice); `PrintDownloadModal({ canSections:
  boolean, sectionsLabel: string|null, hasCodes, printCodes, onPrintCodes, onPrint, onPrintSections, onCsv, onClose })`.

- [ ] **Step 1:** Not for a Faculty Member (their view keeps today's toolbar): `PageHeader` with title "Class
  Schedules", sub "See when and where every class meets. Choose a course or section to make the timetable smaller,
  and click a class for its details.", actions = `Print or download…` and, when `onClassCodes` or `history`,
  `MenuButton` "More" with "Class codes…" and "Schedule history (n)…".
- [ ] **Step 2:** `PrintDownloadModal` choices (title, one plain line each, as in the preview): Print this timetable;
  Print a timetable for each section (disabled with "Choose a course above the timetable first." when no course; its
  "Include platform codes" checkbox when `hasCodes`); Download as a spreadsheet (the existing CSV code, moved into a
  named function). Each choice closes the pop-up, then acts on the next tick (`setTimeout(…, 0)`) so the pop-up is gone
  before `window.print()`.
- [ ] **Step 3:** Inside the timetable card, above the grid: the tabs, then Course/Section (`CourseViewBar` without its
  print button and checkbox), "Showing x of n classes", the colour key and "Click a class to see its details" (+ " or
  change it." when the person may edit). The old toolbar row and legend row go.
- [ ] **Step 4:** Testing guide steps updated to the new route (More → Class codes…, Print or download → …).
- [ ] **Step 5:** `node tests/engine.test.js` → PASS.
- [ ] **Step 6:** Browser as `admin` and a chair: each Print/Download choice works, the print preview shows the
  landscape timetable and NOT the pop-up; section timetables with and without codes; CSV contains only the chosen
  course (chair: only their department); Ctrl+P on the page prints the timetable; More opens Class codes and
  Schedule history; Escape and an outside click close the menu. Teacher's window unchanged apart from Tasks 1–2.
- [ ] **Step 7:** Commit: "Class Schedules: page header, Print or download, More".

### Task 4: Side cards as accordions

**Files:**
- Modify: `app.jsx` (new `Accordion`; `withCards` aside in `SchedulesPage`; `ScheduleStatusCard`,
  `UpdateSummaryLine`, `AiResultCard`, and the importer card get a `bare` prop)

**Interfaces:**
- Produces: `Accordion({ title, icon, summary, defaultOpen, children })`: header is a full-width `<button
  aria-expanded aria-controls>`, chevron `IconChevronDown` rotating when open, body hidden when closed. Open state
  is not saved (shortcut noted in the spec).
- `bare` on each side card: drops its own white card frame and `<h3>` title (the accordion supplies them); default
  `false` keeps every other use as it is.

- [ ] **Step 1:** Write `Accordion` next to `Modal`.
- [ ] **Step 2:** In the aside (Super Admin, Dean, Chair only): Schedule status (open, summary = the status chip text),
  What changed (open when the last result is an update, summary "n moved" or "n given"), How the AI did (closed,
  Super Admin), Upload a workbook (closed, Super Admin). A Faculty Member's cards stay as today.
- [ ] **Step 3:** `node tests/engine.test.js` → PASS.
- [ ] **Step 4:** Browser: each accordion opens/closes by mouse and by Enter/Space; Approve, Not yet with a reason,
  Unlock…, See what changed, the learning curve and a workbook upload still work from inside; the importer elsewhere
  (if used outside Class Schedules) looks unchanged.
- [ ] **Step 5:** Commit: "Class Schedules: side cards as accordions".

### Task 5: Faculty / My Faculty view by day

**Files:**
- Modify: `app.jsx` (`SchedulesPage` `tab === "faculty"` branch)
- Modify: `docs/TESTING_GUIDE.md` (B3 and the By Faculty steps)

**Interfaces:**
- Consumes: `Accordion` (Task 4), `ClassDetailsModal` path (Task 2).

- [ ] **Step 1:** For Super Admin, Dean and Chair: the teacher picker labelled "Teacher" (larger, `min-w-[16rem]`),
  Give classes… beside it as now, a line "<name> · n classes, m meetings a week", then one `Accordion` per day
  Monday–Saturday: summary "n classes" or "Free"; today open (on Sunday, Monday); each meeting a row with its time
  (in the class-card time colour) and "code — subject", "section · room" under it; a click opens Class details. A
  class with no meetings (unscheduled) is listed under the days as "Not scheduled yet".
- [ ] **Step 2:** A Faculty Member's My Schedule list stays exactly as today (Task 2's click only).
- [ ] **Step 3:** Testing guide B3 updated.
- [ ] **Step 4:** `node tests/engine.test.js` → PASS.
- [ ] **Step 5:** Browser: admin and chair, a teacher with classes on several days, one with none ("Free" everywhere),
  a shared teacher (the "also teaches for other departments" note stays); printing this tab still prints the list.
- [ ] **Step 6:** Commit: "Class Schedules: My Faculty view by day".

### Task 6: Calmer frame, final checks, app.js

**Files:**
- Modify: `app.jsx` (grid frame, header row and line colours; conflict banner under the header)
- Modify: `app.js` (rebuilt, never by hand), `AGENTS.md` ("Where the work stands"; local file, not committed)

- [ ] **Step 1:** Lighter grid frame/header row/lines (screen only; `WeeklyGridPrint` untouched); conflict banner
  keeps its words and "Back to Conflict Detection".
- [ ] **Step 2:** Run all six suites → all pass, counts equal to the Task 1 baseline.
- [ ] **Step 3:** Rebuild `app.js` with `tools/build.html` on the trial server; make sure the download lands in the
  worktree (not the user's Downloads); the build page says up to date.
- [ ] **Step 4:** Full browser pass (Super Admin, Dean or Chair, teacher), phone width too (`resize_window` mobile):
  everything in the Review Focus list, plus the grid, print and section timetables against `main` side by side.
- [ ] **Step 5:** Commit `app.jsx app.js`: "Class Schedules: calmer frame; rebuild app.js".
- [ ] **Step 6:** Update `AGENTS.md` "Where the work stands" and tell the user: branch, what to look at, that nothing
  is merged, and that the running server needs a restart after a merge.
