# A simpler SchedWiseAI — design

Date: 2026-12-03 · Branch: `feature/simpler` · Status: written for the user's approval

## Why

The user asked to make SchedWiseAI "simpler" before the final defense on 2026-12-09, with this list:

- Faculty: only Full-time or Part-time.
- Workload Management: delete the page; put its bar graph in Faculty.
- Schedule History: no own page, show it with a button; a pie chart instead of the chart it has.
- Accounts: "make Academic Admin and Department Chair one role"; add a delete button; a new workbook upload deletes the old accounts but keeps any that appear again.
- Faculty Member page: hide GA Convergence behind a button, or remove it.

Asked what the one role means, the user answered: "academic admin is now Super Admin that overseers all, while department chair becomes Dean/Program Head". So it is a renaming: two roles stay, with the same powers as today.

## Decisions the user made

| Question | Answer |
|---|---|
| The two admin roles | Academic Administrator → **Super Admin** (oversees the whole school); Department Chair → **Dean/Program Head** (their own department, as today) |
| What the history pie shows | The saved versions by **how they were made**: Full generation, Update, Gave classes |
| Teachers saved as Contractual | Become **Part-time** |
| Where the workload bar goes | **In each row** of the Faculty table (Current Load column) |
| Deleting old accounts on an upload | A **ticked box** in the "Replace your data?" window, naming who goes |

## Goals

1. **Employment status** is Full-time or Part-time, everywhere: the teacher form, the Faculty filters, the template and its instructions, uploads, saved data, the samples.
2. **Workload Management** is gone (sidebar, page, permission table). Each teacher's load bar (load % of their own maximum, coloured by load status, with the mark at the near-capacity cutoff, capped at full width) is in the Faculty table's Current Load column, beside "assigned / max units" and the "N for other departments" line of a shared teacher. The Overview's "Workload details" links open Faculty instead.
3. **Schedule history** has no page. On Class Schedules, the Super Admin has a **Schedule history** button (with the number of saved versions) that opens a window with:
   - a **pie chart** of the saved versions by how they were made (Full generation / Update / Gave classes), with a legend giving each count and share, and a text equivalent for screen readers;
   - the versions table as today (Version with Best/Current, Type, Generated, Conflicts, Fitness, Generations, Restore, Export CSV, the locked note).
   The "Fitness Across Versions" bar chart is gone. Restoring works as today.
4. **Roles are renamed** wherever a person reads them: "Super Admin" and "Dean/Program Head" (plural "Deans/Program Heads"). Sidebar, account form, Accounts table, Overview ("Dean/Program Head · Nursing"), first-run screen ("Create the first Super Admin account"), every message of the browser and the server ("Only a Super Admin can approve a schedule."), the security log, exports, the template, README and the testing guide.
5. The workbook's **Chairs sheet** is called **"Deans and Program Heads"** in the template (Excel does not allow "/" in a sheet name). A file whose sheet is still called "Chairs" is read the same way. "Chairs from Excel…" becomes "Deans/Program Heads from Excel…", with its template in the new name.
6. **Deleting accounts:** each row's Delete stays as it is. "Turn off N accounts that belong to nobody in the Faculty list" becomes **"Delete N accounts that belong to nobody in the Faculty list"** (asked first, said to be permanent).
7. **An upload deletes the old accounts.** The "Replace your data?" window (for those who manage accounts: Super Admin and IT) gets a box, ticked already: "Delete the accounts of the N teachers and M Deans/Program Heads who are not in this file", with their names (folded when long). The box is not there when there is nobody to delete.
8. **Faculty Members do not see GA Convergence.** The Super Admin keeps the card as it is (with Hide/Show chart). Deans/Program Heads do not see it today and still do not.

## Non-goals

- What each role may do does not change, except that the pages "workload" and "history" are gone (the history window is the Super Admin's, as the page was).
- The scheduling engine's logic does not change. `engine.js` changes only in its list of statuses and its sample maker.
- The stored role names (`admin`, `chair`), the database and the API paths stay, so existing databases, sessions and accounts work unchanged.
- No per-department history, no new charts elsewhere, no change to the Reports or Departments pages.
- The video scripts are not updated here.

## Anti-goals (a failure even if it works)

- An upload deletes a Super Admin or IT account, the uploader's own account, or the account of anybody who is in the new file.
- An older database or workbook stops working: "Contractual" anywhere, or a "Chairs" sheet, must still be read.
- A Dean/Program Head can no longer save because of the status change. The server refuses any change to a teacher shared with other departments (`departments.js` mergeTeachers compares every field). So Contractual → Part-time must be done the same way by the server, on the stored data a Dean's copy is made from and compared with, and by the browser.
- Department limits stop being enforced by the server.

## Who counts as "not in this file" (goal 7)

- A **Faculty Member** account that, after the upload, belongs to no teacher of the new Faculty sheet. An account that follows a renamed teacher (today's name-follow by ID number) belongs to that teacher and is kept.
- A **Dean/Program Head** account whose username (employee number) is not a row of the new file's Deans and Program Heads sheet: only when the file has that sheet with at least one row. With no such sheet, or an empty one (the template says it may be left empty), these accounts stay as they are.
- Never a Super Admin or IT account, and never the account of the person uploading.
- Everyone in the file keeps their account as it is: username, password, two-step sign-in, read marks. The deleted are signed out at once (their sessions go with the account).
- It is done by the server in the same step as replacing the data and making the new accounts. If the accounts changed after the window opened, nothing is saved and the person is asked to try again. The security log says who deleted which usernames. Unticked, nothing is deleted, as today.

## Contractual → Part-time (goal 1)

- Uploads: "Contractual" is read as Part-time, with a note: "N teachers were Contractual: Part-time used." Any other unknown status is an error: "Use Full-time or Part-time." Empty is Full-time, as today.
- Saved data: Contractual is Part-time when the data is opened, by the browser and by the server (see the anti-goal), and is saved so from then on.
- The samples: no Contractual teachers; the samples are otherwise the same as today (the sample maker's random sequence does not change).

## Approaches considered

- **Renaming:** labels only (chosen) or also the stored role names. Renaming the stored names would need a database conversion and change nothing a person sees.
- **History:** a window opened from Class Schedules (chosen) or a section at the bottom of Class Schedules, which would make that page longer.
- **Load bar:** in each Faculty row (the user's pick) or one bar chart above the table.
- **Old accounts on upload:** a ticked box (the user's pick) or deleting without asking and reporting after.

## Constraints

- Work on `feature/simpler` in its worktree; main is untouched until the user says "commit and merge it"; commits as chocoboy231 without a Claude trailer.
- Test first for the logic (permission table and labels, importer, status change, server deletions on upload and of unlinked accounts); checks in the real app (headless browser, throwaway server) for the screens.
- Every existing suite passes; tests that state the old names or pages are changed, and each one is listed.
- `app.js` rebuilt; README (roles, pages, API, test counts) and the testing guide (renamed roles; the Workload, History and Faculty steps; the total recounted) updated.
- The user's real database and Downloads folder are never touched; test files for the user go in `downloads\`.

## Left to the builder

- The pie's colours (the app's palette, readable in print) and the legend's layout; where exactly the history button sits.
- Wording, as long as it uses the new names and says what happens.
- Where the shared Contractual → Part-time function lives, as long as the server and the browser use the same one.
- Whether code comments and test names keep "chair" and "admin" (the stored names stay, so they may).
