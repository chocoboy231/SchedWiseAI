/* =====================================================================
   SchedWiseAI — the lock on an approved schedule  (server/lock.js)
   ---------------------------------------------------------------------
   An approved schedule is locked (E.isLocked). The app refuses what may
   not change; this file makes the server refuse it too, for every role
   that saves. A save says what it carries in `lock`:
     { kind: "change", subjects: [ids] }   only the classes of these subjects change
                                           (whoever edits the schedule; a Department
                                           Chair only their own, see departments.js)
     { kind: "unlock" }                    the schedule goes back to Pending Review
                                           (whoever approves it)
     { kind: "restore" }                   a backup replaces everything
   A declared change still keeps each class with its teacher: a class gets another teacher only when it has
   none, its teacher has left the list, or its teacher can no longer teach it there (takenFromTeacher).
   Before that, the classes of a department that has approved (departments.js) are locked the same way: `held`.
   Whatever the lock, no save gives a class to a teacher who has no room for it (overMaximum).
   ===================================================================== */
"use strict";
const { E, SA, SD } = require("./shared.js");

const LOCKED = "The schedule is approved and locked. Unlock it first (Class Schedules → Unlock).";
const NOT_APPROVER = "Only a Super Admin can approve a schedule.";
const DEPT_LOCKED = "Some of these classes are approved by their department and locked. Reopen that department first (Class Schedules).";
const NEW_TEACHER = "The schedule is approved and locked, so a class keeps its teacher. It gets another teacher only when it has none, its teacher has left the list, or its teacher can no longer teach it then. Unlock it first (Class Schedules → Unlock).";
const NO_CLASS = { facultyId: -1, roomId: -1, slotId: -1 };          // a subject without a class yet
const SLOTS = E.buildTimeSlots();

const classesById = data => new Map(data.sections.map((s, i) => [s.id, data.result.genes[i] || NO_CLASS]));
const same = (a, b) => a.facultyId === b.facultyId && a.roomId === b.roomId && a.slotId === b.slotId && (a.lectureSlotId ?? -1) === (b.lectureSlotId ?? -1);
const placed = g => g.facultyId !== -1 && g.roomId !== -1 && g.slotId !== -1;

// takenFromTeacher(before, after) -> the ids of the subjects whose class has another teacher in `after` although its teacher
// in `before` could keep it: the class had a place, that teacher is still in the list, and with the new data (new times,
// subject areas, rooms) it breaks no rule where it was. Both classes of a double-booking count as breaking one.
function takenFromTeacher(before, after) {
  const was = classesById(before), now = classesById(after), old = after.sections.map(s => was.get(s.id) || NO_CLASS);
  const breaks = new Set(E.listConflicts(after.faculty, after.rooms, after.sections, SLOTS, old).flatMap(c => c.indices));
  const here = new Set(after.faculty.map(f => f.id));
  return after.sections.filter((s, i) => {
    const from = old[i], to = now.get(s.id);
    return placed(from) && here.has(from.facultyId) && !breaks.has(i) && to.facultyId !== -1 && to.facultyId !== from.facultyId;
  }).map(s => s.id);
}

// changedSubjects(before, after) -> the ids of the subjects in both whose class has another teacher, room or time.
// By id, not by position: a subject that is deleted moves the ones after it up. A new subject counts as one whose
// class was still waiting, so placing it is a change as well.
function changedSubjects(before, after) {
  const was = classesById(before), now = classesById(after);
  return Array.from(now.keys()).filter(id => !same(now.get(id), was.get(id) || NO_CLASS));
}

// checkLock(before, after, lock, role, held) -> null when the save may go ahead, otherwise why not.
// before: the saved data (null when nothing is saved yet); after: the data this save brings.
// held: the ids of the subjects of departments that have approved, while the whole schedule is not yet approved.
function checkLock(before, after, lock, role, held = new Set()) {
  const kind = lock && typeof lock === "object" ? lock.kind : null;
  const approver = SA.can(role, "approveSchedule"), editor = SA.can(role, "editSchedule");
  if (kind === "restore" && SA.can(role, "backup")) return null;
  const whole = !!before && E.isLocked(before.result);
  if (!whole && E.isLocked(after.result) && !approver) return NOT_APPROVER;
  if (!whole && !held.size) return null;
  if (kind === "unlock" && approver) return null;
  if (whole && !E.isLocked(after.result)) return LOCKED;
  if (!after.result) return DEPT_LOCKED;
  const changed = changedSubjects(before, after).filter(id => whole || held.has(id));
  if (!changed.length) return null;
  const declared = new Set(kind === "change" && editor && Array.isArray(lock.subjects) ? lock.subjects : []);
  if (!changed.every(id => declared.has(id))) return whole ? LOCKED : DEPT_LOCKED;
  return takenFromTeacher(before, after).some(id => whole || held.has(id)) ? NEW_TEACHER : null;
}

// overMaximum(before, after) -> null when the save may go ahead, otherwise why. Refuse a new assignment to a teacher
// who would exceed their employment maximum, and refuse a status change that lowers the maximum below their current
// assigned load. Existing overages can still be reduced by a repair. A restore passes before=null so every assignment
// in the backup is checked against its status-derived maximum.
function overMaximum(before, after) {
  if (!after.result) return null;
  const was = before && before.result ? classesById(before) : new Map(), now = after.sections.map((s, i) => after.result.genes[i] || NO_CLASS);
  const hours = E.hoursByTeacher(after.faculty, after.sections, now), maxOf = f => E.maxHoursOf(SD.employmentStatusOf(f.employmentStatus));
  const given = new Set(now.filter((g, i) => placed(g) && (was.get(after.sections[i].id) || NO_CLASS).facultyId !== g.facultyId).map(g => g.facultyId));
  const statusChanged = new Set(after.faculty.filter(t => {
    if (!before) return true;
    const old = before.faculty.find(f => f.id === t.id);
    return old && maxOf(old) !== maxOf(t);
  }).map(t => t.id));
  const f = after.faculty.find(t => (given.has(t.id) || statusChanged.has(t.id)) && hours[t.id] > maxOf(t));
  if (!f) return null;
  const status = SD.employmentStatusOf(f.employmentStatus), max = maxOf(f), assigned = hours[f.id];
  return statusChanged.has(f.id)
    ? f.name + " is assigned " + assigned + " hours a week, above the " + status + " maximum of " + max + ". Resolve the schedule before changing their employment status."
    : f.name + " would teach " + assigned + " hours a week, more than their maximum of " + max + ". Give the class to a teacher with room.";
}

// lockEvent(before, after, lock) -> what a save that may go ahead does to the lock, in the security log's words, or
// null. The page sends its own line, with more detail; the server writes this one when a save brings none.
function lockEvent(before, after, lock) {
  const was = !!before && E.isLocked(before.result), now = E.isLocked(after.result);
  if (!was && !now) return null;
  if (lock && lock.kind === "restore") return "Replaced the school's data with a backup";
  if (!now) return "Unlocked the approved schedule";
  if (!was) return "Approved the schedule";
  const n = changedSubjects(before, after).length;
  return n ? "Changed the locked schedule: " + n + (n === 1 ? " class" : " classes") : null;
}

module.exports = { checkLock, lockEvent, changedSubjects, overMaximum, LOCKED, NOT_APPROVER, NEW_TEACHER, DEPT_LOCKED };
