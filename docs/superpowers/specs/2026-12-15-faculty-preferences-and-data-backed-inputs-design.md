# Faculty Slot Preferences, Recommendations, and Data-Backed Inputs

**Status:** Implemented on worktree-panel-partial-revisions; not merged or deployed.

## Current behavior

- Faculty can mark exact periods when they are **unavailable**. That is a hard scheduling rule. They can also choose broad teaching times and preferred days.
- The data normalizer preserves `preferredSlotIds`, but the Faculty form and scheduling engine do not use that field. It is legacy data from removed availability requests and must stay ignored.
- Edit Assignment already shows the three best qualified faculty suggestions. `E.suggestTeachers` ranks candidates using qualification, availability, schedule conflicts, workload cap, preferred day, and relative load, and shows why each candidate ranks as it does.
- Most closed-choice fields already use current data: faculty areas and status, subject program/code/section/area/year/semester/fixed time/prerequisite, assignment faculty/room/time, and account role/teacher/department. Names, IDs, new codes/sections/areas, room names, and external platform codes remain editable because they create or identify records. Subject Name now suggests existing workbook values while allowing new names.

## Proposed behavior

### Exact faculty time preferences

Keep three concepts distinct:

1. **Unavailable periods** stay a hard block, as they work today.
2. **Teaching times** stay a broad hard rule (morning, afternoon, evening).
3. **Preferred periods** become a soft preference. The scheduler may use another legal period when needed; it must never place a class during an unavailable time or outside the teacher's permitted teaching time to satisfy a preference.

The UI uses the existing weekly slot picker for preferred periods, separate from the unavailable-period picker. Store them in a new `preferredTimeSlotIds` field; do not reuse legacy `preferredSlotIds`, because that could activate preferences left behind by removed requests. For a class with multiple meetings, each meeting's start period is compared with the teacher's preferred periods. Exact-period preference ranks ahead of preferred day when repairing or generating a schedule; when exact preference is absent, existing preferred-day behavior remains. Exact preferences also rank teacher suggestions and display a reason.

### Faculty recommendations

The current Edit Assignment suggestions already cover the core “who is qualified?” request. Preserve that ranking and its visible reasons. Do not add a second recommendation algorithm. During the implementation audit, list any other panel-requested points where a person chooses a teacher; extend the existing helper only to those confirmed points. No new recommendation surface is assumed by this draft.

### Data-backed dropdowns

Audit each create/edit form and map every field to its authoritative source. When the workbook or current system data provides a closed list, offer those values in a dropdown or searchable dropdown. When a field creates a new value (for example, a new faculty name, subject code, or room name), retain an “Add new” path with existing validation. Do not turn genuinely free-entry values into unusable empty dropdowns. Existing selects were retained; Subject Name now uses a datalist sourced from current subjects, with free entry for a new value.

## Acceptance criteria

- A faculty member's preferred periods are editable and preserved through saves, imports, exports, database round trips, department sharing, and legacy data loads. The old `preferredSlotIds` field remains ignored.
- Preferred periods influence generated schedules and teacher rankings as a soft preference; all hard rules, workload caps, approval locks, and department boundaries still win.
- Edit Assignment keeps its current ranked suggestions and explanations. Any additional recommendation surface is named and approved before implementation.
- Every audited closed-choice field offers current workbook/system values. New or identity values stay editable and validated; Subject Name suggests workbook values and permits new names.
- Existing stored data remains valid when preference fields or dropdown source lists are empty or absent.
- The testing guide documents the preference and dropdown behavior, and browser checks cover faculty editing, assignment suggestions, and workbook import.

## Implementation boundaries

This work interprets “specific time slot” as a **preferred** slot in addition to the already supported unavailable slots. Edit Assignment is the existing faculty-recommendation surface; no other teacher-choice recommendation screen was identified in the audit. The field name is intentionally new so stored request data cannot become active. Automatic faculty ID lookup is a separate panel item and is not included here.
