# Refusing to change the database password while SchedWiseAI runs — short design

**Date:** 2026-11-30. **Branch:** `running-check` (from `main` e87f8cc).

**Why:** `start-server.cmd --change-password` re-locks the database file with the new password. If SchedWiseAI is running at that moment, the running server still holds the old key. At its next change it writes the file again with the old password, and the change is silently undone. The user asked for a check that stops this ("do the check").

**Approaches:**
1. **A marker beside the database while the server runs, confirmed by asking the server.** On start, the server writes `schedwiseai.db.running` (its port and a random id) and removes it when it stops. Before changing the password, the command asks that port's `/api/health` whether it is the same server (the same id). A marker left by a server that was killed gets no answer, so it is ignored and removed. Another SchedWiseAI on that port (another database) gives another id. Chosen.
2. A marker with the process id only. Windows reuses process ids, so a marker left after a crash could block the change for good.
3. Probing port 8080 only. It misses `--port`, and a server for another database would block it.

**Design:**
- The server writes the marker once it listens, and removes it after the last write when it stops. `/api/health` also returns the server's id (a random value with no other use).
- `--change-password`: before asking for any password, if a server answers for this database: "SchedWiseAI is running with this database (http://localhost:8080). Close its window first, then change the password." Nothing changes.
- *(My call:)* a **second start on the same database** is refused the same way, before the password: "SchedWiseAI is already running with this database: open http://localhost:8080 in your browser. To start it again, close its window first." Today a second start asks for the password and writes the file, and only then finds the port taken.
- `--unlocked-copy` is unchanged: it only reads, so it may run alongside.
- A marker left behind (the window killed in Task Manager, a power cut): no answer within 2 seconds, so it is ignored and removed.

**Checked by:** server tests written first and seen failing: `--change-password` is refused while a server runs on that database, asks nothing and changes nothing, and works once it stops; a second start is refused and writes nothing; a marker left behind, or one answered by another server, does not block; the marker is gone after a stop. The testing guide gets a step in A21 and A26.

**Checked (2026-11-30):**
- 3 new server tests, failing first (no marker; the second start asked for the password; a left-over marker stayed), now passing: server tests 79.
- Real processes on a throwaway database: while a server ran, `--change-password` and a second start were refused in about 0.15 s each, before any password was asked, and the database file was byte-for-byte unchanged. After the server was killed (its marker left behind), `--change-password` worked, removed the marker, and only the new password opened the file.
- All suites: engine 56, importer 20, datacheck 6, accounts 28, cipher 10, server 79, and `tests/run.html`.
- Limit: a server started by an older version writes no marker, so it is not seen until it has been restarted once with this version.
