# Assignment Lock and Workload Limits

**Status:** implemented on `worktree-panel-lock-workload`; unmerged and unpushed.

## Context

The current `main` version already implements most of both panel revisions:

- A class has one teacher in a schedule row. The database prevents duplicate class assignments.
- Department-approved classes and fully approved schedules are locked on the server for every role. The accepted policy allows a teacher change only when the class has no teacher, its teacher has left, or the teacher can no longer teach it under the current rules. A Super Admin can explicitly unlock/reopen a schedule.
- Weekly maximums are derived from employment status: Full-time 24 hours and Part-time 12 hours. Users cannot enter a custom maximum, and the server rejects a new assignment that would put a teacher over the limit.

Two gaps remain against a strict reading of the panel list. First, the worded request could mean a class becomes immutable as soon as it is assigned, while the previously agreed policy keeps reassignment available before approval. This proposal preserves the agreed approval-based policy. Second, changing a teacher's status can currently save a lower maximum while their existing assignments exceed it; the conflict is then shown for later repair. The panel asks for the maximum to be absolute.

## Proposed behavior

### Assignment lock

Keep the existing, previously agreed boundary:

1. Before a department approves its schedule, authorized editors may assign or change a teacher, subject to role and department permissions.
2. After a department approves, its classes keep their teachers for every role. The same rule applies to a fully approved schedule.
3. The existing exceptions remain: an unassigned class can receive a teacher; a class whose teacher has left can receive a replacement; and a class can receive a replacement if its current teacher can no longer teach it under changed rules or data.
4. Reopening a department or unlocking the whole schedule remains an explicit administrative action. No change removes or broadens these paths in this phase.
5. The one-teacher database invariant and server-side lock checks remain authoritative; hiding or disabling a control in the interface is not sufficient.

The stricter interpretation “never transfer a class after initial assignment, even before approval or when it breaks a rule” is outside this proposal because it conflicts with the user's earlier settled rule. It would need an explicit policy change before implementation.

### Employment-based maximum

Keep Full-time at 24 hours and Part-time at 12 hours, derived from employment status and not user-editable. A saved schedule should not newly exceed a teacher's applicable maximum.

When an employment-status change would put a teacher above the new maximum, the system does not save the status alone and leave an overloaded schedule behind. It calculates a repair proposal, shows the teacher's current hours, new maximum, proposed remaining hours, and changed classes. The administrator must review and apply the proposal. Status and schedule changes save atomically. The server checks the cap, current schedule locks and department scope, and requires the repaired schedule to have no unresolved conflicts. A replacement is allowed only through the existing “now breaks a rule” exception for a protected schedule.

If no qualified teacher, room, and non-conflicting time can cover the classes needed to bring the load within the cap, reject the status change and preserve the existing status and schedule. Explain the blocking classes and hours. Do not silently move classes or lower the cap.

Apply the same invariant to one-at-a-time edits and school-workbook imports. Workbook replacement clears the schedule; a save is still checked as one transaction. Backup restore validates an active schedule against employment-based limits before replacing current data and refuses an over-limit restore.

## Acceptance criteria

- Every role is subject to the same server-side approval lock; automated tests cover department approval, whole-schedule approval, each allowed exception, and explicit reopen/unlock.
- A class cannot have two teachers in the same schedule row.
- No employment-status form, workbook, or schedule edit can newly commit a teacher above 24/12 hours.
- A status change that needs schedule repairs previews the precise changes, applies them only with explicit user confirmation, and commits status plus schedule atomically.
- If repair is impossible, leaves a class unplaced, leaves a schedule conflict, or fails server validation, no part of the attempted update is saved.
- Existing assignments are not silently redistributed. The previously accepted approval boundary and exceptions remain in force.
- The user-facing guide explains the lock, status limits, repair preview, and failure messages. The old testing-tool overload action was removed because it violated the new absolute maximum.

## Risks and boundaries

- A part-time change may require moving one or more classes. The preview must make this visible; the server must re-check eligibility, locks, room capacity, conflicts, and load at commit time.
- A legacy database may already contain an over-limit assignment. A repair that reduces it is permitted when the final schedule is within the cap and conflict-free. An over-limit backup is refused; the active database is preserved.
- This work does not change faculty time preferences, dropdown coverage, curriculum imports, or ID lookup. Those panel items remain for a later plan.
