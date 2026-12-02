# A Department Chair sees and changes only their department — design

**Date:** 2026-12-01. **Branch:** `feature/department-scoping` (from `main` da19712). **Defense:** 2026-12-09. It stays off `main` until the user says merge.

## What was asked

A Department Chair (dean or program head) sees and changes only their own department, and is identified by an employee number: a DEPARTMENTS list the Admin can edit; chair accounts with exactly one department, whose username is the employee number; made on the Accounts page and in bulk from Excel; enforced on the **server**; every page, count, report, search and export of a chair limited to the department; the Admin unchanged; engine.js logic unchanged.

## Who may Generate, Update and Approve (approved by the user on 2026-12-01: "OK")

1. **Generate, Full Regenerate, Restore, samples, uploads:** Admin only.
2. **Approve, Reject, Unlock:** Admin only, since one approval locks everything. A chair sees the status.
3. **Update affected classes:** Admin for all; a chair only for their programs' classes. No other class ever moves (the engine's existing `keepOthers`).
4. A chair's browser gets other departments' classes as busy slots only (teacher number, room number, time, units).
5. A class that fits nowhere is listed as "ask the Administrator".
6. **Edit, remove, Give classes, subjects, class codes:** a chair, for their own classes only.
7. The server refuses and logs a chair's save that touches another department's class, or takes a teacher or room that class already has then.
8. **Locked schedule:** a chair may still Apply an Update or Give classes to their own classes, shown first, as today. It stays approved and the Admin is notified.
9. **Not locked:** a chair's change sets Pending Review, as today.
10. **Shared teachers** (able to teach for two or more departments): chairs may use their free times. Only the Admin edits them and decides their requests.
11. **A department's own teachers:** its chair edits them and decides their requests.
12. **Rooms:** read-only for chairs.
13. **Conflicts and counts:** a chair sees only their own; the server recounts the whole school after each save.
14. **Schedule History:** Admin only, because versions are whole-school.
15. **A program in no department:** Admin only. A chair account without a department gets no data until the Admin sets one.

The user's other answers: BSA, BSCrim and BSEd are not in the school, so they are in no department. The tests that state the old rule (a chair sees all, approves and unlocks) may be changed, each one listed in the plan's evidence.

## Approaches

- **A. The server cuts the data for a chair and merges what comes back** (chosen; the request asks for it). Two pure functions, `forChair` and `mergeChair`, decide everything, so they can be tested for every department without a browser.
- B. Filter in the browser. Quick, and worth nothing: the API would still give everything.
- C. One database per department. Teachers and laboratories are shared, so one timetable cannot be cut in ten.

## The rules

- **Departments** are kept by the server with the accounts (settings, not school data), so an upload, a sample or a restored backup never changes who sees what. `{ id, name, programs }`; a program is in at most one; compared without capitals and extra spaces. The list starts with the ten of `departments.js`; only the Admin changes it. A department that has a chair cannot be removed.
- **A class** belongs to the department of its `program`. No program, or one in no list: no department.
- **A teacher** belongs to every department whose classes need one of their subject areas, or whose classes they teach. One department: its own. Several (or one and "none"): shared. None: the Admin's.
- **A chair's copy** (`forChair`): their classes and those classes' places; their own teachers whole; shared teachers with only what scheduling needs (name, the areas these classes need, maximum, times), how many units they teach elsewhere, and no ID number, rank or requests; all rooms; their own teachers' requests; schedule news and their own teachers' notices; other departments' classes as `busy` (teacher number only when shared, room, time, units). No history, no activity log, no AI figures.
- **A chair's save** (`mergeChair`) is merged into the full data, or refused whole (403, and a line "Refused" in the security log) when it
  - changes, adds or takes a class, teacher, room or request outside the department, or uses a hidden teacher;
  - moves a class out of the department, or gives one a subject area that only other departments' teachers have (that would make those teachers shared, and visible);
  - makes one of their own teachers shared, or uses a name or ID number another teacher has (accounts are linked by name);
  - puts a class where another department's class already has the teacher or the room;
  - generates, clears, approves, rejects or unlocks the schedule.
  Something of theirs that is missing from the copy is not a deletion: a deletion is declared. An incomplete copy is refused as out of date (409), so it never wipes anything.
- **Engine:** untouched. A chair's browser gives it the own classes plus stand-ins: a shared teacher's classes elsewhere are times they are not available, and units off their maximum; a laboratory used elsewhere is a stand-in class with a stand-in teacher. They never move and are never saved.

## Accounts

- `accounts.department` (older databases get the column). `department` is an id of the list, only for chairs, exactly one. The username of a new chair is the employee number (`usernameFromId`), unique. Changing a chair's department signs them out.
- **Accounts page:** Department Chair → Employee number and Department. **Chairs from Excel…** reads only the sheet **Chairs** (Employee No., Name, Department) and makes the accounts; the school workbook may hold the same sheet, and its upload makes them too. Older workbooks have no such sheet. Each bad row gives exactly one error; one error refuses the file. A chair who is there already is kept as is.

## Honest limits

- Chairs of different departments who save at the same moment: the second is asked to do it again, as everyone today.
- A chair learns that a shared teacher is busy at a time, and that a laboratory is taken, but not by what.
- The server checks who may change what, not whether a chair's manual edit is wise: conflicts inside the department are shown, as today.
