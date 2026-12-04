# Super Admin changes (2026-12-04) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline; the user's standing rule is no agents unless they ask). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four changes the user pasted for the Super Admin account: the Faculty page's Status shows Full-time or Part-time; the Overview's notifications get page buttons; Dean and Program Chair become separate accounts with the same access; the Accounts page gets filters.

**Architecture:** Pure logic goes where Node tests reach it (engine.js, accounts.js, departments.js, importer.js, server/); app.jsx only shows it. Dean and Program Chair are two role keys that share ONE row of the permission table, so their access cannot drift apart. The stored key `chair` keeps meaning the old "Dean/Program Head", now shown as Program Chair, so no database change is needed.

**Tech Stack:** React 18 UMD (app.jsx → app.js via tools/build.html), Node 24.16+ server with node:sqlite, plain-JS tests (`node tests/*.test.js`, also tests/run.html), scratchpad in-app checks over CDP (vid-lib.js, a temp database).

**Spec:** none written: the user said "just dive in" after my read-back (2026-12-04). Their words: "Faculty Page - Change Status from balanced workload to part-time or full-time. Overview - make a page by page button for Notifications below so it doesn't stack up. Accounts - Separate Dean and Program Chair accounts but make their accounts have the same level of access. Add filters above for more easy searching." The decisions below are mine and are reported to the user.

## Global Constraints

- Commit only on "commit and merge it", as chocoboy231, no Co-Authored-By trailer; push only on "push it".
- Never touch main's `data\schedwiseai.db`; checks use temp databases (vid-lib.js `--db`); passwords made in scripts, never printed.
- Downloads: headless browsers refuse downloads; count the user's Downloads before/after (175 now).
- Never `sed -i` project files (CRLF): Edit tool or node scripts; check line ends with scratchpad `eol.js`.
- UI text: plain words for non-IT users, no gendered pronouns for teachers; contrast at least 4.5:1.
- Real codes and teacher names from the user's picture never go into tests or samples.

## Decisions (mine; reported)

1. Faculty: the Status pill shows the teacher's employment status (Full-time / Part-time; "—" if none). The load status stays as the coloured bar in Current Load; the bar's tooltip says the load label and why. The Overloaded and Without classes cards, the load filter and the sort stay. The CSV's load column is renamed "Load Status" ("Employment Status" stays). Deans and Program Chairs see the same page.
2. Notifications: only the Super Admin's Overview has the box; it becomes "Notifications", 5 a page, with Previous, page numbers (at most 7 items, "…" for gaps) and Next below, and "6–10 of 87" beside them. No pager with 5 or fewer. The bell's list is unchanged.
3. Roles: `ROLE_KEYS = ["admin", "dean", "chair", "faculty", "it"]`, labels Super Admin, Dean, Program Chair, Faculty Member, IT Professional/Staff. `PERMISSIONS.dean === PERMISSIONS.chair` (one frozen row). Every `role === "chair"` that means "has a department" becomes `SA.isScoped(role)`. Existing chair accounts show as Program Chair. Changing a Dean to a Program Chair (same department) does not sign them out; a department change or a change to/from another role still does.
4. Excel: the sheet is "Deans and Program Chairs" (old names "Deans and Program Heads" and "Chairs" still read), with an optional column "Position": Dean or Program Chair (also read: Program Head, Chair, Chairperson, Department Chair, Program Chairperson). Blank or no column: Program Chair. Anything else: an error on that row. An existing account whose position differs is kept as it is and pointed out, like a different department.
5. Accounts filters: search (as now) plus Role, Department (the Deans' and Program Chairs' departments, and "No department") and Status (Active, Must choose a password, Turned off, Two-step on, Not linked to a teacher), "Showing N of M" and Clear filters. The logic is `SA.filterAccounts` in accounts.js.
6. Wording: "Dean/Program Head" becomes "Dean or Program Chair" in sentences, and counts name both when they can ("1 Dean and 2 Program Chairs").

## Review Focus

1. A Dean account must be scoped exactly like a Program Chair on every server path (GET/PUT /api/data, requests, notices, departments); a missed `"chair"` check must fail closed (an empty copy), never open.
2. Old databases and workbooks: chair accounts, "Chairs"/"Deans and Program Heads" sheets and files without Position keep working.
3. The notification pager when notifications arrive or go while a later page is open (the page is clamped, never empty).
4. Accounts filters combined with search, and an account with no department.
5. Phone width (390 px): the pager and the filter bar wrap, nothing scrolls sideways.

---

### Task 1: Faculty page Status shows Full-time or Part-time

**Files:** Modify `app.jsx` (FacultyPage, LoadBar, CSV header); test: scratchpad `u1-check.js` (in-app).

- [ ] Write `u1-check.js`: Super Admin, Expanded sample with a schedule; Faculty page: every Status cell is the row teacher's employment status and is Full-time or Part-time; no cell says Balanced/Overloaded/Near capacity/Light load/Underloaded; each Current Load bar's title starts with that teacher's load label; the load filter still narrows the list.
- [ ] Run it on the unchanged branch: FAIL (cells say Balanced and the like).
- [ ] Change the Status cell and the bar's title; CSV "Status" → "Load Status".
- [ ] Rebuild app.js; run `u1-check.js`: all ok.

