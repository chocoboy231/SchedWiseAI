# ID numbers and ready-made accounts — design

**Date:** 2026-11-30. **Branch:** `faculty-accounts`. **Defense:** 2026-12-09. Piece 2 of four; built after the fixes branch and pieces 1 and 4 are in `main`.

## Why

In the user's words: "Add ID Number to Faculty Members", and "I also want you to make pre-made accounts for the members when excel workbook is uploaded. i dont want to manually make accounts for 100 members now, do I?" Today a teacher has no number, and every account is made one by one on the Accounts page.

## Goals

- Every teacher can have an ID number, entered in the form or in the workbook, shown and searchable.
- Uploading the workbook makes an account for every teacher who has none, in one step. The person gets a list to hand out.
- Adding one new teacher later is just as easy, and so is making accounts for a list that is already in the system.

**Not goals:** sending e-mail; accounts for Chairs, IT staff or Administrators from the workbook (they stay hand-made); people registering themselves.

**What would make this a failure even if it works:** a first password someone could guess; a password that can be read again later; an upload saved without its accounts, or accounts without the upload; a second upload that changes anybody's password or locks anybody out.

## Approaches

**First passwords** (the user chose 1):
1. **A random one for each person; the list is shown once**, to save as an Excel file or print as slips. Nobody can guess one. The slips must be handed out, and a lost one needs a new password.
2. The ID number as the first password. Nothing to hand out, but anyone who knows a colleague's number could sign in as them first.

**Where the accounts are made** (told to the user, who agreed):
1. **On the server, in the same step as the upload, all or nothing.**
2. From the browser, one request per teacher. Rejected: it could stop halfway.
3. Only from a button afterwards. Rejected as the only way: a step that can be forgotten. The button exists as well, for teachers who are already in the list.

## The ID number

- *(My calls:)* optional, so older workbooks, backups and lists still work; 1 to 30 characters: letters, numbers, spaces and - . / _. Two teachers never share one, ignoring capitals and spaces.
- **Where it shows:** Add/Edit Faculty (a field under the name), the Faculty list (a column; the search finds it; Export CSV), View Profile, the teacher's own **My details**, the search box at the top, the Accounts page (beside the teacher). The Faculty paste-import takes an `idNumber` column.
- **In the workbook:** a column **ID number** after Name, in the blank template, in "Download current data" and in the instructions. A workbook without the column uploads as before. Two rows with the same number: an error that names both rows.
- **Excel's habits:** the number is read as Excel shows it, so 00123 keeps its zeros when the cell shows them. If Excel turned a number such as 2023-01 into a date, the upload says so for that row ("Excel changed this ID number into a date (Jan-23). Format the column as Text and type it again.") instead of storing a wrong number.
- The samples get numbers (2026-0001, 2026-0002, …).
- **Database:** a column `faculty.id_number`. A database from before gets it when it is opened (the way added by piece 4), with nothing else changed.
- **The privacy notice must change.** Today it says SchedWiseAI does **not** keep ID numbers. It will list the ID number among what is kept about teachers, and no longer among what is not.

## Accounts with the upload

```
Replace your data?
  98 teachers, 240 subjects and 12 rooms in college.xlsx will replace …
  [x] Make a sign-in account for the 86 teachers who have none
      10 already have an account and keep it, with their password.
      2 already sign in as Department Chair; they are left out.
      1 name changed (same ID number): Maria Reyes → Maria Reyes-Cruz. The account follows.
      3 accounts belong to nobody in this file. They stay; the Accounts page lists them.
  [ Download a backup first ]   [ Replace my data ]   [ Cancel ]
```

