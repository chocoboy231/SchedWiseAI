# A Department Chair sees and changes only their department — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. The checkboxes are the record of what is done.

**Goal:** the server gives a Department Chair only their department's data, merges their changes into the full data, and refuses and logs anything outside; chairs are accounts with an employee number and one department.

**Architecture:** `departments.js` (shared by the browser, the server and the tests) holds the list's rules, whose a class and a teacher is, `forChair`, `mergeChair` and the engine's stand-ins, all pure. `server/api-data.js` uses them; `server/api-departments.js` keeps the list and makes chair accounts in bulk; `importer.js` reads the Chairs sheet; `app.jsx` shows a chair what they receive.

**Spec:** `docs/superpowers/specs/2026-12-01-department-scoping-design.md` (the plan on who may Generate, Update and Approve: approved by the user on 2026-12-01). **Base:** `main` da19712.

## Global constraints

- engine.js is not changed. No new libraries. `app.js` is rebuilt with `tools/build.html`.
- The Admin, IT staff and Faculty Members keep exactly what they have; the Admin gets every department.
- Nothing a chair sends can reach another department: not by ids, names, areas, programs, requests, notifications, renames, lock declarations or a partial copy.
- Every refusal is one line in the security log, with who and what, and nothing of it is saved.
- Older databases, backups and workbooks work as before.
- Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. A chair who makes another department's teacher "shared" through a subject area, and so sees or blocks them.
2. A partial or out-of-date copy that would delete classes (also after the Admin changed the departments).
3. Positions: genes go by the subjects' positions, in the current schedule and in every saved version.
4. Names: an account is linked to a teacher by name, so a chair must not be able to take a hidden teacher's name.
5. What the browser's copy leaks: reasons, notices, figures, file names, ids in order.

---

### Task 1: The departments and the rules (`departments.js`, `accounts.js`)

- [x] Tests in `tests/accounts.test.js` (fail first), looping over every department: whose a class is; the list's checks; own, shared and hidden teachers; `forChair` gives only that department and the Admin's data holds everything; `mergeChair` refuses every way into every other department; the stand-ins; permissions; an account's department.
- [x] Implement; suites green.

### Task 2: Accounts and the list on the server (`server/db.js`, `auth.js`, `api-accounts.js`, `api-departments.js`)

- [x] Tests in `tests/server.test.js` (fail first): the column and an older database; one department, employee number, unique; who may; changing it signs out; the list (Admin only, checks, in use, version); bulk (one error per bad row, all or nothing, again).
- [x] Implement; suites green.

### Task 3: The data on the server (`server/api-data.js`, `lock.js`)

- [x] Tests in `tests/server.test.js` (fail first), looping over every department: GET; PUT merges and never wipes; every refusal, logged, nothing saved; requests; notifications; the lock; the Admin gets everything; a chair without a department.
- [x] Implement; the tests that state the old rule changed, each listed below; suites green.

### Task 4: Excel (`importer.js`)

- [x] Tests in `tests/importer.test.js` (fail first): the Chairs sheet for every department; older workbooks; one error per bad row; template, instructions, current data.
- [x] Implement; suites green.

### Task 5: The app (`app.jsx`)

- [x] In-app checks (fail first): a chair's every page, search, report and export; what is gone and what is read-only; Update, Give classes, edit, add, request, codes; the locked schedule; refusals on screen; no department; the Accounts page, departments, chairs from Excel and with an upload; the Admin unchanged.
- [x] Implement; rebuild; green.

### Task 6: Docs and regression

- [x] README (roles, server, database, API, functions, tests, limits); `docs/TESTING_GUIDE.md`.
- [x] All suites; `tests/run.html`; earlier in-app checks; upgrades; deliberate mistakes; school size.
- [x] Report; ask for "commit and merge it".

---

---

## Evidence (2026-12-02)

### The mapping (confirmed by the user on 2026-12-01)

Information Technology: BSIT, BSCS, BSIS. Nursing: BSN. Business Administration: BSBA. Hospitality Management: BSHM. Medical Technology, Tourism Management, Nutrition and Dietetics, Pharmacy, Physical Therapy and Radiologic Technology: no code yet. BSA, BSCrim and BSEd: in no department ("they arent in the school").

### Existing tests that changed (the user allowed it, each one to be listed)

