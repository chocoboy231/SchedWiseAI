# An unlocked copy of the database for DB Browser — short design

**Date:** 2026-11-30. **Branch:** `unlocked-copy` (from `main` 3bb5552).

**Why:** since the database file is locked (3a7d674), DB Browser for SQLite cannot open it, with or without the password. The user wants to keep looking inside it with DB Browser (Browse Data, Execute SQL), for checking and for the defense.

**Approaches** (offered on 2026-11-30; the user chose 2):
1. A read-only Database page in the app (Administrator only). Nothing unlocked on disk, but DB Browser stays unused.
2. **An "unlocked copy" command**: it asks for the database password and writes an ordinary SQLite copy that DB Browser opens. The catch, told to the user: until the copy is deleted, anyone who can open the computer's files can read it.

**Design:**
- `start-server.cmd --unlocked-copy`, or double-click **`unlocked-copy.cmd`**. It asks for the database password (5 tries, as at start) and writes **`data\schedwiseai-unlocked-copy.db`**, next to the database. A copy made earlier is replaced. The window says where it is, that it is not locked, and to delete it when done.
- *(My call:)* the locked database is **only read**, never written, so the copy can be made while SchedWiseAI is running, and nothing in the database changes.
- *(My call:)* the copy leaves out what would let someone sign in as somebody else: each two-step sign-in key reads "removed from this copy", and the sign-in sessions are left out. The salted password hashes stay; they cannot be turned back into passwords, and they show the panel how passwords are kept. The removed values are wiped from the file, not only unlinked (SQLite `secure_delete`, then `VACUUM`).
- *(My call:)* while a copy exists, **every start** of SchedWiseAI warns about it in the window and records it in the security log ("An unlocked copy of the database is on this computer: … (made …)"). The command itself records nothing: writing the locked file while the server runs could undo the server's newest changes.
- A database that is not locked yet: no copy; DB Browser can open it as it is. No database, or a file that is not SchedWiseAI's: refused.
- The copy is for looking. Restoring is still done with a locked backup.

**Checked by:** server tests written first and seen failing: the copy opens as a plain SQLite database with the same data; the two-step keys and sessions are gone, also from the file's bytes; the locked file is byte-for-byte unchanged; five wrong passwords make no copy; every start warns and logs while a copy exists, and stops once it is deleted; `server.js --unlocked-copy` works from the command line. Plus the manual test in the testing guide.

**Checked (2026-11-30):**
- 4 new server tests, failing first (the option did not exist), now passing: server tests 76. A mutation check: with `secure_delete` and `VACUUM` taken out, the test fails, because a deleted session's two-step key stays readable in the file's free space.
- `unlocked-copy.cmd` double-clicked for real (with the password fed from a file, on a throwaway database). It asked for the password and wrote the copy, with all 21 tables and no sessions. The window waited for a key, and the locked file was byte-for-byte unchanged.
- Four copies made while a server kept rewriting the same locked file (32 wrong sign-ins): all made; the server kept answering with no write errors; the locked file opened afterwards.
- An old copy held open the way SQLite holds it (others may read and write, not replace): "The old unlocked copy is open in another program (DB Browser?). Close it, then try again", with no temporary file left.
- All suites: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 76, and `tests/run.html`.
- Found on the way, not changed: `--change-password` run while SchedWiseAI is running is undone by the running server's next write (it still holds the old key). The testing guide (A26) says to close the window first; the README does not.
