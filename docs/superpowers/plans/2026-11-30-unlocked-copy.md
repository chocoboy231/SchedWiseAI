# An unlocked copy of the database — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** `start-server.cmd --unlocked-copy` (or `unlocked-copy.cmd`) asks for the database password and writes `data\schedwiseai-unlocked-copy.db`, a plain SQLite copy for DB Browser without two-step keys or sessions; every start warns and logs while it exists.

**Architecture:** a new `server/unlocked-copy.js` (`copyFileFor(dbFile)`, `writeUnlockedCopy(db, dbFile)`); `server/start.js` gets an `unlockedCopy` mode beside `changePassword` (returns `{ copied: file }`) and the start-up warning; `server/server.js` reads `--unlocked-copy`; `server/store.js` exports `writeAtomically`.

**Spec:** `docs/superpowers/specs/2026-11-30-unlocked-copy-design.md`

## Global constraints

- Node.js built-ins only. The locked database file is never written by the copy command.
- The copy: `<database name>-unlocked-copy.db` beside the database; two-step keys read `removed from this copy`; no session rows; `secure_delete` then `VACUUM`.
- The security log line: `An unlocked copy of the database is on this computer: <file name> (made <YYYY-MM-DD HH:MM>)`, kind Data.
- Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. The copy is made while the server runs: the locked file stays readable for both, and the server keeps working.
2. An old copy is open in DB Browser when a new one is made: a clear message, no stray temporary file.
3. The copy really holds no two-step key, in any form (free pages included).

---

### Task 1: The command and the warning

- [x] Server tests first (`tests/server.test.js`, section 8), run and failing:
  - "an unlocked copy opens as a plain SQLite database with the same data, without two-step keys or sessions, and the locked file is unchanged" (made twice: the second replaces the first);
  - "five wrong passwords make no unlocked copy; a database not locked yet, or none, gets none";
  - "while an unlocked copy exists, every start warns and records it in the security log";
  - "server.js --unlocked-copy makes the copy from the command line";
  - `/data/schedwiseai-unlocked-copy.db` is added to the files never served.
- [x] Implement `server/unlocked-copy.js`, the `start.js` mode and warning, the `server.js` flag, and `unlocked-copy.cmd` (CRLF).
- [x] Server tests green; all other suites unchanged.

### Task 2: Docs and regression

- [x] README: start section, "Locked on disk", the file list and reference, the known limit about deleted copies.
- [x] `docs/TESTING_GUIDE.md`: test A27 and the totals; M1's server test count.
- [x] All suites and `tests/run.html`; a try on a throwaway copy of a database.
- [ ] Ask the user for "commit and merge it".
