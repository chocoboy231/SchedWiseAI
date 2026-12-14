# Assignment Lock and Workload Limits — Implementation Plan

**Status:** implemented on `worktree-panel-lock-workload`; unmerged and unpushed.

**Design:** `docs/superpowers/specs/2026-12-14-assignment-lock-workload-design.md`

**Base:** `main` at `f37604b`, on branch `worktree-panel-lock-workload` in `.claude/worktrees/panel-lock-workload`.

## Scope

Harden the already-agreed approval-based assignment lock and make status-based maximums safe when a teacher's status changes. Preserve the current role rules, department approvals, lock exceptions, and explicit unlock/reopen workflow. Do not freeze assignments before approval.

## Completed work

1. **Assignment-lock audit.** Audited schedule edits, department scoping, server lock checks, and the database's one-teacher-per-class invariant. Existing tests cover all roles, approved departments and whole schedules, the allowed replacement cases, and reopen/unlock. No lock bypass was found, so the settled approval boundary and exceptions remain unchanged.

2. **Status-change repair preview.** The faculty editor calculates the current load and prepares a repair with the proposed employment status. It lists the changed classes, proposed remaining hours, and any unplaced or still-conflicting classes. The old faculty status and schedule stay in state until the user applies. Apply saves them in one autosave transaction; a blocked or cancelled preview saves neither.

3. **Server enforcement.** The server derives the Full-time 24-hour and Part-time 12-hour caps and refuses an over-limit assignment or a status change left over cap. A status downgrade that previously exceeded the new cap must submit a conflict-free repaired schedule. The existing server lock/scoping checks still run before saving. Faculty status, schedule, accounts/audit metadata, and related data stay in the same database transaction.

4. **Workbook and restore paths.** Workbook replacement clears the prior schedule, and the common server write checks new assignments and employment-based limits; no row-by-row partial import path exists. Backup restore is checked against each teacher's current status and is refused when it would restore an over-limit schedule, leaving current data unchanged. The manual guide documents a developer check for this refusal.


5. **Review and hand back.** Added route-level coverage for status-only refusal, a successful paired status/schedule repair, an over-limit backup refusal, and persistence of the existing database after refusal. Updated the testing guide and removed the testing-tool action that used to create an overload by changing status alone. Rebuilt `app.js`, ran the relevant automated checks, and checked the UI on a temporary trial server. The branch remains unmerged and unpushed.

## Not in this phase

Do not change the approved-assignment boundary to freeze classes before approval. Do not alter the permitted teacher-replacement exceptions. Do not add the other panel revisions (preferred exact times, universal dropdowns, automatic faculty ID lookup, or curriculum synchronization) here.

## Outcome

The user approved the plan on 2026-12-14. This implementation preserves the earlier approved-schedule lock policy. It does not freeze assignments before approval and does not alter the three settled teacher-replacement exceptions. The new server check rejects a status-repair save if any schedule conflict remains; the browser preview also disables Apply in that case.
