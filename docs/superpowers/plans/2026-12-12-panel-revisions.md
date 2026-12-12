# Panel revisions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the six Super Admin revisions of docs/superpowers/specs/2026-12-12-panel-revisions-design.md.

**Architecture:** shared rules go in engine.js (`hoursOf`, `fullName`, `suggestTeachers`), which the app, the importer
and the server (server/shared.js) all load; the database gets three added columns; the app's forms and pages use them.

**Tech Stack:** plain JS (engine.js, importer.js, departments.js, datacheck.js), React 18 UMD with app.jsx compiled to
app.js (`node <scratchpad>/build-app.js .`), Node 24 `node:sqlite` server, test files run with `node tests/<x>.test.js`.

**Spec:** docs/superpowers/specs/2026-12-12-panel-revisions-design.md

## Global Constraints

- No commits, merges or pushes without the user's word; authored as chocoboy231, no Co-Authored-By line.
- Code and tests only: README.md, docs/TESTING_GUIDE.md and the video script are not touched.
- Never touch data\schedwiseai.db or the unlocked copy; browser checks use a temporary database (--db).
- Project files are CRLF: edit with Edit or node scripts, never `sed -i`.
- Saved data keeps working unchanged: `maxUnits` / `max_units` keep their names and now mean hours.
- Laboratory hours per unit: 3. Max hours range: 1–60. Full name: "First Middle Last" (parts trimmed, blanks left out).
- Every suite passes at the end: engine, importer, datacheck, accounts, cipher, server (baseline 82/46/12/69/10/143).

## Review Focus

1. Old saved data (whole names, maximums typed as units, academic ranks) loads, shows and saves without loss.
2. An old workbook (Name, Max units, Academic rank columns) still uploads, with notes; the export uploads again.
3. Editing an old whole-name teacher without filling the parts keeps the name; filling them renames and keeps the account.
4. The sample data still schedules without overloaded teachers now that labs count triple.
5. A Dean's or Program Chair's copy: a shared teacher's hours in other departments (`unitsElsewhere`) are hours too.

---

### Task 1: No academic rank

**Files:** engine.js (ACADEMIC_RANKS, samples, exports), importer.js (column, parse, guide, examples, export),
datacheck.js:38, server/db.js (SCHEMA comment, saveSchoolData, loadSchoolData), app.jsx (FacultyModal, profile,
CSV sample/import, privacy notice, My details, Faculty export, report export, normalizeData), tests/importer.test.js,
tests/server.test.js, tests/ten-departments.js.

- [ ] Tests first: importer — an "Academic rank" column gives the "not used" note and no teacher has `academicRank`;
  server — saving a teacher with `academicRank: "Professor"` reads back without it and the row's `academic_rank` and
  `extra` hold nothing of it; engine — sample teachers have no `academicRank`. Run: FAIL.
- [ ] Remove it everywhere listed; db keeps "academicRank" in FACULTY_FIELDS (so it never lands in `extra`) and writes
  NULL; normalizeData drops it from loaded data.
- [ ] Run importer, server, engine, datacheck, accounts: PASS.

### Task 2: Load in hours

**Files:** engine.js (`LAB_HOURS_PER_UNIT = 3`, `hoursOf(section) -> number` exported; every load sum at lines 421,
452, 513, 571, 619, 910, 918, 935, 1087–1137; overload message; sample maximums if the samples overload),
departments.js:245, importer.js ("Max hours *", old "Max units" read with the note "The column 'Max units' is read as
Max hours.", range 1–60, guide, examples), app.jsx (assignedUnits, Give classes, the overload test case at ~602, every
load label "units" → "hours", Subjects page Hours column, form range 1–60), tests.

- [ ] Tests first: `hoursOf({units:3, roomTypeRequired:"laboratory"}) === 9`, online 3 → 3; `countViolations` overload
  counts 9 hours for one 3-unit lab against a maximum of 6 (overload 3); `averageUnits` in hours; importer reads
  "Max hours" and an old "Max units" (note), rejects 61. Run: FAIL.
- [ ] Implement; fix existing tests whose expected values change only because labs now count triple (ledger each).
- [ ] Measure both samples (school and college): no teacher over their maximum after generation; if not, raise the
  sample maximums (ledger the numbers).
- [ ] Run all non-server suites, then server: PASS.

### Task 3: Name in parts (teachers only)

**Files:** engine.js (`fullName(parts) -> string` exported; samples get firstName/lastName and the uniqueness fix keeps
them right), importer.js (columns "Last name *", "First name *", "Middle name"; old "Name" read when there are no
parts; duplicate check on the built name; EXAMPLE rows found in Last name or Name; export adds "Name" only for teachers
without parts; guide), server/db.js (ADDED_COLUMNS last_name, first_name, middle_name; FACULTY_FIELDS; insert; read with
`put`), datacheck.js (optStr for the three), app.jsx (FacultyModal fields, old-name hint, validation; Faculty list shows
`listName(f)` = "Last, First Middle" or the whole name, sorted by it).

- [ ] Tests first: `fullName({firstName:" Juan ", middleName:"Santos", lastName:"Dela Cruz"}) === "Juan Santos Dela Cruz"`,
  no middle → "Juan Dela Cruz"; importer: parts → name + parts, old Name column → whole name and no parts, a row with a
  last name but no first name → error on First name, two rows with the same built name → error; export of a mixed list
  re-imports to the same names; server: parts saved and read back, a whole-name teacher reads back without parts.
  Run: FAIL.
- [ ] Implement. Run importer, engine, datacheck, server: PASS.

### Task 4: Exact times in the Faculty form

**Files:** app.jsx (FacultyModal: `SlotPicker` with selected = blocked times, unavailable = [], classSlots = the
teacher's current classes, selectedLabel "Can't teach"; FacultyModal gets `timeSlots`, `sections`, `result` props).

- [ ] Implement (no new logic beyond the picker's toggles, which exist); browser check in Task 7.

### Task 5: AI suggestions in Edit Assignment

**Files:** engine.js (`suggestTeachers(faculty, sections, genes, index, slot, busy) -> [{ id, ok, problem, hours, max,
prefers, reason }]`, best first), app.jsx (AssignmentModal gets `genes`; "AI suggestions" box with the top 3 `ok`
teachers as buttons; the select in the same order, a problem after the name).

- [ ] Tests first: a busy teacher ranks below a free one with more hours; a teacher who would go over their maximum
  ranks below one who would not; between two free ones under maximum, a preferred day wins, then the lighter share;
  reasons read "Free at this time · 3 of 21 hours · prefers Monday" and "Teaches another class at this time"; the class
  being edited does not count as busy or as hours. Run: FAIL.
- [ ] Implement. Run engine: PASS.

### Task 6: Room capacity shown

**Files:** app.jsx (GridClassLines room line "· 38/45 seats" for a laboratory; AssignmentModal room label and hint).

- [ ] Implement; browser check in Task 7.

### Task 7: Build and check

- [ ] `node <scratchpad>/build-app.js .`, then `node <scratchpad>/hash-check.js .`.
- [ ] All six suites: PASS.
- [ ] Browser check with a temporary database (sample data): Faculty form (parts, old-name hint, grid), Faculty list
  order and hours, Edit Assignment suggestions and seats, Weekly Grid seats, teacher Overview hours; console clean.
- [ ] Self-review of the whole diff against the Review Focus; fix what it finds (test first).
