# Automatic Faculty ID from the Workbook Roster (design, 2026-12-15)

**Status:** Part 1 implemented and committed on this branch (2026-12-17); not merged.

**Branch / base:** `worktree-faculty-id-roster` in `.claude/worktrees/faculty-id-roster`, from `main` at `4555cea`.

## Problem (panel item 12)

"Id number is automatic depends on the name chosen from the data/workbook."

Today the Add Faculty form asks for an ID number in a typed box (optional). The account username is already automatic (it uses the ID, or falls back to the name), but the Faculty record's ID number is not tied to anything in the school's workbook. The workbook's Faculty sheet already holds each teacher's official ID number.

## Decisions confirmed with the user (2026-12-15)

1. **Keep a workbook roster.** When a workbook upload is applied, keep every teacher row from its Faculty sheet as a separate roster list. Add Faculty becomes "choose the teacher from the school's data": picking a name fills the form, including the ID number, from that row.
2. **Typed ID stays as the fallback.** A teacher who is not in the workbook can still be added by hand with an optional hand-entered ID, as today.
3. **CSV paste stays as it is.** The Faculty page's bulk CSV text keeps its ID column exactly as written. The picker covers the form.

## What is stored

A new optional top-level list in the school data, `facultyRoster`. Old data, sample data and old backups without it are valid and have an empty roster.

Each entry keeps the values the workbook's Faculty sheet gives for that row:

- `name`, and `lastName`, `firstName`, `middleName` when the file has the name in parts (an older file with a single Name column keeps the whole name only);
- `idNumber` (may be absent when the workbook row has none);
- `specializations` (subject areas), `employmentStatus`, `preferredDays`, `teachingTimes`, `unavailableSlotIds` ("Not available"), `preferredTimeSlotIds` ("Preferred time slots").

No `id`, no `maxUnits` (always derived from employment status) and no legacy `preferredSlotIds`.

Rules for the roster:

- It is written only by an applied workbook upload (every row, since an upload is all-or-nothing). A file with errors changes nothing and leaves the roster as it was.
- Editing or deleting a teacher in Faculty never changes it, so a deleted teacher can be chosen again and the roster still works after edits.
- Uploading a new workbook replaces the roster with that file's Faculty sheet. "Download current data" downloads the current Faculty list, not the roster; uploading such a file again replaces the roster with its Faculty sheet.
- Loading a sample (Reset Data) clears it. Backups save and restore it; a backup made before this change restores with an empty roster.
- **Super Admin only in the browser.** A Faculty Member never receives it (`forFaculty` removes it). A Dean's or Program Chair's copy is built by `DEP.forChair` and does not include it, so chairs keep the typed form (their department copy cannot check names or IDs against teachers of other departments). This is a scope boundary of the proposal; it can be revisited.

## Faculty form (Add Faculty)

- **When the roster has teachers** the form opens in *From the workbook* mode, with a chooser of roster teachers **not already in Faculty** (matched by ID number ignoring case and spaces, otherwise by name ignoring capitals and extra spaces). Teachers are listed "Last, First Middle - ID number" (or "(no ID number)"), sorted by name, with a small filter box matching name or ID.
- **Picking a teacher** fills last / first / middle name (or the whole name for an old-style row), ID number, subject areas, employment status, preferred days, teaching time, times they can't teach and preferred time slots - the same values the upload would have created.
- **Name and ID number are shown read-only** once a teacher is picked, with a note that they come from the workbook. The scheduling fields (areas, status, days, times, both grids) stay editable as today. A typo in the workbook is fixed in the workbook; a rename after adding is still possible in Edit Faculty as today.
- **A workbook row with no ID number** fills an empty ID box that says the workbook has no ID number for this teacher, and saves without one (as that row would have been imported). The ID is not invented.
- **Old-style whole-name rows** are saved as a whole name without parts, as pre-2026-12-12 teachers are today.
- **Validation** is unchanged otherwise: no duplicate name, no invalid or duplicate ID, at least one subject area.
- **Link: "Not in the school's data? Type the details instead."** switches to today's typed form (name parts, optional ID box, all other fields as today) for a teacher who is not in the workbook.
- **When the roster is empty** (old database before the next upload, or sample data) the form opens in the typed form with a short note that teachers can be chosen from the workbook after a workbook is uploaded with the Excel importer. Nothing breaks.
- **Edit Faculty** is unchanged: no picker, fields stay editable, renames still relink accounts.
- **CSV paste** is unchanged.

Known limit: a teacher with no ID number who is renamed by hand in Edit Faculty no longer matches their roster row, so the picker can offer that row again. With an ID number they stay matched. No roster editing screen is added; the workbook is its source.

## Storage and server

