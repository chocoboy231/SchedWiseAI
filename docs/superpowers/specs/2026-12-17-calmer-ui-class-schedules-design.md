# Calmer, easier interface — starting with Class Schedules

Date: 2026-12-17. Status: approved by the user on 2026-12-17.

## Why

Many of the app's users are not tech-savvy. The user wants the app easier to find your way around and easier on
the eyes, with accordions and pop-ups (modals) hiding what is not needed at the moment. The page that matters most
is **Class Schedules**: that is where people get lost today.

## What stays (settled with the user)

- The colours: navy sidebar, amber main buttons, the class-card colours (yellow lab, blue online, orange "Moved",
  red "In conflict").
- Every icon, every page, every button's job, the wording of rules and messages.
- Printed pages (Weekly Grid print, section timetables, account slips) look as they do now.
- `DESIGN-todoist.md` is used only for its calm layout ideas: more space, fewer things on screen at once, soft card
  lines, muted secondary text, selection shown by a gentle fill. Its colours and fonts are **not** used.

## Goals

1. On Class Schedules, a first-time user can answer "when and where are my / this section's classes?" without help.
2. Each screen shows one main thing; the rest is one click away in an accordion or a pop-up.
3. Less visual noise: fewer borders and buttons side by side, more space, larger click targets (at least 40 px).
4. Keyboard and screen readers keep working (accordions are real buttons; pop-ups use the existing `Modal`).

## Non-goals

- New features or new rules for scheduling, approval or permissions.
- A dark mode, new fonts, a mobile app.
- Changing the server, the engine or the data.

## Anti-goals (a failure even if it "works")

- Hiding something a user needs every day behind extra clicks (for example the timetable itself, or Approve).
- A Super Admin who builds schedules all day being slowed down noticeably.
- Anything that changes what prints.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Rework the interface page by page in `app.jsx`, with two small shared pieces (`Accordion`, `PageHeader`) and the existing `Modal`. Class Schedules first, then the other pages in later rounds, each shown to the user. | Real structure changes (accordions, pop-ups) are possible; each round is small and checkable. Takes several rounds. |
| B | A CSS-only pass in `styles.css` / the Tailwind config. | Fast and low-risk, but can only change spacing and borders: no accordions, no pop-ups, nothing easier to navigate. Does not meet the goal. |
| C | Rebuild the whole interface at once. | Most consistent result, but a huge change to an 8,400-line file at once is hard to check and risky. |

The user accepted the general idea (A) on 2026-12-17.

## Design

### Shared pieces (built in round 1, used everywhere later)

- **`Accordion`**: a titled section that opens and closes. Header is a full-width button (icon, title, a short
  summary on the right such as "2 changes", a chevron). `defaultOpen` per use. Remembers nothing between visits
  (shortcut: open state is not saved; save it per account if users ask).
- **`PageHeader`**: page title, one plain sentence saying what the page is for, and the page's main action(s) on
  the right. Same place on every page.
- **Calmer cards**: a softer border and shadow, more padding, secondary text in the existing muted slate. Done
  through the class strings, not new colours.

### Class Schedules (round 1)

Text sketch, Super Admin / Dean / Program Chair:

```
Class Schedules
See when and where every class meets. Pick a course or section to make the timetable smaller.
                                                    [Print or download…]  [More ▾]
┌──────────────────────────────────────────────┐  ┌ Schedule status ───────── ▾ ┐
│ ( Weekly Timetable )  ( One teacher )        │  │  Pending review · Approve…   │
│ Course [All courses ▾]  Section [All ▾]      │  ├ What changed ──── 2 ───── ▸ ┤
│ Showing 69 of 69 classes · ■ Online ■ Lab    │  ├ How the AI did ──────────── ▸ ┤
│ Tip: click a class to see its details.       │  └ Upload a workbook ───────── ▸ ┘
│ ┌── Mon ── Tue ── Wed ── Thu ── Fri ── Sat ┐ │
│ │  …the same weekly grid…                  │ │
└──────────────────────────────────────────────┘
```

1. **Page header** with one sentence of help, replacing the scattered hint text.
2. **The two views as large, clearly named tabs** with icons: "Weekly Timetable" and "One teacher" ("My Schedule"
   for a teacher). Same views as today ("Weekly Grid", "By Faculty" / "My Schedule"), renamed for plain reading.
3. **Course and section choice sits inside the timetable card**, directly above the grid, with the class count and
   the colour key in one line, so "what am I looking at" is in one place.
