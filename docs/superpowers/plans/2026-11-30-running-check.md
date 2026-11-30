# Refusing to change the database password while SchedWiseAI runs — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** `--change-password`, and a second start, are refused before any password is asked while a SchedWiseAI server is running with the same database.

**Architecture:** a new `server/running.js`: `markerFor(dbFile)`, `writeMarker(dbFile, { port, instance })` → `{ remove() }`, `findRunning(dbFile)` → `{ url }` or `null` (asks `/api/health` for the same `instance`; a marker without an answer is removed). `server/start.js` uses it before asking for passwords and writes and removes the marker around serving. `server/app.js`: `/api/health` adds `instance` when `createApp` is given one.

**Spec:** `docs/superpowers/specs/2026-11-30-running-check-design.md`

## Global constraints

- The marker: `<database file>.running`, JSON `{ port, instance, pid, startedAt }`, removed after the last write when the server stops.
- Error codes: `RUNNING` (`--change-password`), `ALREADY_RUNNING` (a second start). Both messages name `http://localhost:<port>`.
- The probe waits at most 2 seconds. `--unlocked-copy` does not check.
- Node.js built-ins only. Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Review focus

1. A marker left by a server that was killed must never block the password change.
2. The marker is removed only after the stopping server's last write.
3. Tests that start servers in one process must not leave markers or listeners behind.

---

### Task 1: The check

- [x] Server tests first (`tests/server.test.js`, section 8), run and failing:
  - "--change-password is refused while SchedWiseAI runs with that database: nothing is asked or changed, and it works after the stop";
  - "a second start on a database that is already running is refused before the password, and writes nothing";
  - "a marker left by a stopped server, or answered by another server, does not block".
- [x] Implement `server/running.js`, the `start.js` checks and the marker, and the health `instance`.
- [x] Server tests green; the other suites unchanged.

### Task 2: Docs and regression

- [x] README: the start section, the password change line, the file list and reference, the server tests.
- [x] `docs/TESTING_GUIDE.md`: a step in A21 (a second start) and in A26 (changing the password while it runs); M1's server count.
- [x] All suites and `tests/run.html`.
- [ ] Ask the user for "commit and merge it".