- `datacheck.js`: `facultyRoster` is optional (missing or null = empty) and is checked like the Faculty records: text name and optional parts/ID/status, string areas, day names, teaching-time names, numeric period ids within the current grid. A bad entry names its position.
- `server/db.js`: `faculty_roster` table plus child tables for subject areas, preferred days, teaching times and period slots (kind unavailable / preferred). `saveSchoolData` clears and rewrites them in its existing transaction; `loadSchoolData` reads them back in order and returns `facultyRoster` only when it has entries, so data saved before this change keeps the same shape.
- `server/api-data.js`: `forFaculty` removes `facultyRoster`. The Super Admin's data carries it; chairs' copies are built without it and the chair merge keeps the server's copy.
- `importer.js`: `parseWorkbook` also returns `roster` (independent copies of the parsed Faculty rows, minus the fields above), and `[]` when the file has errors. The parsed `data.faculty` is unchanged; template and columns are unchanged.
- `app.jsx`: new state `facultyRoster`, cleaned in `normalizeData`, sent with the data only when non-empty, saved with the autosave effect, replaced on upload, cleared on sample reset, included in `dataSnapshot`, backup and restore.

## Acceptance criteria

- Applying a workbook upload keeps every Faculty row as a roster entry; each roster entry matches what the upload put in Faculty (same name parts, ID, areas, status, days, times, slots).
- As Super Admin, Add Faculty offers the workbook teachers who are not yet in Faculty; picking one fills the name and ID automatically without typing; saving creates the teacher with the workbook ID number.
- A teacher deleted from Faculty is offered again; editing a teacher does not change the roster.
- A teacher not in the workbook can still be added with the typed form.
- The roster survives a save and reload, a backup and restore, and reopening an existing database; old data and old backups without a roster still load and pass the checks.
- A Faculty Member's data never contains the roster.
- CSV paste behaves exactly as before.
- All test suites pass, `app.js` is rebuilt from `app.jsx`, the testing guide describes the new form, and a browser check on a temporary trial server passes with no console errors.

## Out of scope

- No screen to view or edit the roster, and no automatic ID for CSV pasted rows, hand-typed teachers or workbook rows without an ID.
- No roster in a Dean's or Program Chair's copy; no department filtering of roster teachers.
- No curriculum import or other panel items.

---

# Part 2: Dean and Program Chair names in parts (panel item 1, design 2026-12-17)

**Status:** Proposed. Waiting for the user's go-ahead on this section. Same branch, a second commit after the roster commit.

## Decisions confirmed with the user (2026-12-17)

1. Dean and Program Chair accounts take **Last name, First name, Middle name** like teachers, in the Accounts form and in the workbook's Deans and Program Chairs sheet.
2. **No title** ("Dr." and the like): the template examples drop it, as teachers have none.
3. Names show **the way teacher names do**. Accounts that already have one whole name keep it unchanged until someone edits them.
4. Room Name stays a typed box (it creates a new room; workbook rooms come from the Rooms sheet).

## What is stored

- `accounts` gets three optional columns, `last_name`, `first_name`, `middle_name`, added by the existing column-migration list in `server/db.js`. Old database files open unchanged.
- An account keeps its `name` as today, built with `E.fullName` from the parts when it has them, so everything that reads `name` (sign-in greeting, account list, logs, approval "by", chair-to-teacher name checks) keeps working with no change.
- `SA.normalizeAccounts` and `SA.makeAccount` carry the parts (text, each within the name limit; last and first required together, middle optional).

## Accounts form

- For Dean and Program Chair (and, see the open question, Super Admin), "Full name" becomes three boxes: Last name, First name, Middle name (optional), the same boxes and messages as Add Faculty.
- Editing an account that has only a whole name shows that name in one box with a note, as Edit Faculty does for teachers named before parts; typing into the parts replaces it.
- Faculty Member accounts are unchanged: their name comes from the teacher.
- `PUT /api/accounts/:id` and `POST /api/accounts` accept and check the parts; the server builds `name` from them.

## Deans and Program Chairs sheet

- Columns become `Employee No. *`, `Last name *`, `First name *`, `Middle name`, `Department *`, `Position`, using the same `{ or: "name" }` rule as the Faculty sheet: a file with the old single `Name *` column still loads and makes a whole-name account.
- `DEP.chairPlan` rows carry the parts; its name checks (missing name, teacher with the same ID) use the built full name. The made account stores the parts.
- Template examples become `Dela Cruz / Ana` and `Ramos / Jose` (no "Dr."). "Download current data" writes the parts when the account has them.

## Open question for the user

- **Super Admin accounts too?** They use the same Accounts form and the first-setup page. Recommended: yes in the Accounts form (one rule for every typed name, fewer special cases); the first-setup page as well, so the first Super Admin is named the same way.

## Acceptance criteria

- A new Dean or Program Chair made in the Accounts form or from the sheet has the three parts stored, and is listed "Dela Cruz, Ana Lopez" like a teacher.
- An old single-Name sheet still makes accounts; an old account with one name shows and saves unchanged.
- Server, accounts and importer tests cover the parts (store and reload, old file, old account, missing last or first name); all suites pass; `app.js` rebuilt; testing guide updated; browser check on a trial server.

## Out of scope

- No splitting of existing whole names automatically (a name cannot be split reliably).
- No title field.
