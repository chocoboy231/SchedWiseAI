# Calmer Accounts page (Super Admin)

Date: 2026-12-17. Chosen by the user from `downloads/accounts-proposals.html`, proposal **A · Role cards**, with their changes:
- the role groups are cards, not folds; the **To do** fold stays a fold;
- each card shows **3 rows** and a **Show all N…** button that opens the whole list in a pop-up, **page by page**;
- the Security log card has **no Download CSV** link (it is under **More**).

## Why

Today the page stacks up to six note boxes, a six-column table with five action links on every row, a paragraph of small print, and the whole security log. Users are not tech-savvy; the design rule (AGENTS.md, `DESIGN-todoist.md`) asks for fewer things at once, cards and pop-ups, with the app's own colours, Inter and icons.

## Rule

**Nothing is lost.** Every note, filter, button and log entry of today is still reachable. No server, `accounts.js` or permission change; the same API calls. Only the Super Admin sees this page (unchanged).

## The page, top to bottom

1. **Header** (`PageHead`): "Accounts", "N people can sign in". Right: **More** (`MenuButton`): *Departments…* (when `editDepartments`), *Deans and Program Chairs from Excel…*, *Download the security log (CSV)* (when `viewSecurityLog`); then the amber **Add account**.
2. **Messages**: the result line of the last action (`msg`, green or red) stays where it is today, above everything.
3. **To do** (the existing `Accordion`, open by itself when it has items; hidden when empty): one row per note of today, each with its sentence and its button, same words and same actions:
   - only one account can manage accounts (warning, no button);
   - teacher accounts linked to nobody (**Delete N accounts that belong to nobody**);
   - Deans/Program Chairs without a department (no button);
   - teachers without an account (**Make their accounts**);
   - people who have not chosen their password (**Make a new list for them**);
   - "Only a Super Admin can add a Super Admin…" (shown only to a role that manages accounts but not admins; today nobody).
   The fold's summary is the count.
4. **Search and Filters**: the search box stays on the page; Role, Department and Status go into a **Filters** pop-up (`FiltersModal`, as on Faculty); "Showing N of M" and **Clear filters** as today. The filters narrow every card; a card with no match after filtering is hidden, and "No account matches these filters. Clear filters" shows when none is left.
5. **Role cards**, always open (header: icon chip, title, one line, count):
   - *Super Admins* · "They manage everything, including accounts."
   - *Deans and Program Chairs* · "Each sees only their department."
   - *Teachers* · "Each sees only their own classes."
   - *Role removed* (only if an old IT account is left) · "Choose a new role for it, or delete it."
   Each card shows its **first 3** accounts (A–Z as today) and, when it has more, **Show all N…**.
   A row: initials, name (+ "(you)"), username (mono) · role · department or teacher ("Not linked (was …)" in red, "No department" in red), and the status pills (Active / Must choose a password / Turned off, Two-step).
6. **Security log card** (when `viewSecurityLog`): header "Security log", one line, the count; its **3 newest** entries; **Show all N…**.
7. **How accounts are kept**: today's paragraph moves into a small pop-up opened by a link at the bottom.

## Pop-ups

- **Account** (click a row): name, username, status, role, department or teacher, two-step on/off, then today's buttons with today's rules: Edit; and when it is not you: Reset password, Turn off two-step (when on), Turn on / Turn off, Delete (red). "Super Admin only" when this account cannot manage it. For yourself, a line: change your own password or two-step in Settings. The buttons open today's pop-ups and confirms.
- **Show all** (one role, wide): a search box for that list, the rows (click opens the Account pop-up), then page buttons below using the existing `Paged` (8 a page, Previous · page numbers · Next, "9–16 of 40").
- **Security log, show all** (wide table): today's kind list and search box, the table, and `Paged` (25 a page) instead of "Show 50 more".

## Not changed

Add account, Edit, Reset password, Departments…, Deans and Program Chairs from Excel… pop-ups and their checks; the server; the log's 500-entry limit; Settings → Your account.

## Testing

- All suites pass (no unit test covers this page's layout).
- Browser check on a trial server as Super Admin: each To do button, search and Filters, Show all and page buttons, every action from the Account pop-up (Edit, Reset password, Turn off two-step, Turn off/on, Delete), More's three items, the log's Show all with kind and search, no console errors.
- `docs/TESTING_GUIDE.md`: the Accounts steps that say "row", "table", "bar above the list" or "scroll to Security log" (A-section items around lines 86–340, and N/O items 1245–1359) are reworded for cards and pop-ups.
