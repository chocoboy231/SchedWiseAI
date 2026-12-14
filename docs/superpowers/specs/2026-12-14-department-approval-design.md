# Department approval for Class Schedules (design)

2026-12-14. Panel revision, the user's words: "for Class Schedules, make a poll-like system where all
deans/program heads can agree if the generated schedule is okay."

The user chose: each department approves and locks its own part (option C of three), with **one answer
per department**: any of its Deans or Program Chairs, the latest answer counts.

## Why

Today only the Super Admin approves. The school wants each department's heads to agree to the classes
that are theirs, and an agreed part should stay put while others are still being fixed.

## Goals

- A department's Dean or Program Chair answers **Approve** or **Not yet** (with a reason).
- Approving locks that department's classes, with the same meaning as today's lock.
- When every department has approved, the schedule becomes **Approved · locked**, as today.
- Everyone who signs off can see which departments have answered.
- The server enforces it: nobody can forge an answer or move a locked class from the browser.

## Not wanted

- Deadlines, reminders, secret or counted votes, email.
- A Super Admin override for a department that has a Dean or Program Chair.
- Anti-goals: a locked class moving silently; a Dean or Program Chair seeing another department's data
  or reasons; a schedule that can never be final because nobody is able to answer for a part of it.

## Constraints

- Current stack only (Node + SQLite server, React 18 UMD, `app.js` built from `app.jsx`), no new
  libraries, no database schema change.
- Department scoping stays (`departments.js`). Project files are CRLF.
- Test-first, plus a browser check. No commit or push without the user's word. README stays untouched.
- Start from **local** `main` (it must include commit abb0ed0; GitHub is behind).

## Approaches

1. **Answers kept on the schedule, written by one small server route (chosen).** `result.signoffs` is
   stored by the existing "extra" column, travels with versions and backups, and the existing lock
   rules extend to approved departments. Trade-off: every normal save must ignore the browser's copy of
   the answers.
2. A new table for answers. Cleaner writes, but needs a schema change, its own handling in backups and
   versions, and a link from each answer to the exact schedule it answered.
3. Answers saved through the normal data save. Rejected: the server would have to check field by field
   that a Dean changed only their own answer.

## Rules

### Who answers

- Each department with at least one subject in the current list, plus **Other classes** for programs
  in no department (only if there are such subjects).
- A department with a Dean or Program Chair account: any of them. A department without one, and Other
  classes: the Super Admin. The Super Admin cannot answer for a department that has one.

### Answers

- `approved` (comment optional) or `notyet` (reason required, at most 200 characters).
- While the schedule is not final, a Dean or Program Chair can change their department's answer at
  any time; going from Approve to Not yet reopens the department.
- An answer is refused if the data changed since the person loaded it (the usual 409): you answer what
  you saw, so a colleague's newer answer is read before it is replaced.
- The browser warns before Approve if the department still has conflicts or waiting classes.

### What clears an answer

- A department's classes change (new schedule, update, hand edit): its **Not yet** is cleared.
  **Approved** stays: its classes can only change as below.
- **Unlock…** (Super Admin, whole schedule) clears every answer.
- A backup restore brings the backup's answers.

### Locking (per department, before the schedule is final)

An approved department's classes behave like today's locked schedule:

- no hand edits (Super Admin or Dean/Program Chair);
- they change only as part of an update that is really about them (new subject, teacher left or can no
  longer teach then), shown before it is applied; a class keeps its teacher when it can;
- **Full Regenerate** rebuilds only the open departments' classes, around the approved ones;
- while any department is approved: **Update affected classes** moves no other class to make room, and
  **Give classes** behaves as on a locked schedule;
- while any department is approved: uploading data, loading a sample, reset, restoring a saved version
  and making test conflicts are refused ("Reopen or unlock first").

When every department is approved the schedule is final: `approvalStatus` "Approved", `approvedBy`
"All departments", exactly today's lock. It stays final until **Unlock…** or **Reopen**: a subject added
then does not ask anybody again. A schedule approved before this change has no answers and shows as
**Approved · locked** with no list.