4. **Tools into a pop-up:** Export CSV, Print / Save PDF and Print section timetables (with "Include platform
   codes") move into one **"Print or download…"** pop-up that explains each choice in a line. Class codes and
   Schedule history go under a **"More"** menu. What each tool does is unchanged.
5. **Side cards become accordions:** Schedule status (open), What changed (open when there are changes, with the
   count in its header), How the AI did (closed), the Excel importer (closed). For a teacher, Schedule status and
   What changed stay above the timetable as now, as accordions.
6. **Clicking a class opens a "Class details" pop-up for everyone** (subject, section, teacher, room, days and times,
   platform codes). People who may edit see a **"Change time, room or teacher…"** button in it, which opens today's
   edit window. Teachers and locked schedules can now see details too (today a click does nothing for them).
7. **"One teacher" view:** a larger teacher picker, then the classes **grouped by day in accordions** (today's day
   open), each class a calm row with time on the left. A teacher sees their own week the same way.
8. **Conflict banner** (from Conflict Detection) keeps its words and "Back to Conflict Detection", restyled as a
   calm red note under the header.
9. The **grid itself** keeps its layout and print behaviour; only its frame, header row and lines get lighter.

### Later rounds (each shown before building)

- **Sidebar:** same navy, same icons; pages grouped under small labels: *Set up* (Faculty, Subjects, Rooms,
  Departments), *Schedule* (Class Schedules, Conflict Detection), *Check* (Reports), *Admin* (Accounts).
  Overview stays on top. Roles still see only their pages.
- **Settings, Reports, the Faculty form:** long content split into accordions; the most-used section open.
- **Overview, Faculty, Subjects, Rooms, Accounts:** `PageHeader` and calmer cards.

## Constraints

- No new dependencies; `app.jsx` only (plus `styles.css` if needed), then rebuild `app.js` as the README says.
- Work on a branch in `.claude/worktrees/`; merge, push and Railway only when the user says.
- No top-level `const` in `app.jsx` that `engine.js` also defines.
- Behaviour changes (item 6: details pop-up; item 4: tools moved) update `docs/TESTING_GUIDE.md`.
- Check in a browser against a trial server (port 8095, temp database), for Super Admin, Dean/Program Chair and a
  teacher, including printing the grid and section timetables.

Builder notes (from the read-through):
- The "Print or download…" pop-up must close before `window.print()` runs, or the pop-up is what prints. Ctrl+P
  keeps working as now (the `beforeprint` listener is untouched).
- "More" is a small menu built like the existing account menu, or two buttons if no menu pattern exists: builder's
  call, as long as Class codes and Schedule history stay one click from the page.
- Pop-ups use the existing `Modal` (focus, Escape, scroll inside); no second modal component.

## Left to the builder

Exact spacing, chevron icon (an existing icon, or a small SVG like the others), the wording of the help sentences
(plain, one line, reviewed by the user in the mockup), and test updates where a test looks for old labels.

## Answered

1. Who struggles on Class Schedules: Deans, Program Chairs **and** teachers (user, 2026-12-17). So both views get
   equal care: the Weekly Timetable with Course/Section (Deans, Chairs) and the day-by-day "My Schedule" (teachers).
2. Builder's call, pending the user's objection: the "Class details" pop-up comes first for everyone, the Super
   Admin included, because one consistent click is easier to explain than role-dependent behaviour. If the Super
   Admin finds it slow, their click can go straight to editing later.

3. Tab names (user, 2026-12-17, after the clickable preview `downloads/class-schedules-preview.html`): "Weekly
   timetable", and the one-teacher tab is **"Faculty"** for the Super Admin and **"My Faculty"** for a Dean or
   Program Chair (replacing "One teacher"). The testing guide is updated to match; the Word video script is the
   user's and is not touched (it will show the old names).
4. The user said the preview "looks about right".
5. Faculty Members (teachers): the user is content with their page. Their Class Schedules page stays as it is today
   (no accordions, no day-by-day list, "My Schedule" keeps its name), with **one addition: the "Class details"
   pop-up** when they click a class (read-only, no Change button). This replaces items 5 (teacher part) and 7
   (teacher part) above.
6. **"Weekly Timetable"** (capital T) replaces "Weekly Grid" everywhere in the system, for every role, teachers
   included: the tab, the code comments, `docs/TESTING_GUIDE.md` (17 mentions) and `README.md` (10; the user said
   not to edit README for now, so ask before touching it). The internal tab key `"grid"` and names like
   `WeeklyGridPrint` stay.

Final tab names: Super Admin "Weekly Timetable" / "Faculty"; Dean or Program Chair "Weekly Timetable" /
"My Faculty"; teacher "Weekly Timetable" / "My Schedule".
