# A password on the database file — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `data\schedwiseai.db` on disk is always encrypted with a password that is typed in the server window at start; while the server runs, the database lives in memory.

**Architecture:**
- `server/locked-file.js` holds the file format and the cryptography.
- `server/store.js` keeps the in-memory database and writes the locked copy after changes.
- `server/ask.js` asks for passwords in the window, showing nothing as they are typed.
- `server/server.js` asks for the password before it listens.
- `server/db.js` keeps its tables; its set-up becomes `prepareDatabase(db)`, shared by a file database and an in-memory one.

**Tech stack:** Node.js 26 built-ins only:
- `node:sqlite` (`serialize`, `deserialize`, `total_changes()`);
- `node:crypto` (PBKDF2-SHA256, AES-256-GCM);
- `node:fs`, `node:readline`.

**Spec:** `docs/superpowers/specs/2026-11-30-database-password-design.md`

## Global constraints

- **Password:** at least 12 characters (not only spaces), at most 1024. 5 tries, then the server stops.
- **Key:** PBKDF2-SHA256, 600,000 rounds, a random 16-byte salt per file. **Encryption:** AES-256-GCM, a new random 12-byte IV for every write, and the header authenticated as additional data.
- **The server writes nothing until the file is unlocked or newly locked.** A wrong password or a changed file never alters it.
- **Every write is atomic:** a temporary file, then a rename (retried if Windows briefly holds the file).
- **Converting an unlocked database** replaces it with the locked file, and deletes its `-journal`, `-wal` and `-shm` files.
- **The password never appears** in output, logs, the security log or files.
- Node built-ins only. Tests use temporary files only, never `main`'s `data\schedwiseai.db`. Hand checks use a **copy**.
- Existing suites stay green: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 56 (some server tests change to give a password).
- Commits only when the user says "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. **No lost or broken saves:** closing the window right after a change still writes it; a write is never half a file. Test: Task 2, "every change reaches the file"; Task 3, "closing writes the last change".
2. **Wrong password or changed file:** refused, and the file is untouched. Tests: Task 1, Task 3.
3. **Nothing readable on disk:** no name from the data appears in the file's bytes; no side files remain after converting. Tests: Tasks 1 and 2.
4. **The password stays secret:** it is not in the server's output. Test: Task 3.
5. **A double-click start:** the window really asks (it is a TTY). Checked by hand: Task 4.

---

### Task 1: The locked file (`server/locked-file.js`)

**Interfaces (produces):**
- `MIN_PASSWORD` (12).
- `checkNewPassword(pw)` → null, or a message.
- `kindOf(buffer)` → "locked", "plain" (begins with `SQLite format 3\0`), or "unknown".
- `newSalt()`.
- `deriveKey(password, salt)` → a 32-byte Buffer.
- `lock(bytes, key, salt)` → Buffer.
- `unlock(buffer, password)` → `{ bytes, key, salt }`. It throws an error with `code` "WRONG_PASSWORD" (also for any change to the file) or "DAMAGED".

**Format:** `SCHEDWISEAI-LOCKED-DB 1\n` + one JSON line `{"kdf":"PBKDF2-SHA256","iterations":600000,"salt":hex,"iv":hex,"tag":hex}\n` + the ciphertext. The magic line and the JSON (without `tag`) are the additional authenticated data.

- [ ] Tests (`tests/server.test.js`, new section):
  - a round trip;
  - the wrong password refused;
  - one changed byte, in the ciphertext or in the header, refused;
  - no plain text inside;
  - each lock has a new IV;
  - `kindOf` tells locked, plain and unknown apart;
  - password rules.
- [ ] Run: fails. Implement. Run: green.

### Task 2: The in-memory store (`server/store.js`, `server/db.js`)

**Interfaces:**
- Consumes Task 1.
- `db.js`: `prepareDatabase(db)` (pragmas, schema, time slots). `openDatabase(file)` uses it.
- `store.js`:
  - `openStore(file, password)` → a store. Throws "WRONG_PASSWORD"/"DAMAGED", or "NOT_LOCKED" when the file is plain.
  - `createStore(file, password)` → a store, from a plain file (converted, side files deleted) or from nothing.
  - A store: `{ db, noteChanges(), flush(), changePassword(newPassword), close() }`. `noteChanges` checks `total_changes()` and writes within 250 ms; `flush` writes now, synchronously; `close` flushes and closes.

- [ ] Tests:
  - creating from nothing, then reopening, gives the same rows;
  - converting a plain file: the rows are kept, the file becomes locked, and the side files are gone;
  - every change reaches the file (`noteChanges`, then wait);
  - `flush` writes at once;
  - `changePassword`: the new password opens it, the old one is refused;
  - a wrong password leaves the file byte-for-byte unchanged.
- [ ] Run: fails. Implement. Run: green.

### Task 3: Starting the server (`server/ask.js`, `server/server.js`)

**Interfaces:**
- `ask.js`: `askHidden(question)` → Promise<string>. In a TTY it uses raw mode with no echo, Backspace works, and Ctrl+C exits. Without a TTY it reads the next line of standard input (tests, scripts).
- `server.js`:
  - a **locked** file: asks "Database password:" (up to 5 tries);
  - **missing or plain:** explains, then asks for a new password twice (up to 5 tries);
  - **unknown:** says it is not a SchedWiseAI database and stops;
  - `--change-password`: asks for the current password, then a new one twice, re-locks, and stops;
  - after unlocking, the security log gets a "Data" line: "The server started; the database was unlocked with its password" (on converting: "Locked the database file with a password"; on a change: "Changed the database password");
  - writes after each request (`res.on("finish")` → `store.noteChanges()`);
  - SIGINT, SIGTERM and SIGHUP (the window closing) flush and close.

- [ ] Tests (spawning `server.js` with piped standard input):
  - a new database: asks twice, then answers `/api/session` with set-up needed, and the file is locked;
  - restarted with the right password, it starts; with 5 wrong ones it stops (exit code 1) and the file is unchanged;
  - an unknown file is refused;
  - `--change-password` works;
  - the password is not in its output;
  - closing (SIGTERM right after a change) writes the last change.
  - Update the existing spawn test to give a password.
- [ ] Run: fails. Implement. Run: green.

### Task 4: Docs and the check by hand

- `start-server.cmd` (the window's first lines say a password will be asked).
- README:
  - running it (the password; `--change-password`);
  - the database (locked on disk; DB Browser refuses it);
  - data and privacy;
  - limits.
- `docs/TESTING_GUIDE.md`: new tests (setting, wrong password, changing it, DB Browser refused), and the totals.
- The spec's "Checked" section.

- [ ] By hand, on a **copy** of `main`'s database in the worktree's own `data/` folder:
  - double-click `start-server.cmd`: it converts with a new password;
  - use the app, close the window, start again: a wrong then the right password;
  - DB Browser on the file is refused;
  - the copy's unlocked original is gone.
- [ ] Full regression: all suites three times; `tests/run.html`; the build check.
- [ ] Ask the user for "commit and merge it".