### Task 2: Notifications 5 a page with page buttons

**Files:** Modify `engine.js` (`pageNumbers`), `tests/engine.test.js`, `app.jsx` (RecentNotificationsPanel → NotificationsPanel); test: scratchpad `u2-check.js`.

**Interfaces:** Produces `E.pageNumbers(page: number, pageCount: number) -> Array<number | "…">` (1-based; at most 7 items; first and last always; current ±1; one "…" per gap; [] when pageCount < 2).

- [ ] Engine tests: `pageNumbers(1, 1)` → []; `(1, 3)` → [1, 2, 3]; `(1, 20)` → [1, 2, 3, 4, 5, "…", 20]; `(10, 20)` → [1, "…", 9, 10, 11, "…", 20]; `(20, 20)` → [1, "…", 16, 17, 18, 19, 20]; `(4, 7)` → [1, 2, 3, 4, 5, 6, 7]; a page out of range is clamped.
- [ ] Run: FAIL (not a function). Implement. Run: PASS, suite green.
- [ ] `u2-check.js`: 12 notifications → 3 pages; page 1 shows the 5 newest; "2" shows 6–10; Next/Previous; page 3 has 2; aria-current on the current page; with 5 or fewer no pager. RED, then the panel, rebuild, GREEN.

### Task 3: Dean and Program Chair, the same access

**Files:** `accounts.js`, `departments.js`, `importer.js`, `server/api-accounts.js`, `server/chair-accounts.js`, `server/api-departments.js`, `server/api-data.js`, `app.jsx`, tests `accounts.test.js`, `importer.test.js`, `server.test.js`; scratchpad `u3-check.js`.

**Interfaces:** Produces `SA.ROLE_KEYS` with "dean", `SA.DEPARTMENT_ROLES` (["dean", "chair"]), `DEP.positionRole(text) -> "dean" | "chair" | null`; chairPlan rows `{ employeeNo, name, position, department }`, make `{ ..., role }`, kept `{ ..., differs, positionDiffers }`; server `listOf` entries get `position` (the label).

- [ ] accounts tests first: the dean row IS the chair row; labels; makeAccount("dean") needs a department and takes the employee number; oldAccounts deletes a Dean not in the file; canSeeNotification/canGiveRole/checkChange treat a Dean like a Program Chair; normalizeAccounts keeps a Dean's department. RED, implement, GREEN.
- [ ] departments/importer tests: chairPlan with positions (Dean, Program Chair, Program Head, blank, missing, "Registrar" → error), make has role, kept has positionDiffers; parseWorkbook/parseChairs read "Deans and Program Chairs", "Deans and Program Heads" and "Chairs"; the template's sheet and Position column and examples; currentDataRows writes Position. RED, implement, GREEN.
- [ ] server tests: a Dean made through POST /api/accounts (department required, employee number username, log says "Dean"); a Dean's GET /api/data is their department only and PUT outside it is refused like a Program Chair's; Dean ↔ Program Chair in the same department does not sign out, a department change does; /api/chair-accounts and an upload make Deans from Position; a department with a Dean cannot be removed. Existing expectations that name "Dean/Program Head" change to "Program Chair" (listed in the ledger). RED, implement, GREEN.
- [ ] app.jsx: isScoped everywhere a chair meant "has a department"; texts; ChairsModal sends position and lists it; the hand-out list and slips say Dean or Program Chair; upload summary counts; Download current data writes positions. `u3-check.js`: Add account offers Dean and Program Chair; a Dean signs in, sees "Dean" and the department Overview; the Accounts list shows both labels. RED, then GREEN.

### Task 4: Accounts filters

**Files:** `accounts.js` (`filterAccounts`), `tests/accounts.test.js`, `app.jsx` (AccountsPage); scratchpad `u4-check.js`.

**Interfaces:** Produces `SA.filterAccounts(accounts, filter, { faculty, departments }) -> accounts` sorted by name; `filter = { text, role, department, status }` ("" = any); department: an id or "none"; status: "active" | "password" | "off" | "twoStep" | "notLinked".

- [ ] Tests: each filter alone, combined with text, "none" department, notLinked only faculty, sorting, unknown values match nothing. RED, implement, GREEN.
- [ ] UI filter bar; `u4-check.js` (RED, then GREEN): choosing Role Dean shows only Deans; Status Turned off; Department; Clear filters; "Showing N of M"; the empty-result row.

### Task 5: Docs, build and the whole check

- [ ] README (roles table, Faculty, Overview, Accounts, the sheet, test counts) and TESTING_GUIDE (changed and new cases); rebuild app.js (tools/build.html up to date); all six suites; tests/run.html; readability over every page of the five roles; phone width; Downloads count.
- [ ] Self-review of the whole diff (no agents); report to the user with the decisions, and wait for "commit and merge it".
