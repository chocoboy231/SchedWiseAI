# Platform codes of a class (OrangeApps, ClassIn) — design

**Date:** 2026-12-01. **Branch:** `class-codes` (from `main` a7e1bfc). **Defense:** 2026-12-09.

## Why

In the user's words: "originally, our current schedule has codes from different platforms to access that platform: LMS and ClassIn. those codes are integrated in the schedule. in our system, we dont have that. what do we do about it?"

The school's present schedule is a table per year and section with one row per course: code, course, units, onsite time, day, hours and room, online time, day and hours, an **OrangeApps** code, a **ClassIn** code, and the teacher. So one class (a subject for one section) has one code per platform, and whoever has the schedule can read them. Asked who makes the codes: "the office makes them, teachers only read them".

## Goals

- Every class can have an OrangeApps code and a ClassIn code, kept with the class.
- A teacher reads the codes of their own classes where they look for the class; students get them on the printed section timetable, as today.
- The office enters many codes at once, at any time, without touching the schedule, also while it is locked.

**Not goals:** opening or signing in to OrangeApps or ClassIn; fetching codes from them; more than one code per platform and class; a list of platforms that can be changed in the app; a student role; two meetings a week per class (a known limit of SchedWiseAI, discussed apart).

**What would make this a failure even if it works:** codes that disappear after a regenerate, an update or an edit of the subject; a teacher who can read another teacher's codes; lost leading zeros; a code change that unlocks the schedule or asks for an update.

## Approaches

- **A. The codes belong to each class and show wherever it is read; a printed table like the school's own** (the user asked for more on this one and settled its open question). The codes follow the class through everything.
- B. A separate page with a list of codes only. Quicker to build, but the codes are then not on the schedule, which is what is missing.
- C. Typing the codes into the subject's name. Works today, and breaks search, exports and every comparison by name.

## The codes

Two optional texts on a subject record (a subject for one section is one class): `orangeAppsCode`, `classInCode`. The two platforms, with their labels as on the school's schedule, are one list in `engine.js` (`PLATFORMS`), which every screen, file and test uses.

- A code is text: spaces around it are dropped, leading zeros stay, at most 40 characters, no line breaks. Empty means none.
- Two classes with the same code of one platform give a **warning**, not an error (two parts of one course can share a room).
- They are part of the class, not of the timetable: generating, updating, locking, unlocking, restoring a version, and another teacher (Give classes) leave them alone. Deleting a subject deletes its codes.

## Where they are seen

| Who | Where |
|---|---|
| Faculty Member | Overview: **Next class** and **Today**; Class Schedules → **My Schedule**. Each code with a **Copy** button. Only their own classes |
| Administrator, Chair | Class Schedules → **By Faculty**; the subject's form; Export CSV (timetable and Subjects: two more columns) |
| Students | **Print section timetables**: below the grid, a table of the section's classes (below) |

```
NEXT CLASS
IT301 · BSIT-3A — System Administration
Today, 4:00-5:30 PM · Online
OrangeApps 00000000 [Copy]   ClassIn 000000000 [Copy]
```

```
BSIT-3A — Class schedule          [the weekly grid, as today]
Code   Course                  Units  Day  Time       Room   OrangeApps  ClassIn    Teacher
IT301  System Administration   3      Wed  4:00-5:30  Lab B  00000000    000000000  ...
```

- The table is printed when **Include platform codes** is ticked (beside Print section timetables; on at first, because the school prints them today). Unticked, the page is exactly as it is now. It goes on the same page when it fits.
- The Weekly Grid's cards do not show codes (too small). Notifications and the security log never contain a code.

## How they get in (Administrator and Chair)

1. **One class:** Subjects → Add or Edit: two boxes, both optional.
2. **Many classes:** **Class codes…**, on Class Schedules and on Subjects:

