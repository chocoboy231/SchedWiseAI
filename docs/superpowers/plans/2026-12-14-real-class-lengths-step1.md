# Real class lengths, step 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (implement it yourself, in
> order) with superpowers:test-driven-development. Steps use `- [ ]`.

**Goal:** a class gets its real weekly hours: a lecture (online, 1 hour per unit) and a lab (Laboratory
room, 3 hours per unit), as two meetings when it has both.

**Spec:** `docs/superpowers/specs/2026-12-14-class-lengths-design.md`. Read it first. It wins over this
plan.

**Architecture:** meeting starts become half-hour numbers (day x 27 + half hours after 7:00). A class keeps
one entry `{ facultyId, roomId, slotId }`; a class with both kinds adds `lectureSlotId` (then `slotId` is
its lab). Can't-teach and fixed times stay period numbers (0-53). The engine gets the helpers that turn an
entry into meetings; everything else asks them.

**Tech stack:** Node 24+ with `node:sqlite`, React 18 UMD, `app.js` built from `app.jsx` with the vendored
Babel. No new libraries. One new database column.

## Global constraints

- Work in a new worktree from **local** `main`. It must contain commit f37604b.
- **No commit, merge or push until the user says so.** One commit at the end, authored chocoboy231,
  no Co-Authored-By line. Skip the skills' per-task commit steps.
- Project files are CRLF. Never `sed -i` them; use Edit.
- Never touch `data\schedwiseai.db` or the user's server on port 8080. Tests and browser checks use
  temporary databases. Stop only programs you started. Don't run `tests/server.test.js` in the main folder.
- Made-up sample data only. Never edit README. Don't start subagents unless the user asks.
- Exact texts (user-visible):
  - Grid cards: "Lecture", "Lab" (only when a class has both).
  - Edit window: "Time" (one meeting) or "Lecture time" and "Lab time"; "The lecture and the lab overlap. Choose another time."
  - Subjects: "Meets: 2 hours online lecture + 3 hours lab" (one part when there is one);
    "The lab is 3 hours, so it cannot start at 7:00 PM: it would end after 8:30 PM.";
    "The lab is 15 hours, longer than a school day (13.5 hours)." ("lecture" for a lecture)
  - Importer: "<code> (<section>) has a meeting longer than a school day, so it will show as Cannot be scheduled.";
    "<code> (<section>) cannot start at its fixed time: it would end after 8:30 PM, so it will show as Cannot be scheduled."
  - Cannot be scheduled: "No qualified teacher for the subject, no laboratory big enough for the class, or a meeting that does not fit the day, so no schedule can place it"
  - Server window: "The saved timetable had the old 1.5-hour classes, so it was removed. A copy of the database from before is at <path>"
  - Notice (audience all): "Classes now have their real lengths, so the old timetable was removed. Generate the schedule again."
  - Restoring a backup: "The timetable in this backup has the old 1.5-hour classes, so it is not restored. Generate the schedule again afterwards."
  - Save from an old page (409): "SchedWiseAI was updated. Reload this page, then do it again."
- Known flaky test: "a locked schedule: a class that is not part of a declared change is refused…" fails
  about 1 run in 5. Rerun it; do not fix it here.

## Review focus

1. Lab units added after a schedule was made: the update adds the lecture and the lab keeps its time; units
   removed: the time left over is ignored (Tasks 1, 2).
2. A fixed time too late for the class (P9 for a 3-hour lab): refused in Subjects, warned in the workbook,
   "Cannot be scheduled", never a class running past 8:30 PM (Tasks 2, 5, 6).
3. A subject saved before lecture and lab units: one long lab; 15 hours or more is "Cannot be scheduled",
   not a crash (Tasks 1, 2).
4. A page left open from before the update saves old times: refused with the reload text (Task 4).
5. A teacher whose teaching time is shorter than the lab: a conflict or a waiting class, not a crash or an
   endless search (Task 2).

---

### Task 1: Engine — times and meetings

**Files:** modify `engine.js` (near `buildTimeSlots`, and `window.SchedEngine`); test `tests/engine.test.js`.

