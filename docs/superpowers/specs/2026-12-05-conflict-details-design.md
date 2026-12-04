# Conflict Detection: who and what causes each conflict, and a fix on the page (design)

The user approved the design on 2026-12-05 ("OK"). After a push-back, they approved this smaller version the same day ("ok"). It is a small change, so this is the short design.

## Intent

The user asked for this on the Super Admin account. Conflict Detection says only "3 conflicts detected" and gives one count per rule. It names no teacher, class, room or time, so nobody can tell who or what causes the alert. To fix anything, the user has to go to Class Schedules and press "Update affected classes".

## Goals

1. **Name each conflict (Super Admin).** Under each rule that has conflicts, list each one in a sentence: the class or classes (subject code · section), the teacher, the room, the time, and why.
   - Example: "Ana Cruz teaches IT101 · BSIT-1A and IT205 · BSIT-2B at the same time (Mon 7:00–8:30 AM)."
   - Each rule's list adds up to that rule's count in the table (E.countViolations).
2. **Fix it on the page.** Conflict Detection shows the same alert box as Class Schedules (RegenerationBanner).
   - The box has its reason line and its "Update affected classes" button. A locked schedule still shows the changes first.
   - After an update started there, the page stays on Conflict Detection; today it jumps to Class Schedules.
   - Class Schedules keeps its own box and button, unchanged.

## Cut (the user agreed)

- A list of every past change. The box already shows the latest cause and "+N earlier changes".
- A "what moved" list on Conflict Detection. Class Schedules has it, and the page turns green after the fix.
- Names for a Dean or Program Chair. They keep the counts as now. They get the box and its button, which come with the reused box.

## Non-goals

- No change to the engine's rules, to how an update repairs classes, or to Full Regenerate.
- Subjects that cannot be scheduled keep their own box with its advice. The table doesn't list them again.

## Approaches

- **A (chosen):** a new engine function, `E.listConflicts(faculty, rooms, sections, timeSlots, genes)`, returns one entry per conflict. It counts the same way countViolations does: a double-booking of c classes in one slot is one entry that counts c−1. It is tested in tests/engine.test.js against countViolations. The page turns each entry into a sentence.
- **B (rejected):** work the conflicts out inside the page. It can't be tested in Node, it would copy countViolations' rules, and the list could drift from the counts.
