# Calmer Faculty, Subjects, Departments and Reports

Date: 2026-12-17. Chosen by the user from the clickable preview `downloads/pages-proposals.html`:

| Page | Proposal | Roles |
|---|---|---|
| Faculty | C · Teacher cards | Super Admin, Dean, Program Chair |
| Subjects | B · Curriculum board | Super Admin, Dean, Program Chair |
| Departments | A · Department cards | Super Admin, Dean, Program Chair (new for the last two) |
| Reports | B · Report tabs | Super Admin, Dean, Program Chair |

"Deans/Chairs: same as Super Admin."

## Why

The four pages are wide tables (Faculty 9 columns, Subjects 15) with many filters showing at once. Most users are not tech-savvy. The design rule (AGENTS.md, `DESIGN-todoist.md`) asks for fewer things at once, soft cards and pop-ups, while keeping the app's own colours (navy, amber, class-card colours), Inter and its icons.

## Rule for all four pages

**Nothing is lost.** Every filter, button, export and piece of information on today's pages is still reachable: either on the page, in a **Filters** pop-up, in a **More** menu (Upload from CSV, Download CSV, Class codes), or in the item's pop-up. The CSV files keep their columns. No new data, no server change, no engine change. The only permission change is Departments for Deans and Program Chairs (below).

## Faculty: C · Teacher cards

- Header: title, one line ("N teachers in the school", or for a Dean/Chair "N teachers of <department> and M Shared who also teach elsewhere", which replaces today's note box), **More** (Upload from CSV when allowed, Download CSV of the teachers shown) and the amber **Add Faculty**.
- Toolbar: today's search box and a **Filters** button. The pop-up holds Subject area, Teaching time, Employment status, Load status and Sort, with **Clear filters**. A small count "Showing N of M" stays.
- Quick chips (replace the four summary cards): Everyone N, Overloaded N, Without classes N, Full-time N, Part-time N, and one chip per teaching time. One chip on at a time, as the summary cards work today (`FacultySummary`'s `pick`). Overloaded and Without classes are hidden before a schedule exists.
- Cards in a responsive grid (about 230 px wide): initials, name (+ Shared badge), ID · employment, the load bar with "x of y h" (today's `LoadBar` colours and reason as its tooltip; "N for other departments" under it when set), subject areas as small tags, and the status pill.
- Clicking a card opens the existing **Faculty Profile** pop-up, which gains a row of the card's actions: See schedule, Give classes (when allowed), Edit and Delete (not for a Shared teacher). Delete keeps today's confirm.
- Empty and no-match messages stay word for word.

## Subjects: B · Curriculum board

- Header: title, one line ("N subjects, M classes", with the department's programs for a Dean/Chair), **More** (Upload from CSV, Download CSV, Class codes when allowed) and the amber **Add Subject** (hidden as today when a department has no program; today's note stays).
- Prerequisite problems: one orange line "N prerequisite issues" with **See them**, which opens a pop-up with today's list.
- Toolbar: a search box (code, subject name or section; new but small) and **Filters** (School Year, Program, Category).
- Board: one column per year level (1st to 4th; an "Other" column only if some class has another year level). Each column shows its count. One card per subject: classes with the same program, code and year level make one card. The card shows code, a Lecture / Lab / Online chip, the name, "N sections · H h", and a pin when a section has a fixed time.
- Clicking a card opens a pop-up: the subject's shared details (program, category, units and hours, specialization, prerequisite), then one row per section with semester, school year, enrolled, fixed time, class type and its Edit and Delete buttons. Today's 15 columns all appear here.
- On a phone the columns stack.

## Departments: A · Department cards

- Header: "Departments" with "Subject areas across the school: who teaches them and how full they are" and **Download CSV** (today's Department Summary columns). The sidebar label stays "Departments".
- Three tiles: Subject areas, Average load, Need attention (red/orange above 0, green at 0; "—" before a schedule for load).
- Cards, problem areas first, then A–Z: name, a status pill (No qualified teacher / Overloaded teacher / Conflict / All good), "N teachers · M classes", and a load bar with the percent.
- Clicking a card opens a pop-up: hours per teacher (today's bar chart data), each teacher's status pill, and a "What to do" sentence for each problem (today's issue texts from `computeAllDepartments`).
- Today's orange "Issues Requiring Attention" box and the expandable table go away; their content is in the pill, the tile and the pop-up.
- **Deans and Program Chairs (new):** the page joins their sidebar. It shows only the subject areas of their own department's classes (the sections they already receive), with their teachers, Shared ones included. The title reads "Subject areas of <department>". Nothing on it changes data.

## Reports: B · Report tabs

- Header: "Reports" (or "Reports of <department>"), with **Print or save as PDF**, which prints all four reports as today.
- Tabs as on Class Schedules: Teaching load · Room use · Subject area summary (Department summary for the Super Admin) · Conflicts. One report shows at a time, in a card with its title, its one-line description and **Download CSV**.
- The report contents are today's (bar charts, heatmap, table, conflict counts); only the conflict counts become a two-column table with zero rows quieter.
- Printing: all four panels are in the page; the hidden ones are hidden on screen only, so the print still has every report.
- The "no schedule yet" message stays word for word.

## Not changed

Overview, Class Schedules, Rooms, Conflict Detection, Accounts, the teacher's pages, the server, `engine.js`, CSV formats, the README.

## Testing

- `tests/accounts.test.js`: a Dean's and a Program Chair's pages now include `departments`.
- All suites pass (engine, importer, datacheck, accounts, cipher, server).
- Browser check on a trial server, as each role: every filter, chip, pop-up action, CSV and print still works; a Dean sees only their own areas.
- `docs/TESTING_GUIDE.md`: sections A (pages by role), E (Faculty), F (Subjects), H (departments), J (reports) updated.

## Open points (defaults chosen; say if you want otherwise)

1. The page keeps the name "Departments" although it lists subject areas. Default: keep it, with the subtitle explaining.
2. A Dean's or Chair's Departments page counts only their own classes' subject areas. Default: yes.
