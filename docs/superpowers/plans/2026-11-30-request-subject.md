# The subject of a request — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** a leave or availability request can name one of the teacher's classes; nothing else about requests changes.

**Architecture:** a request gets two optional fields, `subjectId` (the subject's id) and `subjectText` ("IT302 · BSIT-3A"). `engine.js` writes the texts (so the app and the server say the same), `datacheck.js` checks the types, the server checks the class and stores both in `requests`, and `app.jsx` adds the dropdown and shows the subject wherever it shows a request.

**Spec:** `docs/superpowers/specs/2026-11-30-request-subject-design.md`

## Global constraints

- Approve, Deny, Undo, End and Update affected classes work exactly as before (by times).
- A request without a subject looks and reads exactly as today (same notification text).
- The server never trusts the browser's text: it writes `subjectText` from its own data.
- An older database opens and keeps everything; only the two columns are added.
- No new libraries. `app.js` is rebuilt with `tools/build.html`. Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. **A subject deleted after the request**: the request still says what it was about, and a backup with it restores.
2. **The same subject taught to two sections**: both are listed, told apart by section and time.
3. **A teacher without classes, or no schedule yet**: the form still works ("All my subjects").
4. **Another teacher's class sent by a changed browser**: refused.
5. **A locked database from the earlier version** (the user's): opens, is upgraded and stays locked.

---

### Task 1: The texts (`engine.js`)

**Produces:** `E.requestSubject(request) -> string` ("" without one); `E.newRequestText(request, teacherName, slotById) -> string`.

- [x] Tests in `tests/engine.test.js` (they fail first):
  - `E.requestSubject({ subjectText: "IT302 · BSIT-3A" })` is "IT302 · BSIT-3A"; `{}`, `{ subjectText: null }` and `null` give "".
  - `E.newRequestText` without a subject is today's text: "New availability change from Ana Cruz: Can't teach: Mon P1."; with one: "New leave request from Ana Cruz for IT302 · BSIT-3A: Away: Mon P1."
- [x] Implement and export both; run: green.

### Task 2: The data check (`datacheck.js`)

- [x] Tests (fail first): a request with `subjectId: 12, subjectText: "IT302 · BSIT-3A"` passes; `subjectId: "x"` and `subjectText: {}` give "Entry 1 of the request list in the data is damaged."
- [x] Implement; run: green.

### Task 3: The database and the server (`server/db.js`, `server/api-data.js`)

**Consumes:** `E.newRequestText`, `E.requestSubject`.

- [x] Tests in `tests/server.test.js` (fail first):
  - the round trip of `richData()` includes a request with a subject, and the columns hold it (`SELECT subject_id, subject_text FROM requests`), not `extra`;
  - "a database from before requests had a subject gets the columns and keeps its rows": build a database file whose `requests` table has the old columns and one row, open it with `DB.openDatabase`; the row is there without a subject, and a request with a subject saves and loads;
  - "a request can name one of the teacher's own classes": the answer's request has `subjectId` and the server's own `subjectText` whatever text the browser sends; the notification is "New availability change from … for CODE · SECTION: …"; filed by a Faculty Member and by an Administrator for a teacher;
  - "a subject that is not that teacher's class is refused": another teacher's class, an unknown id, a text id, and no schedule: 400 "Choose one of the teacher's own classes, or all subjects.", and nothing is filed.
- [x] Implement: the columns in SCHEMA, `ADDED_COLUMNS` for older files, save and load; the check in `POST /api/requests`.
- [x] Run: green, and the locked-store tests.

### Task 4: The app (`app.jsx`)

- [x] In-app check (written first; fails on the version before): as a Faculty Member the dropdown lists exactly their classes in week order with "All my subjects" first; filing with a class shows it in My Schedule and on the Overview; the Chair and the Administrator see it in their Overview, in Leave & Availability and in the notification; the decision's notification and security-log line name it; a request without a subject reads as before; choosing another teacher resets it; approving moves classes by times as before.
- [x] Implement; rebuild `app.js`; run: green.

### Task 5: Docs and regression

- [x] README (feature row, the `requests` table, `POST /api/requests`, the functions, test counts); `docs/TESTING_GUIDE.md` I10 and the totals; FLOWCHART if it lists what a request holds (it does not).
- [x] All suites; `tests/run.html`; the app on a copy made by the previous version (a locked database) opens and shows its old requests.
- [ ] Ask the user for "commit and merge it".