### Super Admin

- The whole-schedule **Approve** and **Reject** buttons are removed ("Rejected" stays readable for old
  data).
- **Unlock…** stays.
- New **Reopen** beside an approved department (also after final): that department goes back to
  waiting, the schedule to Pending Review; the other departments stay approved.

## Screens

Class Schedules, "Schedule status" card (Super Admin):

```
Schedule status                                  [Full Regenerate]
Pending Review · 1 of 4 departments approved
Information Technology   Approved · Ana Cruz, Dec 14          [Reopen]
Nursing                  Not yet: "Two labs overlap our clinic day"
Business Administration  Waiting
Other classes            Waiting (you answer)      [Approve] [Not yet]
```

A Dean or Program Chair sees the same list, with reasons for their own department only, and
[Approve] [Not yet] on their own row. A teacher sees no list; their notice says "final" only when
every department has approved.

- Overview: the Super Admin's "Waiting for you" lists each Not yet (with its reason) and each part
  they must answer; a Dean or Program Chair is told when their answer is wanted. Step wording that says
  "Approve" changes to fit department approval.
- Notices: the only new one is "Schedule approved: every department agreed." to everyone when final.
  Reasons are not sent as notices (teachers would read them). Each answer and reopen is a security log
  line.

## Data and server

- `result.signoffs = { "<department id>" | "_other": { status: "approved"|"notyet", by, at, comment } }`.
  `datacheck.js` validates it.
- New `POST /api/signoff { department, answer: "approved"|"notyet"|"reopen", comment, version }`:
  signed in; schedule exists; version current; who may answer (above); `reopen` Super Admin only.
  In one transaction: write the answer, set or clear the final status, add the notice and the log line,
  raise the data version.
- `PUT /api/data`: answers belong to the server. It replaces whatever the browser sent with the stored
  ones, then applies "What clears an answer" (a backup restore excepted).
- `server/lock.js`: today's checks apply to a class when the schedule is final **or** its department has
  approved. The PUT path that calls them must also run when stored answers hold an approval.
- What a browser receives (`GET /api/data`): a list `approvals` of `{ id, name, programs, status, by,
  at, comment, canAnswer }`, filtered for the account (other departments' comments, programs and names of
  who answered left out for Deans and Program Chairs; none for teachers), and left out when empty. `signoffs` itself is removed from
  chair and teacher copies; the Super Admin keeps it (backups). The browser shows the list and uses
  `programs` to know which classes are locked. Who must answer is worked out in `departments.js`.
- A save that changes the list or the stored answers replies `refresh: true` (existing mechanism), so
  the browser loads the newest copy.
- The browser disables the answer buttons while its own changes are still being saved, and reloads after
  answering.

## Scheduling engine

- Full Regenerate with approved departments: `E.runGA` with `keepGenes` (a gene for each approved class,
  null for the others): it builds a new start around the kept classes. Starting from the current places
  instead moved no class at all (found while building).
- Update: `keepOthers: true` when any department is approved. Give classes: `locked: true` likewise.
- While any department is approved, loading data does not move a class to "Online" by itself (as for an
  approved schedule): an update does, and shows it first.

## Tests

- Server: who may answer (department, headless, Other classes, teacher refused), stale answer refused,
  final status and back again, a locked department's class cannot be moved by a save (including a
  regenerate that moves it), a save cannot forge answers, another department's reason is not sent.
- `departments.js`: who must answer; what clears an answer. `datacheck.js`: bad `signoffs` refused.
- Browser: Super Admin, a Dean or Program Chair, a teacher.
- `docs/TESTING_GUIDE.md`: the approval tests (section B) updated.

## Known limits

- A department whose only head is away blocks the final status (add another Program Chair account).
- Changing the department list after answers: classes take their new department's answer.
- A Super Admin can still set "Approved" with a raw request, as today; only the screens stop it.

## Left to the builder

Wording, layout inside the card, where functions live, test names, how the Overview lines look.
