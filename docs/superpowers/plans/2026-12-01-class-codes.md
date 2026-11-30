# Platform codes of a class — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. The checkboxes are the record of what is done.

**Goal:** every class can have an OrangeApps and a ClassIn code; the office enters them, the class's teacher reads them, students get them on the printed section timetable.

**Architecture:** two optional texts on a subject record (`E.PLATFORMS` names them once for every screen, file and test). `importer.js` reads them from the school workbook and from a list of only the codes; `server/api-data.js` leaves other teachers' codes out of a Faculty Member's copy; `app.jsx` shows, edits, exports and prints them.

**Spec:** `docs/superpowers/specs/2026-12-01-class-codes-design.md` (approved by the user on 2026-12-01: "OK, build it"). **Base:** `main` a7e1bfc.

## Global constraints

- A code is text: spaces around it dropped, leading zeros kept, at most 40 characters, no line breaks. Empty means none (the field is left out).
- Codes belong to the class: generating, updating, locking, unlocking, restoring a version and Give classes never change them, and changing them never unlocks, flags or moves anything.
- A Faculty Member receives the codes of the classes they teach in the current schedule, and of no other class. No notification or log line contains a code.
- An empty cell in the codes list leaves that code as it is. A list with a mistake changes nothing.
- Data, databases, backups and workbooks from before work as before.
- The real codes and names in the user's picture are never copied into tests, samples or documents.
- `app.js` is rebuilt with `tools/build.html`. No new libraries. Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Decisions made while planning

- The samples get made-up codes (from the class's position, no random numbers, so nothing else in a sample changes), like their ID numbers: the demo shows the feature without typing. Replacing a *sample* never warns about losing codes; replacing the school's own data does.
- The code columns of downloaded files are formatted as Text, also where they are empty, so that Excel keeps the zeros that are typed.
- The codes list is read from the sheet "Class codes", or from the first sheet when there is none of that name; the headers `OrangeApps`, `LMS`, `LMS code` and `ClassIn` are understood too.
- A class is found by subject code and section (they are unique in the form and the workbook). If two classes share both (possible through CSV import), the row is refused and says to type the codes in Subjects.

## Review focus

1. **A code that Excel changed**: 00123 → 123, 1.23457E+14, 20,230,145, a date.
2. **The subject's form** dropping fields it does not edit; a code-only change flagging the schedule while there are conflicts.
3. **A teacher's copy**: no other class's code anywhere, also without a schedule, after Give classes, for an unlinked account.
4. **Two people at once**: a list applied after someone deleted or renamed a class.
5. **The printed page** with many classes, long names, long codes, on A4 and short bond.

---

### Task 1: The codes (`engine.js`, `datacheck.js`, `server/db.js`, `server/api-data.js`)

**Produces:** `E.PLATFORMS` = `[{ key: "orangeAppsCode", label: "OrangeApps", header: "OrangeApps code" }, { key: "classInCode", label: "ClassIn", header: "ClassIn code" }]`; `E.cleanCode(text)`, `E.checkCode(text) -> null | message`, `E.codesOf(section) -> [{ key, label, code }]`, `E.withCodes(section, { key: text }) -> section`, `E.sameButCodes(a, b)`; `subjects.orangeapps_code`, `subjects.classin_code`; `forFaculty` without other classes' codes.

- [x] Tests (fail first): cleaning (spaces, numbers, leading zeros, null), the limit, control characters; `codesOf` in order and only what is there; `withCodes` adds, replaces, removes and keeps every other field; `sameButCodes`; the samples have two codes per class, all different, and are otherwise as before; data checks (text or absent); the database round trip and an older database; what a Faculty Member receives (theirs, no other, no schedule, unlinked); a locked schedule accepts a save that changes only codes, by Administrator, Chair and IT.
- [x] Implement; suites green.

### Task 2: Files (`importer.js`)

**Consumes:** Task 1. **Produces:** the two columns at the end of `COLUMNS.Subjects`; `codesRows(sections, infoOf) -> { "Class codes": rows }`; `parseCodes(sheets, sections, { shown, dates }) -> { ok, errors: [{ row, column, message }], warnings: [text], changes: [{ id, name, key, label, from, to }], counts: { rows, added, changed, same, missing } }`; `codesLost(oldSections, newSections) -> number`; `TEXT_COLUMNS` (sheet → header names to format as Text).

- [x] Tests (fail first): the workbook with and without the columns; as Excel shows it; too long; a date; the same code twice (warning); template, instructions, current data and its round trip. The list: rows; new, changed, same, empty cells, missing classes; not found; twice in the file; two classes alike; headers in any order, other spellings and extra columns; no usable sheet; a list of only one platform; capitals and spaces in names; it changes nothing itself. `codesLost`.
- [x] Implement; suites green.

### Task 3: The screens (`app.jsx`)

- [x] In-app check (fails first): Add and Edit Subject (both boxes, cleaning, too long, the note about a code used twice); other fields kept; code-only changes never flag, also with conflicts and while locked; CSV import; both exports; By Faculty; the teacher's Next class, Today and My Schedule with Copy; another teacher's codes nowhere; Give classes hands the codes over; generate, update, a restored version and a backup keep them.
- [x] Implement; rebuild; green.

### Task 4: Class codes… (`app.jsx`)

- [x] In-app check (fails first): counts; the downloaded list (content, Text cells, only those without codes); uploading: new, changed, refused with reasons, nothing to change, Cancel; Apply saves exactly that, locked and not; log line, one notification per teacher, no code in either; from Subjects without a schedule; two people at once; a Chair; not for IT or Faculty; the school workbook's columns and the line in "Replace your data?".
- [x] Implement; rebuild; green. Zeros typed in real Excel.

### Task 5: Paper

- [x] In-app check (fails first): the table (order, columns, unscheduled classes); the tick (on at first, off = exactly as before); pages on A4 and short bond; long names; school-sized.
- [x] Implement; rebuild; green.

### Task 6: Docs and regression

- [x] README; `docs/TESTING_GUIDE.md` (F10–F12, B20, N13; totals from 137).
- [x] All suites; `tests/run.html`; every earlier in-app check; upgrades of locked databases; deliberate mistakes.
- [x] Ask the user for "commit and merge it" (given on 2026-12-01).

## Evidence (2026-12-01)

- Suites: engine 70, importer 37, data checks 11, accounts 37, encryption 10, server 105 (270), also on `tests/run.html`; `app.js` is up to date. Testing guide: 142 tests, counted.
- In the app (real browser, throwaway servers): codes on the screens 29, the Class codes window 35, paper 29, phone width 11, school size (576 classes) 7; earlier checks unchanged: save-all 38, accounts 19 and 35 and offline, requests 23, grid lines 19, printing 20, locked schedule 57, Give classes 56.
- Real Excel: typed 00123, a 20-digit number, 1-2 and 1E5 stay as typed, in the list and below the template's examples.
- Upgrades of locked, approved databases from a7e1bfc, b2e1eff and 72747b4 (9 each); a new page on a server still running the old code loses no code (14). An older version drops the codes when it saves.
- Deliberate mistakes caught: engine 7/7, api-data 3/3, db 4/4, importer 23/23, the window 10/10, paper 7/7 (the last one, the rule that keeps the printed table together, only after a case that leaves room for part of the table was added to the check).
- Self-review only; no other reviewer.
