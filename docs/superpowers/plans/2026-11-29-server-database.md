# Server and database — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** SchedWiseAI runs from a local Node.js server that keeps everything in a SQLite database with separate tables. The server enforces sign-in, roles and what each role may see. The screens stay as they are.

**Architecture:**
- `server/app.js` holds the HTTP handler: the API and the allow-listed static files.
- `server/db.js` turns the app's in-memory lists into rows and back.
- `server/server.js` starts it on `127.0.0.1:8080`.
- The rules come from the app's own `accounts.js`, `engine.js` and a new shared `datacheck.js`.
- The browser app (`app.jsx`) swaps browser storage for `fetch` calls to `/api/...`.

**Tech stack:** Node.js 26 built-ins only (`node:http`, `node:sqlite`, `node:crypto`, `node:fs`, `node:path`); React 18 UMD in the browser (unchanged).

**Spec:** `docs/superpowers/specs/2026-11-29-server-database-design.md`

## Global constraints

- No npm packages. Node 26 built-ins only. Listen on `127.0.0.1` only, port 8080 by default (`--port`, `--db` flags).
- Database: `data/schedwiseai.db`. A committed `.gitignore` covers `data/`. Tests use temporary database files only, never the real one.
- Rules are not duplicated:
  - the permission table, `checkChange`, `canManageAccount`, `canGiveRole`, PBKDF2, TOTP and the lockout come from `accounts.js`;
  - time slots come from `engine.js`;
  - data checks come from `datacheck.js`.
- Every `/api` change request needs the header `X-SchedWiseAI: 1`. Session cookie: `sid`, `HttpOnly`, `SameSite=Strict`, `Path=/`. Only a SHA-256 of the token is stored.
- Idle session expiry is 15 minutes (`last_seen_at`); the absolute limit is 12 hours.
- Body limits: 20 MB for `PUT /api/data`, 64 KB otherwise.
- The security log keeps the newest 500 entries. Its kinds are as today, plus server-side ones.
- The existing suites stay green: engine 53, importer 20, accounts 28, encryption 10.
- TDD: each test is written first and seen failing.
- Commits only when the user says "commit and merge it", as chocoboy231, with no Co-Authored-By. Never print test passwords.
- Checkpoint 2026-12-06: merge only if every check passes. The fallback is the tag `browser-only-final`.

## Review focus

