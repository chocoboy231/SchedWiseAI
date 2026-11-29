# A server with a database for SchedWiseAI — design

**Date:** 2026-11-29. **Branch:** `server-db`. **Defense:** 2026-12-09. **Checkpoint:** 2026-12-06.

**Status:** the approach was chosen in chat:
- "go ahead with the server and database";
- separate tables;
- run it on the laptop with the server, keeping today's browser-only version as a labelled fallback (git tag `browser-only-final` = `b95d603`).

The design was approved on 2026-11-29 ("yes go ahead") and has been built; what was checked is at the end, under *Checked*.

## Why

Today every byte lives in the browser: the school's data, the accounts and the security log. So:
- Anyone at the computer can read or change it with the developer tools (F12), even without an account.
- The role limits exist only in the screens.
- The lockout and the log can be cleared.
- Each browser has its own separate copy.

For the Data Privacy Act, and for the panel, the stronger design is a **server that decides what each person may see and do, with a database it alone writes**.

## Approaches considered (server technology)

1. **Node.js with only its built-in parts (chosen).** Node 26 is already on the laptop. Its built-in SQLite database (`node:sqlite`, SQLite 3.54) works with nothing to install and no internet.
   - The server reuses the app's own tested JavaScript: `accounts.js` (permission table, password hashing, two-step codes, lockout rules) and `engine.js` (time slots). The rules then live in one place for both the screens and the server.
2. **PHP and MySQL (XAMPP).** Common in capstones, but it would need to be installed, and every rule rewritten in PHP: two copies that can disagree.
3. **Python with SQLite.** Also installed, but a second language and the same rewrite.

## How it fits together

```
Browser (the same screens)  ──JSON over http, this computer only──>  server/server.js  ──>  data/schedwiseai.db (SQLite)
  app.js: signs in, shows pages,          JSON over /api/...              checks every request:             one file, never committed
  runs the AI scheduling                                                  who is signed in, what their      (.gitignore)
                                                                          role may do, what they may see
```

- **Starting it:** double-click `start-server.cmd`, which runs `node server/server.js` and opens `http://localhost:8080`.
- **Laptop only:** the server listens on this computer only (`127.0.0.1`), so nothing travels over a network and no https is needed. Letting phones on the Wi-Fi use it would need https, which is a later step.
- **The AI scheduling still runs in the browser**, unchanged. The server stores the result.

## Database design (separate tables)

