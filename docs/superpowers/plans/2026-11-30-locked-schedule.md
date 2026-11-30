# Locked schedule and new teachers — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. The checkboxes are the record of what is done.

**Goal:** an approved schedule is locked; what must still change (a new teacher, an approved request, a new subject, someone who left) changes only its own classes, after being shown.

**Architecture:** "locked" is `approvalStatus === "Approved"` (`E.isLocked`). `engine.js` gets an update that never moves other classes and the fixed rule for a new teacher's classes; `server/lock.js` decides which saves a locked schedule accepts (used by `PUT /api/data`); `app.jsx` refuses what is refused, shows changes before they are applied, and declares them in the save that carries them.

**Spec:** `docs/superpowers/specs/2026-11-30-locked-schedule-design.md` (approved by the user on 2026-11-30). **Base:** piece 2 (`faculty-accounts`), whose files this branch starts from; after it is merged, `git reset main` here leaves only this piece.

## Global constraints

- When the schedule is not locked, everything works exactly as before.
- On a locked schedule no class that is not part of a change ever moves, and what is applied is exactly what was shown.
- The server refuses what the screen refuses, for every role.
- The rule for a new teacher is fixed (no random numbers): the same situation gives the same list.
- Databases, backups and schedules from before work; an already approved schedule is locked.
- `app.js` is rebuilt with `tools/build.html`. No new libraries. Commits only on "commit and merge it", as chocoboy231, with no Co-Authored-By.

## Decisions made while planning

- **A class the update cannot place keeps its place exactly** (the GA may not touch it): otherwise it could be put on top of a locked class, and the next update would then move that one.
- The save declares its change: `lock: { kind: "change", subjects: [ids] }`, `{ kind: "unlock" }` or `{ kind: "restore" }`.
- A change made by Give classes keeps the convergence chart of the version it changes (the GA did not run).

## Review focus

1. **Two changes in one save** (Unlock and an edit within half a second; two Applies): both are declared.
2. **A class that fits nowhere** on a locked schedule: nothing else moves, now or at the next update.
3. **A subject added or deleted** on a locked schedule: positions shift, no other class changes.
4. **The newcomer's limits**: maximum units, unavailable times, teaching time, two classes at once.
5. **IT staff** uploading or resetting while it is locked: refused by the server too; restoring a backup works.

---

### Task 1: The engine (`engine.js`)

**Produces:** `E.isLocked(schedule)`; `E.repairSchedule(..., { keepOthers: true })` with `unplaced: [index]` in the result; `E.giveClasses(faculty, rooms, sections, timeSlots, genes, teacherId) -> { picks: [{ index, from, to, why: "noTeacher" | "left" | "over" | "share" }], load, max, target, none: null | "area" | "full" | "time" | "even" }`; `E.withPicks(genes, sections, picks) -> genes`; `E.fitness` exported.

- [x] Tests (fail first): `isLocked`; with `keepOthers` only affected classes change, over 12 random schedules with approved leaves, deleted teachers and rooms, and new subjects; a class that fits nowhere keeps its gene and is in `unplaced`, and a second update still moves nobody else; without the option the update is as before (the existing tests). `giveClasses`: each of the four steps and their order; never past the maximum, unavailable times, teaching time or two classes at once; a giver never ends below the newcomer; only the teacher changes in steps 2–4; step 1 gives a free time and lab; removed by hand stays removed; the same list twice; no rule broken (the independent checker) on 10 schedules; each reason for an empty list.
- [x] Implement; suites green.

### Task 2: The database and the server (`server/db.js`, `server/lock.js`, `server/api-data.js`)

**Produces:** `schedule_classes.is_new`; `checkLock(before, after, lock, role) -> null | message`.

- [x] Tests (fail first): `isNew` survives a save and a load, and an older database; every row of the design's table for Administrator, Chair and IT through `PUT /api/data`: unchanged saves pass (a teacher's details, a room, a request, a notification); one undeclared class refused; declared passes and only what was declared; Unlock (Chair yes, IT no) and an edit in the same save; replaced or cleared data refused, also for an Administrator without unlocking; a restored backup passes for IT; a subject added, deleted; approving needs the permission; a schedule approved before this version is locked.
- [x] Implement; suites green.

