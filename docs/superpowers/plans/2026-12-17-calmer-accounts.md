# Plan: calmer Accounts page

Design: `docs/superpowers/specs/2026-12-17-calmer-accounts-design.md`.
Branch `worktree-calmer-accounts` in `.claude/worktrees/calmer-accounts`, based on `main` 8758f4e.
Only `app.jsx` (and the rebuilt `app.js`) and `docs/TESTING_GUIDE.md` change. Commit only on the user's word.

## Task 1: Header, To do and filters (`AccountsPage`)

- Replace the card header and its three buttons with `PageHead` + `MenuButton` "More" (Departments…, Deans and Program Chairs from Excel…, Download the security log (CSV)) + `AddButton` "Add account".
- Move the six note boxes into one `Accordion` "To do" (`defaultOpen`, summary = count), one row each, same texts and buttons (`deleteUnlinked`, `makeForAll`, `newListFor`). Hidden when empty. `msg` stays above.
- Search box on the page; Role / Department / Status into `FiltersModal`; keep `SA.filterAccounts`, "Showing N of M", Clear filters.

## Task 2: Role cards and the Account pop-up

- `AccountRow` (initials, name, username, role · where, status pills; a button opening the pop-up).
- `RoleCard({ title, sub, icon, tone, accounts, onOpen, onShowAll })`: header like `DetailCard`, first 3 rows, "Show all N…". Cards: Super Admins, Deans and Program Chairs, Teachers, Role removed (only when present). Filtered-out cards hide.
- `AccountModal`-free `AccountActionsModal`: details and today's buttons with today's conditions (`SA.canManageAccount`, not self, two-step on, disabled). Each closes it, then runs today's handler (`setModal({kind:"edit"|"reset"})`, `turnOffTwoStep`, `toggle`, `remove`).
- `AccountListModal` (wide): a search box over that role's accounts and `Paged` (8), rows open the Account pop-up.
- Remove the table and the footer paragraph; add the "How accounts are kept" link + pop-up with the same text.

## Task 3: Security log

- `SecurityLogCard`: header with count, the 3 newest rows, "Show all N…"; no CSV button (export moves to More, all entries).
- `SecurityLogModal` (wide="table"): today's kind select and search, the table, `Paged` (25) instead of "Show 50 more".

## Task 4: Finish

- Rebuild `app.js` (Node build with vendor Babel + `loader.js` hash, as last time).
- `docs/TESTING_GUIDE.md`: reword the Accounts steps (rows, table, "bar above the list", "scroll to Security log", per-row buttons → the account's pop-up).
- Run the six suites.
- Trial server (port 8095, temp database, generated password piped by `cmd`, deleted after): upload a test workbook with Deans/Chairs and teacher accounts, check every item of the design's Testing list. Stop it, delete its files.
- Update `AGENTS.md` "Where the work stands".