Every kind of information has its own table. Lists inside a record (for example a teacher's subject areas) get their own small tables, so every column holds one value.

```mermaid
erDiagram
  accounts ||--o{ sessions : "signs in with"
  accounts ||--o{ notification_reads : "has read"
  faculty ||--o{ faculty_subject_areas : has
  faculty ||--o{ faculty_days : "prefers (days)"
  faculty ||--o{ faculty_teaching_times : "teaches in"
  faculty ||--o{ faculty_slots : "unavailable / prefers (times)"
  faculty ||--o{ requests : files
  requests ||--o{ request_slots : covers
  schedules ||--o{ schedule_classes : contains
  subjects ||--o{ schedule_classes : "is placed as"
  faculty ||--o{ schedule_classes : teaches
  rooms ||--o{ schedule_classes : hosts
  time_slots ||--o{ schedule_classes : "at"
  notifications ||--o{ notification_reads : "read by"
```

| Table | Columns (main ones) |
|---|---|
| `faculty` | id PK, position, name, max_units, employment_status, academic_rank |
| `faculty_subject_areas` | faculty_id → faculty (cascade), position, area |
| `faculty_days` | faculty_id → faculty (cascade), position, day |
| `faculty_teaching_times` | faculty_id → faculty (cascade), position, time (Morning / Afternoon / Evening) |
| `faculty_slots` | faculty_id → faculty (cascade), kind (unavailable / preferred), position, slot_id |
| `rooms` | id PK, position, name, type, capacity |
| `subjects` | id PK, position, subject_code, subject_name, section_name, program, required_specialization, room_type, units, enrolled_students, year_level, semester, school_year, category, fixed_slot_id, prerequisite_code |
| `time_slots` | id PK, day, period, start_minutes, end_minutes, label (54 rows, from `engine.js`) |
| `schedules` | id PK, role (current / version), position, version_id, kind, generated_at, approval_status, approval_comment, fitness, feasible, elapsed_ms, and JSON for run figures read whole: settings, violations, convergence, needs_regeneration, update_summary |
| `schedule_classes` | schedule_row_id → schedules (cascade), position, subject_id, faculty_id, room_id, slot_id (the app's own markers are kept: faculty −1 = no teacher, room −2 = online, room −1 = none, slot −1 = not placed) |
| `requests` | id PK, faculty_id, type, status, reason, date_from, date_to, created_at, decided_at, ended_at |
| `request_slots` | request_id → requests (cascade), kind (blocked / preferred / added / added-preferred), position, slot_id |
| `notifications` | id PK, position, message, created_at, audience, faculty_id, about_request |
| `notification_reads` | notification_id → notifications (cascade), account_id → accounts (cascade) |
| `activity_log` | id PK, position, kind, detail, at |
| `accounts` | id PK, username UNIQUE, name, role, faculty_name, password_salt, password_hash, password_iterations, must_change_password, disabled, created_at, password_changed_at, totp_secret, totp_last_step, two_step_since |
| `sessions` | token_hash PK (SHA-256 of the cookie, never the cookie itself), account_id → accounts (cascade), stage (code / signed-in), created_at, last_seen_at, pending_totp_secret |
| `signin_attempts` | key PK (scrambled username, as today), failures, locked_until, last_at |
| `security_log` | id PK, at, kind, who, detail |
| `settings` | key PK, value: data version, dataset kind and file, sample chosen, chair department, periods per day, Data Protection Officer, privacy acceptance |

**Notes:**
- The app works with plain lists in memory, as today. The server turns those lists into rows and back (`server/db.js`).
- Positions keep the lists in order.
- Ids keep their type: numbers stay numbers.
- Foreign keys are enforced for the parts of a record (cascade). They are not enforced between kinds, for example a class pointing at a subject. A saved schedule version may point at a subject that was later removed, which the app allows today.

## The server's rules (API)

All requests carry the session cookie. Every change must also carry the header `X-SchedWiseAI: 1`: another website cannot add it, which blocks cross-site requests. Answers are JSON, and the API's answers are never cached.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/session` | anyone | Set-up needed? Signed in (and as whom)? Waiting for a two-step code? Also the privacy notice details. |
| `POST /api/setup` | only while there are no accounts | Creates the first Administrator. Needs the privacy notice accepted, and records it. |
| `POST /api/login`, `POST /api/login/code` | anyone | Password, then the code if two-step is on. The lockout is checked here (it can no longer be cleared with F12). Everything is logged. |
| `POST /api/logout`, `POST /api/session/touch` | signed in | Sign out (by hand or idle). "Still active" every minute while the person is active. |
| (expiry) | – | **15 minutes without activity ends the session on the server**, and 12 hours ends any session. |
| `GET /api/data` | signed in | The school's data and its version, **only what the role may see**. A Faculty Member gets their own teacher record, their own requests, the notifications meant for them, and the timetable. They get no other teacher's details, requests, history or activity log. |
| `PUT /api/data` | roles that edit, upload, reset or restore (Administrator, Chair, IT) | Replaces the data in one transaction. Refused if someone else saved since (version check), or if any field has the wrong type (the same checks as a backup restore, moved to `datacheck.js`, shared). Can carry one security-log line (for example "Approved the schedule"). |
| `POST /api/requests` | signed in | Files a leave or availability request. A Faculty Member can only file for their own teacher; the server sets that, not the browser. |
| `POST /api/notifications/read` | signed in | Marks notifications read for this account only. Read marks are kept per account by the server. |
| `GET/POST/PUT/DELETE /api/accounts…` | Administrator, IT | List, add, edit, reset password, turn off or on, delete, turn off two-step. The same rules as today (`checkChange`), checked by the server. Passwords are hashed on the server. |
| `POST /api/me/password`, `/api/me/two-step/…` | signed in | Change your own password (current password needed; wrong ones count toward the lockout). Turn two-step on (password, then a code) or off (password). |
| `GET /api/security-log` | Administrator, IT | The newest 500 entries. |
| `GET /api/privacy`, `PUT /api/privacy` | anyone / Administrator | The privacy notice details, and the Data Protection Officer. |
| `POST /api/audit` | roles with the backup permission | One security-log line for actions done in the browser, such as downloading a locked backup. Only certain kinds are allowed. |
| static files | anyone | Only the app's own files: `index.html`, `app.js`, `app.jsx`, `loader.js`, `engine.js`, `importer.js`, `accounts.js`, `cipher.js`, `datacheck.js`, `styles.css`, `vendor/`, `tools/`, `tests/`. **Never** `data/`, `server/`, `.git/` or `test-data/`. |

**Other protections:**
- Session cookies are `HttpOnly` (page scripts cannot read them) and `SameSite=Strict`.
- Size limits: 20 MB for the data, 64 KB for anything else.
- Headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.

## Changes in the browser app

- **Start-up:** the app asks the server who is signed in (`GET /api/session`). Then it shows set-up, sign-in (with the code step) or "choose your own password". After sign-in it loads the data (`GET /api/data`). If the server is not running, a page says how to start it.
- **Saving:** every change is saved to the server (`PUT /api/data`), half a second after the last change, with the version it was based on. If someone else saved first, the app loads the newer data and says that your last change was not saved.
  - A Faculty Member's browser never saves the whole data. It uses the request and read-mark endpoints.
- **The Accounts page, Settings → Your account, the security log and the privacy notice** call the server instead of browser storage.
- **Unchanged:** password-protected backups are still made and opened in the browser. Restoring sends the restored data to the server.
- **The idle sign-out** works as today, and also ends the session on the server.

## Moving today's data in

In the old version, download a password-protected backup. In the server version, set up the first Administrator, then **Settings → Restore**. Accounts are not in backups, so they are made again on the Accounts page.

## Testing

- **`tests/server.test.js` (Node).** It starts the server on a free port with a temporary database and checks the endpoints:
  - set-up, sign-in, the lockout, the code step, idle expiry (a test clock), sign-out;
  - each role's permissions and what each role receives;
  - the data round trip through the tables;
  - the version conflict, refusal of damaged data, the request and read-mark endpoints;
  - the accounts rules, the privacy notice details, the security log;
  - the `X-SchedWiseAI` header rule, the security headers, refusal of `../` paths and of `data/` and `server/`.
- **`tests/datacheck.test.js`:** the shared data checks (moved from the backup restore).
- **The existing suites stay:** engine 53, importer 20, accounts 28, encryption 10.
- **In-app checks per role:** temporary accounts, a temporary database file, never the real one.
- **Testing guide:** new and updated tests for starting the server, signing in from a second browser, and the role limits being enforced by the server.

## Non-goals (for the defense)

- Use from other devices over the network (needs https).
- Several schools.
- Running the AI on the server.
- Saving each change separately instead of the whole data. The version check prevents lost updates; finer saves would be a later step.

## Honest limits

- **The server checks who may replace the school's data, not which part.** An IT staff member, who may upload and restore data, could change the timetable by calling the server directly; their screens offer no way to.
- **The database file is on the laptop.** Anyone who can open the laptop's files can copy it. Windows' BitLocker disk encryption covers that, and the README will say so.
- **No https:** fine on one computer, required before going on a network.

## Timeline

About a week of work, in this order (details in the plan):
1. the shared checks;
2. the database;
3. the server and its rules (with tests);
4. the browser app;
5. the docs.

**Checkpoint on 2026-12-06:** if everything passes, merge. Otherwise present `browser-only-final`.

## Checked

As built on branch `server-db` (2026-11-29):

- **Automated, three runs in a row, all passing each time (176 tests per run):** engine 56, importer 20, data checks 6, accounts 28, encryption 10, server 56 (`node tests/*.test.js`; the server tests use temporary databases only). `tests/run.html` (the five browser suites) passed three times too. `app.js` is up to date with `app.jsx`.
- **In-app checks, each written first and seen failing on the version before:**
  - signing in through the server (24 checks), against a server with a temporary database: set-up on the server, sign-in and sign-out, the lockout kept by the server, the code step (also after a reload), "choose your own password", and the idle sign-out ending the server session. The server-down page shows when the server is not running.
  - the data, accounts, log, privacy and backups (71 checks):
    - the Administrator: the first-visit sample saved on the server, Reset Demo Data, generating and approving (logged with the save), a reload, a locked backup downloaded and restored, a college workbook uploaded;
    - accounts made through the Accounts page; IT managing accounts and reading the log;
    - a teacher who gets only their own record, Today and classes, files a request that the server stores under their own teacher, and has their own read marks;
    - a Chair approving that request and renaming the teacher, whose account follows;
    - two editors: the stale save refused with the message, the newer change kept;
    - nothing left in the browser's storage but the course view choice.
  - a final smoke run after the last change (8 checks), plus a save through `127.0.0.1` and a request under a foreign name, which is refused.
- **Review of the whole branch:** one finding, fixed test-first. A website that points its own name at this computer ("DNS rebinding") could have reached the API without cookies, to lock out usernames or set SchedWiseAI up first. Requests must now name this computer (`localhost`, `127.0.0.1` or `[::1]`).
- **Not checked by me:** double-clicking `start-server.cmd` on the desktop (it opens a browser window). Its "Node.js is missing" branch is an automated test; the person checking the defense laptop does the double-click (README *Getting started*; testing guide A21).

**Decisions made while building, beyond this design:**
- A stale save answers `{ error, changed: true, version }`.
- A Faculty Member's data also carries the school's average load, so their "Light load" status still works.
- The text helpers for times and the load average moved into `engine.js`, shared by the screens and the server.
- One save may carry several log lines, and renamed teachers, so their accounts follow.
- Read marks never change the data's version.
- Only a Faculty Member uses the request endpoint; editors' requests travel with their save.
- Notifications saved before read lists stay with the Administrator and Chair.
- The error screen no longer offers a raw (unlocked) download of the data.
