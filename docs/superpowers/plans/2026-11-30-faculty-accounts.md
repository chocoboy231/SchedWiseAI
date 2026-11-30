# ID numbers and ready-made accounts — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. The checkboxes are the record of what is done.

**Goal:** every teacher can have an ID number, and accounts for teachers are made in one step: with the workbook upload, for the teachers already in the list, and with Add Faculty.

**Architecture:** the ID number's rule lives in `engine.js` (shared by form, importer and server); the account rules (usernames, who needs an account, which account follows a changed name) in `accounts.js`; the server makes accounts in `server/teacher-accounts.js`, used by the save that carries an upload (one transaction) and by its own routes. The app keeps the list of new passwords only in memory, in one dialog.

**Spec:** `docs/superpowers/specs/2026-11-30-faculty-accounts-design.md` (approved by the user on 2026-11-30)

## Global constraints

- An ID number is optional, 1–30 characters: letters, numbers, spaces and `- . / _`; two teachers never share one, ignoring capitals and spaces. Older workbooks, backups and databases work unchanged.
- First passwords: random, 12 characters of `abcdefghjkmnpqrstuvwxyz23456789` in groups of four, from secure random numbers; only the salted hash is stored; shown once; `mustChangePassword` is set.
- A second upload never changes an existing account's password, role or state.
- All or nothing: the data, the relinked names, the new accounts and the log lines are one transaction.
- `manageAccounts` is needed for every way of making accounts. No password is ever logged.
- The privacy notice lists the ID number among what is kept.
- `app.js` is rebuilt with `tools/build.html`. No new libraries. Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Decisions made while planning (the design left these open)

- **Following a changed name** happens only when the two names share a word of at least two letters ("Maria Reyes" → "Maria Reyes-Cruz"). When the names share nothing ("Juan Cruz" → "Ana Lim"), the account is **not** relinked and the question says so: rows shifted by one in a workbook must never hand one teacher's account to another.
- The routes are `POST /api/teacher-accounts`, `/api/teacher-accounts/passwords` and `/api/teacher-accounts/turn-off-unlinked` (the names in the design would collide with `/api/accounts/:id/…`).
- "Make a new list" covers accounts that still have a temporary password, are turned on, and belong to a teacher in the list.
- Slips are printed through a separate part of the page (a portal), so nothing else on the page prints with them.

## Review focus

1. **Rows shifted or a wrong ID number in the file**: no account ends up with another person.
2. **Two uploads, or an upload and a hand-made account, at the same moment**: no duplicate username, no second account for one teacher, nothing half done.
3. **Excel's habits**: an ID number typed as a number, with leading zeros, or turned into a date.
4. **A lost list** (page closed, idle sign-out): accounts can still be used after "Make a new list".
5. **A Chair or a Faculty Member** who calls the routes directly: refused, nothing made.

---

### Task 1: The ID number in the data (`engine.js`, `datacheck.js`, `server/db.js`)

**Produces:** `E.cleanIdNumber(text) -> string`, `E.idNumberKey(text) -> string` (for comparing; "" for none), `E.checkIdNumber(text) -> null | message`; samples have `idNumber`; `faculty.id_number` in the database.

- [x] Tests (fail first): the rule (blank is fine; 30 characters yes, 31 no; `2023-0145`, `WCC/19 001`, `Ñ-7` yes; `<b>`, `a@b`, `---` no); `idNumberKey(" wcc 01 ")` equals `idNumberKey("WCC01")`; every sample teacher has a different ID number and the samples are otherwise unchanged (names, units, subjects as before); data check: `idNumber: 5` is damage, text and missing pass; database: round trip in its own column, an older file gets the column.
- [x] Implement; all suites green.

### Task 2: The workbook (`importer.js`)

**Consumes:** Task 1. **Produces:** a Faculty column "ID number" (key `idNumber`) after Name; `parseWorkbook(sheets, { schoolYear, shown, dates })` where `shown.Faculty[r][c]` is the cell's text as Excel shows it and `dates.Faculty["r:c"]` the shown text of a cell Excel holds as a date.

