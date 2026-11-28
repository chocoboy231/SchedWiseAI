# Course and section schedules — design

**Date:** 2026-11-29 · **Status:** approved in chat ("for students and chairs, go ahead") · **Branch:** `course-schedules`

## Why

A college has courses (BSIT, BSN and so on). A Department Chair wants to see their course's schedule ("Nursing's schedule, IT's schedule"). Students need their own section's timetable, printed or as a PDF.

## Approaches considered

1. **One timetable for the college, viewed per course (chosen).** Teachers and labs are shared between courses: a General Education teacher teaches IT and Nursing classes, and two courses can use the same lab. With one timetable the AI keeps them from clashing, and a course's schedule is just that course's classes in it.
2. **A separate schedule for each course.** Nothing would stop two courses from booking the same teacher or room at the same time.

## Design

- **Course and Section filters** on Class Schedules → Weekly Grid, for the Administrator and Chair. A Faculty Member already sees only their own classes, and IT staff do not see Class Schedules.
  - **Courses** come from each class's Program (the workbook column, or the part of the section name before the first `-`).
  - **Sections** come from the section names, in natural order (BSN-2A before BSN-10A). A class with no section name appears only under "All sections".
  - A line says "Showing N of M classes".
- **Export CSV and Print / Save PDF** follow the filter. The print starts with a heading naming the course, the section, and the semester and school year when all the classes shown share them.
- **Print section timetables** (for students): with a course chosen, prints one page per section of that course. Each page is a compact table: Monday to Saturday across, the nine periods down, and in each class's cell its subject, room and teacher. Each page is headed by the course, section, semester and school year.
- **Remembered per account:** the chosen course and section are kept for each account in this browser, so a Nursing chair's Class Schedules opens on Nursing.

## Also decided while building

- **Print styles:** `styles.css` gets `print-only`, shown only on paper, and `page-break`. While section timetables print, the normal page is marked `no-print`, so only the timetables come out. `window.print()` returns when the dialog closes, then the page goes back to normal.
- **Counting:** `countOf` takes an optional plural ("16 classes", not "classs").
- **Semester names:** "1st Semester" is shown as stored; a bare "1st" gets the word added.
- **Print layout:** the day columns of a printed timetable are equal width.

## Checked

- **Helpers:** 10 in-page checks, written first and seen failing: courses, natural section order, sections with no name, the view filter, one timetable per section, cell contents, shared semester and school year, unplaced classes.
- **In the app**, with the expanded sample (48 classes, 16 each for BSIT, BSCS and BSIS; 0 conflicts):
  - **Filtering:** BSCS shows "Showing 16 of 48 classes" and its 4 sections. BSCS-2A shows "Showing 4 of 48 classes" and no other section in the grid.
  - **Export:** produced `timetable-BSCS-2A.csv`, with only BSCS-2A's 4 rows.
  - **Printed heading:** "BSCS-2A — Class schedule".
- **Print section timetables:** produced 4 pages (BSCS-1A to 4A) with 3 page breaks, each headed "BSCS · 1st Semester · School year 2026–2027 · 4 classes". The normal page was hidden on paper, and the print layout was removed afterwards. A preview of the printed page looked right.
- **Remembered choices:** the Administrator's BSCS was still there after a reload. The Chair started on All courses, chose BSIS, and kept it after a reload, separately from the Administrator.
- **Faculty Member:** no course filter.
- **Phone width:** the bar wraps, and the page doesn't scroll sideways.
- **Console:** no errors, apart from two caused on purpose to hold the print preview open.
- **Automated tests:** unchanged and passing: 53, 20, 20.

## Non-goals

- Separate schedules per course.
- Student accounts (students get the printed or PDF timetable).
- Limiting a chair to their own course (a known issue, after the defense).