Eleven tests and two helpers state the old rule (a Chair sees everything, approves and unlocks). Nothing else in the existing tests changed.

| File | Test | What changed |
|---|---|---|
| accounts | each role sees only the pages it needs | a Chair has no Schedule History |
| accounts | each role may do only what it needs | approveSchedule: Administrator only; generateSchedule, editRooms, editDepartments (new): Administrator only |
| server | an Administrator adds accounts with a temporary password; IT cannot add or change an Administrator | the two Chairs in it have a department |
| server | Administrator, Chair and IT receive everything → Administrator and IT receive everything | a Chair's copy has its own tests, for every department |
| server | a stale version is refused, so two editors never overwrite each other | the second editor is IT (two Chairs: their own test) |
| server | a locked schedule: everything that leaves its classes alone is saved as always | the Chair adds no room, and their notice is for everyone |
| server | a locked schedule: a class that is not part of a declared change is refused | three of the Chair's cases are refused earlier, with their own message |
| server | a locked schedule: a declared change by an Administrator or Chair changes exactly the declared classes | the Chair's message for opening it |
| server | a locked schedule: unlocking is for an Administrator or Chair → unlocking and approving are for an Administrator | a Chair is refused |
| server | a locked schedule: unlocking, changing and approving it are always in the security log | approved by the Administrator |
| server | a schedule approved before this version is locked, and only approvers approve | the message names only the Administrator |
| server | helpers `newAccount` and `lockedServer` | a Chair has a department |

### Results

- Suites: engine 70, importer 43 (6 new), data checks 11, accounts 55 (18 new), encryption 10, server 124 (19 new): 313, also on `tests/run.html`. `app.js` is up to date. `engine.js` is unchanged. Testing guide: 153 tests, counted (11 new, section O).
- For **every department** (accounts, server; the Excel list in importer): its chair gets only that department, the chair cannot reach any other department through the API (each attempt refused with 403, one log line, nothing saved), and the Administrator gets everything.
- In the app (real browser, throwaway servers): a chair's pages 86, accounts and departments 36, the testing guide's section O done as written 63, an account from before departments and a chair before there is data 10, printing 20, phone width 25, school size 10, the college workbook 11.
- Upgrade of a locked database of da19712, back to it, and forward again: 23. A chair from before departments receives nothing until one is chosen; the department survives the old version.
- School size (153 teachers, 624 classes, 20 versions, ten chairs): a chair's copy 35–92 ms (90 KB), a save 100–151 ms.
- Deliberate mistakes caught: `departments.js` and `accounts.js` 185 of 186, the importer 43 of 44, the server 56 of 58 (the four others change nothing that anybody could notice), the screens 58 of 58. Ten were noticed only after a case had been added to a check or a test (six for the screens, four for the core).
- Earlier checks: save-all 38, accounts 19, 35 and offline, requests 23, grid lines 19, printing 20, locked schedule 57, Give classes 56, class codes 29, 35, 11 (phone) and 7 (192 classes), paper 29. Copies of six of them have a Chair with a department and do as Administrator what only an Administrator may do now. The paper check has two cases that need room below a random schedule; without it they say so, also on main's own code (27 and 2 there).
- Self-review only; no other reviewer.

### Rulings made while building

1. A teacher's department comes from the classes (areas needed, classes taught): the data has no other field for it.
2. A chair learns that a name, ID number or subject area is taken when it is refused: the alternative is two teachers with one name, and accounts are linked by name.
3. The departments are kept with the accounts, not with the school's data: otherwise an upload or a restored backup would decide who sees what.
4. An incomplete copy is refused as out of date (409), not as a breach (403): it happens in normal use.
5. After a chair's own save has changed which teachers they see, their browser may go on saving the older copy as long as it changes nothing of what is hidden now, and loads the new one.
6. Two notices of a chair's update name the department, because they go to everyone.
7. Saving the departments puts the data's version up, so that chairs' copies are out of date; the Administrator's own browser goes on from the new version unless somebody else has saved (found in review, test first).
8. What only a Chair could reach before (the notes "waiting for the school's workbook") was removed with the Chair's Generate.

### Seen, not changed

- After a new subject is added and deleted again, "Schedule needs an update" stays until the next update (as in main).
- `docs/VIDEO_SCRIPT.md` and the Word script still show a Chair who approves and sees the whole school.
