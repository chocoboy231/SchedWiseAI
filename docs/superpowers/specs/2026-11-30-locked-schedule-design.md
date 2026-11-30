# Locked schedule and new teachers — design

**Date:** 2026-11-30. **Branch:** `locked-schedule`. **Defense:** 2026-12-09. Piece 3 of four; built last, after the fixes branch and pieces 1, 4 and 2 are in `main`.

## Why

In the user's words: "On Class Schedules, i want you to think about the maintainability of the schedule. what if a new employee comes in? how would their load be distributed?", and "When schedule is approved, i want you to lock the schedule so in case that a new employee comes in, only their part is affected, not the entire schedule."

Today approving locks nothing. One press on **Full Regenerate** rebuilds everything, without asking. Measured with one teacher added to a finished schedule: **Update affected classes** gave the newcomer nothing, and Full Regenerate changed 40 to 47 of 48 classes. Uploading a workbook clears an approved schedule altogether.

## Goals

- An approved schedule stays exactly as it is, except for the part a change is really about.
- A new teacher gets a fair load by changing as little as possible, seen before it happens.
- The same for the other things that happen after approval: an approved request, a new subject, a teacher or a room that goes.

**Not goals:** merging a workbook into the data (an upload still replaces everything); limiting a Chair to their department; moving a whole load from one teacher to another in one step (deleting the teacher and updating does that).

**What would make this a failure even if it works:** a class that was not part of a change moves anyway; a list on the screen that differs from what is applied; a lock that only hides buttons; a lock that stops the school from working when something must change.

## Approaches

