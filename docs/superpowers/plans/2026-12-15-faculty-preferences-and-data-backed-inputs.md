# Faculty Preferences and Data-Backed Inputs: Implementation Plan

**Status:** Implemented on worktree-panel-partial-revisions; not merged or deployed.

**Design:** `docs/superpowers/specs/2026-12-15-faculty-preferences-and-data-backed-inputs-design.md`

**Base:** `main` at `44af666`, on branch `worktree-panel-partial-revisions`.

## Completed

1. Interpreted the request as soft preferred periods. Exact unavailable periods already exist and remain hard blocks.
2. Audited Faculty, Subject, Assignment, and Account forms. Closed-choice values already draw from workbook/system data; Subject Name now suggests names already in the data while permitting a new value. Identity fields and fields that create new records remain validated free entry.
3. Confirmed Edit Assignment is the existing qualified-teacher recommendation surface. Its suggestions now account for exact preferred periods and display the reason; no duplicate surface was added.

## Implementation

4. Added the Faculty preferred-period picker beside the unavailable-period picker, with independent colors, labels, summaries, normalization, and faculty detail displays.
5. Added the optional workbook column “Preferred time slots” and round-trip support. Persisted the new field in the faculty extra JSON without changing the legacy database slot table. Shared it with department copies and validate current period IDs.
6. Added exact-period ranking to schedule generation, schedule repair, and Edit Assignment suggestions. Hard constraints and approval locks remain enforced. Legacy `preferredSlotIds` remains ignored.

7. Kept existing current-data dropdowns for subject areas, program, subject/section, prerequisite, fixed time, qualified faculty, valid rooms, and role/teacher/department. Added data-backed Subject Name suggestions with a new-name path.
8. Updated `docs/TESTING_GUIDE.md` and added engine, importer, data-check, account-sharing, and server persistence coverage.

Verification (suites, bundle and browser) is recorded below.

## Verification (done 2026-12-15)

9. Fixed the render bug the browser check found: the shared `SlotPicker` now falls back to an empty class map, so the preferred-time grid no longer needs `classSlots`. It also takes its label and colour per grid (rose for unavailable, blue for preferred).
10. Rebuilt `app.js` from the fixed `app.jsx` (`tools/build.html`); its `source-hash` matches `app.jsx`.
11. All suites pass on this branch: engine 115, importer 56, datacheck 17, accounts 79, cipher 10, server 166. (`main` at `44af666` gives the same six numbers, so nothing was lost in the merge from `main`.)
12. Browser check against a temporary trial server (port 8095, a new database in the temp folder, no real data): the Faculty form draws both grids — 54 cells each, blue "Preferred" and rose "Can't teach", separate legends and summaries; clicking cells updates the summary; saving shows the teacher's **Preferred Times** in the list; a full page reload reads the same value back from the server. No console errors.
13. Subject form: **Subject Name** offers the 9 names already in the data through a datalist and still accepts a new name.

Not committed, merged or deployed: that waits for the user.
