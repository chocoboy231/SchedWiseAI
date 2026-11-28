# Role permissions: each role sees only what it needs — design

**Date:** 2026-11-28 · **Status:** approved in chat (the role-by-role proposal, then "go ahead with the permission table") · **Branch:** `role-permissions`

## Why

"I felt like IT Staff sees too much. I want them to see what is necessary for their roles", and the same thinking for the other roles. The role rules were spread over `app.jsx`: the sidebar had its own list, and pages and buttons each checked the role their own way. Some powers were side effects. IT could decide teachers' requests because one check said "anyone except a teacher". IT could also create Administrators or reset an Administrator's password.

## Approaches considered

1. **One permission table (chosen).** Every role's pages and actions live in one table in `accounts.js`. Every page and button asks it, and automated tests check it. Changing a permission means changing one line.
2. **Edit each check where it is.** Quicker, but the rules stay scattered and nothing tests them.

## Design

- **The table (`accounts.js`):** `PAGES` and `PERMISSIONS = { role: { pages, actions } }`, with:
  - `canSeePage(role, page)` and `can(role, action)`;
  - `canGiveRole(actorRole, role)` and `canManageAccount(actorRole, targetRole)`.
  
  `checkChange` also refuses changes to an Administrator account (edit, password, role, turn off, delete), and making anyone an Administrator, unless the actor is an Administrator.
- **Academic Administrator:**
  - **Pages:** every page.
  - **Actions:** `editSchedule`, `approveSchedule`, `decideRequests`, `seeWholeTimetable`, `search`, `uploadData`, `backup`, `testingTools`, `resetData`, `manageAccounts` and `manageAdmins`. The Administrator is the only role with `manageAdmins`.
- **Department Chair:** unchanged.
  - **Pages:** every page except Departments and Accounts.
  - **Actions:** `editSchedule`, `approveSchedule`, `decideRequests`, `seeWholeTimetable` and `search`.
- **Faculty Member:**
  - **Pages:** Overview, Class Schedules, Settings.
  - **Actions:** `search` (their own classes).
  - The Weekly Grid and Export CSV show only their own classes.
  - The Class Schedules update banner uses the same neutral line as their Overview (`updateNoticeFor`), never the staff's reason, which can name another teacher.
- **IT Professional / Staff:**
  - **Pages:** Overview, Accounts, Settings.
  - **Actions:** `uploadData`, `backup`, `testingTools`, `resetData` and `manageAccounts`, but not for Administrator accounts.
  - **School data:** the school-data card moves to **Settings → School data**. Administrators keep it on Class Schedules.
  - **Overview:** system health only (the last engine run, data health, record counts, recent activity), with School data and Accounts buttons.
  - **Removed:** Generate, Reports, the room chart, the schedule link and the search box.
  - **Notification bell:** schedule news and data or system notices. Never a teacher's request, including request notices made staff-only after a data change (marked `request: true`). Notices saved before notices said who they are for (no `readBy`) stay with the Administrator and Chair.
- **Navigation:** every page change goes through `canSeePage`. A page a role may not see falls back to the Overview.

## Also decided while building

- **Create test conflicts** became its own permission, `makeTestConflicts`, given to the Administrator only. It changes the schedule and then sends you to Conflict Detection and Class Schedules, which IT no longer sees. IT keeps sample loading.
- **A Faculty Member's "What changed" panel** after an update lists only their own moved classes and their own request. It says "None of your classes moved." when none did, and never shows the notes that name another teacher.
- **Actions refuse as well as hide.** Generating, updating, approving, deciding requests, test conflicts, restoring a backup and uploading all check the table, not only their buttons.

## Checked

- **Automated tests:** accounts 13 → 20.
  - The pages and actions of each role.
  - Only an Administrator gives the Administrator role or changes an Administrator account (edit, password, role, turn off, delete).
  - IT's notices; old request notices never reach IT.
  - Engine 53 and importer 20 unchanged.
- **In the app, with temporary accounts:**
  - **Administrator:** 11 pages, Accounts actions on every row, Create test conflicts.
  - **Chair:** 9 pages, search, Approve and Deny, Settings with only Your account and About.
  - **Faculty Member:**
    - Overview and Class Schedules only.
    - The banner shows the neutral line, while the staff see "Test conflicts were added (1)."
    - The grid and Export CSV show only their 4 of 18 classes.
    - "What changed" showed their own moved class, and another teacher saw "None of your classes moved."
  - **IT:**
    - Overview and Accounts only, with no search box.
    - The Overview shows the School data and Accounts buttons, the engine, data health and activity, and nothing else.
    - The bell showed 6 notices, without the teacher's request.
    - Settings has School data, Backup and restore, and sample data only.
    - Accounts shows "Administrator only" on the Administrator row, and the Role list has no Administrator.
    - Uploading a workbook from Settings stays on Settings and says an Administrator or Chair can now generate.
  - No console errors.

## Non-goals

- Limiting a chair to their own department. That needs a department on each chair account and touches most pages; it is left for after the defense.
- Enforcement on a server. The app runs in the browser (see Limits in the README).
