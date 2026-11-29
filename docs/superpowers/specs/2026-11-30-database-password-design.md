# A password on the database file — design

**Date:** 2026-11-30. **Branch:** `db-password` (from `main` c6e4ec8). **Defense:** 2026-12-09.

## Why

DB Browser for SQLite opened `data\schedwiseai.db` without asking for anything. Anyone who can use the laptop's files, or who copies the file, can read the names, schedules, request reasons, the security log and the two-step keys. The app protects everything that goes through it; the file itself is not protected. The user wants the file itself locked with a password, and will also check Windows' device encryption.

## Approaches

1. **The whole file, encrypted; the password typed in the server window when it starts (chosen).** While the server runs, the database lives in memory; the file on disk is only ever an encrypted copy. Possible because Node.js 26's built-in SQLite can turn a database into bytes and back (`serialize` / `deserialize`, checked).
2. The same, with the password typed in the browser on an "Unlock" screen. Rejected by the user's choice: one more door, which would need its own lockout.
3. Encrypting only some columns (names, reasons, keys). Rejected: many columns to get right, sorting and searching break, and the structure still shows.

## How it works

- **Starting:** `start-server.cmd` (or `node server/server.js`) asks in its window for the database password; nothing is shown while typing. A wrong password says so and asks again; after 5 wrong tries the server stops. Only then does the server listen and open the browser.
- **The first start, or a database that is not locked yet:** the server says the database has no password yet and asks for a new one, typed twice. It then writes the locked file and deletes the unlocked one. A brand-new install starts the same way.
- **The password:** at least 12 characters, because a copied file can be attacked away from the app, with nothing to slow the attacker down but the password's length and the key's cost.
- **The lock:** AES-256-GCM (encryption with a built-in check, so a wrong password or a changed file is refused, never misread), with a key made from the password by PBKDF2-SHA256, 600,000 rounds (as for backups), a random salt per file and a new random IV for every write. All from Node.js' built-in `node:crypto`.
- **Saving:** after any request that changed something, the server writes a new locked copy within a fraction of a second: to a temporary file first, then it replaces the old file, so a power cut never leaves half a file. It also writes when the window is closed or Ctrl+C is pressed.
- **Changing the password:** `start-server.cmd --change-password` asks for the current one, then a new one twice.
- **What the app shows:** nothing changes on its screens. The security log gets a line each time the server starts with the database unlocked.

## What it costs

- **Someone must type the password every time the server starts.** At the defense, whoever starts the server.
- **If the password is forgotten, the data cannot be recovered.** Only a locked backup (with its own password) brings it back. Both passwords should be written down and kept apart from the laptop.
- **DB Browser can no longer open the real file.** It says "file is not a database", which is itself a demonstration that the lock works. To show the tables to the panel, use the README's diagram of the database. There is deliberately no command that writes an unlocked copy: that would be a way around the lock.

## Honest limits

- While the server runs, the data is unlocked in its memory. Someone using the laptop then can only use the app, with its accounts and roles; reading the server's memory needs the computer's administrator.
- The deleted unlocked file may still be recoverable from the disk with special tools, unless the disk is encrypted. Windows' device encryption still matters.
- The password is typed on the laptop, so someone watching the keyboard can learn it.

## Testing

- **Automated** (`tests/server.test.js`, temporary files only):
  - a locked file round-trips;
  - a wrong password and a changed file are refused;
  - the file on disk contains none of the names it holds;
  - an unlocked database is converted, and the unlocked file is removed;
  - a change is written to disk;
  - `server.js` asks for the password, starts with the right one, and stops after 5 wrong ones;
  - changing the password works.
- **By hand:** on a **copy** of the current database (never the real `main` file until merged):
  - double-click `start-server.cmd` and set a password;
  - use the app;
  - try DB Browser on the file;
  - restart with a wrong, then the right, password.
- **Existing suites stay green.**

## Checked

As built on branch `db-password` (2026-11-30):

- **Automated, three runs in a row, all passing each time (192 tests per run):** engine 56, importer 20, data checks 6, accounts 28, encryption 10, server 72, of which 16 are new for this:
  - the locked file;
  - the in-memory store;
  - starting with the password: new, wrong ×5, right, a mismatch, too short, an unknown file, `--change-password`;
  - the last change written on stopping;
  - a failed write reported and tried again;
  - a failed last write reported;
  - the password never shown.
- **On a throwaway copy of the real database** (47 teacher names and usernames; the real file was only read):
  - the server locked it and started, with the accounts kept;
  - none of the names or usernames could be read in the file;
  - no side files were left;
  - five wrong passwords: it did not start, and the file was unchanged;
  - a wrong, then the right password: it started with the same data.
- **Review of the branch:** one gap, fixed test-first. A save that failed after a delay (a full disk, a file held too long) was thrown where nothing caught it, which would have stopped the server. It is now reported in the window and tried again; a failed last save when stopping is reported too.
- **Still to do by hand (the user):** double-click `start-server.cmd` on the branch's copy and choose a password; check that DB Browser refuses the file; restart with a wrong, then the right password (testing guide A24–A26).

## Not doing

- Typing the password in a browser.
- Recovering a forgotten password.
- Keeping the password anywhere on the laptop.
- Changing how backups are locked.
