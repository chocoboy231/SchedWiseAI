# Automatic Faculty ID from the Workbook Roster: Implementation Plan

**Status:** Implemented and committed on this branch (2026-12-17); not merged.

**Design:** `docs/superpowers/specs/2026-12-15-automatic-faculty-id-roster-design.md`

**Base:** `main` at `4555cea`, on branch `worktree-faculty-id-roster` in `.claude/worktrees/faculty-id-roster`.

## Tasks

1. **Importer roster.** In `importer.js`, build `roster` from the parsed Faculty rows (independent copies without `id`, `maxUnits`, `preferredSlotIds`, keeping only the fields listed in the design; whole-name rows keep `name` only). Return `roster` from `parseWorkbook` alongside `data` and `chairs`, empty when `ok` is false. Keep `data.faculty`, the template and columns unchanged.

2. **Data checks and normalization.** In `datacheck.js`, add the optional `facultyRoster` list and per-entry checks (same types as Faculty records; period ids within the current grid; a name for the message). In `app.jsx` `normalizeData`, clean the roster the same way as faculty (drop academic rank, default arrays, `SchedData.employmentStatusOf`), defaulting to an empty list.

3. **Database.** In `server/db.js`, add `faculty_roster` and its child tables (subject areas, preferred days, teaching times, unavailable/preferred slots) to `SCHEMA`. `saveSchoolData` clears and rewrites them in its transaction; `loadSchoolData` reads them in order and includes `facultyRoster` only when non-empty. Existing database files open unchanged.

4. **API privacy and backups.** In `server/api-data.js`, strip `facultyRoster` from `forFaculty` (Super Admin keeps it; chairs' copies never include it and the chair merge keeps the stored one). In `app.jsx`, add `facultyRoster` to `BACKUP_KEYS`, `makeBackup`, `handleDownloadBackup` and `parseBackup`, and clean it in `normalizeData`.

5. **App state and upload flow.** Add `facultyRoster` state in `SchoolApp`, include it in `dataSnapshot()` only when non-empty, add it to the autosave effect dependencies, `applyData`, sample reset (clears), backup restore and `handleApplySchoolData`. `parseWorkbook`'s `roster` arrives with `check.roster`; `SchoolDataCard.replace()` passes it to `onApply`, which sets it with the uploaded data.

6. **Add Faculty picker.** In `FacultyModal`, for a new teacher when the roster is non-empty, add a source choice: *From the workbook* (default) with a filter box and a select of roster teachers not already in `allFaculty` (match by `E.idNumberKey`, else name ignoring capital and spacing), filling all fields on pick, with name parts/ID read-only and a note where they come from; whole-name rows save without parts; a row without an ID keeps the ID empty and says so. Link to switch to today's typed form for a teacher not in the workbook. With an empty roster, the typed form with a short note about the Excel importer. Edit Faculty and CSV paste unchanged. Filtered-out or already-added teachers never block manual entry.

7. **Tests.** Add coverage:
   - `tests/importer.test.js`: roster rows match the Faculty sheet (parts, whole-name row, missing ID, areas, status, days, times, unavailable and preferred periods); empty roster on a file with errors; roster arrays are independent of `data.faculty`.
   - `tests/datacheck.test.js`: absent roster passes; valid roster passes; each kind of bad entry and a bad period id is named; old backups without a roster still pass.
   - `tests/server.test.js`: roster round-trips through the tables in order; saved with data and read back; older data without one loads as before; a Faculty Member's `GET /api/data` has no roster; chair copy and chair save keep the stored roster.
   - `tests/accounts.test.js` (only if a pure helper changes): `forChair`/`mergeChair` keep the school's roster when the stored data has one.

8. **Docs, bundle and check.** Update `docs/TESTING_GUIDE.md` (E1 typed fallback, new check for choosing from the workbook, E9 ID numbers, A28 upload notes). Rebuild `app.js` with `tools/build.html` and verify the `source-hash`. Run all suites (`engine`, `importer`, `datacheck`, `accounts`, `cipher`, `server`). Browser check on a temporary trial server with fake data: upload a small workbook, Add Faculty shows the picker, picking fills and locks name/ID, saving shows the ID in the list, the added teacher disappears from the picker, deleting them offers them again, reload keeps the roster; no console errors. Stop the trial server and delete temporary files.

## Verification plan

- All six suites pass on the branch, with the new counts recorded.
- `app.js` is rebuilt from `app.jsx` only (never edited by hand).
- Browser check uses a fresh temporary database on a non-user port and fake teacher names/IDs only.
- No commit, merge, push or deploy until the user says so.
