# Real class lengths (design)

2026-12-14. Panel items 1 and 6, step 2. The user's words: "lets plan for the real class lengths".

The user approved the scope, then approved a smaller first step ("go ahead"). **This document is that step
only.** Places and blocked section days wait (see Later).

## Why

Every class is one 1.5-hour period a week today. The school's own schedules (11 programs, 1st semester
AY 2026-27) give a lecture 1 hour per unit and a lab 3 hours per unit, with a class's lecture and lab as
separate meetings. The panel wants the timetable to match.

## Goals

- Each class gets its real weekly hours, from the Lecture units and Lab units already entered.
- A class with both has two meetings: a lecture (online) and a lab (in a Laboratory room).
- No new workbook columns and no new input.

## Not wanted

- Classrooms, gyms, kitchens, kinds of labs, split lectures, blocked section days (Later).
- A longer day (it stays 7:00 AM to 8:30 PM, Monday to Saturday) or new teaching times.
- Half-hour choices for Can't teach and fixed times: they keep today's 1.5-hour periods.
- Lab groups or two teachers on one class (list them as two subjects).
- Anti-goals: a clash that goes unseen because two meetings start at different times but overlap; saved
  work disappearing with no copy; real teacher names or class codes anywhere in the project.

## Constraints

- Current stack only (Node + SQLite server, React 18 UMD, `app.js` built from `app.jsx`), no new
  libraries. Project files are CRLF.
- Test-first, plus a browser check. No commit or push without the user's word. README stays untouched.
- Tests use temporary databases, never the files in `data\`.

## Approaches

**Storing a class's meetings**

1. **The class's one entry as today, plus a time for its lecture when it also has a lab (chosen).** One new
   column. Teacher, department rules and locks stay as they are.
2. A list of meetings per class. Needed only when a class can have more than two, or two of one kind.
3. One entry per meeting. Every place that matches the n-th class to the n-th subject would change.

## Meetings

| Units | Meetings |
|---|---|
| lecture only | one, 1 hour per lecture unit, online |
| lab only | one, 3 hours per lab unit, in a Laboratory room |
| both | the lecture (online) and the lab, each as above |

Hours, loads and maximums do not change.

## Rules

- A meeting ends by 8:30 PM.
- A teacher, a room and a section are never in two meetings that overlap. Back to back is fine.
- Both meetings of a class have the same teacher. They may be on the same day.
- The generator starts classes on the hour (7:00, 8:00 …) or so that they end at 8:30 PM. By hand, any
  half hour can be chosen.
- Can't teach: no meeting may overlap a blocked period.
- Teaching time (Morning 7:00-11:30, Afternoon 11:30-4:00, Evening 4:00-8:30): each meeting lies wholly
  inside the teacher's time or times. So a 6-hour lab needs a teacher with two adjoining times, or none set.
- A fixed day and period is when the class's first meeting starts (the lecture, when it has one).
- A class is placed with all its meetings or not at all. One that is too long for a day (5 lab units or
  more) or whose fixed time is too late is "Cannot be scheduled". One that fits no qualified teacher's
  times shows as a conflict or waits, as today.
- Preferred days count each meeting.
- An update re-places only the classes with a problem, and keeps their old times where they still work.

## Screens

- **Weekly Grid:** each card covers its real length, and says Lecture or Lab when the class has both.
  Opening a card shows the class: one teacher, the room, and a day and start time per meeting.
- **Printing** (grid and section timetables): a row for each start time; each card says its whole time.
- **Subjects:** a line such as "Meets: 2 hours online lecture + 3 hours lab". A fixed time too late for the
  class is refused.
- **Teacher's pages, lists and CSV:** every meeting with its time.
- **Conflict Detection:** real time ranges.
- **Faculty:** unchanged.

## Saved work

- Meeting times are stored as half-hour numbers. Can't-teach and fixed times stay as they are.
- **The generated timetable and its versions are not carried over.** Their 1.5-hour blocks are wrong for
  the new lengths. A notification asks to Generate again; approvals start over.
- Before removing them, the server keeps a copy of the database beside it, locked with the same password.
- A backup made before restores everything but the timetable, and says so.
- A page left open from before the update is told to reload instead of saving.
- A subject saved before Lecture units and Lab units existed counts all its units as lab (as its load does
  today), so 3 units is one 9-hour lab. Setting its units once fixes it.

## Tests

- Engine: meetings from units; overlaps between meetings that start at different times; the 8:30 PM end;
  teaching time and can't-teach across part of a meeting; samples generate with no conflicts.
- Saved work: an old database and backup lose only the timetable, and the copy is there.
- Server: a locked or approved class cannot have either meeting moved; a Dean or Program Chair's save cannot
  overlap another department's meeting.
- Time to generate the large sample, measured before and after: aim for no more than 3 times as long.
- A browser check, and `docs/TESTING_GUIDE.md` updated.

## Known limits (what waits)

- A 3-unit general subject is one 3-hour online block.
- No classrooms, gym or kitchen.
- Nursing classes could land on hospital duty days; move them by hand.
- Nothing past 8:30 PM. Fixed times only at period starts.
- Lab groups, and different lecture and lab teachers, are two subjects. The section's hours then look
  higher, and two groups are never at the same time.
- One class code pair per class.

## Later (not planned now)

- **Places:** two drop-down columns, "Lecture held" and "Lab held" (the user's choice of three), room types,
  split lectures.
- **Blocked section days.**

## Left to the builder

Layout, where functions live and test names.