- [x] Tests (fail first): read and trimmed; the shown text wins over the stored number (00123), except when Excel shows it in scientific form; a date cell is an error naming the row and the shown text; a bad character and a too-long one are errors; two rows with the same number (other capitals and spaces) is an error naming both rows; a workbook without the column works as before; blank is fine; template, instructions and current data have the column; round trip.
- [x] Implement; suites green.

### Task 3: The account rules (`accounts.js`)

**Produces:** `A.usernameFromId(id)`, `A.usernameFromName(name)`, `A.teacherUsername(teacher, takenSet)`, `A.teacherAccountPlan(faculty, accounts) -> { need, linked, otherRole: [{ teacher, role }] }`, `A.renamesByIdNumber(before, after) -> { follow: [{ from, to }], differ: [{ idNumber, from, to }] }`, `A.relinkAfterRename(accounts, from, to, { personToo })`, `A.newTempPassword(randomInt)`.

- [x] Tests (fail first): `2023-0145` → `2023-0145`; `WCC/19 001` → `wcc-19-001`; `7` → "" (too short); `Dr. Maria Santos` → `msantos`; `Santos, Maria` → `msantos`; `Juan Cruz, PhD` → `jcruz`; `José Peña` → `jpena`; `Li` → `li2`; a taken one gets 2, then 3; an ID number that is taken falls back to the name; the plan leaves out teachers with an account (turned off too) and people with another role; renames as decided above; the password's shape, and that every position uses the random source.
- [x] Implement; suites green.

### Task 4: The server (`server/db.js`, `server/teacher-accounts.js`, `server/api-accounts.js`, `server/api-data.js`)

**Consumes:** Tasks 1 and 3. **Produces:** `PUT /api/data` accepts `makeAccounts: "all" | [names]` and answers `{ version, newAccounts: [{ name, idNumber, username, password }] }`; the three routes; `publicAccount` unchanged.

- [x] Tests (fail first): the upload makes accounts for everyone without one, in one step, and the passwords sign in once and must be changed; a second upload makes none and the old passwords still work; "all or nothing": a stale version, damaged data, an account added meanwhile → nothing saved and nothing made; only named teachers; relinking on upload with `renamed` by someone who may upload (IT), the person's name follows; permissions (Chair 403, Faculty 403; no accounts made); the three routes; what is logged (counts, no passwords anywhere in the log or the database); transactions may nest.
- [x] Implement; suites green.

### Task 5: The ID number in the app (`app.jsx`)

- [x] In-app check (fails first): Add/Edit Faculty (field, rule, duplicate message), the list's column, search and Export CSV, View Profile, My details, the top search, the Accounts page, paste import, upload of a workbook with the column (a date cell is refused, zeros are kept), Download current data.
- [x] Implement; rebuild; green.

### Task 6: Accounts in the app (`app.jsx`, `styles.css`)

- [x] In-app check (fails first): the box and its lines in "Replace your data?"; the list after the upload (hidden passwords, Show passwords, Save as Excel, Print slips, the question on closing); unticked: no accounts; Add Faculty with the box (Administrator), no box for a Chair; the Accounts page's search, the three notices and their buttons; a teacher signs in with a password of the list and must choose their own; a second upload; IT staff upload.
- [x] Real PDF of the slips: ten on a sheet, none cut, nothing else on the paper, A4 and Letter.
- [x] Implement; rebuild; green. School-sized upload (the college workbook with ID numbers added).

### Task 7: Privacy notice, docs, regression

- [x] Privacy notice; README (features, roles, database, API, functions, test counts, privacy table); `docs/TESTING_GUIDE.md`; totals.
- [x] All suites; `tests/run.html`; every earlier in-app check (saving 37, requests 23, grid 19, printing 20); the upgrade of a locked database from 72747b4 and from b2e1eff.
- [ ] Ask the user for "commit and merge it".