### Task 3: The lock in the app (`app.jsx`)

- [x] In-app check (fails first): approve (asks when conflicts remain) → the badge, who and when; Full Regenerate, Generate (Overview, Conflicts), clicking a class, removing, restoring a version, samples, Reset, test conflicts and replacing data with a workbook are refused with the reason, for Administrator, Chair and IT as far as they have them; everything else works and is saved; restoring a backup warns; Unlock asks, is logged, notifies, and everything works as before afterwards; a Faculty Member's view.
- [x] Implement; rebuild; green.

### Task 4: Changes to a locked schedule, and Give classes (`app.jsx`)

- [x] In-app check (fails first): an approved leave, a new subject, a deleted teacher and a deleted room on a locked schedule: the window shows exactly what is then applied, every other class is the same before and after (compared on the server), it stays approved; Cancel changes nothing; a class that fits nowhere is listed. Add Faculty asks; Give classes from the Faculty list and By Faculty: the list, unticking, Apply, locked and not locked; the reasons for an empty list; "What changed", Schedule History, security log, notifications (own ones only); two people at once; after a reload a class that could not be placed still waits.
- [x] Implement; rebuild; green. The school-sized workbook.

### Task 5: Docs and regression

- [x] README, `docs/TESTING_GUIDE.md` (B13 onwards; totals), `docs/FLOWCHART.md`.
- [x] All suites; `tests/run.html`; every earlier in-app check; upgrades of locked databases.
- [ ] Ask the user for "commit and merge it".

---

## Evidence (2026-11-30)

**Rulings made while building**

- `countViolations` counts new classes still waiting (`waiting`) apart from those removed by hand. The banner is shown while one waits, so that the update can always be tried again.
- Loading a locked schedule changes no class: before, a laboratory subject edited to online lost its room silently at the next load, which the lock would have refused as an undeclared change at everybody's next save. (Old files' "lecture" subjects are still converted.)
- A save that the lock refuses shows the saved data again (like the two-people case), so one refused change cannot block the saves after it.
- The server writes the security-log line for an unlock, an approval or a change to a locked schedule itself when the save brings none.
- A Faculty Member's copy says that the schedule is approved and when, not by whom, and that classes were given, not to whom.
- Restoring an approved version from the history (possible only while unlocked) locks it again, as "approvals are kept with a version" already meant; that is now in the security log.
- A change that is open on screen closes, with a message, when the data under it changes.
- `compact: false` for Babel (build page and loader): `app.jsx` passed 500 KB, where Babel would put `app.js` on one line.
- Esc closes only the pop-up on top (the account passwords can now open above the question after Add Faculty).

**Automated:** 251 tests: engine 68, importer 24, data checks 10, accounts 37, encryption 10, server 102. `tests/run.html`: the same five in the browser. Deliberate mistakes, each of which must make a test fail: engine 12 of 12, lock and server 22 of 22, database mark 4 of 4 (four gaps in the tests were found this way and closed).

**In a real browser (headless Edge, throwaway servers and databases):** the lock 57, changes and Give classes 56, saving 38, accounts API 19, accounts 35, offline 4, requests 23, grid 19, printing 20 (real PDFs); the guide's new steps as written; no JavaScript errors. At phone width (390 px) both windows and the panel fit.

**School-sized workbook (137 teachers, 576 classes):** the Give classes window opens in 0.2 s, an update's in 0.6 to 0.7 s, and applying is saved in 0.7 to 0.9 s; 3 classes of 576 change for a new teacher, 1 for an approved request, 7 for a teacher of 7 classes who leaves; still approved, no conflicts.

**Upgrades:** approved schedules in locked databases made by 72747b4, b2e1eff and piece 2: locked at once in the new version; opened by the old version again, and by the new one after that.