**Interfaces (produces; nothing changes behaviour yet):**
- `HALVES = 27`
- `startOfPeriod(periodId) -> t` / `periodOfStart(t) -> periodId`
- `fits(t, halves) -> boolean`: `t` is a start on the timetable and the meeting ends that day
- `overlaps(a, aHalves, b, bHalves) -> boolean`: same day, sharing a half hour (ends are cut at the day's end)
- `timeOf(t, halves) -> { id: t, day, period, start, end, time, label }` (`end` may be past 8:30 PM, to show it)
- `needsOf(section) -> [{ kind: "lecture"|"lab", halves }]`, lecture first; 2 halves per lecture unit
  (`units - labUnitsOf`), 6 per lab unit; cached per section object like `keyOf`
- `meetingsOf(section, gene) -> [{ kind, start, halves, roomId }]`: `[]` without a teacher or room; with two
  needs the lecture is at `gene.lectureSlotId` with `ONLINE_ROOM_ID` and the lab at `gene.slotId`; with one
  it is at `gene.slotId`; a meeting with no start is left out
- `isPlaced(section, gene) -> boolean`: every need has its meeting
- `blockedAt(fac, t, halves) -> null | "unavailable" | "teachingTime" | "elsewhere"`: any period touched is in
  `unavailableSlotIds`; any is outside `teachingTimes`; overlaps one of `fac.busy` (`[{ start, halves }]`)
- `timeText(section, gene) -> "Mon 7:00-9:00 AM + Wed 1:00-4:00 PM"`, `""` with no meeting

- [ ] **Step 1: tests** (in `tests/engine.test.js`)

```js
const L = o => sec(Object.assign({ units: 1, labUnits: 1, sectionName: "1A" }, o));                 // a 3-hour lab
const O = o => sec(Object.assign({ units: 2, labUnits: 0, roomTypeRequired: "online", sectionName: "1A" }, o));
const B = o => sec(Object.assign({ units: 3, labUnits: 1, sectionName: "1A" }, o));                 // 2 h lecture + 3 h lab
const hh = (day, h) => E.DAYS.indexOf(day) * 27 + h;                                                // h: half hours after 7:00

test("times: a period starts 3 half hours after the one before, and a meeting ends within its day", () => {
  eq(E.HALVES, 27); eq(E.startOfPeriod(10), 30); eq(E.periodOfStart(30), 10); eq(E.periodOfStart(29), 9);
  eq(E.fits(hh("Mon", 21), 6), true); eq(E.fits(hh("Mon", 22), 6), false); eq(E.fits(-1, 6), false);
  eq(E.timeOf(hh("Tue", 2), 4).label, "Tue 8:00-10:00 AM");
  eq(E.overlaps(0, 4, 4, 2), false); eq(E.overlaps(0, 5, 4, 2), true); eq(E.overlaps(26, 6, 27, 6), false);
});
test("meetings: lecture units are hours online, lab units 3 hours in a laboratory", () => {
  eq(JSON.stringify(E.needsOf(B())), '[{"kind":"lecture","halves":4},{"kind":"lab","halves":6}]');
  eq(JSON.stringify(E.needsOf(L())), '[{"kind":"lab","halves":6}]');
  eq(JSON.stringify(E.needsOf(O())), '[{"kind":"lecture","halves":4}]');
  eq(E.needsOf(sec({ units: 3 })).map(n => n.kind + n.halves).join(), "lab18");      // saved before: all lab
  const g = { facultyId: 0, roomId: 0, slotId: hh("Wed", 12), lectureSlotId: hh("Mon", 0) };
  eq(E.meetingsOf(B(), g).map(m => [m.kind, m.start, m.halves, m.roomId].join(":")).join(), "lecture:0:4:-2,lab:66:6:0");
  eq(E.timeText(B(), g), "Mon 7:00-9:00 AM + Wed 1:00-4:00 PM");
  const noLecture = Object.assign({}, g, { lectureSlotId: undefined });
  eq(E.isPlaced(B(), noLecture), false); eq(E.meetingsOf(B(), noLecture).length, 1);
  eq(E.meetingsOf(L(), g).length, 1);                                               // a lecture time left over is ignored
});
test("meetings: can't teach and teaching time cover the whole meeting", () => {
  const fac = { unavailableSlotIds: [1] };                                          // Mon 8:30-10:00 AM
  eq(E.blockedAt(fac, hh("Mon", 0), 4), "unavailable"); eq(E.blockedAt(fac, hh("Mon", 0), 3), null);
  eq(E.blockedAt({ teachingTimes: ["Morning"] }, hh("Mon", 6), 6), "teachingTime");
  eq(E.blockedAt({ busy: [{ start: hh("Mon", 2), halves: 4 }] }, hh("Mon", 5), 2), "elsewhere");
});
```

- [ ] **Step 2:** `node tests/engine.test.js` → the three new tests fail (not a function).
- [ ] **Step 3:** write the helpers and export them.
- [ ] **Step 4:** `node tests/engine.test.js` → all pass.

### Task 2: Engine — every rule and the generator use meetings

**Files:** modify `engine.js`; test `tests/engine.test.js` (and `tests/ten-departments.js` if it names times).

**Interfaces:**
- Consumes Task 1.
- Entries (genes) now hold half-hour starts; `-1` still means none.
- `canBePlaced` also needs every meeting to fit a day, and the first one to fit from the fixed time.
- `listConflicts` entries: `{ rule, indices, count, facultyId, roomId, start, halves, outside }` (`start` and
  `halves` replace `slotId`; for a double-booking they are the shared time; `indices` has no repeats).
- `whyNotAt(faculty, rooms, sections, timeSlots, genes, i, facultyId, start)`: the class's first meeting at
  `start`; kinds `tooLong`, `unavailable`, `teachingTime`, `elsewhere`, `fixed`, `teacher`, `section`, `room`
  (`room` only for a class with one meeting).
- `suggestTeachers(faculty, sections, genes, index, times, busy)`: `times` is `{ slotId, lectureSlotId }` or
  null; `busy` entries are `{ facultyId, slotId, halves }`.
- `rooms[].busy` (`[{ start, halves }]`): a meeting over it counts in `roomConflicts`.
- Unchanged names and return shapes: `runGA`, `countViolations`, `findConflictingIndices`, `repairSchedule`,
  `giveClasses`, `preferredDayCounts` (now counts meetings), `withinMaximums`, `noRoomFor`.

**Decisions:**
- Clashes: one helper groups a teacher's, room's or section's meetings by overlap (sort by start, extend the
  group while the next starts before the group ends); a group of n counts n - 1. `countViolations` and
  `listConflicts` both use it. A class's lecture over its own lab counts too.
