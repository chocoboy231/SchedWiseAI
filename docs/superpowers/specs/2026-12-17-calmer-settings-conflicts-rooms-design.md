# Calmer Settings, Conflict Detection and Rooms; no search boxes on the pages

Date: 2026-12-17. Chosen by the user from `downloads/settings-conflicts-rooms-proposals.html`: **Settings C** (tiles), **Conflict Detection B** (checklist), **Rooms A** (room cards). And: "remove the search bar inside the pages. we already have a search bar on the header".

Same rules as before: `DESIGN-todoist.md` layout ideas, the app's own colours, Inter and icons; nothing that works today is lost; no server or permission change.

## Settings · C (every role)

A grid of tiles (2 a row, 1 on a phone), one per section the role has today. Each tile: icon chip, title, one line of state; a click opens the section in a pop-up with exactly today's contents and buttons.

| Tile | Who | State line | Pop-up |
|---|---|---|---|
| Your account | everyone | "Two-step sign-in on/off" | `YourAccountCard` (change password, two-step) |
| Privacy notice | everyone | "Accepted on <date> by <who>" | today's card: read it; Super Admin edits |
| Backup and restore | `backup` | "Locked with a password you choose" | today's two buttons and their pop-ups |
| Testing tools | `testingTools` | "Loaded: <your school's data / sample>" | sample data and test conflicts, as today |
| About SchedWiseAI | everyone | "Capstone prototype · data kept on this computer" | today's text |

A teacher sees three tiles. Pop-ups that open their own pop-ups (backup password, restore, privacy edit) stack as today.

## Conflict Detection · B (Super Admin, Deans and Program Chairs)

1. **Summary line** (green when none, red otherwise): "N conflicts in M rules" plus what to do. No update button here, as today (Class Schedules has it).
2. **Cannot be scheduled** and **Waiting for a teacher with room**: kept as today's two boxes, restyled as cards (they are things to fix, not rules).
3. **The checklist**: one card, one line per rule (today's 10 rows, same names and descriptions): a green tick and "None", or a red count. A red line opens a pop-up with that rule's conflicts in words, `Paged` as today, each a **Show on the grid** button that does what it does today. The Constraint/Count/Description table goes.
4. A Dean or Program Chair sees the counts only, as today (their per-conflict list is not computed today), so their red lines show the count and the description and do not open.

## Rooms · A (Super Admin edits; Deans and Program Chairs look)

- Header (`PageHead`): "Rooms", "N laboratory rooms, shared by every department. Online classes need no room." For the Super Admin: **More** (Upload CSV, Download CSV) and **Add room**; for others the line "Only a Super Admin changes them." and **More** with Download CSV only.
- One soft card per lab: icon, name, seats; a bar "X of Y hours" with a word: *Not used*, *Has room*, *Busy* (≥ 65 %), *Almost full* (≥ 85 %). Hours come from the existing `roomHalves` and `E.DAYS.length * E.HALVES` (as Reports uses); before a schedule exists the bar is left out.
- A card opens the room pop-up: seats, the week as a small grid (taken periods shaded, from the schedule's meetings in that lab), the classes in it (code · section · day and time), and for the Super Admin **Edit** and **Delete** (today's form and confirm).
- The header search's room result opens this pop-up for everyone (today a non-editor is only sent to the page).

## No search boxes on the pages

The header's search finds teachers, subjects and rooms. Removed:
- **Faculty**: the page's search box. Status, subject area and employment filters stay in the **Filters** pop-up; the chips stay.
- **Subjects**: the page's search box. Its program/year/type filters stay.
- **Accounts**: the page's search box. Role, department and status stay in **Filters**. So that accounts can still be found by name, the header search gets an **Accounts** group for the Super Admin (name, username or ID; up to 5) that opens the account's pop-up on the Accounts page.

Kept: the search boxes inside pop-ups (Accounts' Show all list, the security log), which search only that pop-up's list. (Say if these should go too.)

## Testing

- All six suites pass.
- Trial server, as Super Admin, a Dean and a teacher: each Settings tile and pop-up (password change, two-step, privacy, backup download, sample data); Conflict Detection with test conflicts (Settings → Testing tools), a red line's pop-up and Show on the grid, the Dean's view; Rooms cards and pop-up, Edit/Delete, More CSV, the header search opening a room and an account; Faculty/Subjects/Accounts have no page search and their filters still work. No console errors; phone width.
- `docs/TESTING_GUIDE.md`: steps that use the Settings cards, the conflict table, the Rooms table and the page search boxes are reworded.
