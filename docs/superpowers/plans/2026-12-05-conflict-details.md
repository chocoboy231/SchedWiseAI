# Conflict Detection details and fix — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Conflict Detection, the Super Admin reads who and what causes each conflict, and fixes it with "Update affected classes" without leaving the page.

**Architecture:**
- A new engine function lists the conflicts that countViolations counts. A test pins it to countViolations.
- ConflictsPage turns each entry into a sentence under its rule (Super Admin only).
- The page reuses RegenerationBanner. The update and the locked-schedule apply stay on Conflict Detection when started there.

**Tech Stack:** React 18 UMD in app.jsx, compiled to app.js with tools/build.html. Plain JS engine (engine.js). Node test runner in tests/engine.test.js.

**Spec:** docs/superpowers/specs/2026-12-05-conflict-details-design.md

## Global Constraints

- Feature work stays in this worktree. Main is the presented version for the 2026-12-09 defense.
- Commits are by chocoboy231 with no Claude trailer, and only on "commit and merge it".
- Never touch main's data\schedwiseai.db. In-app checks use temp databases (scratchpad vid-lib.js / u-lib.js), and passwords are never printed.
- Project files are CRLF. Use the Edit tool or node scripts, never `sed -i`, and check with the scratchpad `eol.js <file> check`.
- UI text uses plain words, no gendered pronouns for teachers, and contrast of at least 4.5:1. Nothing scrolls sideways at 390 px.
- Use only made-up names and codes; never the real ones from the user's picture.

## Review Focus

1. Double-bookings of three or more classes in one slot: one sentence, and it counts c−1. The engine test covers this.
2. A class whose teacher or room was deleted: the sentence says "a removed teacher" or "a removed room" and never crashes. The engine test plus an in-app check cover this.
3. A schedule with a subject waiting to be placed (genes shorter than sections): the list goes over the genes only. The engine test covers this.
4. After the fix on Conflict Detection, a locked schedule's preview → Apply also stays on the page. This is the same one-line condition as the unlocked path.
5. A phone at 390 px with long sentences: they wrap and nothing scrolls sideways. The in-app check covers this.

---

### Task 1: E.listConflicts

**Files:** Modify `engine.js` (after countViolations, and the PUBLIC API). Test: `tests/engine.test.js`.

**Interfaces:** Produces `E.listConflicts(faculty, rooms, sections, timeSlots, genes) -> [{ rule, indices, count, facultyId?, roomId?, slotId?, outside? }]`.
- `rule` is a key of countViolations' result: facultyConflicts, roomConflicts, sectionConflicts, unqualified, unavailable, roomTypeMismatch, capacityViol, fixedSlot, unplaceable.
- Double-bookings are one entry per slot group, with `count = indices.length - 1`. Every other entry has `count = 1`.
- Unavailable entries carry `outside: true` when the slot is outside the teacher's teaching time rather than marked unavailable.

- [ ] **Step 1: write the failing tests**
  - "listConflicts names each conflict countViolations counts": use hand-made data with one of each rule, three classes of one teacher in one slot (count 2), and a gene list shorter than sections. Assert, for every rule, sum(count) === countViolations[rule]. Assert the double-booking entry's indices and facultyId and slotId, and `outside` on a teaching-time entry.
  - "listConflicts adds up to countViolations on random schedules": use generateSyntheticData and random genes (some -1, some deleted teacher ids), several seeds. Assert the per-rule sums are equal.
- [ ] **Step 2:** `node tests/engine.test.js`. Expected: the 2 new tests FAIL ("not a function").
- [ ] **Step 3:** implement it next to countViolations, using the same rules (canBePlaced, canTeachAt, isOnline, keyOf, ONLINE_ROOM_ID), and export it.
- [ ] **Step 4:** `node tests/engine.test.js`. Expected: 79 passed.

### Task 2: Conflict Detection page

**Files:** Modify `app.jsx` (ConflictsPage; the SchoolApp call site; `setPage("schedules")` in handleUpdateSchedule and commitChange). Rebuild `app.js`. Check: scratchpad `u6-check.js`.

**Interfaces:** Consumes E.listConflicts.
- ConflictsPage gains the props `canEdit` and `onUpdate`. `canGenerate` becomes mayGenerate, which is permission and data ready.
- Rows become `[key, name, description]`, with the count taken from `v[key] || 0`.

- [ ] **Step 1: write the failing in-app check u6-check.js.** On a temp server with the expanded sample and a schedule, the Super Admin adds test conflicts in Settings (teacher, room, section, unavailable, capacity, roomType, fixed). Then the check expects:
  - Conflict Detection has a sentence under each rule whose count is above 0. The teacher double-booking sentence names a teacher of the list and two classes.
  - The "Update affected classes" button is on the page. Pressing it keeps Conflict Detection on screen and shows "No conflicts detected".
  - After new test conflicts, Class Schedules still has its button.
  - A Program Chair's Conflict Detection shows no sentences.
  - At 390 px nothing scrolls sideways, and there are no JS errors.
- [ ] **Step 2:** run it. Expected: FAIL on the sentences and the button.
- [ ] **Step 3: implement.**
  - Add `conflictText(entry, tables)` beside ConflictsPage. Missing teacher or room → "a removed teacher" / "a removed room".
  - Under each row's description, put a list of its entries. Do this for the Super Admin only (no `department`), and not for unplaceable, which has its own box.
  - Show RegenerationBanner at the top of the page.
  - In handleUpdateSchedule and commitChange: `if (page !== "conflicts") setPage("schedules")`.
- [ ] **Step 4:** rebuild app.js (scratchpad `bo-build.js`), then run u6-check.js. Expected: all ok.

### Task 3: Docs and checks

**Files:** `README.md` (Conflict Detection feature line, engine reference, test counts) and `docs/TESTING_GUIDE.md` (one new case for names and the fix on the page, plus totals).

- [ ] Update both. They are CRLF; check them with eol.js.
- [ ] Run all six suites (354 expected), tests/run.html (`sv-tests-page.js`) and the readability pass (`u5-read.js`). Count the user's Downloads before and after (175).