- The box is ticked when at least one teacher has no account. Administrators and IT staff see it (both may already upload and make accounts).
- Each new account: role Faculty Member, linked to that teacher, the teacher's name, a temporary password. At the first sign-in the person must choose their own, as today.
- **Username:** the ID number in small letters, spaces and slashes written as dashes. If there is none, or it cannot be a username (the app's rule is 3 to 32 letters, numbers, dots, dashes and underscores), or it is taken: the first letter of the first name and the last name, without titles and accents ("Dr. Maria Santos" → `msantos`), and a number when that is taken (`msantos2`).
- **Left out:** teachers who already have a Faculty Member account, and teachers whose name is the name of an account with another role *(my call: a Chair who also teaches should not silently get a second account; it can still be added by hand)*.
- **A changed name with the same ID number:** the account follows the new name (its own name too, if it was the teacher's). Accounts are linked to a teacher by name, as today.
- **People who are no longer in the file:** their accounts are not touched.
- Nothing is made when the upload is not saved (for example because someone else saved first).

## The list

```
86 accounts were made
Give each person their username and temporary password. They choose their own password the
first time they sign in. This list is shown only now: SchedWiseAI keeps no readable passwords.

  Name            ID number   Username     Temporary password   [ ] Show passwords
  Maria Santos    2023-0145   2023-0145    ••••-••••-••••
  …
  [ Save as Excel ]   [ Print slips ]                                   [ Close ]
```

- *(My calls:)* passwords are hidden on the screen until **Show passwords** is ticked (the file and the slips always have them); closing without saving or printing asks first.
- **Slips:** ten on a sheet (A4 or Letter), with cut lines: SchedWiseAI, the person's name and ID number, username, temporary password, the address to sign in at, and "You choose your own password the first time you sign in."
- **The Excel file** holds the same columns. The dialog says to keep it safe and delete it once everyone has theirs.
- The list is never stored: not by the server, not in the browser. Closing it, signing out or reloading the page ends it.

## Later, on the Accounts page

Three notices, each with one button, shown only when there is something to do:

- "12 teachers in the Faculty list have no account yet." **Make their accounts** → the same list.
- "45 teachers have not chosen their own password yet." **Make a new list for them** → new temporary passwords for exactly those accounts, and the same list (for a lost list or slips). It asks first: the old slips stop working. Someone already signed in with one is signed out.
- "3 teacher accounts are not linked to anyone in the Faculty list." (as today) **Turn them off** → asks first. Nothing is deleted.

With a hundred accounts the page also needs a **search box** (name, username, ID number) *(my call)*.

**Add Faculty** (Administrator): a box "Make a sign-in account", ticked; after Save the same list opens with that one person. A Chair does not see the box (Chairs do not manage accounts).

## What the server does

- The save that carries an upload or a new teacher may ask for accounts (`PUT /api/data` with `makeAccounts`: for all teachers without one, or for the named ones). The server checks `manageAccounts`, works out who needs an account from its own data, prepares the password hashes first (100 take about a second), then, in one transaction, saves the data, relinks changed names, adds the accounts and writes the log. If the data changed in the meantime, or any part fails, nothing is kept.
- `POST /api/accounts/teachers` makes the accounts of teachers without one; `POST /api/accounts/teachers/passwords` gives new temporary passwords to Faculty Member accounts that still have one; `POST /api/accounts/unlinked/disabled` turns the unlinked ones off. All need `manageAccounts`.
- Passwords: 12 characters from 31 letters and digits that are not easily confused, picked with the system's secure random numbers (about 59 bits), in three groups of four. Only the salted hash is stored. The answer that carries them is never cached.
- **Security log:** one line per step, with the count and the reason ("Made 86 Faculty Member accounts with the upload of college.xlsx", "Made new temporary passwords for 45 accounts that had not chosen their own", "Turned off 3 accounts not linked to a teacher", and one line per relinked account, as today). No password is ever logged.

## Honest limits

- The Excel file and the slips hold readable passwords until each person signs in. They must be handed out with care and destroyed.
- Everyone signs in on the computer that runs the server (it answers that computer only), as today.
- A username cannot be changed later, as today.

## Left to the builder

The exact wording and layout; how the box and the list are split into components; where the username rule lives (`accounts.js`, so it is tested with the other account rules).

## Testing

- **Automated**, written first: the ID number's rule, the workbook column (shown text, dates, duplicates, older workbooks, round trip), the username rule (titles, accents, "Last, First", duplicates, short names), who needs an account, renames by ID number; on the server: the whole upload in one step, all or nothing (a stale save, a failing part), permissions (a Chair or Faculty Member is refused), existing accounts untouched, what is logged, that no answer and no table holds a readable password afterwards, the two bulk steps; an older locked database gets the column.
- **In a real browser:** an upload with 153 teachers makes their accounts and the list; a second upload makes none and changes nobody's password; one new teacher with an account; the slips as a real PDF (ten on a sheet, none cut); a teacher signs in with a slip and must choose a password.
- The testing guide gets new tests; the README, the privacy notice and the video script are updated.

## What was decided while building

- **A changed name is followed only when it is clearly the same person**: the names share a word, the old name is gone from the new list, and the new one was not in the old list. Otherwise the question points it out in red and the account is not moved. (Rows shifted by one in a workbook must never hand one teacher's account to another.)
- The routes are `POST /api/teacher-accounts`, `…/passwords` and `…/turn-off-unlinked` (the names above would collide with `/api/accounts/:id/…`).
- The list counts as saved only once it is saved as an Excel file; after printing, closing still asks (a print can fail).

## Checked (2026-11-30)

- Tests first, seen failing, for every part. Suites now: engine 59, importer 24, datacheck 9, accounts 37, cipher 10, server 93 (232 tests), and `tests/run.html`; `app.js` rebuilt and up to date.
- On the server: the upload and its accounts are one step or nothing (a stale version, damaged data, someone saving or making an account while the passwords are prepared, the database failing on one of them); a second upload changes nobody; no readable password in any table, answer or log line.
- In a real browser (headless Edge) on throwaway servers: the ID number 19 of 19, the accounts 35 of 35, an upload while the server does not answer and one that is refused 4 of 4. The slips as real PDFs on A4 and Letter: ten on a sheet, each person once, nothing else on the paper.
- School size (137 teachers): the accounts and the list in 1.9 seconds, 14 sheets of slips, and the schedule generates.
- Everything before still holds: saving 37, requests 23, grid 19, printing 20; locked databases of 72747b4 and b2e1eff open, are upgraded and still open in the old version.