```
Class codes                                     OrangeApps and ClassIn
30 of 48 classes have both codes. 18 have one or none.

[ Download list (.xlsx) ]   [ ] only classes without both codes
[ Choose filled list (.xlsx)… ]

codes.xlsx:  42 new · 3 changed · 3 as they were · 0 not found
  IT302 · BSIT-3A   ClassIn 111111111 → 222222222
                                                   [ Cancel ]  [ Apply ]
```

   The list has Program, Subject code, Subject name, Section, Teacher, Day, Time, OrangeApps code, ClassIn code. Only Subject code, Section and the two codes are read back. **An empty cell leaves that code as it is** (a code is removed in the subject's form). The whole file is refused, with the row and the reason, when a class is not found, a class is in it twice, a code is too long, or Excel turned a code into a date; nothing changes until **Apply**.
3. **First set-up:** two optional columns at the end of the workbook's Subjects sheet (**OrangeApps code**, **ClassIn code**), in the template, its instructions and "Download current data". Older workbooks work as before. Codes are read as Excel shows them, as ID numbers are. "Replace your data?" says how many classes have codes now that the file does not have.
4. **CSV import of subjects:** two optional columns, `orangeAppsCode` and `classInCode`.

*(My calls.)* A change made with the list is one line in the security log ("Added or changed the codes of 45 classes"); each teacher whose classes are in it gets one notification ("The platform codes of 3 of your classes were added or changed."). IT staff do not get the Class codes window; they can put codes in the school workbook they already upload.

## A change of codes is not a change of the schedule

- It is saved while the schedule is locked (no class moves, so the server's lock lets it through) and never asks for an update, also when the schedule has conflicts at that moment.
- The subject's form keeps every field it does not edit, as the teacher's form does.

## What the server does

- `subjects.orangeapps_code`, `subjects.classin_code` (older databases get them when opened); `datacheck.js` checks that they are text.
- `forFaculty`: a Faculty Member's copy of the data has the codes of the classes they teach in the current schedule, and of no other class.
- Backups contain the codes (they are locked with a password), and so do the Excel files the office downloads.

## Decided while building

- **Who is told.** The notification names the teacher and their classes ("Platform codes changed for Ana Cruz: IT301 · BSIT-3A."), because Administrators and Chairs see everyone's. When a change concerns more than ten teachers, everybody gets one notice instead: the first full list of a school concerns over a hundred, and the bell keeps 100. A code changed in the subject's form is told and logged the same way.
- **The list follows the classes.** The check is made again whenever the classes change while the window is open (somebody else's save), so what Apply makes is always what is shown.
- **Text columns.** Excel keeps typed zeros only in cells formatted as Text, so the code columns of every downloaded file are, with nothing in the empty ones; in the school workbook also the next 1,000 rows, where people type. Checked with the real Excel.
- **On paper** the table is printed for a section that has at least one code, and the tick is there only when one of the chosen classes has one. A code of up to 11 digits stays on one line, on A4 and on short bond; the codes are in the fixed-width letters of the sign-in slips (0 and O, 1 and l look different).
- **Two flaws of the printed timetable itself** were on that page already and are fixed: "11:30 AM-1:00 PM" crossed the line of its column, and so did a very long word. Nothing else on it changed.
- **Samples** have made-up codes, so the demonstration needs no typing.

## Honest limits

- A code lets a person into an online class. SchedWiseAI shows it only to those who need it, but a printed timetable or an Excel file can be passed on.
- The codes are as right as what the office enters: SchedWiseAI cannot check them with OrangeApps or ClassIn.
- A class has one meeting a week here. Where the school's two meetings are entered as two subjects, each has its own boxes; fill in the online one.

## Left to the builder

Wording and layout; how the list's reader shares code with the workbook's (`importer.js`); where the codes line lives, as long as the screens share it.

## Testing

- **Automated**, written first: the code's rule (leading zeros, long numbers, dates); the workbook's columns, old workbooks, the template and the current data; the codes list (new, changed, unchanged, empty cells, not found, twice, a class renamed meanwhile); data checks; the database (round trip, older database); what a Faculty Member receives (no other class's code anywhere in the JSON); a locked schedule accepts a save that changes only codes.
- **In a real browser:** entering one and many, with the schedule locked and not; codes kept through generate, update, Give classes, an edited subject, a restored version and a backup; Overview, My Schedule and Copy as a teacher; By Faculty; both CSV files; "Replace your data?"; printing on A4 and short bond, with and without the tick; phone width; the school-sized data.
- The testing guide gets tests for it; README and the video script follow.
