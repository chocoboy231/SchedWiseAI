# Plan: calmer Settings, Conflict Detection and Rooms; no page search boxes

Design: `docs/superpowers/specs/2026-12-17-calmer-settings-conflicts-rooms-design.md`.
Branch `worktree-calmer-settings-conflicts-rooms` in `.claude/worktrees/calmer-settings-conflicts-rooms`, from `main` f5914e5.
Changes `app.jsx` (+ rebuilt `app.js`) and `docs/TESTING_GUIDE.md`. Commit only on the user's word.

## Task 1: Settings tiles
- `SettingsTile({ icon, tone, title, line, onOpen })` (StatTile look, a button).
- `SettingsPage`: tiles for the role's sections; `open` state; each opens a `Modal` (wide where today's card is wide) holding today's card body unchanged (`YourAccountCard`, `PrivacyCard`, backup block, testing block, About text). Keep every existing handler and child pop-up.

## Task 2: Conflict Detection checklist
- `ConflictsPage`: summary card, then "cannot be scheduled" and "waiting" cards (same content), then one card with one row per rule: tick/None or red count; `ruleOpen` state → `Modal` with the rule's description and today's `Paged` list of `onShowConflict` buttons (closes the pop-up first). Department view: rows do not open.

## Task 3: Rooms cards
- `roomWeek(room, sections, genes)`: the lab's meetings (day, start, halves, section) from `E.meetingsOf`.
- `RoomsPage({ rooms, sections, result, canEdit, onImport, onAdd, onEdit, onDelete, openRoom, onCloseRoom })`: `PageHead` + `MenuButton` More + `AddButton`; card grid with the usage bar; `RoomModal`-style pop-up (seats, week grid, classes, Edit/Delete).
- App: pass `sections`/`result`; header search room result → open this pop-up for every role (state `roomPopup`, go to Rooms).

## Task 4: Page search boxes out; Accounts in the header search
- Remove the search inputs from `FacultyPage`, `SubjectsPage`, `AccountsPage` (and their `text` filter use where it is page-only; keep the filter keys so `SA.filterAccounts` and helpers keep working with `text: ""`).
- `GlobalSearch`: an `accounts` prop (Super Admin only, loaded with `/api/accounts` when the role can manage accounts) and an Accounts group; choosing one goes to Accounts with `openAccountId`, which `AccountsPage` opens on load.

## Task 5: Finish
- Rebuild `app.js`; reword the guide; run the six suites; trial-server browser check (design's Testing list) as Super Admin, a Dean and a teacher; stop it and delete its files; update `AGENTS.md`.
