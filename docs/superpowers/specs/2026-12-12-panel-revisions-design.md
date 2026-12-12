# Panel revisions for the Super Admin side (design, 2026-12-12)

**Why:** the panel's revisions after the final defense (2026-12-09): specific time slots for teachers, a purpose for
room capacity, AI suggestions of the most qualified teacher, no academic rank, load in hours (one laboratory unit is
3 hours), and the full name broken down. Agreed in chat ("teachers only; go ahead"; "load in hours"; "ignore the readme
file for now and focus on the system"). Built on branch `worktree-panel-revisions`; main stays the presented version.
The panel's list of UI/UX tweaks has not come yet and is not part of this.

## What gets built

1. **No academic rank.** Gone from the Faculty form, the teacher's profile and My details, the Faculty and report
   exports, the workbook (template, guide, export), the CSV import and the privacy notice. An old workbook with the
   column still uploads (the usual note: "The column 'Academic rank' is not used, so it was ignored."). The server drops
   it on every save, so an old backup or an old browser tab cannot bring it back.
   *My call:* the database keeps its `academic_rank` column, always empty, so an older SchedWiseAI can still open and
   save the database (dropping the column would break saving there).
2. **Load in hours.** A class's hours are its units if it is Online and its units × 3 if it is Laboratory
   (`E.hoursOf`). Every load counts hours: the AI's overload rule and balance, Give classes, the Faculty list and
   profile, Departments, Reports, both Overviews, Conflict Detection's overload warning. A teacher's maximum is in hours
   ("Maximum Teaching Hours", 1–60; the workbook's "Max hours *"). Subjects keep their units and show the hours beside
   them on the Subjects page. The timetable does not change: one 1.5-hour meeting per class a week.
   *My calls:* the stored field keeps its name (`maxUnits`, column `max_units`) and now means hours, so saved data needs
   no change and every saved maximum carries over as the same number (21 units → 21 hours); an old workbook's
   "Max units" column is read as hours, with a note. The range grows from 40 to 60 because labs count triple.
3. **Name in parts (teachers only).** The Faculty form and the workbook's Faculty sheet have Last name, First name
   (both required) and Middle name. The full name everywhere is "First Middle Last", built from the parts, so a renamed
   teacher keeps their account (the existing rename relink). The Faculty list shows "Last, First Middle" and sorts by
   last name. Sample teachers get parts.
   *My calls:* the parts are real columns (`last_name`, `first_name`, `middle_name`, added like `id_number`). A name
   saved whole before stays whole (the computer cannot tell where "Maria Dela Cruz Santos" splits): the form shows it and
   keeps it until Last and First name are filled in. The workbook still reads the old "Name" column; its export adds a
   "Name" column only for teachers without parts, so it uploads again.
4. **Exact times in the Faculty form.** The day-by-period grid of the availability requests (`SlotPicker`) is added to
   the Faculty form: click a period (or a day's name) to mark when the teacher can't teach; their current classes show
   in the cells. It saves to the same blocked times the AI already respects (`unavailableSlotIds`); Morning/Afternoon/
   Evening stays as the quick option. A change shows on Conflict Detection like any other.
5. **AI suggestions in Edit Assignment.** The qualified teachers are ranked by the rules the genetic algorithm follows:
   free at the chosen time (no other class then, not marked unavailable, inside their teaching time), then hours left
   under their maximum, then a preferred day or time, then the lightest load (share of their maximum). The top 3 that
   break no rule show as "AI suggestions" with the reason ("Free at this time · 9 of 24 hours · prefers Monday"); a
   click picks one. The Faculty drop-down lists the same order and names a problem ("busy at this time"). It follows the
   Time Slot chosen in the same window. (`E.suggestTeachers`)
6. **Room capacity shown.** A laboratory class's room on the Weekly Grid (screen and paper) reads
   "Lab 201 · 38/45 seats". Edit Assignment says how many students the class has, and that only laboratories with that
   many seats are listed. The AI's capacity rule itself is unchanged (it never puts a class in a room too small).

## Not built (named, not needed now)

README, Testing Guide and video script updates (asked to ignore for now); the UI/UX tweaks list; suggestions on other pages;
name parts for accounts and the Deans and Program Chairs sheet; splitting saved whole names automatically; a
"Prefer" mark in the Faculty form's grid; renaming the internal `maxUnits` field.

## Checks

Test first in tests/*.test.js: `E.hoursOf`, overload and load in hours (a laboratory class counts triple),
`E.fullName`, `E.suggestTeachers` (order and reasons), importer (Max hours, old Max units with a note, name parts, old
Name column, no academic rank), server (name parts saved and read back, academic rank never stored). Then all six
suites, a rebuild of app.js, and a browser check with a temporary database: Faculty form (parts, grid), Faculty list
order, Edit Assignment suggestions and seats, Weekly Grid seats, hours on the Faculty list and Overview.