- A half-placed class (needs a lecture it does not have) counts in `waiting`, is in
  `findConflictingIndices`, and its lab still holds teacher, room and section.
- The generator's starts, `startsFor(halves, also)`: each day, every even `h` that fits, plus
  `h = 27 - halves`, plus `also` (the class's old start) when it fits. A fixed class's first meeting: only
  `startOfPeriod(fixedSlotId)`.
- Placing (shared by `greedySeed`, `repairSchedule`, `giveClasses`): a board `"who@halfHour" -> class` with
  `add(i, gene)`, `remove(i, gene)`, `holders(i, gene) -> Set`; `placeFor(board, i, fac, roomIds, starts)`
  takes the first free main start and room, with the first free lecture start that does not overlap it;
  `null` when there is none. `giveClasses` hands over both times (`keepPlace` copies `lectureSlotId`).
- Making room (`placeWithBump`): options are teacher x main start x room, each with the first free lecture
  start, or the best-ranked one when none is free; blockers are `holders`.
- Update stability: a changed `lectureSlotId` costs 1 like a changed `slotId`; `placementRank` adds up over
  the meetings. Preferred-day share is per meeting.

- [ ] **Step 1: tests**

```js
const T = o => Object.assign({ id: 0, name: "T", specializations: ["Programming"], maxUnits: 24, preferredDays: [], teachingTimes: [], unavailableSlotIds: [] }, o);
const R = o => Object.assign({ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }, o);
const cls = (slotId, o) => Object.assign({ facultyId: 0, roomId: 0, slotId }, o);
const tally = (sections, genes, fac, rooms) => E.countViolations(fac || [T()], rooms || [R()], sections, SLOTS, genes);

test("overlap: two meetings with different starts clash, back to back does not", () => {
  const v = tally([L(), L()], [cls(hh("Mon", 0)), cls(hh("Mon", 2))]);
  eq([v.facultyConflicts, v.roomConflicts, v.sectionConflicts, v.total].join(), "1,1,1,3");
  eq(tally([L(), L()], [cls(hh("Mon", 0)), cls(hh("Mon", 6))]).total, 0);
  const e = E.listConflicts([T()], [R()], [L(), L()], SLOTS, [cls(hh("Mon", 0)), cls(hh("Mon", 2))]).find(x => x.rule === "facultyConflicts");
  eq([e.start, e.halves, e.count].join(), [hh("Mon", 2), 4, 1].join());
});
test("overlap: a class's lecture and lab cannot be at once", () => {
  const v = tally([B()], [cls(hh("Mon", 0), { lectureSlotId: hh("Mon", 2) })]);
  eq([v.facultyConflicts, v.sectionConflicts, v.roomConflicts].join(), "1,1,0");
});
test("fixed time is the first meeting's start", () => {
  const s = [B({ fixedSlotId: 1 })];                                                  // Mon 8:30 AM
  eq(tally(s, [cls(hh("Tue", 0), { lectureSlotId: hh("Mon", 3) })]).fixedSlot, 0);
  eq(tally(s, [cls(hh("Tue", 0), { lectureSlotId: hh("Mon", 0) })]).fixedSlot, 1);
});
test("a day ends at 8:30 PM, and a meeting longer than it cannot be placed", () => {
  eq(tally([L()], [cls(hh("Mon", 23))]).unavailable, 1);
  const long = L({ units: 5, labUnits: 5 }), late = L({ fixedSlotId: 8 });           // 15 hours; 3 hours from 7:00 PM
  [long, late].forEach(s => { eq(E.canBePlaced([T()], [R()], s), false); eq(tally([s], [cls(-1, { facultyId: -1, roomId: -1 })]).unplaceable, 1); });
  eq(E.whyNotAt([T()], [R()], [L()], SLOTS, [cls(0)], 0, 0, hh("Mon", 24)).some(w => w.kind === "tooLong"), true);
});
test("busy elsewhere: a room and a shared teacher", () => {
  eq(tally([L()], [cls(hh("Mon", 2))], [T()], [R({ busy: [{ start: 0, halves: 6 }] })]).roomConflicts, 1);
  eq(tally([L()], [cls(hh("Mon", 2))], [T({ busy: [{ start: 0, halves: 6 }] })]).unavailable, 1);
});
test("lab units added later: an update gives the class its lecture and keeps the lab", () => {
  const genes = [cls(hh("Tue", 4))], v = tally([B()], genes);
  eq([v.waiting, v.total].join(), "1,0"); assert(E.findConflictingIndices([T()], [R()], [B()], SLOTS, genes).has(0));
  const g = E.repairSchedule([T()], [R()], [B()], SLOTS, genes).genes[0];
  eq(g.slotId, hh("Tue", 4)); assert(E.isPlaced(B(), g));
});
test("an update that only needs another room keeps both times", () => {
  const g = E.repairSchedule([T()], [R({ id: 1 })], [B()], SLOTS, [cls(hh("Mon", 4), { lectureSlotId: hh("Tue", 0) })]).genes[0];
  eq([g.roomId, g.slotId, g.lectureSlotId].join(), [1, hh("Mon", 4), hh("Tue", 0)].join());
});
test("give classes and suggestions see a teacher busy for part of a meeting", () => {
  const left = h => [cls(hh("Mon", 0), { facultyId: 1 }), cls(hh("Mon", h), { facultyId: 99, roomId: 1 })];
  const give = h => E.giveClasses([T({ id: 1 })], [R(), R({ id: 1 })], [L(), L({ sectionName: "1B" })], SLOTS, left(h), 1).picks.length;
  eq(give(2), 0); eq(give(6), 1);
  eq(E.suggestTeachers([T()], [L(), L()], [cls(hh("Mon", 0)), cls(hh("Tue", 0))], 1, { slotId: hh("Mon", 2) })[0].problem, "Teaches another class at this time");
});
test("a teacher whose time is shorter than the lab: a conflict, not a hang", () => {
  const r = E.runGA([T({ teachingTimes: ["Morning"] })], [R()], [L({ units: 2, labUnits: 2 })], SLOTS, { generations: 5 });
  assert(r.violations.total > 0);
});
test("samples: every class placed with all its meetings and no conflict", () => {
  [E.generateSyntheticData(10, 20, 7, 42), E.generateExpandedData(7)].forEach(d => {
    const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, { generations: 40 });
    eq(r.violations.total, 0);
    d.sections.forEach((s, i) => {
      assert(E.isPlaced(s, r.genes[i]), s.subjectCode);
      E.meetingsOf(s, r.genes[i]).forEach(m => assert((m.start % 27) % 2 === 0 || m.start % 27 + m.halves === 27, "odd start"));
    });
  });
});
```

- [ ] **Step 2:** run; the new tests fail.
- [ ] **Step 3:** switch `engine.js` over (the list under Decisions).
- [ ] **Step 4:** move the old tests to half hours: genes use `E.startOfPeriod(slotAt(day, period))`, times are
      spaced so long meetings don't meet by accident, `sec()` callers that mean one short class use `L()`, and
      the `brokenRules` checker works out each meeting's half hours itself (not with `meetingsOf`).
      `node tests/engine.test.js` → all pass.

### Task 3: Departments, the lock and the data check

**Files:** modify `departments.js`, `server/lock.js`, `datacheck.js`; test `tests/accounts.test.js`,
`tests/datacheck.test.js`.

**Interfaces (consumes Tasks 1-2):**
- `forChair(...).busy`: one entry per meeting `{ facultyId, roomId, slotId, halves, units }`, `units` on the
  class's first entry and 0 on the other; sorted as today.
- `engineView(copy) -> { faculty, rooms, sections }`: shared teachers get `busy` and the lowered maximum,
  rooms get `busy`. **Delete** the stand-ins, `STAND_IN_*`, `own`, `genes()` and `inTakenLab`.
- `repair(copy, genes, opts)` = `repairSchedule` on the view, with `keepOthers: true` when `copy.busy`.
- `mergeChair`: what other departments hold is kept per half hour; an entry is `{ facultyId, roomId, slotId }`
  plus `lectureSlotId` when given; a meeting that does not `fit` is "that time is not on the timetable".
- `lectureSlotId` is compared wherever `slotId` is: `samePlace` and `keptSignoffs` in `departments.js`, `same`
  in `server/lock.js` (missing equals -1). `datacheck.js` `gene` accepts `lectureSlotId` as a number.

- [ ] **Step 1: tests** (names start "class lengths: "):
  - chair copy: another department's lecture + lab of a shared teacher gives two busy entries: the lecture
    (halves 4, units 5) and the lab (halves 6, units 0); `engineView(c).sections.length === c.sections.length`. The keys test becomes
    `"facultyId,halves,roomId,slotId,units"`.
  - chair update: a lab that overlaps another department's use of its room by one half hour is in `affected`,
    and `repair` removes the overlap.
  - chair save: a meeting that overlaps another department's by one half hour is `refused`; one that starts
    where it ends is taken.
  - a department's "not yet" answer is dropped when only a lecture time of its class changes.
  - datacheck: `lectureSlotId: "x"` is damaged; `lectureSlotId: 30` passes.
- [ ] **Step 2:** run `node tests/accounts.test.js` and `datacheck` → the new ones fail.
- [ ] **Step 3:** implement; move the old `accounts` tests to half hours.
- [ ] **Step 4:** both files pass.

### Task 4: Server — saving, the old timetable, old pages

**Files:** modify `server/db.js`, `server/store.js`, `server/start.js`, `server/api-data.js`; test
`tests/server.test.js`.

**Interfaces:**
- `schedule_classes.lecture_slot_id INTEGER` (in `SCHEMA` and `ADDED_COLUMNS`); saved and loaded as
  `lectureSlotId`, left out when null.
- `db.useHalfHourTimes(db) -> boolean`: unless setting `timeGrid` is 30, delete all `schedules`, add the notice
  first in the list, `outdateCopies(db)`, set `timeGrid` 30. True when a schedule was deleted.
- `openStore` and `createStore` call it. When true: keep the database as it was in
  `<file>.before-class-lengths` (never overwrite one; a plain database is locked with the new password
  first), `flush()`, set `store.keptCopy`. `start.js` prints the server-window text.
- `PUT /api/data`: with a `result` or versions and `b.data.timeGrid !== 30` → 409 with the reload text. The
  app sends `timeGrid: 30`.

- [ ] **Step 1: tests** (names start "class lengths: "):
  - `lectureSlotId` comes back from save and load.
  - a locked database from before (schedule saved, `timeGrid` setting deleted): reopening gives `result` null,
    `scheduleHistory` empty, the other data equal, the notice first, a higher version; the copy unlocks with
    the password and still has the schedule; a second reopen changes nothing.
  - a plain database from before: the copy is locked.
  - a save with a schedule and no `timeGrid` is refused with 409 and nothing changes.
  - an approved schedule: a save that moves only a lecture is refused.
- [ ] **Step 2:** run in the worktree → they fail.
- [ ] **Step 3:** implement; the test helper that sends saves adds `timeGrid: 30`; move its times to half hours.
- [ ] **Step 4:** `node tests/server.test.js` → all pass.

### Task 5: App — grid, printing, editing, subjects, backup

**Files:** modify `engine.js` (`lanes`), `app.jsx` (rebuild `app.js`); test `tests/engine.test.js`.

**Interfaces:** `lanes(items) -> items[][]`: items `{ start, halves }` in start order, longer first; each goes to
the first lane that is free by its start.

- [ ] **Step 1:** test, then write `lanes`:
      `eq(E.lanes([{start:0,halves:6},{start:2,halves:4},{start:6,halves:2}]).map(l => l.map(x => x.start).join()).join("|"), "0,6|2")`
- [ ] **Step 2: Weekly Grid** (`app.jsx`, the grid near `rowsPerPeriod`): per day, `lanes` of all shown
      meetings; the day's header spans its lanes; a card's cell has `rowSpan` = its half hours (cut at the last
      row); free half hours stay empty cells. A card shows its time, "Lecture"/"Lab" when the class has both,
      and its own room. Keep the moved and in-conflict outlines and the click to edit.
- [ ] **Step 3: printing** (`WeeklyGridPrint`, `SectionTimetablesPrint`, `sectionTimetables`): one row per
      start time that occurs; each card says its whole time.
- [ ] **Step 4: Edit Assignment:** one time list per meeting (every start that `fits`, labelled by
      `timeOf(...).label`, with today's "teacher unavailable" and other-department marks over the whole
      meeting); the fixed first meeting shows the pinned text; refuse overlapping meetings; suggestions get
      `{ slotId, lectureSlotId }`; delete and save carry both.
- [ ] **Step 5: Subjects:** the "Meets:" line; refuse the two cases with the texts above.
- [ ] **Step 6: data and backup:** the object sent to the server and `makeBackup` carry `timeGrid: 30`;
      `parseBackup` drops `result` and `scheduleHistory` when it is missing and the restore window says why.
- [ ] **Step 7:** rebuild `app.js`; `node tests/engine.test.js` passes.

### Task 6: App and importer — every other place that names a class's time

**Files:** modify `app.jsx` (rebuild), `importer.js`; test `tests/importer.test.js`.

- [ ] **Step 1: tests:** a workbook whose subject has 5 lab units gets the "longer than a school day" warning;
      one with Fixed period 9 and 1 lab unit gets the fixed-time warning; a teacher unavailable in the second
      period of a fixed 3-hour meeting still gets today's "not available at the fixed time" warning.
- [ ] **Step 2:** implement in `importer.js` with `needsOf`, `fits`, `startOfPeriod` and `blockedAt`.
- [ ] **Step 3: teacher's pages** (Today, Next class, My details, My Full Schedule, My Schedule): one entry
      per meeting from `meetingsOf` + `timeOf`.
- [ ] **Step 4: words:** `timeText` in the move sentences, update summary, Give classes list, class codes file
      and the faculty tab of Class Schedules; CSV one row per meeting (a lecture's room is "Online");
      Conflict Detection uses `start`/`halves`; the Cannot be scheduled text; `whyNotText` says
      "it would end after 8:30 PM" for `tooLong`; `whyNotAt` is given `startOfPeriod(fixedSlotId)` and the
      old "elsewhere" mapping goes.
- [ ] **Step 5: counts:** Departments page conflicts from `E.listConflicts` (delete its own count); Faculty
      window's classes on the can't-teach grid from the periods each meeting touches; room heatmap in half
      hours of 27; "class meetings" in the preferred-days chart; Create test conflicts builds half-hour entries.
- [ ] **Step 6:** search `app.jsx` for `slotId`, `slot.period` and `E.PERIODS`: each one left is a can't-teach
      or fixed period, or a meeting start used as one. Rebuild `app.js`; `node tests/importer.test.js` passes.

### Task 7: Finish

- [ ] `docs/TESTING_GUIDE.md`: steps for the lengths, the two times in Edit Assignment, the old timetable and
      backup, the reload text.
- [ ] Time `runGA` on `generateExpandedData(7)` and on the ten-departments school, on `main` and on the branch
      (a script in the scratchpad). Report both; more than 3 times as long → find out why before going on.
- [ ] All six test files.
- [ ] Browser check on a server from the worktree with a temporary `--db` on a spare port: generate the large
      sample; a lecture + lab class shows two cards of the right height; edit one; make and update a test
      conflict; print preview fits landscape; a teacher's pages list both meetings; a chair's update; restore
      an old backup.
- [ ] Self-review of the whole diff against the spec and Review focus. Report; do not commit.

**After, only on the user's word:** commit, merge to main, merge into `worktree-railway-hosting`, push; the
user restarts the laptop server; both copies need Generate again.