**Where a new teacher's classes come from** (the user chose B):
- A. Only classes that need someone. The newcomer may get nothing.
- **B. Fair share:** those, and also classes of the busiest teachers in the same subject areas, until the loads are about even. Day, time and room stay; only the teacher changes. The list is shown first and any line can be unticked.
- C. By hand from a list. (B's list with everything unticked is C.)

**How the list is made:** by a fixed rule, so the same situation always gives the same list. Not by the Genetic Algorithm, which is random: a preview would not be what is applied. (The GA still builds and updates schedules.)

**How the lock is kept:** by the server as well as the screen. Hiding buttons only would not be a lock.

**After a change to a locked schedule:** it is applied when someone who may approve presses **Apply**, and the schedule stays approved. Rejected: sending it back to Pending Review (the whole schedule would be open again), and a second approval step (the same two roles may edit and approve).

## The lock

A schedule whose status is **Approved** is locked. Nothing new is stored for it, so a schedule that is already approved becomes locked when this version starts. Approving also records who approved and when, which the page shows.

```
Approval Status: [Approved · locked]  by Demo Admin, Nov 30, 2026 10:30 AM
                                        [ Unlock… ]  [ Export CSV ]  [ Print / Save PDF ]
```

| While locked | |
|---|---|
| **Refused**, with the reason | Full Regenerate and Generate; editing or removing one class; restoring an older version; loading a sample, Reset Demo Data; replacing the data with a workbook (checking a file still works); test conflicts |
| **Works; only the classes concerned change** | a new teacher (Give classes); an approved leave or availability change; a new or changed subject; a deleted teacher or room, through **Update affected classes**. A deleted subject takes only its own class away |
| **Works as always** | everything that is not the timetable: teachers' details, rooms, requests, accounts, exports, printing, backups |
| **Works, with a warning** | restoring a backup (it is for emergencies, and IT staff may do it). The question says that an approved, locked schedule is replaced |

- **Unlock…** (Administrator and Chair) asks first: "Unlock the approved schedule? It goes back to Pending Review, and any class can be changed until it is approved again." It is written in the security log, and everyone gets a notification.
- *(My calls:)* pressing **Approve** while conflicts remain asks first ("2 conflicts remain. Approve and lock it anyway?"); a line under the buttons says that approving locks the schedule.

## Changing a locked schedule

**Update affected classes** works as today, with two differences while locked:

1. **No other class moves.** Today an update may shift up to three other classes to make room for one. On a locked schedule it does not. A class that then fits nowhere keeps its place and is listed with the reason, and with what would help (unlock, another teacher, another lab).
2. **You see it first.** The changes are worked out and shown; nothing is changed until **Apply**. What is applied is exactly what was shown.

```
Changes to the locked schedule
  Because: Ana Cruz's availability changed (Mon P1)
  IT302 · BSIT-3A    Mon 7:00-8:30 AM · Ana Cruz  →  Wed 10:00-11:30 AM · Ana Cruz
  1 class changes. 47 do not change.
                                                              [ Cancel ]  [ Apply ]
```

Applying adds a version to Schedule History (as an update does today), fills the "What changed" panel, keeps **Approved**, and writes a line in the security log ("Changed the locked schedule: 1 class"). *(My call:)* each teacher concerned gets a notification with their own changes; the others only see that the schedule was updated.

When the schedule is not locked, Update affected classes works exactly as it does today.

## A new teacher: Give classes

Saving a new teacher while a schedule exists asks: "Juan Cruz was added. Give them classes now?" **Give classes** is also on each row of the Faculty list and on Class Schedules → By Faculty (Administrator and Chair), for any teacher. It opens:

```
Give classes to Juan Cruz      Programming, Web Development · max 21 units
Fair share: about 7 units, like the others who teach these subjects

[x] IT102 · BSIT-1A   Mon 8:30-10:00 AM  Lab 206   from Nina Santos (9 → 6)
[x] CS201 · BSCS-2A   Wed 4:00-5:30 PM   Lab 201   from Joy Flores  (9 → 6)

Juan Cruz: 0 → 6 units. 2 classes change teacher. 46 do not change.
                                                  [ Cancel ]  [ Apply ]
```

**The rule.** Only classes of the teacher's subject areas that they are free for: not at a time they already teach, are unavailable or do not teach (teaching time), and never past their maximum units.

1. **Classes nobody can teach yet** (no qualified teacher until now, or a new class still waiting). They get the first free time and, for a laboratory class, a free lab. A class somebody removed by hand stays removed.
2. **Classes whose teacher is no longer in the list.** Day, time and room stay.
3. **Classes of teachers over their maximum**, the most overloaded first, until they are within it.
4. **Classes of the busiest teachers of the same areas** (the largest share of their own maximum first), until the newcomer carries the fair share: their own maximum × (all units of the teachers who share one of these areas, the newcomer included ÷ all their maximums). A teacher never gives so much that they end below the newcomer.

Steps 1 to 3 go up to the newcomer's maximum; step 4 takes a class only when it brings the newcomer nearer to the fair share. Ties go to the newcomer's preferred days, then to the earlier time, so the list is always the same for the same schedule. Unticking a line recalculates the numbers; it does not add other lines.

Measured with this rule: expanded sample (30 generated schedules), a teacher of Programming and Web Development gets 1 to 3 of the 48 classes, 2 in 23 of the 30; school-sized workbook (137 teachers, 576 classes), a General Education teacher gets 3 classes, 9 of 18 units, from three different teachers, and 573 classes do not change. A teacher of an area with few classes can get none: then the window says why.

When nothing fits, the window says why: no class needs these areas; the teacher cannot teach at the times of the classes that do; or everyone in these areas already has no more than the newcomer.

On a locked schedule Apply keeps it approved; otherwise the status stays as it is. It is recorded like an update ("What changed", Schedule History, security log, notifications).

## A teacher who leaves

Unchanged, and now safe on an approved schedule: delete the teacher; the banner says how many classes need a new one; **Update affected classes** shows who would take them (the same time first, the least loaded first), and Apply changes only those.

## A class that could not be placed

Found while designing: a new subject that an update could not place is remembered as "new" only until the page is reloaded; after that it looks like a class removed by hand, and no update tries it again. The schedule's classes get a mark in the database (`schedule_classes.is_new`), so it stays "waiting to be placed" until it is.

## What the server does

- **Approving** needs the permission to approve (today any role that saves could send it).
- **While the saved schedule is locked**, a save is refused ("The schedule is approved and locked. Unlock it first.") unless it is one of:
  - *nothing changes for the classes that were there*: for every subject in both the saved and the new data, the same teacher, room and time, and still Approved;
  - *a declared change* by someone who may approve: the save names the subjects whose classes change, and only those differ;
  - *an unlock* by someone who may approve;
  - *a restored backup* by someone who may restore.
- The version check (two people at once) works as today.

## Honest limits

- An Administrator or Chair can always unlock; the lock protects against accidents and against other roles, not against a decision. Unlocking is logged.
- A locked schedule can show conflicts for a while (a teacher left, a leave was approved) until the update is applied.
- A change of teacher in the middle of a semester is still a change for the students of that class. The list can be unticked, and the first two steps of the rule take nothing from anybody.

## Left to the builder

Wording and layout; how the preview windows share code; where the lock's rule lives, as long as the server and the tests use the same one.

## Testing

- **Automated**, written first. The rule: each step, the order, never past the maximum, unavailable and teaching times, two classes at one time, a giver never below the newcomer, the same list twice, nothing but the teacher changes in steps 2 to 4, no conflicts added (checked by the independent rule checker). The update without shifting: only affected classes change, over many random schedules. The server: every row of the table above, for each role; a save that changes one undeclared class is refused; an unlock and a change in one save; IT staff; a restored backup; an approved schedule from before this version.
- **In a real browser:** approve, then try everything that is refused; a new teacher through Add Faculty and Give classes; unticking; an approved leave, a new subject, a deleted teacher and a deleted room on a locked schedule, comparing every other class before and after; two people at once; what a Faculty Member sees. On the school-sized data too.
- The testing guide gets a section for it; README, flowchart and video script are updated.