1. **No leaks in a Faculty Member's data.** No other teacher's record, requests or reasons, history, activity log or read marks may appear anywhere in the JSON. Test: Task 6, "faculty receive only their own".
2. **No lost updates between two editors.** A stale save is refused (409), never merged silently. Tests: Task 6, "a stale version is refused"; Task 9, the two-browser check.
3. **Files the server must never send:** `../`, `%2e%2e`, `data/`, `server/`, `.git/`, `test-data/`, an absolute path. Test: Task 3, "only the app's own files are served".
4. **Cookie and session handling:** the token never appears in the database; the flags are right; signing out or being turned off ends every session. Tests: Tasks 2, 4 and 5.
5. **School-sized data:** 153 teachers and 624 subjects with a schedule and 20 versions save and load within limits and keep their order. Test: Task 6, "a school-sized dataset round-trips" (generated with `E.generateExpandedData` scaled up, or the large test workbook's data).

---

### Task 1: Shared data checks (`datacheck.js`)

**Files:** create `datacheck.js` and `tests/datacheck.test.js`; modify `app.jsx` (`parseBackup` uses it), `index.html` (load after `engine.js`) and `tests/run.html`.

**Interfaces:** produces `window.SchedData.checkData(d, { where })`, which returns `null` or an error message.
- It takes the data object with the backup keys and applies exactly today's `parseBackup` checks: types, repeated ids, schedule shape, settings.
- `where` goes into the messages, for example "in the backup" or "in the saved data".
- It needs `engine.js`.

- [ ] Tests (write first):
  - "a correct dataset passes": `E.generateSyntheticData` plus `E.runGA` plus a request and a notification;
  - "each kind of damage is named": a faculty name that is a number gives "Entry 1 of the faculty list in the saved data is damaged."; repeated subject ids; a schedule whose classes do not match the subjects; a notification message that is an object; damaged settings;
  - "`where` changes only the wording".
- [ ] Run `node tests/datacheck.test.js`: fails, because the module is missing.
- [ ] Implement `datacheck.js`, moving the checks out of `parseBackup`. `parseBackup` keeps its JSON and version handling, `upgradeSlots` and `normalizeData`, and calls `checkData(d, { where: "in the backup" })`.
- [ ] Run all suites and the browser backup checks (BK1–BK7 from the backup work): green.

### Task 2: The database (`server/db.js`)

**Files:** create `server/db.js`, `server/shared.js` (loads `engine.js`, `accounts.js` and `datacheck.js` into Node) and `tests/server.test.js` (the database section); create `.gitignore` with `data/`.

**Interfaces** (all synchronous, `node:sqlite` `DatabaseSync`):
- `openDatabase(path)` returns `db`: creates every table in the spec, turns on `PRAGMA foreign_keys`, and fills `time_slots` from `E.buildTimeSlots()`.
- `loadSchoolData(db)` returns `{ data, version }`, with `data` null when nothing is saved yet. `saveSchoolData(db, data)` returns the new version; it is one transaction, removes rows that are gone, and keeps the read marks of notifications that remain.
- `getSetting` and `setSetting(db, key, value)`.
- Accounts, in the same object shape as in `accounts.js`: `listAccounts`, `findAccountById`, `findAccountByUsername`, `insertAccount`, `updateAccount`, `deleteAccount`.
- Sessions: `createSession(db, accountId, stage, now)` returns the token; `findSession(db, token)`; `touchSession`; `updateSession(db, token, fields)`; `deleteSession`; `deleteSessionsOf(db, accountId)`.
- Lockout: `loadGuard(db)` returns the object `accounts.js` expects; `saveGuard(db, guard)`.
- Log: `addLogEntry(db, entry)` (keeps the newest 500); `listLog(db)`.
- Read marks: `markRead(db, accountId, ids)`; `readIdsOf(db, accountId)`.

- [ ] Tests:
  - "the school's data round-trips through the tables": order, number ids, string ids, empty lists, a schedule with classes, versions and run figures, requests with all four slot lists, notifications, the activity log, the settings;
  - "saving again removes what was removed";
  - "read marks survive a save that keeps the notification and go with a removed one";
  - "accounts round-trip, two-step fields included";
  - "a session stores only a hash of its token";
  - "the lockout record round-trips";
  - "the log keeps the newest 500";
  - "the version goes up by one per save".
- [ ] Run: fails (no module).
- [ ] Implement.
- [ ] Run: green.

### Task 3: The server's frame (`server/app.js`, `server/server.js`)

**Files:** create `server/app.js` and `server/server.js`; extend `tests/server.test.js`.

**Interfaces:**
- `createApp({ db, root, now })` returns a Node request handler.
- `server.js` takes `--port` (default 8080), `--db` (default `data/schedwiseai.db`) and `--open` (opens the browser on Windows). It listens on `127.0.0.1` and prints the address.
- The test helper starts a server on port 0 with a temporary database and returns `{ url, close }`.

- [ ] Tests:
  - "only the app's own files are served": the allow-list gives 200, while `data/…`, `server/app.js`, `.git/config`, `test-data/x.xlsx`, `/../app.jsx` and `%2e%2e` give 404;
  - "every answer carries the security headers";
  - "a change without the X-SchedWiseAI header is refused" (403);
  - "an oversized body is refused" (413);
  - "an unknown /api path gives a JSON 404";
  - "API answers are not cached".
- [ ] Run: fails.
- [ ] Implement.
- [ ] Run: green.

### Task 4: Signing in and your own account

**Files:** modify `server/app.js`; extend `tests/server.test.js`.

**Endpoints:**
- `GET /api/session` returns `{ setupNeeded, signedIn, needsCode, account, privacy }`, where `account` has no hash, salt or key.
- `POST /api/setup { name, username, password, acceptPrivacy }`.
- `POST /api/login { username, password }`, then `POST /api/login/code { code }`.
- `POST /api/logout { idle }`.
- `POST /api/session/touch`.
- `POST /api/me/password { current, next }`. `current` is not needed while `mustChangePassword` is set; reusing the temporary password is refused.
- `POST /api/me/two-step/start { password }` returns `{ secret }`; `/confirm { code }`; `/off { password }`.
- `GET /api/privacy`, `PUT /api/privacy { dpoName, dpoContact }`.
- `GET /api/security-log`.
- `POST /api/audit { kind, detail }`, with kinds allowed: Backup, Data, Schedule, Request.
- Messages match today's screens.

- [ ] Tests:
  - "set-up works once, needs the privacy notice accepted, and records it";
  - "five wrong passwords lock the username, unknown usernames too, and the lock holds for the right password";
  - "an account with two-step needs the code; a wrong code counts; a used code is refused";
  - "a turned-off account cannot sign in";
  - "15 minutes without a request ends the session; touch keeps it alive; 12 hours ends any session" (with a test clock);
  - "signing out ends the session and is logged";
  - "a must-change account can only change its password";
  - "a wrong current password counts toward the lockout, and the fifth ends the session";
  - "two-step on needs the password, then a code; off needs the password";
  - "only the Administrator changes the privacy details; anyone reads them";
  - "only Administrator and IT read the security log";
  - "audit accepts only its kinds and records who".
- [ ] Run: fails.
- [ ] Implement.
- [ ] Run: green.

### Task 5: Accounts

**Files:** modify `server/app.js`; extend `tests/server.test.js`.

**Endpoints** (Administrator and IT; `manageAccounts`):
- `GET /api/accounts` (no hashes, salts or keys; shows whether two-step is on);
- `POST /api/accounts { name, username, role, facultyName, password }`;
- `PUT /api/accounts/:id { name, role, facultyName }`;
- `POST /api/accounts/:id/password { password }`;
- `POST /api/accounts/:id/disabled { disabled }`;
- `DELETE /api/accounts/:id`;
- `POST /api/accounts/:id/two-step-off`.

Each uses `SA.checkChange`, `SA.canGiveRole` and `SA.canManageAccount`, and is logged as today. Turning an account off, or deleting it, ends its sessions.

- [ ] Tests:
  - "the list never contains a password hash or a two-step key";
  - "an Administrator adds accounts; IT cannot add or change an Administrator";
  - "nobody turns off, deletes or demotes themselves, and the last Administrator stays";
  - "a reset gives a temporary password";
  - "turning an account off ends its sessions";
  - "turn off two-step for a lost phone".
- [ ] Run: fails.
- [ ] Implement.
- [ ] Run: green.

### Task 6: The school's data

**Files:** modify `server/app.js`; extend `tests/server.test.js`.

**Endpoints:**
- `GET /api/data` returns `{ data, version }`, filtered by role. A Faculty Member gets:
  - their linked teacher only, and their own requests;
  - notifications where `SA.canSeeNotification` is true;
  - all subjects and rooms, and the current schedule (classes keep other teachers' ids, but no names);
  - no history and no activity log.
  - `readBy` is `[their id]` or `[]`.
- `PUT /api/data { data, baseVersion, audit }` for roles with `editSchedule`, `uploadData`, `resetData` or `backup`. It answers 409 `{ error: "changed", version }` when stale, and 400 with the `checkData` message when the data is damaged. It ignores `readBy`.
- `POST /api/requests { facultyId?, type, description, slotIds, preferredSlotIds, dateFrom, dateTo }`. A Faculty Member's request always goes to their linked teacher. It adds the notification as today and returns `{ request, notification, version }`.
- `POST /api/notifications/read { ids | all }`.

- [ ] Tests:
  - "Administrator, Chair and IT receive everything";
  - "faculty receive only their own": no other teacher's name or request reason anywhere in the JSON;
  - "faculty cannot replace the data";
  - "a stale version is refused";
  - "damaged data is refused with the reason";
  - "a faculty request is filed for their own teacher whatever the browser sends";
  - "read marks are per account";
  - "a school-sized dataset round-trips";
  - "the audit line is logged with who saved".
- [ ] Run: fails.
- [ ] Implement.
- [ ] Run: green.

### Task 7: Starting it

**Files:**
- create `start-server.cmd`, which checks that Node is installed (and says how to get it if not), then runs `node server\server.js --open`;
- modify `.gitignore` and `README.md` (the running section).

- [ ] Test: "server.js starts on a free port and answers `/api/session`" (spawned in `tests/server.test.js`).
- [ ] Double-click by hand: the browser opens on the set-up screen.

### Task 8: The browser app signs in through the server

**Files:** modify `app.jsx` and rebuild `app.js`.

**Interfaces:**
- `api.get(path)`, `api.send(method, path, body)`: JSON, `credentials: "same-origin"`, the header. They throw `{ status, message }`.
- `App` asks `GET /api/session` and shows set-up, sign-in, the code step or "choose your own password", then hands the account to `SchoolApp`.
- A "SchedWiseAI server is not running" page explains `start-server.cmd`.

- [ ] In-app checks first, against a server with a temporary database:
  - set-up creates the Administrator on the server;
  - sign-in and sign-out;
  - the lockout message comes from the server;
  - the code step;
  - "choose your own password";
  - the idle sign-out ends the server session;
  - the server-down page.
- [ ] Implement.
- [ ] Run the checks: green.
- [ ] Run all suites: green.

### Task 9: Data, accounts, log, privacy and backups through the server

**Files:** modify `app.jsx` and rebuild.

- `SchoolApp` starts from `GET /api/data`. If nothing is saved yet, an Administrator saves the first-visit sample, as today.
- Changes save with `PUT /api/data` half a second after the last change, carrying the version. A 409 reloads the data and shows a toast that the last change was not saved.
- A Faculty Member never sends `PUT`: requests and read marks use their own endpoints.
- The Accounts page, the security log, Settings (own password, two-step) and the privacy card use their endpoints.
- A backup download writes an `/api/audit` line; a restore is a `PUT`.

- [ ] In-app checks first, per role (temporary accounts and database):
  - an Administrator generates, approves, uploads the college workbook, downloads and restores a locked backup, and resets demo data;
  - a Chair edits and decides a request;
  - a Faculty Member sees their own Today and classes and files a request (the server stores it under their teacher), and the bell's read marks are their own;
  - IT manages accounts and reads the log;
  - two browsers: the second editor's stale save is refused with the toast;
  - a reload keeps everything (it comes from the server);
  - nothing is left in `localStorage` but the per-account view choices.
- [ ] Implement.
- [ ] Run: green.
- [ ] Run all suites: green.

### Task 10: Docs and the final check

**Files:** `README.md` (how it works, running it, the database diagram from the spec, the API, security, the Data Privacy Act table, limits); `docs/TESTING_GUIDE.md` (start the server, server-enforced roles, second browser, updated backup and set-up steps, totals); the spec's "Checked" section.

- [ ] A full regression: every suite and every in-app check, three times; a manual start with `start-server.cmd`.
- [ ] Ask the user for "commit and merge it" by the 2026-12-06 checkpoint.
