/* =====================================================================
   SchedWiseAI — AI OPTIMIZATION ENGINE  (engine.js)
   ---------------------------------------------------------------------
   This file contains ALL of the scheduling intelligence. It has no user
   interface; app.jsx calls into it through the global `window.SchedEngine`
   object defined at the very bottom of this file.

   HOW A SCHEDULE IS REPRESENTED
     A "schedule" is an array called `genes`, with one entry per class
     section (same order as the `sections` array). Each gene says who
     teaches that section, where, and when:

         genes[i] = { facultyId, roomId, slotId }   // for sections[i]

     A value of -1 means "not assigned" (e.g. an admin manually removed it).
     A roomId of -2 (ONLINE_ROOM_ID) means "online class — no physical room".

   THE ALGORITHM (hybrid: constraint-based seed + Genetic Algorithm)
     1. greedySeed()    — builds one schedule that tries hard to obey every
                          hard rule (no teacher, room or section double-booked,
                          right room, qualified teacher), keeps teachers within
                          their maximum hours and spreads classes over the week.
                          This gives the GA a good starting point.
     2. runGA()         — keeps a "population" of many candidate schedules and
                          improves them over many "generations" using
                          selection, crossover, and mutation.
     3. fitness()       — scores each candidate. Hard-rule violations are
                          punished heavily, then hours over a teacher's maximum;
                          softer goals (balanced workload, preferred days,
                          efficient rooms) fine-tune the score.
     4. countViolations() — the rule checker used by fitness() and by the UI.

   TWO WAYS TO PRODUCE A SCHEDULE
     runGA()          — FULL generation: builds a whole new schedule from scratch.
     repairSchedule() — UPDATE: keeps every class that is still valid and only
                        re-places the classes that now break a rule (e.g. after
                        a teacher's availability changed). Nothing else moves.

   NOTE ON THE SEED STEP: the starting schedule is built with a *greedy*
   constraint-respecting heuristic (the qualified teacher with the most room
   under their maximum hours, at the free time that spreads the week best).
   The Genetic Algorithm then improves a whole group of candidate schedules,
   starting from that one.
   ===================================================================== */

// ---------------------------------------------------------------------
// CONSTANTS
// ---------------------------------------------------------------------
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];  // days classes CAN be scheduled on
const CALENDAR_DAYS = DAYS.concat(["Sun"]);                 // days SHOWN in the weekly grid (Sunday = no classes)
const DAY_NAMES = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday" };
const PERIODS = 9;                                  // class periods per day (1.5 hours each, 7:00 AM to 8:30 PM)
const DAY_START_MINUTES = 7 * 60;                   // period 1 starts at 7:00 (minutes after midnight)
const PERIOD_MINUTES = 90;                          // each period lasts 1.5 hours
const ROW_MINUTES = 30;                             // the weekly grid draws one row per 30 minutes
const ONLINE_ROOM_ID = -2;                       // roomId used for online classes (they need no room)

// School year label for today's date, e.g. "2026–2027". In the Philippines
// the school year starts around June–August, so from June onward we count
// the new school year; January–May still belongs to the previous one.
function currentSchoolYear(date) {
  const d = date || new Date();
  const start = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return start + "–" + (start + 1);
}
// The school years offered in the dropdowns: last year, this year, next year.
function schoolYearOptions() {
  const start = Number(currentSchoolYear().split("–")[0]);
  return [start - 1, start, start + 1].map(y => y + "–" + (y + 1));
}
const HARD_PENALTY = 1000;                          // fitness penalty per hard-rule violation.
                                                    // It is much bigger than any soft-goal score, so the GA
                                                    // always prefers a conflict-free schedule first.
const OVERLOAD_PENALTY = 300;                       // fitness penalty per hour a teacher is given above their
                                                    // maximum. Bigger than all the soft goals together, so no
                                                    // preference is ever bought with a teacher's maximum, but
                                                    // smaller than one broken rule.
const PLACEMENT_STEP = 120;                         // UPDATE mode only: score per step of placementRank() for a
                                                    // re-placed class that keeps its teacher. Bigger than all
                                                    // else one class can change in the score (requested times 60,
                                                    // preferred days 50, a room change 3, a time change 1), so the
                                                    // update's order is kept, but far below one broken rule.
const SPECIALIZATIONS = ["Programming", "Networking", "Databases", "Web Development", "Mathematics", "General Education", "Systems Analysis", "AI/ML"];
const EMPLOYMENT_STATUSES = ["Full-time", "Part-time"];
// A teacher's maximum hours a week come from the employment status and cannot be changed by hand (the panel, 2026-12-12).
const MAX_HOURS = { "Full-time": 24, "Part-time": 12 };
const maxHoursOf = status => MAX_HOURS[status] || MAX_HOURS["Full-time"];   // no status (older data): Full-time

// ---------------------------------------------------------------------
// buildTimeSlots()
// Creates the list of every teachable time slot in the week:
// 6 days (Mon–Sat) × 9 periods = 54 slots. Each slot gets a numeric id (0..53),
// day by day (id = day × 9 + period − 1), which is what genes store in `slotId`.
// Sunday has no slots at all. Data saved when days had six periods is converted
// with upgradeSlotId / upgradeSlotList (below), so it keeps its days and periods.
// start and end are minutes after midnight; time and label use 12-hour clock times.
// Example: { id: 10, day: "Tue", period: 2, start: 510, end: 600, time: "8:30-10:00 AM", label: "Tue 8:30-10:00 AM" }
// ---------------------------------------------------------------------
function buildTimeSlots() {
  const slots = [];
  let id = 0;
  for (const day of DAYS) {
    for (let period = 1; period <= PERIODS; period++) {
      const start = DAY_START_MINUTES + (period - 1) * PERIOD_MINUTES;   // period 1 = 7:00, period 2 = 8:30, ...
      const end = start + PERIOD_MINUTES;
      const time = timeRangeLabel(start, end);
      slots.push({ id: id++, day, period, start, end, time, label: day + " " + time });
    }
  }
  return slots;
}
// ---------------------------------------------------------------------
// clockLabel(minutes), timeRangeLabel(start, end) and halfHourRows()
// Times are shown on a 12-hour clock. The weekly grid shows the day in
// 30-minute rows (7:00 AM, 7:30 AM, ...), so each 1.5-hour period covers
// three rows. This only changes how the timetable is SHOWN: classes are
// still placed in whole periods.
// clockLabel(13 * 60)                -> "1:00 PM"
// timeRangeLabel(7 * 60, 8 * 60 + 30) -> "7:00-8:30 AM"   (AM/PM once when both times share it)
// timeRangeLabel(690, 780)           -> "11:30 AM-1:00 PM"
// halfHourRows()[3]                  -> { minutes: 510, label: "8:30 AM", period: 2, first: true }
// ---------------------------------------------------------------------
function clockLabel(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return ((h + 11) % 12 + 1) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}
function timeRangeLabel(start, end) {
  const from = clockLabel(start), to = clockLabel(end);
  return (from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from) + "-" + to;
}
function halfHourRows() {
  const rows = [];
  for (let t = DAY_START_MINUTES; t < DAY_START_MINUTES + PERIODS * PERIOD_MINUTES; t += ROW_MINUTES) {
    const intoDay = t - DAY_START_MINUTES;
    rows.push({ minutes: t, label: clockLabel(t), period: Math.floor(intoDay / PERIOD_MINUTES) + 1, first: intoDay % PERIOD_MINUTES === 0 });
  }
  return rows;
}
// ---------------------------------------------------------------------
// describeSlots(slotIds, slotById) and requestTimesText(request, slotById)
// Time slots as short readable text, grouped by day; back-to-back periods
// are shown as a range (P4–P6). Used by the app's screens and by the server
// (the notification about a new request), so both say the same thing.
// describeSlots([30,31,...], slotById)  -> "Fri P4–P6 · Sat (all day)"
// requestTimesText(request, slotById)   -> "Can't teach: Mon (all day) · Prefers: Wed (all day)"
// ---------------------------------------------------------------------
function describeSlots(slotIds, slotById) {
  if (!slotIds || slotIds.length === 0) return "No time slots selected";
  const byDay = {};
  slotIds.forEach(id => {
    const sl = slotById[id];
    if (!sl) return;
    (byDay[sl.day] = byDay[sl.day] || []).push(sl.period);
  });
  return DAYS.filter(d => byDay[d]).map(d => {
    const ps = byDay[d].slice().sort((a, b) => a - b);
    if (ps.length === PERIODS) return d + " (all day)";
    const parts = [];
    let start = ps[0], prev = ps[0];
    for (let i = 1; i <= ps.length; i++) {
      if (ps[i] === prev + 1) { prev = ps[i]; continue; }
      parts.push(start === prev ? "P" + start : "P" + start + "–P" + prev);
      start = prev = ps[i];
    }
    return d + " " + parts.join(", ");
  }).join(" · ");
}
// The times a request blocks ("Away" for a leave), plus any "Prefer instead" times it asks for.
function requestTimesText(r, slotById) {
  const parts = [];
  if ((r.slotIds || []).length) parts.push((r.type === "Leave Request" ? "Away: " : "Can't teach: ") + describeSlots(r.slotIds, slotById));
  if ((r.preferredSlotIds || []).length) parts.push("Prefers: " + describeSlots(r.preferredSlotIds, slotById));
  return parts.length ? parts.join(" · ") : "No time slots selected";
}
// The subject a request is about ("IT302 · BSIT-3A"), or "" when it is about all of the teacher's subjects.
// It is information for the people who read the request: approving it goes by the times, as always.
function requestSubject(r) {
  return r && typeof r.subjectText === "string" ? r.subjectText : "";
}
// The notification about a new request. The app and the server write it with this, so both say the same.
// newRequestText(request, "Ana Cruz", slotById) -> "New leave request from Ana Cruz for IT302 · BSIT-3A: Away: Mon P1."
function newRequestText(r, teacherName, slotById) {
  const subject = requestSubject(r);
  return "New " + r.type.toLowerCase() + " from " + teacherName + (subject ? " for " + subject : "") + ": " + requestTimesText(r, slotById) + ".";
}
// ---------------------------------------------------------------------
// ID numbers: the school's own number for a teacher (optional). Letters, numbers, spaces and - . / _,
// at most 30 characters; two teachers never share one, whatever the capitals and spaces. The form, the
// workbook upload and the accounts use these.
// cleanIdNumber("  2023   0145 ") -> "2023 0145"; a number from a spreadsheet becomes text; none is "".
// idNumberKey(" wcc 01 ")         -> "wcc01", to compare two of them ("" for none).
// checkIdNumber("a@b")            -> a message saying what is wrong, or null when it is fine (or blank).
// ---------------------------------------------------------------------
// fullName({ firstName, middleName, lastName }) -> "Juan Santos Dela Cruz": a teacher's name from its parts (panel
// revision, 2026-12-12), First Middle Last, each part trimmed, an empty middle name left out. It is the teacher's name
// everywhere (accounts are linked by it); the Faculty list shows Last, First Middle.
function fullName(p) {
  return [p.firstName, p.middleName, p.lastName].map(cleanIdNumber).filter(Boolean).join(" ");
}
const ID_NUMBER_MAX = 30;
function cleanIdNumber(text) { return String(text == null ? "" : text).trim().replace(/\s+/g, " "); }
function idNumberKey(text) { return cleanIdNumber(text).replace(/ /g, "").toLowerCase(); }
function checkIdNumber(text) {
  const id = cleanIdNumber(text);
  if (!id) return null;
  if (id.length > ID_NUMBER_MAX) return "An ID number can have at most " + ID_NUMBER_MAX + " characters.";
  if (!/^[\p{L}\p{N} ._\/-]+$/u.test(id)) return "An ID number can use only letters, numbers, spaces, dashes (-), dots (.), slashes (/) and underscores (_).";
  if (!/[\p{L}\p{N}]/u.test(id)) return "An ID number needs at least one letter or number.";
  return null;
}
// ---------------------------------------------------------------------
// Platform codes: what lets people into a class on the school's online platforms. One code per platform and
// class (a subject for one section), both optional, kept with the class and never with the timetable, so
// nothing the scheduler does touches them. This list names the platforms for every screen, file and test.
// cleanCode("  0012   345 ") -> "0012 345": text, so leading zeros stay; none is "".
// checkCode(text)            -> a message saying what is wrong, or null when it is fine (or blank).
// codesOf(section)           -> [{ key, label, code }], only those it has, in the platforms' order.
// withCodes(section, { classInCode: "2" }) -> a copy with those codes; an empty one is left out.
// sameButCodes(a, b)         -> whether nothing but their codes differs (an empty field and none are the same).
// ---------------------------------------------------------------------
const PLATFORMS = [
  { key: "orangeAppsCode", label: "OrangeApps", header: "OrangeApps code" },      // the school's LMS
  { key: "classInCode", label: "ClassIn", header: "ClassIn code" },
];
const CODE_MAX = 40;
function cleanCode(text) { return cleanIdNumber(text); }
function checkCode(text) {
  const code = cleanCode(text);
  if (code.length > CODE_MAX) return "A code can have at most " + CODE_MAX + " characters.";
  if (/[\p{Cc}\p{Cf}]/u.test(code)) return "A code cannot have invisible characters.";
  return null;
}
function codesOf(section) {
  return PLATFORMS.filter(p => section && section[p.key]).map(p => ({ key: p.key, label: p.label, code: section[p.key] }));
}
function withCodes(section, codes) {
  const out = Object.assign({}, section);
  PLATFORMS.forEach(p => {
    if (!(p.key in codes)) return;
    const code = cleanCode(codes[p.key]);
    if (code) out[p.key] = code; else delete out[p.key];
  });
  return out;
}
function sameButCodes(a, b) {
  const rest = s => JSON.stringify(Object.keys(s).filter(k => s[k] != null && s[k] !== "" && !PLATFORMS.some(p => p.key === k)).sort().map(k => [k, s[k]]));
  return rest(a) === rest(b);
}
// ---------------------------------------------------------------------
// Teaching time: the part of the day a teacher teaches in (the Faculty sheet's
// "Teaching time" column, or the Faculty form). It is a hard rule: a class is
// never placed outside its teacher's teaching time, just as if those periods
// were marked unavailable. A teacher with none listed teaches at any time.
//   Morning   P1-P3   7:00 - 11:30 AM
//   Afternoon P4-P6   11:30 AM - 4:00 PM
//   Evening   P7-P9   4:00 - 8:30 PM
// canTeachAt({ teachingTimes: ["Evening"] }, Mon 4:00-5:30 PM slot) -> true
// availableAt(fac, slot): not marked unavailable then, and inside their teaching time.
// ---------------------------------------------------------------------
const TEACHING_TIMES = [
  { name: "Morning", periods: [1, 2, 3] },
  { name: "Afternoon", periods: [4, 5, 6] },
  { name: "Evening", periods: [7, 8, 9] },
];
function teachingTimeOf(period) {
  const t = TEACHING_TIMES.find(x => x.periods.includes(period));
  return t ? t.name : null;
}
function canTeachAt(fac, slot) {
  const times = fac && fac.teachingTimes;
  if (!times || !times.length || !slot) return true;
  return times.includes(teachingTimeOf(slot.period));
}
function availableAt(fac, slot) {
  return !!fac && !!slot && !(fac.unavailableSlotIds || []).includes(slot.id) && canTeachAt(fac, slot);
}
// ---------------------------------------------------------------------
// upgradeSlotId(id, oldPeriods) and upgradeSlotList(ids, oldPeriods)
// Saved schedules, requests and teachers' times store slot ids. Data saved when
// days had `oldPeriods` periods (6 before the evening was added) is converted
// so every time keeps its day and period:
//   upgradeSlotId(6, 6)  -> 9     (Tue P1 was 6, is now 9)      upgradeSlotId(-1, 6) -> -1
//   upgradeSlotList([18,19,20,21,22,23], 6) -> all nine Thursday periods
// A list that held a whole old day gets the whole new day, so "can't teach on
// Thursday" still means all of Thursday, evening included.
// ---------------------------------------------------------------------
function upgradeSlotId(id, oldPeriods) {
  if (typeof id !== "number" || id < 0 || oldPeriods === PERIODS) return id;
  return Math.floor(id / oldPeriods) * PERIODS + (id % oldPeriods);
}
function upgradeSlotList(ids, oldPeriods) {
  if (!Array.isArray(ids) || oldPeriods === PERIODS) return ids;
  const out = new Set(ids.map(id => upgradeSlotId(id, oldPeriods)));
  DAYS.forEach((day, d) => {
    const whole = Array.from({ length: oldPeriods }, (_, p) => d * oldPeriods + p).every(old => ids.includes(old));
    if (whole) for (let p = 0; p < PERIODS; p++) out.add(d * PERIODS + p);
  });
  return Array.from(out).sort((a, b) => a - b);
}
// ---------------------------------------------------------------------
// qualifiedFaculty(faculty, section)
// Returns the ids of faculty members whose specializations include the
// specialization this section requires. Only these people may teach it.
// ---------------------------------------------------------------------
function qualifiedFaculty(faculty, section) {
  return faculty.filter(f => f.specializations.includes(section.requiredSpecialization)).map(f => f.id);
}
// ---------------------------------------------------------------------
// isOnline(section)
// Classes are either "online" (held virtually) or "laboratory" (on campus).
// ---------------------------------------------------------------------
function isOnline(section) {
  return section.roomTypeRequired === "online";
}
// ---------------------------------------------------------------------
// hoursOf(section): the hours a week a class counts in its teacher's load. A lab unit is 3 hours
// and a lecture unit 1 (the panel's rule, 2026-12-12); labUnits of a class's units are lab units
// (2026-12-13), and a class with lab units needs a laboratory:
//   hoursOf({ units: 3, labUnits: 1, roomTypeRequired: "laboratory" }) -> 5 (2 lecture + 1 lab)
//   hoursOf({ units: 3, labUnits: 0, roomTypeRequired: "online" }) -> 3
// A class saved before 2026-12-13 has no labUnits: a laboratory class's units were all lab units
// (labUnitsOf), so it counts as it did: hoursOf({ units: 3, roomTypeRequired: "laboratory" }) -> 9.
// A teacher's maximum is in hours too: it is still called maxUnits, so saved data needs no change.
// ---------------------------------------------------------------------
const LAB_HOURS_PER_UNIT = 3;
function labUnitsOf(section) {
  return section.labUnits != null ? section.labUnits : (section.roomTypeRequired === "laboratory" ? section.units : 0);
}
function hoursOf(section) {
  return section.units + (LAB_HOURS_PER_UNIT - 1) * labUnitsOf(section);
}

// ---------------------------------------------------------------------
// validRooms(rooms, section)
// For an ONLINE class there is no physical room, so the only valid
// "room" is ONLINE_ROOM_ID (-2).
// For a LABORATORY class, returns the ids of laboratory rooms with
// enough seats for the enrolled students.
// ---------------------------------------------------------------------
function validRooms(rooms, section) {
  if (isOnline(section)) return [ONLINE_ROOM_ID];
  return rooms.filter(r => r.type === section.roomTypeRequired && r.capacity >= section.enrolledStudents).map(r => r.id);
}
// byRoomForUnits(load, facultyById, units): a sort order for teacher ids. Teachers who can
// take `units` more hours (hoursOf) without going over their maximum come first, least loaded (as a share
// of their maximum) first; teachers who would go over come last, in the same order.
// `load` maps a teacher id to the hours they already have.
function byRoomForUnits(load, facultyById, units) {
  const share = id => (load[id] || 0) / Math.max(1, facultyById[id].maxUnits);
  const over = id => (load[id] || 0) + units > facultyById[id].maxUnits;
  return (a, b) => (over(a) - over(b)) || (share(a) - share(b));
}
// sectionKey(section): the group of students a class is for. Two classes with the same key
// cannot be at the same time, because the same students would have to attend both. It is
// the program, section name, semester and school year, ignoring capitals and extra spaces
// ("bsit|bsit-1a|1st semester|2026–2027"). A class with no section name has no key (null).
function sectionKey(section) {
  const name = String(section.sectionName == null ? "" : section.sectionName).trim();
  if (!name) return null;
  return [section.program, name, section.semester, section.schoolYear]
    .map(x => String(x == null ? "" : x).trim().replace(/\s+/g, " ").toLowerCase()).join("|");
}
// The rule checker runs thousands of times while the GA works, so each subject's key is
// worked out once and remembered (the app always replaces a changed subject with a new object).
const sectionKeyCache = new WeakMap();
function keyOf(section) {
  if (!section || typeof section !== "object") return null;
  let k = sectionKeyCache.get(section);
  if (k === undefined) { k = sectionKey(section); sectionKeyCache.set(section, k); }
  return k;
}
// placementRank(fac, slot, oldSlotId, timeSlots): how well a time suits a class that an
// update has to re-place, taught by `fac` (higher is better):
//   4 = the class's own old time, so a class that only needs a new room keeps its time
//   3 = a time the teacher asked for in an approved "Prefer instead" request
//   2 = another time on a day the teacher asked for ("move me to Wednesday": any Wednesday)
//   1 = one of the teacher's preferred days
//   0 = any other time
// Every period of the day, 7:00 AM to 8:30 PM, counts the same.
// The update's own search (repairSchedule) and its Genetic Algorithm polish (fitness) both
// use it, so the polish cannot undo the order.
function placementRank(fac, slot, oldSlotId, timeSlots) {
  if (!fac || !slot) return 0;
  if (slot.id === oldSlotId) return 4;
  const asked = fac.preferredSlotIds || [];
  if (asked.includes(slot.id)) return 3;
  if (asked.some(sid => timeSlots[sid] && timeSlots[sid].day === slot.day)) return 2;
  return (fac.preferredDays || []).includes(slot.day) ? 1 : 0;
}
// lexLess([0, 2, 1], [0, 3, 0]) -> true: compares two lists of numbers, first number first.
function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}
// Small random helpers: randInt(5) -> 0..4, choice([a,b,c]) -> one of them at random.
function randInt(n) { return Math.floor(Math.random() * n); }
function choice(arr) { return arr[randInt(arr.length)]; }
// ---------------------------------------------------------------------
// randomGene(faculty, rooms, timeSlots, section)
// Makes one random assignment for a section. It only picks from
// QUALIFIED faculty and VALID rooms, so randomness never breaks those two
// rules; the time slot is fully random, which is where double-bookings
// can appear (the GA then works to remove them).
// If nobody/nowhere qualifies, it returns -1 placeholders.
// ---------------------------------------------------------------------
// A section with a FIXED day/period (section.fixedSlotId) always gets that slot;
// only its teacher and room are chosen.
function randomGene(faculty, rooms, timeSlots, section) {
  const qf = qualifiedFaculty(faculty, section);
  const qr = validRooms(rooms, section);
  const slotId = section.fixedSlotId != null ? section.fixedSlotId : randInt(timeSlots.length);
  if (qf.length === 0 || qr.length === 0) return { facultyId: -1, roomId: -1, slotId };
  return { facultyId: choice(qf), roomId: choice(qr), slotId };
}
// ---------------------------------------------------------------------
// greedySeed(faculty, rooms, timeSlots, sections)   — the CSP seed step
// Builds ONE schedule by walking through the sections in order. Each section
// goes to the qualified teacher with the most room left (byRoomForUnits:
// teachers who can take it without going over their maximum hours first,
// least loaded first). Of the times when that teacher is free and available,
// the section (its students) has no other class and a suitable room is free,
// it takes the one that spreads the week best: a day the teacher prefers,
// then the day this section has the fewest classes on, then the day this
// teacher has the fewest classes on, then the period of the day (P1 7:00 AM
// to P9 7:00 PM) with the fewest classes so far across the week, then the time
// with the fewest classes school-wide, then the earliest. This respects the
// hard constraints wherever possible and spreads the teaching load and the
// classes over the whole week and the whole day, giving the GA a strong
// starting individual. (Taking the first free time instead put most classes on
// Monday mornings, often a teacher's six in a row.)
// Online classes never compete for rooms, so only the teacher is checked.
// If a section cannot be placed without a clash, it falls back to a
// random gene and lets the GA repair it later.
// ---------------------------------------------------------------------
function greedySeed(faculty, rooms, timeSlots, sections) {
  // "facultyId-slotId", "roomId-slotId" and "sectionKey@slotId" strings already taken, used to avoid double-booking.
  const facultySlotUsed = new Set();
  const roomSlotUsed = new Set();
  const sectionSlotUsed = new Set();
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const load = {};                                   // hours given to each teacher so far
  const placedCount = {};                            // classes so far per section-day ("s…"), teacher-day ("f…"),
                                                     // period of the day across the week ("p…") and time slot ("t…")
  const count = k => placedCount[k] || 0;
  const genes = [];
  // The classes fewest teachers can take (qualified, with a maximum that holds the class) go first, the bigger first: a
  // 15-hour laboratory only a few full-timers can teach is not left until every one of them is full (2026-12-12).
  const can = sec => qualifiedFaculty(faculty, sec).filter(id => facultyById[id].maxUnits >= hoursOf(sec)).length;
  const order = sections.map((sec, i) => ({ i, can: can(sec), hours: hoursOf(sec) })).sort((a, b) => a.can - b.can || b.hours - a.hours || a.i - b.i);
  for (const { i } of order) {
    const sec = sections[i];
    const teachers = qualifiedFaculty(faculty, sec).sort(byRoomForUnits(load, facultyById, hoursOf(sec)));
    const qr = validRooms(rooms, sec);
    const skey = keyOf(sec);
    // A section with a fixed day/period only tries its fixed slot.
    const candidateSlots = sec.fixedSlotId != null ? timeSlots.filter(t => t.id === sec.fixedSlotId) : timeSlots;
    let placed = null;
    for (const fid of teachers) {
      const fac = facultyById[fid], preferred = fac.preferredDays || [];
      let bestRank = null;
      for (const slot of candidateSlots) {
        // Skip times the teacher already teaches, has marked unavailable (approved changes / leave)
        // or that are outside their teaching time, and times when this section already has a class.
        if (facultySlotUsed.has(fid + "-" + slot.id) || !availableAt(fac, slot)) continue;
        if (skey !== null && sectionSlotUsed.has(skey + "@" + slot.id)) continue;
        const rid = qr.find(r => r === ONLINE_ROOM_ID || !roomSlotUsed.has(r + "-" + slot.id));
        if (rid === undefined) continue;             // every suitable room is taken at this time
        const rank = [preferred.includes(slot.day) ? 0 : 1, skey !== null ? count("s" + skey + "|" + slot.day) : 0,
          count("f" + fid + "|" + slot.day), count("p" + slot.period), count("t" + slot.id)];
        if (!bestRank || lexLess(rank, bestRank)) { bestRank = rank; placed = { facultyId: fid, roomId: rid, slotId: slot.id }; }
      }
      if (placed) break;
    }
    if (placed) {
      const { day, period } = timeSlots.find(t => t.id === placed.slotId);
      genes[i] = placed;
      placedCount["p" + period] = count("p" + period) + 1;
      facultySlotUsed.add(placed.facultyId + "-" + placed.slotId);
      roomSlotUsed.add(placed.roomId + "-" + placed.slotId);
      if (skey !== null) { sectionSlotUsed.add(skey + "@" + placed.slotId); placedCount["s" + skey + "|" + day] = count("s" + skey + "|" + day) + 1; }
      placedCount["f" + placed.facultyId + "|" + day] = count("f" + placed.facultyId + "|" + day) + 1;
      placedCount["t" + placed.slotId] = count("t" + placed.slotId) + 1;
      load[placed.facultyId] = (load[placed.facultyId] || 0) + hoursOf(sec);
    } else genes[i] = randomGene(faculty, rooms, timeSlots, sec);
  }
  return genes;
}
// ---------------------------------------------------------------------
// countViolations(faculty, rooms, sections, timeSlots, genes)   — the rule checker
// Checks a whole schedule against the HARD constraints and returns a count
// for each kind of problem:
//   facultyConflicts  — one teacher booked in two places at the same time
//   roomConflicts     — one room booked for two classes at the same time
//   sectionConflicts  — one section (the same students, see sectionKey) with two classes at the same time
//   unqualified       — teacher lacks the required specialization
//   unavailable       — teacher scheduled during a time they marked unavailable,
//                       or outside their teaching time (Morning / Afternoon / Evening)
//   roomTypeMismatch  — lab class without a lab room, or online class given a room
//   capacityViol      — more students than the room can seat
//   fixedSlot         — a class with a fixed day/period placed at a different time
//   unplaceable       — sections that CANNOT be scheduled at all: no qualified teacher,
//                       or (for a laboratory class) no lab big enough. Counted in `total`,
//                       so such a schedule is never called conflict-free.
//   overload          — total hours ABOVE each teacher's maximum (reported, not in `total`;
//                       fitness() penalises it, so the GA avoids it whenever another teacher has room)
//   unscheduled       — sections manually removed by an admin (reported, not in `total`)
//   waiting           — subjects added after the schedule was made that no update has placed yet
//                       (reported, not in `total`)
// `total` is the number used to decide if a schedule is "conflict-free".
// ---------------------------------------------------------------------
// canBePlaced(faculty, rooms, section): is there at least one qualified teacher AND one
// suitable room (or online) for this section? If not, no schedule can ever place it.
function canBePlaced(faculty, rooms, section) {
  return qualifiedFaculty(faculty, section).length > 0 && validRooms(rooms, section).length > 0;
}
function countViolations(faculty, rooms, sections, timeSlots, genes) {
  // Lookup tables so we can find a faculty member / room by id quickly.
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  let facultyConflicts = 0, roomConflicts = 0, sectionConflicts = 0, unqualified = 0, unavailable = 0, roomTypeMismatch = 0, capacityViol = 0, unscheduled = 0, waiting = 0, fixedSlot = 0, unplaceable = 0;
  // facSlot["3-12"] = how many classes faculty 3 has in slot 12 (same idea for rooms and sections).
  const facSlot = {}, roomSlot = {}, secSlot = {};
  const unitsPerFaculty = {};
  faculty.forEach(f => unitsPerFaculty[f.id] = 0);
  genes.forEach((g, i) => {
    const sec = sections[i];
    // A gene with -1 is a class with no place. If the section COULD be placed, it is new and
    // still waiting (isNew), or an admin removed it on purpose (both tracked separately, not a
    // conflict). If it cannot be placed at all (no qualified teacher / no big-enough lab), that
    // IS a problem to report.
    if (g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) {
      if (sec && !canBePlaced(faculty, rooms, sec)) unplaceable++; else if (g.isNew) waiting++; else unscheduled++;
      return;
    }
    const fkey = g.facultyId + "-" + g.slotId, rkey = g.roomId + "-" + g.slotId;
    facSlot[fkey] = (facSlot[fkey] || 0) + 1;
    // Online classes don't occupy a room, so many can run in the same slot.
    if (g.roomId !== ONLINE_ROOM_ID) roomSlot[rkey] = (roomSlot[rkey] || 0) + 1;
    // ...but a section's students can only be in one class at a time, online or not.
    const skey = keyOf(sec);
    if (skey !== null) { const k = skey + "@" + g.slotId; secSlot[k] = (secSlot[k] || 0) + 1; }
    const fac = facultyById[g.facultyId], room = roomById[g.roomId];
    if (!fac || !fac.specializations.includes(sec.requiredSpecialization)) unqualified++;
    else unitsPerFaculty[fac.id] += hoursOf(sec);
    // Marked unavailable then, or outside their teaching time.
    if (fac && ((fac.unavailableSlotIds || []).includes(g.slotId) || !canTeachAt(fac, timeSlots[g.slotId]))) unavailable++;
    if (sec.fixedSlotId != null && g.slotId !== sec.fixedSlotId) fixedSlot++;
    if (isOnline(sec)) {
      if (g.roomId !== ONLINE_ROOM_ID) roomTypeMismatch++;          // online class wrongly given a room
    } else {
      if (!room || room.type !== sec.roomTypeRequired) roomTypeMismatch++;
      if (room && room.capacity < sec.enrolledStudents) capacityViol++;
    }
  });
  // Any count above 1 is a double-booking. 3 classes in one slot = 2 conflicts.
  Object.values(facSlot).forEach(c => { if (c > 1) facultyConflicts += c - 1; });
  Object.values(roomSlot).forEach(c => { if (c > 1) roomConflicts += c - 1; });
  Object.values(secSlot).forEach(c => { if (c > 1) sectionConflicts += c - 1; });
  // overload: the hours over the teachers' maximums; overloaded: how many teachers are over (one conflict each).
  const overload = faculty.reduce((s, f) => s + Math.max(0, unitsPerFaculty[f.id] - f.maxUnits), 0);
  const overloaded = faculty.filter(f => unitsPerFaculty[f.id] > f.maxUnits).length;
  const total = facultyConflicts + roomConflicts + sectionConflicts + unqualified + unavailable + roomTypeMismatch + capacityViol + fixedSlot + unplaceable + overloaded;
  return { facultyConflicts, roomConflicts, sectionConflicts, unqualified, unavailable, roomTypeMismatch, capacityViol, fixedSlot, unplaceable, overloaded, overload, unscheduled, waiting, total };
}
// hoursByTeacher(faculty, sections, genes): each teacher's hours, as countViolations counts them: classes with a place and
// a teacher who is in the list and qualified for them. Classes with no place, a removed teacher's and unqualified ones
// count in nobody's hours.
function hoursByTeacher(faculty, sections, genes) {
  const byId = Object.fromEntries(faculty.map(f => [f.id, f])), hours = {};
  faculty.forEach(f => { hours[f.id] = 0; });
  genes.forEach((g, i) => {
    const f = byId[g.facultyId];
    if (f && g.roomId !== -1 && g.slotId !== -1 && sections[i] && f.specializations.includes(sections[i].requiredSpecialization)) hours[f.id] += hoursOf(sections[i]);
  });
  return hours;
}
// overMaximum(faculty, sections, genes, mayGo): the teachers over their maximum hours, in the list's order, each with the
// classes that bring them back within it: [{ facultyId, over (hours), indices }]. As few hours as possible: the smallest
// class that is enough on its own, otherwise the biggest, and again until it is enough; of equal ones the later class.
// mayGo(i) (optional): only those classes may be taken; when they are not enough, all of them are.
function overMaximum(faculty, sections, genes, mayGo) {
  const hours = hoursByTeacher(faculty, sections, genes), out = [];
  faculty.forEach(f => {
    const over = hours[f.id] - f.maxUnits, h = i => hoursOf(sections[i]);
    if (over <= 0) return;
    let left = genes.map((g, i) => i).filter(i => genes[i].facultyId === f.id && genes[i].roomId !== -1 && genes[i].slotId !== -1
      && f.specializations.includes(sections[i].requiredSpecialization) && (!mayGo || mayGo(i)));
    const indices = [];
    for (let still = over; still > 0 && left.length;) {
      const enough = left.filter(i => h(i) >= still);
      const pick = enough.length ? enough.reduce((a, b) => (h(b) <= h(a) ? b : a)) : left.reduce((a, b) => (h(b) >= h(a) ? b : a));
      indices.push(pick); still -= h(pick); left = left.filter(i => i !== pick);
    }
    out.push({ facultyId: f.id, over, indices });
  });
  return out;
}
// withinMaximums(faculty, sections, genes, mayGo): genes with the classes overMaximum names waiting for a teacher, as a new
// subject does ({ facultyId: -1, roomId: -1, slotId: -1, isNew: true }); every other gene is the same object. Nobody over:
// the same list.
function withinMaximums(faculty, sections, genes, mayGo) {
  const go = new Set([].concat(...overMaximum(faculty, sections, genes, mayGo).map(o => o.indices)));
  return go.size ? genes.map((g, i) => (go.has(i) ? { facultyId: -1, roomId: -1, slotId: -1, isNew: true } : g)) : genes;
}
// noRoomFor(faculty, sections, genes): the classes waiting for a teacher (isNew) that a qualified teacher exists for, but
// none of them has the hours left: an update cannot place them until a teacher is added or someone's classes change.
function noRoomFor(faculty, sections, genes) {
  const hours = hoursByTeacher(faculty, sections, genes);
  return genes.map((g, i) => i).filter(i => {
    const g = genes[i], sec = sections[i];
    if (!g.isNew || !sec) return false;
    const can = faculty.filter(f => f.specializations.includes(sec.requiredSpecialization));
    return can.length > 0 && can.every(f => hours[f.id] + hoursOf(sec) > f.maxUnits);
  });
}
// listConflicts(faculty, rooms, sections, timeSlots, genes): the conflicts countViolations counts, one entry each, so
// Conflict Detection can name them: { rule, indices, count, facultyId, roomId, slotId, outside }. rule is the name of the
// count in countViolations, and a rule's counts add up to it (three classes of one teacher at one time: one entry, count 2).
// unavailable: outside is true for a time outside the teacher's teaching time, false for one they marked unavailable.
function listConflicts(faculty, rooms, sections, timeSlots, genes) {
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const out = [], groups = new Map();         // double-bookings: rule and key -> the classes at that time
  const one = (rule, i, more) => out.push(Object.assign({ rule, indices: [i], count: 1 }, more));
  const group = (rule, key, i, more) => {
    if (!groups.has(rule + "|" + key)) groups.set(rule + "|" + key, Object.assign({ rule, indices: [] }, more));
    groups.get(rule + "|" + key).indices.push(i);
  };
  genes.forEach((g, i) => {
    const sec = sections[i];
    if (g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) {
      if (sec && !canBePlaced(faculty, rooms, sec)) one("unplaceable", i);
      return;
    }
    const fac = facultyById[g.facultyId], room = roomById[g.roomId], skey = keyOf(sec), marked = !!fac && (fac.unavailableSlotIds || []).includes(g.slotId);
    group("facultyConflicts", g.facultyId + "-" + g.slotId, i, { facultyId: g.facultyId, slotId: g.slotId });
    if (g.roomId !== ONLINE_ROOM_ID) group("roomConflicts", g.roomId + "-" + g.slotId, i, { roomId: g.roomId, slotId: g.slotId });
    if (skey !== null) group("sectionConflicts", skey + "@" + g.slotId, i, { slotId: g.slotId });
    if (!fac || !fac.specializations.includes(sec.requiredSpecialization)) one("unqualified", i, { facultyId: g.facultyId });
    if (fac && (marked || !canTeachAt(fac, timeSlots[g.slotId]))) one("unavailable", i, { facultyId: g.facultyId, slotId: g.slotId, outside: !marked });
    if (sec.fixedSlotId != null && g.slotId !== sec.fixedSlotId) one("fixedSlot", i, { slotId: g.slotId });
    if (isOnline(sec) ? g.roomId !== ONLINE_ROOM_ID : !room || room.type !== sec.roomTypeRequired) one("roomTypeMismatch", i, { roomId: g.roomId });
    if (!isOnline(sec) && room && room.capacity < sec.enrolledStudents) one("capacityViol", i, { roomId: g.roomId });
  });
  groups.forEach(e => { if (e.indices.length > 1) out.push(Object.assign(e, { count: e.indices.length - 1 })); });
  // A teacher over their maximum: one entry, with the classes an update would give to others (hours: how many over).
  overMaximum(faculty, sections, genes).forEach(o => out.push({ rule: "overloaded", indices: o.indices, count: 1, facultyId: o.facultyId, hours: o.over }));
  return out;
}
// averageUnits(faculty, sections, genes): all assigned hours ÷ number of teachers. Classes with no
// teacher, or with a teacher no longer in the list, are not counted. The app calls a teacher's load
// light below half of it; the server works it out for a Faculty Member, who does not receive the
// other teachers' records.
function averageUnits(faculty, sections, genes) {
  if (!faculty || faculty.length === 0 || !genes) return 0;
  const ids = new Set(faculty.map(f => f.id));
  const total = genes.reduce((sum, g, i) => (ids.has(g.facultyId) && sections[i] ? sum + hoursOf(sections[i]) : sum), 0);
  return total / faculty.length;
}
// preferredDayCounts(genes, facultyById, timeSlots): of the placed classes (a teacher and a time), how many are on a
// day their teacher prefers, and how many on another day. The fitness scores the first; Class Schedules shows both.
// Removed classes, unplaced ones and a deleted teacher's are in neither.
function preferredDayCounts(genes, facultyById, timeSlots) {
  let preferred = 0, other = 0;
  genes.forEach(g => {
    const fac = facultyById[g.facultyId], slot = timeSlots[g.slotId];
    if (!fac || !slot) return;
    if ((fac.preferredDays || []).includes(slot.day)) preferred++; else other++;
  });
  return { preferred, other };
}
// ---------------------------------------------------------------------
// fitness(faculty, rooms, sections, timeSlots, genes, opts)   — the scoring function
// Gives a schedule a single number: HIGHER IS BETTER. The GA keeps and
// breeds high-scoring schedules and discards low-scoring ones.
//
//   score = - (hard violations × 1000)      must-follow rules
//           - (hours over maximums × 300)    keep every teacher within their maximum hours
//           - (workload variance × 2)        spread teaching hours evenly
//           + (preferred-day share × 50)     honour faculty day preferences
//           + (requested-time share × 60)    honour approved "Prefer instead" times
//                                            (0 when no teacher has requested times)
//           - (average empty seats × 0.5)    don't waste big rooms on small classes
//   UPDATE mode only (repairSchedule), for each re-placed class:
//           - stability: teacher changed 20, room changed 3, time changed 1
//           + placementRank × 120 when it keeps its teacher (its old time, then the
//             times the teacher asked for, then those days, then preferred days)
//
// Because 1000 is so much bigger than the other terms, any schedule with
// even one hard violation scores worse than every conflict-free schedule.
// An hour over a teacher's maximum (300) costs more than all the soft goals
// together, so a teacher only goes over when there is no other way.
// ---------------------------------------------------------------------
function fitness(faculty, rooms, sections, timeSlots, genes, opts) {
  opts = opts || {};

  // 1) Hard constraints. A teacher over their maximum is scored by the hour (OVERLOAD_PENALTY, below), so the GA can
  //    bring the hours down step by step; whatever is still over at the end waits for a teacher (runGA).
  const v = countViolations(faculty, rooms, sections, timeSlots, genes);
  const hardPenalty = (v.total - v.overloaded) * HARD_PENALTY;

  // 2) Workload balance: variance of total hours per teacher (0 = perfectly even).
  const unitsPerFaculty = {};
  faculty.forEach(f => unitsPerFaculty[f.id] = 0);
  // Only classes that HAVE a teacher count (a removed class, teacher -1, is nobody's load).
  genes.forEach((g, i) => { if (g.facultyId !== -1) unitsPerFaculty[g.facultyId] = (unitsPerFaculty[g.facultyId] || 0) + hoursOf(sections[i]); });
  const loads = Object.values(unitsPerFaculty);
  const mean = loads.reduce((a,b)=>a+b,0) / (loads.length || 1);
  const variance = loads.reduce((a,b)=>a+(b-mean)*(b-mean),0) / (loads.length || 1);
  // 3) Preferences: fraction of classes placed on the teacher's preferred days (0..1).
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const prefScore = preferredDayCounts(genes, facultyById, timeSlots).preferred / (genes.length || 1);
  // 3b) Requested times: share of classes placed in the exact times a teacher
  //     asked for in an approved "Prefer instead" request (preferredSlotIds).
  //     Only teachers WITH such times are counted, so when nobody has made a
  //     request this term is 0 and every score is exactly as before.
  let reqTotal = 0, reqHits = 0;
  genes.forEach(g => {
    const fac = facultyById[g.facultyId];
    if (!fac || !fac.preferredSlotIds || fac.preferredSlotIds.length === 0 || g.slotId < 0) return;
    reqTotal++;
    if (fac.preferredSlotIds.includes(g.slotId)) reqHits++;
  });
  const requestScore = reqTotal ? reqHits / reqTotal : 0;
  // 4) Room efficiency: average number of empty seats per class.
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  let waste = 0;
  genes.forEach((g, i) => {
    const room = roomById[g.roomId];
    if (room) waste += Math.max(0, room.capacity - sections[i].enrolledStudents);
  });
  const avgWaste = waste / (genes.length || 1);

  // 5) Stability (UPDATE mode only): for each class being re-placed, prefer
  //    keeping the same teacher (−20 if changed) and room (−3), and move it as
  //    little as possible (−1). Much smaller than a hard violation, so rules
  //    still come first — this only breaks ties toward "least disruption".
  //    A re-placed class that keeps its teacher also scores by placementRank, the same
  //    order the update's own search uses, so the polish never trades a requested day for
  //    a preferred one (it once moved a class asked onto Wednesday back onto Monday).
  let changePenalty = 0, placementScore = 0;
  if (opts.anchorGenes && opts.mutableIndices) {
    opts.mutableIndices.forEach(i => {
      const a = opts.anchorGenes[i], g = genes[i];
      if (g.facultyId !== a.facultyId) changePenalty += 20;
      if (g.roomId !== a.roomId) changePenalty += 3;
      if (g.slotId !== a.slotId) changePenalty += 1;
      if (a.facultyId !== -1 && g.facultyId === a.facultyId)
        placementScore += PLACEMENT_STEP * placementRank(facultyById[g.facultyId], timeSlots[g.slotId], a.slotId, timeSlots);
    });
  }
  return -hardPenalty - v.overload * OVERLOAD_PENALTY - variance * 2.0 + prefScore * 50.0 + requestScore * 60.0 - avgWaste * 0.5
    - changePenalty + placementScore;
}
// ---------------------------------------------------------------------
// runGA(faculty, rooms, sections, timeSlots, opts)   — THE GENETIC ALGORITHM
//
// Settings (opts):
//   generations    how many improvement rounds to run at most   (default 120)
//   popSize        how many candidate schedules exist at once   (default 40)
//   baseMutation   starting chance each gene is randomly changed (default 0.08 = 8%)
//   seedGenes / mutableIndices / anchorGenes   (UPDATE mode, set by repairSchedule)
//                  start from seedGenes and only ever change the genes listed
//                  in mutableIndices; every other class stays exactly as it is.
//
// Steps:
//   1. INITIAL POPULATION: 1 greedy-seeded schedule + (popSize-1) random ones.
//   2. Repeat for each generation:
//        a. ELITISM   — copy the best ~10% unchanged into the next generation,
//                       so the best solution found is never lost.
//        b. SELECTION — "tournament": pick 4 random schedules, keep the best.
//                       Done twice to get two parents.
//        c. CROSSOVER — cut both parents at a random point and join the
//                       first part of parent 1 with the rest of parent 2.
//        d. MUTATION  — randomly re-roll some genes. The mutation rate
//                       shrinks over time (explore early, refine late).
//        e. Score the child with fitness() and add it to the next generation.
//   3. EARLY STOP: if the best score hasn't changed for 20 generations AND
//      the best schedule breaks no hard rule (other than classes that cannot be
//      placed at all, which no schedule can fix), stop — it has converged.
//
// Returns: the best schedule found, its score, a conflict report, and the
// per-generation `convergence` history that the UI charts.
// ---------------------------------------------------------------------
function runGA(faculty, rooms, sections, timeSlots, opts) {
  opts = opts || {};
  const generations = opts.generations || 120;
  const popSize = opts.popSize || 40;
  const baseMutation = opts.baseMutation || 0.08;
  // UPDATE mode: only these gene positions may change (null = all may change).
  const mutable = opts.mutableIndices || null;
  const mutableSet = mutable ? new Set(mutable) : null;
  const allIdx = sections.map((_, i) => i);
  const fitOpts = { anchorGenes: opts.anchorGenes, mutableIndices: mutable };
  const n = sections.length;
  if (n === 0) return { genes: [], fitness: 0, convergence: [], violations: countViolations(faculty,rooms,sections,timeSlots,[]), feasible: true };

  // --- Step 1: initial population ---
  // Each "individual" is { genes: [...], fit: score }.
  let population = [];
  const seedGenes = opts.seedGenes ? opts.seedGenes.slice() : greedySeed(faculty, rooms, timeSlots, sections);
  population.push({ genes: seedGenes, fit: fitness(faculty, rooms, sections, timeSlots, seedGenes, fitOpts) });
  while (population.length < popSize) {
    // Full mode: every gene random. Update mode: copy the seed, randomise only the mutable genes.
    const genes = mutable
      ? seedGenes.map((g, i) => mutableSet.has(i) ? randomGene(faculty, rooms, timeSlots, sections[i]) : g)
      : sections.map(sec => randomGene(faculty, rooms, timeSlots, sec));
    population.push({ genes, fit: fitness(faculty, rooms, sections, timeSlots, genes, fitOpts) });
  }
  const convergence = [];                                   // { generation, best, avg } per round
  const eliteCount = Math.max(2, Math.floor(popSize / 10)); // top ~10% survive unchanged

  // Tournament selection: sample k individuals at random, return the fittest.
  function tournament(pop, k) {
    k = k || 4;
    let best = null;
    for (let i = 0; i < k; i++) {
      const cand = pop[randInt(pop.length)];
      if (!best || cand.fit > best.fit) best = cand;
    }
    return best;
  }
  // Single-point crossover: child = parent1[0..point) + parent2[point..end).
  function crossover(p1, p2) {
    const point = n > 1 ? 1 + randInt(n - 1) : 0;
    return { genes: p1.genes.slice(0, point).concat(p2.genes.slice(point)) };
  }
  // Mutation: each gene has `rate` chance of being replaced by a fresh random gene.
  // In update mode only the mutable genes are ever re-rolled, so fixed classes never move.
  function mutate(ind, rate) {
    (mutable || allIdx).forEach(i => {
      if (Math.random() < rate) ind.genes[i] = randomGene(faculty, rooms, timeSlots, sections[i]);
    });
  }
  let bestOverall = population.reduce((a,b) => (b.fit > a.fit ? b : a));
  // --- Step 2: evolve ---
  for (let gen = 0; gen < generations; gen++) {
    // Annealed mutation: 100% of baseMutation at the start, 20% of it by the last generation.
    const progress = gen / Math.max(1, generations - 1);
    const mutRate = baseMutation * (1 - 0.8 * progress);

    // (a) Elitism: best individuals go straight into the next generation.
    population.sort((a,b) => b.fit - a.fit);
    let next = population.slice(0, eliteCount);

    // (b)-(e) Fill the rest of the next generation with children.
    while (next.length < popSize) {
      const p1 = tournament(population), p2 = tournament(population);
      const child = crossover(p1, p2);
      mutate(child, mutRate);
      child.fit = fitness(faculty, rooms, sections, timeSlots, child.genes, fitOpts);
      next.push(child);
    }
    population = next;

    // Record this generation's best and average score for the convergence chart.
    const genBest = population.reduce((a,b) => (b.fit > a.fit ? b : a));
    const genAvg = population.reduce((s,i) => s + i.fit, 0) / population.length;
    convergence.push({ generation: gen, best: genBest.fit, avg: genAvg });
    if (genBest.fit > bestOverall.fit) bestOverall = genBest;
    // --- Step 3: early stop once converged and conflict-free ---
    if (convergence.length > 20) {
      const recent = convergence.slice(-20).map(c => c.best);
      // Stop only when the best schedule breaks no rule that a better schedule could fix
      // (classes that cannot be placed at all, see countViolations, never get better).
      if (Math.max(...recent) - Math.min(...recent) < 1e-6) {
        const bv = countViolations(faculty, rooms, sections, timeSlots, bestOverall.genes);
        if (bv.total - bv.unplaceable - bv.overloaded === 0) break;
      }
    }
  }
  // Nobody ends over their maximum: the classes that are too many wait for a teacher (in update mode only ones that may change).
  const genes = withinMaximums(faculty, sections, bestOverall.genes, mutableSet ? i => mutableSet.has(i) : null);
  const fit = genes === bestOverall.genes ? bestOverall.fit : fitness(faculty, rooms, sections, timeSlots, genes, fitOpts);
  // Final report on the best schedule found.
  const violations = countViolations(faculty, rooms, sections, timeSlots, genes);
  return { genes, fitness: fit, convergence, violations, feasible: violations.total === 0 };
}

// ---------------------------------------------------------------------
// findConflictingIndices(faculty, rooms, sections, timeSlots, genes)
// Returns the positions of the classes that currently break a hard rule —
// these are the ONLY classes an update is allowed to move.
//   Pass 1: rules about a single class (teacher unqualified or unavailable,
//           wrong room/too small, fixed time not respected).
//   Pass 2: double-bookings (a teacher, a room or a section's students in two
//           classes at once). When two classes clash, the first one keeps its
//           place and only the later one is marked, so we move as few as possible.
//   Pass 3: a teacher over their maximum hours: the classes overMaximum names,
//           counting the hours left once the marked classes have moved.
// Manually removed classes (-1) are left alone, and so is a class waiting for a
// teacher when no qualified teacher has the hours left (noRoomFor).
// ---------------------------------------------------------------------
function findConflictingIndices(faculty, rooms, sections, timeSlots, genes) {
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const bad = new Set(), noRoom = new Set(noRoomFor(faculty, sections, genes));
  genes.forEach((g, i) => {
    if (g.isNew) { if (!noRoom.has(i)) bad.add(i); return; }     // subject added after generation, or too many for its teacher: to be placed
    if (g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) return;
    const sec = sections[i], fac = facultyById[g.facultyId], room = roomById[g.roomId];
    if (!fac || !fac.specializations.includes(sec.requiredSpecialization)) bad.add(i);
    if (fac && ((fac.unavailableSlotIds || []).includes(g.slotId) || !canTeachAt(fac, timeSlots[g.slotId]))) bad.add(i);
    if (sec.fixedSlotId != null && g.slotId !== sec.fixedSlotId) bad.add(i);
    if (isOnline(sec)) { if (g.roomId !== ONLINE_ROOM_ID) bad.add(i); }
    else if (!room || room.type !== sec.roomTypeRequired || room.capacity < sec.enrolledStudents) bad.add(i);
  });
  const facSeen = {}, roomSeen = {}, secSeen = {};
  genes.forEach((g, i) => {
    if (bad.has(i) || g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) return;
    const fk = g.facultyId + "-" + g.slotId, rk = g.roomId + "-" + g.slotId;
    const skey = keyOf(sections[i]), sk = skey !== null ? skey + "@" + g.slotId : null;
    const clash = facSeen[fk] || (g.roomId !== ONLINE_ROOM_ID && roomSeen[rk]) || (sk !== null && secSeen[sk]);
    if (clash) { bad.add(i); return; }
    facSeen[fk] = true;
    if (g.roomId !== ONLINE_ROOM_ID) roomSeen[rk] = true;
    if (sk !== null) secSeen[sk] = true;
  });
  const staying = genes.map((g, i) => (bad.has(i) ? { facultyId: -1, roomId: -1, slotId: -1 } : g));
  overMaximum(faculty, sections, staying).forEach(o => o.indices.forEach(i => bad.add(i)));
  return bad;
}

// ---------------------------------------------------------------------
// whyNotAt(faculty, rooms, sections, timeSlots, genes, i, facultyId, slotId)
// What stops class i, taught by `facultyId`, from being at `slotId`, given where
// every OTHER class is in `genes`? Returns a list, empty when nothing does:
//   { kind: "unavailable" }      the teacher marked that time unavailable
//   { kind: "teachingTime", times }  the time is outside the teacher's teaching time
//                                (times: the ones they teach in, e.g. ["Evening"])
//   { kind: "fixed" }            the subject has a fixed day/period, and this is not it
//   { kind: "teacher", index }   the teacher already teaches class `index` then
//   { kind: "section", index }   the class's section already has class `index` then
//   { kind: "room" }             a laboratory class, and every suitable lab is taken then
// The app uses it to explain why a moved class did not get a time its teacher asked for.
// ---------------------------------------------------------------------
function whyNotAt(faculty, rooms, sections, timeSlots, genes, i, facultyId, slotId) {
  const sec = sections[i], fac = faculty.find(f => f.id === facultyId), out = [];
  const others = [];                         // the other classes held at that time
  genes.forEach((g, k) => { if (k !== i && g.slotId === slotId && g.facultyId !== -1 && g.roomId !== -1) others.push(k); });
  if (fac && (fac.unavailableSlotIds || []).includes(slotId)) out.push({ kind: "unavailable" });
  if (fac && !canTeachAt(fac, timeSlots[slotId])) out.push({ kind: "teachingTime", times: fac.teachingTimes.slice() });
  if (sec && sec.fixedSlotId != null && sec.fixedSlotId !== slotId) out.push({ kind: "fixed" });
  const t = others.find(k => genes[k].facultyId === facultyId);
  if (t !== undefined) out.push({ kind: "teacher", index: t });
  const key = keyOf(sec);
  const s = key === null ? undefined : others.find(k => keyOf(sections[k]) === key);
  if (s !== undefined) out.push({ kind: "section", index: s });
  if (sec && !isOnline(sec) && !validRooms(rooms, sec).some(r => !others.some(k => genes[k].roomId === r))) out.push({ kind: "room" });
  return out;
}

// ---------------------------------------------------------------------
// suggestTeachers(faculty, sections, genes, index, slot, busy) -> [{ id, ok, problem, over, prefers, hours, max, reason }]
// The AI's suggestions in Edit Assignment (panel revision, 2026-12-12): the teachers qualified for class `index`, best
// first, by the GA's own rules for that class at `slot` (a time slot; null when none is chosen):
//   1. free then: no other class of theirs then, not busy for another department (busy: a Dean's or Program Chair's
//      list of other departments' classes), not marked unavailable, within their teaching time (`problem` says which);
//   2. within their maximum hours with this class (`over` when not);
//   3. a day or time they prefer (`prefers`);
//   4. the lighter load, as a share of their maximum. Ties keep the list's order.
// hours: what they teach now without class `index` (a shared teacher's hours elsewhere included). ok: free and not over.
// ---------------------------------------------------------------------
function suggestTeachers(faculty, sections, genes, index, slot, busy) {
  const sec = sections[index], add = hoursOf(sec), hours = {};
  faculty.forEach(f => { hours[f.id] = f.unitsElsewhere || 0; });
  genes.forEach((g, i) => { if (i !== index && g.facultyId in hours && sections[i]) hours[g.facultyId] += hoursOf(sections[i]); });
  const teachesThen = id => genes.some((g, i) => i !== index && g.facultyId === id && g.roomId !== -1 && g.slotId === slot.id);
  const share = s => s.hours / Math.max(1, s.max);
  return qualifiedFaculty(faculty, sec).map(id => {
    const f = faculty.find(x => x.id === id), max = f.maxUnits, h = hours[id], days = f.preferredDays || [];
    const problem = !slot ? null
      : teachesThen(id) ? "Teaches another class at this time"
      : (busy || []).some(b => b.facultyId === id && b.slotId === slot.id) ? "Teaches for another department at this time"
      : (f.unavailableSlotIds || []).includes(slot.id) ? "Can't teach at this time"
      : !canTeachAt(f, slot) ? "Teaches only in the " + f.teachingTimes.join(" and ")
      : null;
    const over = h + add > max;
    const prefers = !slot ? "" : (f.preferredSlotIds || []).includes(slot.id) ? "this time"
      : days.length < DAYS.length && days.includes(slot.day) ? DAY_NAMES[slot.day] : "";   // all days: no preference
    const reason = problem || [slot ? "Free at this time" : "", h + " of " + max + " hours", over ? "over the maximum with this class" : "",
      prefers ? "prefers " + prefers : ""].filter(Boolean).join(" · ");
    return { id, ok: !problem && !over, problem, over, prefers: !!prefers, hours: h, max, reason };
  }).sort((a, b) => !!a.problem - !!b.problem || a.over - b.over || b.prefers - a.prefers || share(a) - share(b));
}

// ---------------------------------------------------------------------
// repairSchedule(faculty, rooms, sections, timeSlots, currentGenes, opts)
// UPDATE mode — used after availability/leave approvals or fixed-time changes.
//   1. Find the classes that now break a rule (findConflictingIndices).
//      If none, the schedule is returned unchanged.
//   2. Everything else is FROZEN: its teacher/room/time is treated as taken.
//   3. Greedy repair: for each affected class, try the SAME teacher first (at
//      one of their free, available times, in placementRank order: its old time
//      if still allowed, the times they asked for, other times on those days,
//      their preferred days, then the rest), then other qualified teachers who
//      still have room under their maximum hours (least loaded first), never a
//      teacher it would take over their maximum; same room first if possible.
//      If no free option exists, "make room": shift the classes that block
//      the best option to free spots of their own (undone if that fails too).
//   4. Run the Genetic Algorithm on ONLY those affected classes (every other
//      gene is locked) to polish the result, with the stability penalty
//      favouring the smallest possible change and the same placementRank order.
//   5. Nobody ends over their maximum: of the classes this update may change,
//      those still too many for their teacher wait for one (withinMaximums).
// Returns the usual GA result plus `changes`: [{ index, from, to }] for every
// class that moved, so the UI can show exactly what changed.
//   opts.keepOthers (a locked schedule): no other class is ever moved to make room. An affected class
//   that then fits nowhere keeps its place exactly (the GA does not touch it either, so it cannot end
//   up on top of another class), unless that leaves its teacher over the maximum: then it waits for a
//   teacher. `unplaced` lists the affected classes that still have no good place.
// ---------------------------------------------------------------------
function repairSchedule(faculty, rooms, sections, timeSlots, genes, opts) {
  opts = opts || {};
  // Subjects added AFTER the schedule was generated have no gene yet. Give each
  // a placeholder marked isNew, so it is treated as "affected" and gets placed.
  genes = genes.concat(sections.slice(genes.length).map(() => ({ facultyId: -1, roomId: -1, slotId: -1, isNew: true })));
  const affected = Array.from(findConflictingIndices(faculty, rooms, sections, timeSlots, genes)).sort((a, b) => a - b);
  if (affected.length === 0) {
    const violations = countViolations(faculty, rooms, sections, timeSlots, genes);
    return { genes: genes.slice(), fitness: fitness(faculty, rooms, sections, timeSlots, genes),
      convergence: [], violations, feasible: violations.total === 0, changes: [], affectedCount: 0, shiftedToMakeRoom: 0, unplaced: [] };
  }
  const affectedSet = new Set(affected);
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const slotById = Object.fromEntries(timeSlots.map(t => [t.id, t]));

  // Step 2: occupancy maps — which class holds a teacher / room / section at a slot.
  // facOcc["3-12"] = index of the class teacher 3 teaches in slot 12;
  // secOcc["bsit|bsit-1a|…@12"] = index of the class that section has in slot 12.
  const cur = genes.slice();        // working copy of the schedule
  const facOcc = {}, roomOcc = {}, secOcc = {};
  const secAt = (k, slotId) => { const s = keyOf(sections[k]); return s !== null ? s + "@" + slotId : null; };
  const load = {};
  faculty.forEach(f => { load[f.id] = 0; });
  function occupy(k, g) {
    cur[k] = g;
    facOcc[g.facultyId + "-" + g.slotId] = k;
    if (g.roomId !== ONLINE_ROOM_ID) roomOcc[g.roomId + "-" + g.slotId] = k;
    const sk = secAt(k, g.slotId);
    if (sk !== null) secOcc[sk] = k;
    load[g.facultyId] = (load[g.facultyId] || 0) + hoursOf(sections[k]);
  }
  function vacate(k) {
    const g = cur[k];
    if (facOcc[g.facultyId + "-" + g.slotId] === k) delete facOcc[g.facultyId + "-" + g.slotId];
    if (roomOcc[g.roomId + "-" + g.slotId] === k) delete roomOcc[g.roomId + "-" + g.slotId];
    const sk = secAt(k, g.slotId);
    if (sk !== null && secOcc[sk] === k) delete secOcc[sk];
    load[g.facultyId] = (load[g.facultyId] || 0) - hoursOf(sections[k]);
  }
  genes.forEach((g, i) => {       // frozen classes keep their places
    if (affectedSet.has(i) || g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) return;
    occupy(i, g);   // (placeholders for new subjects are affected, so never occupy here)
  });

  // Every rule-abiding (teacher, time, room) option for class i, best first:
  // the class's current teacher first, then the teachers who still have room
  // for it (least loaded, as a share of their maximum, first); never a teacher
  // it would take over their maximum. For each teacher the times in
  // placementRank order (the class's old time if still allowed, the times the
  // teacher asked for in an approved "Prefer instead" request, other times on
  // those days, their preferred days, then the rest; ties in week order);
  // the current room first. Times the teacher is unavailable are never offered.
  function options(i) {
    const sec = sections[i], old = genes[i];
    const byRoom = byRoomForUnits(load, facultyById, hoursOf(sec));
    const teachers = qualifiedFaculty(faculty, sec).sort((a, b) =>
      (a === old.facultyId ? -1 : 0) - (b === old.facultyId ? -1 : 0) || byRoom(a, b));
    const roomsToTry = validRooms(rooms, sec).sort((a, b) => (a === old.roomId ? -1 : 0) - (b === old.roomId ? -1 : 0));
    const slotsToTry = sec.fixedSlotId != null ? [sec.fixedSlotId] : timeSlots.map(t => t.id);
    const out = [];
    teachers.forEach(fid => {
      const fac = facultyById[fid];
      if (load[fid] + hoursOf(sec) > fac.maxUnits) return;
      const rank = sid => placementRank(fac, slotById[sid], old.slotId, timeSlots);
      slotsToTry.slice()
        .sort((a, b) => rank(b) - rank(a))
        .forEach(sid => {
          if (!availableAt(fac, slotById[sid])) return;                 // unavailable, or outside their teaching time
          roomsToTry.forEach(rid => out.push({ facultyId: fid, roomId: rid, slotId: sid }));
        });
    });
    return out;
  }
  // Option o is free for class i when the teacher, the room (unless online) and
  // the class's section are all unused at that time.
  const isFree = (i, o) => {
    if (facOcc[o.facultyId + "-" + o.slotId] != null) return false;
    if (o.roomId !== ONLINE_ROOM_ID && roomOcc[o.roomId + "-" + o.slotId] != null) return false;
    const sk = secAt(i, o.slotId);
    return sk === null || secOcc[sk] == null;
  };

  // Place class i in the first free option. Returns true if it fit.
  function placeFree(i) {
    const o = options(i).find(opt => isFree(i, opt));
    if (!o) return false;
    occupy(i, o);
    return true;
  }

  // "Make room": when class i has no free option, try an option that is
  // blocked by up to three OTHER classes (holding the teacher, the room and/or
  // the section's students at that time), move those blockers to a free place
  // of their own, then put i in.
  // If a blocker can't be moved, everything is put back exactly as it was.
  const bumped = new Set();
  function placeWithBump(i) {
    for (const o of options(i)) {
      const blockers = new Set();
      const fk = facOcc[o.facultyId + "-" + o.slotId];
      if (fk != null) blockers.add(fk);
      if (o.roomId !== ONLINE_ROOM_ID) { const rk = roomOcc[o.roomId + "-" + o.slotId]; if (rk != null) blockers.add(rk); }
      const sk = secAt(i, o.slotId);
      if (sk !== null && secOcc[sk] != null) blockers.add(secOcc[sk]);
      if (blockers.size === 0) { occupy(i, o); return true; }
      const saved = Array.from(blockers).map(k => ({ k, g: cur[k] }));
      saved.forEach(({ k }) => vacate(k));
      occupy(i, o);
      const moved = [];
      const ok = saved.every(({ k }) => { const fit = placeFree(k); if (fit) moved.push(k); return fit; });
      if (ok) { moved.forEach(k => bumped.add(k)); return true; }
      // Undo this attempt completely.
      vacate(i); cur[i] = genes[i];
      moved.forEach(k => vacate(k));
      saved.forEach(({ k, g }) => occupy(k, g));
    }
    return false;
  }

  // Step 3: place each affected class in a free spot; if that fails, make room.
  const stuck = new Set();            // keepOthers: the classes that fit nowhere, and so keep their places
  if (opts.keepOthers) {
    // Each round places the affected classes around everything that stays, the stuck ones included;
    // when one more fits nowhere it stays too, and the round starts again.
    for (;;) {
      [facOcc, roomOcc, secOcc, load].forEach(map => Object.keys(map).forEach(k => { delete map[k]; }));
      faculty.forEach(f => { load[f.id] = 0; });
      genes.forEach((g, i) => {
        cur[i] = g;
        if ((!affectedSet.has(i) || stuck.has(i)) && g.facultyId !== -1 && g.roomId !== -1 && g.slotId !== -1) occupy(i, g);
      });
      const failed = affected.filter(i => !stuck.has(i) && !placeFree(i));
      if (!failed.length) break;
      failed.forEach(i => stuck.add(i));
    }
  } else {
    const unplaced = affected.filter(i => !placeFree(i));
    unplaced.forEach(i => { placeWithBump(i); });
  }
  // (A class that still can't be placed keeps its old spot and shows as a conflict.)
  const seed = cur;
  const mutableIdx = affected.filter(i => !stuck.has(i)).concat(Array.from(bumped)).sort((a, b) => a - b);
  // Step 5 (below): nobody ends over their maximum. Of the classes this update may change (a stuck one too), those that are
  // too many for their teacher wait for one (withinMaximums).
  const mayGo = i => affectedSet.has(i) || bumped.has(i);
  const changesTo = out => out.map((g, i) => ({ index: i, from: genes[i], to: g }))
    .filter(c => c.to.facultyId !== c.from.facultyId || c.to.roomId !== c.from.roomId || c.to.slotId !== c.from.slotId);
  if (mutableIdx.length === 0) {      // keepOthers, and every affected class is stuck
    const out = withinMaximums(faculty, sections, genes, mayGo), violations = countViolations(faculty, rooms, sections, timeSlots, out);
    return { genes: out.slice(), fitness: fitness(faculty, rooms, sections, timeSlots, out), convergence: [], violations, feasible: violations.total === 0,
      changes: changesTo(out), affectedCount: affected.length, shiftedToMakeRoom: 0, unplaced: affected };
  }

  // Step 4: GA polishes ONLY the classes that were re-placed (affected + any
  // blocker that had to shift). Every other gene is locked.
  const r = runGA(faculty, rooms, sections, timeSlots, {
    generations: opts.generations || 100, popSize: opts.popSize || 40, baseMutation: 0.3,
    seedGenes: seed, mutableIndices: mutableIdx, anchorGenes: genes,
  });
  const out = withinMaximums(faculty, sections, r.genes, mayGo), violations = countViolations(faculty, rooms, sections, timeSlots, out);
  // Report fitness WITHOUT the stability penalty, so it compares fairly with full runs.
  const finalFitness = fitness(faculty, rooms, sections, timeSlots, out);
  const still = findConflictingIndices(faculty, rooms, sections, timeSlots, out);
  const unplaced = affected.filter(i => stuck.has(i) || still.has(i) || out[i].slotId === -1);
  return { ...r, genes: out, violations, feasible: violations.total === 0, fitness: finalFitness, changes: changesTo(out),
    affectedCount: affected.length, shiftedToMakeRoom: bumped.size, unplaced };
}

// ---------------------------------------------------------------------
// isLocked(schedule): an approved schedule is locked. What must still change (a new teacher, an approved
// request, a new subject, someone who left) changes only its own classes; the app and the server ask this.
// ---------------------------------------------------------------------
function isLocked(schedule) { return !!schedule && schedule.approvalStatus === "Approved"; }

// ---------------------------------------------------------------------
// giveClasses(faculty, rooms, sections, timeSlots, genes, teacherId, opts)
// Which classes a teacher (a new one, usually) should take over, by a fixed rule: the same situation always
// gives the same list. Only classes of their subject areas, at times they are free and teach, never past their
// maximum hours, in this order:
//   1. "noTeacher"  classes nobody could teach until now, and new classes still waiting: the first free time
//                   (preferred days first) and, for a laboratory class, the smallest free lab that fits. A class
//                   somebody removed by hand stays removed.
//   2. "left"       classes whose teacher is no longer in the list: day, time and room stay.
//   3. "over"       classes of teachers over their maximum, the most overloaded first, until they are within it.
//   4. "share"      classes of the busiest teachers of the same areas (the largest share of their own maximum),
//                   until this teacher carries the fair share: their maximum x (all hours of the teachers who
//                   share one of these areas, this one included / all their maximums), as nearly as whole classes
//                   allow. Nobody gives so much that they end below the one who receives.
// In 2 to 4 only the teacher changes. Ties: the teacher's preferred days, then the earlier time.
// opts.locked (an approved schedule): only 1 and 2. A class keeps a teacher who can keep it (server/lock.js refuses
// anything else).
// Returns { picks: [{ index, from, to, why }], load, max, target, none }: load is what the teacher has now;
// none says why the list is empty: "area" (no class needs these areas), "full" (no room for one more class),
// "time" (never free when those classes are), "even" (nobody carries more), "locked" (approved: every class that
// could be theirs has a teacher who keeps it, or does not fit them).
// ---------------------------------------------------------------------
function giveClasses(faculty, rooms, sections, timeSlots, genes, teacherId, opts) {
  const locked = !!(opts && opts.locked);
  const me = faculty.find(f => f.id === teacherId), others = faculty.filter(f => f.id !== teacherId);
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f])), slotById = Object.fromEntries(timeSlots.map(t => [t.id, t]));
  const capacity = Object.fromEntries(rooms.map(r => [r.id, r.capacity]));
  const all = sections.map((s, i) => genes[i] || { facultyId: -1, roomId: -1, slotId: -1, isNew: true });   // a subject added later has no class yet
  const placed = g => g.facultyId !== -1 && g.roomId !== -1 && g.slotId !== -1;
  const load = {}, mySlots = new Set(), roomAt = new Set(), studentsAt = new Set();
  faculty.forEach(f => { load[f.id] = 0; });
  function occupy(i, g) {
    if (g.roomId !== ONLINE_ROOM_ID) roomAt.add(g.roomId + "-" + g.slotId);
    const key = keyOf(sections[i]);
    if (key !== null) studentsAt.add(key + "@" + g.slotId);
  }
  all.forEach((g, i) => {
    if (!placed(g)) return;
    occupy(i, g);
    if (g.facultyId in load) load[g.facultyId] += hoursOf(sections[i]);
    if (g.facultyId === me.id) mySlots.add(g.slotId);
  });
  const before = load[me.id], max = Math.max(1, me.maxUnits);
  let mine = before;
  const picks = [], taken = new Set();
  const open = i => !taken.has(i) && all[i].facultyId !== me.id && me.specializations.includes(sections[i].requiredSpecialization);
  const fits = i => mine + hoursOf(sections[i]) <= me.maxUnits;
  const free = slotId => !mySlots.has(slotId) && !!slotById[slotId] && availableAt(me, slotById[slotId]);
  const liked = slotId => ((me.preferredDays || []).includes(slotById[slotId].day) ? 0 : 1);
  const byTime = (a, b) => liked(all[a].slotId) - liked(all[b].slotId) || all[a].slotId - all[b].slotId || a - b;
  const share = f => load[f.id] / Math.max(1, f.maxUnits);
  const waits = i => !placed(all[i]) && (!!all[i].isNew || !canBePlaced(others, rooms, sections[i]));
  function take(i, to, why) {
    picks.push({ index: i, from: all[i], to, why });
    taken.add(i); mySlots.add(to.slotId); mine += hoursOf(sections[i]);
    if (!placed(all[i])) occupy(i, to);
    else if (all[i].facultyId in load) load[all[i].facultyId] -= hoursOf(sections[i]);
  }
  const keepPlace = i => ({ facultyId: me.id, roomId: all[i].roomId, slotId: all[i].slotId });
  const index = sections.map((_, i) => i);
  // 1. classes nobody could teach
  index.filter(waits).forEach(i => {
    const s = sections[i], key = keyOf(s);
    if (!open(i) || !fits(i)) return;
    const times = s.fixedSlotId != null ? [s.fixedSlotId] : timeSlots.map(t => t.id).sort((a, b) => liked(a) - liked(b) || a - b);
    const labs = validRooms(rooms, s).sort((a, b) => (capacity[a] || 0) - (capacity[b] || 0));
    for (const slotId of times) {
      if (!free(slotId) || (key !== null && studentsAt.has(key + "@" + slotId))) continue;
      const roomId = labs.find(r => r === ONLINE_ROOM_ID || !roomAt.has(r + "-" + slotId));
      if (roomId === undefined) continue;
      take(i, { facultyId: me.id, roomId, slotId }, "noTeacher");
      return;
    }
  });
  // 2. classes whose teacher is gone
  index.filter(i => placed(all[i]) && !facultyById[all[i].facultyId]).sort(byTime)
    .forEach(i => { if (open(i) && fits(i) && free(all[i].slotId)) take(i, keepPlace(i), "left"); });
  // 3. and 4.: the classes of a teacher that could be taken over now, best first
  const classesOf = f => index.filter(i => placed(all[i]) && all[i].facultyId === f.id && open(i) && fits(i) && free(all[i].slotId)).sort(byTime);
  const busiest = list => list.slice().sort((a, b) => share(b) - share(a));   // ties keep the list's order
  for (;;) {
    const from = !locked && busiest(others.filter(f => load[f.id] > f.maxUnits)).map(classesOf).find(list => list.length);
    if (!from) break;
    take(from[0], keepPlace(from[0]), "over");
  }
  const peers = faculty.filter(f => f.specializations.some(a => me.specializations.includes(a)));
  const fair = () => peers.reduce((t, f) => t + (f.id === me.id ? mine : load[f.id]), 0) / Math.max(1, peers.reduce((t, f) => t + f.maxUnits, 0));
  const even = 1e-9, closer = i => Math.abs(mine + hoursOf(sections[i]) - fair() * max) < Math.abs(mine - fair() * max) - even;   // nearer to the fair share with it than without
  // Nobody who gave a class here may end below this teacher: not the one giving now, nor one who gave before (a later
  // class, of other hours, would otherwise lift this teacher above them).
  const gave = new Set(), lowest = () => Math.min(Infinity, ...Array.from(gave, id => share(facultyById[id])));
  const after = i => (mine + hoursOf(sections[i])) / max;
  while (!locked && mine / max < fair() - even) {
    const from = busiest(others).map(f => classesOf(f).filter(i => closer(i) && (load[f.id] - hoursOf(sections[i])) / Math.max(1, f.maxUnits) >= after(i) - even
      && after(i) <= lowest() + even)).find(list => list.length);
    if (!from) break;
    gave.add(all[from[0]].facultyId);
    take(from[0], keepPlace(from[0]), "share");
  }
  let none = null;
  if (!picks.length) {
    const inArea = index.filter(i => open(i) && (placed(all[i]) || waits(i)));
    none = !inArea.length ? "area" : !inArea.some(fits) ? "full" : locked ? "locked"
      : !inArea.some(i => fits(i) && (!placed(all[i]) || free(all[i].slotId))) ? "time" : "even";
  }
  return { picks, load: before, max: me.maxUnits, target: Math.round(fair() * me.maxUnits * 10) / 10, none };
}
// withPicks(genes, sections, picks): the schedule with those classes given; every other class is untouched
// (a subject without a class yet keeps waiting).
function withPicks(genes, sections, picks) {
  const out = sections.map((s, i) => genes[i] || { facultyId: -1, roomId: -1, slotId: -1, isNew: true });
  picks.forEach(p => { out[p.index] = p.to; });
  return out;
}

// putBack(faculty, rooms, sections, timeSlots, genes, facultyId, places) -> { genes, changes, stays }
// When a leave ends, the classes it moved go back to where they were before it. places: [{ subjectId, roomId, slotId }],
// noted when the leave was approved. In that order, each class goes back only if it is still taught by `facultyId`, has
// moved, and breaks no rule there (another class in the room, the teacher or the section busy, the teacher unavailable,
// the room no longer right). changes: [{ index, from, to }], as repairSchedule's; stays: [{ index, to }], the classes that
// keep their place (to: where they were). A subject deleted, given to another teacher or taken off the schedule is left alone.
function putBack(faculty, rooms, sections, timeSlots, genes, facultyId, places) {
  let out = genes.slice();
  const changes = [], stays = [];
  (places || []).forEach(p => {
    const index = sections.findIndex(s => s.id === p.subjectId), from = out[index];
    if (!from || from.facultyId !== facultyId || from.slotId === -1 || (from.roomId === p.roomId && from.slotId === p.slotId)) return;
    const to = { facultyId, roomId: p.roomId, slotId: p.slotId }, trial = out.slice();
    trial[index] = to;
    if (listConflicts(faculty, rooms, sections, timeSlots, trial).some(c => c.indices.includes(index))) stays.push({ index, to });
    else { changes.push({ index, from, to }); out = trial; }
  });
  return { genes: out, changes, stays };
}

// ---------------------------------------------------------------------
// generateSyntheticData(nFaculty, nSections, nRooms, seed)
// Creates realistic SAMPLE data (faculty, rooms, sections) for testing,
// matching the thesis methodology's use of synthesized data.
// It uses its own seeded random generator, so the same `seed` always
// produces the same dataset (useful for repeatable tests).
// It also guarantees the data is solvable: every specialization has at
// least 2 qualified faculty, and lab/lecture rooms are big enough.
// ---------------------------------------------------------------------
const sampleIdNumber = i => "2026-" + String(i + 1).padStart(4, "0");      // a made-up ID number for a sample teacher
const sampleCodes = i => ({ orangeAppsCode: "9000" + String(i + 1).padStart(4, "0"), classInCode: "90000" + String(i + 1).padStart(4, "0") });   // made-up codes for a sample class
// coverHours(faculty, sections): for the samples only. A laboratory unit is 3 hours (hoursOf), so a subject area with
// many laboratory classes needs more teachers than its first 2 or 3: it is given to more of them, those with the fewest
// areas first, until their maximums add up to twice its hours. No random numbers are drawn, so the rest stays the same.
function coverHours(faculty, sections) {
  Array.from(new Set(sections.map(s => s.requiredSpecialization))).forEach(area => {
    const need = sections.filter(s => s.requiredSpecialization === area).reduce((t, s) => t + hoursOf(s), 0);
    const cap = () => faculty.filter(f => f.specializations.includes(area)).reduce((t, f) => t + f.maxUnits, 0);
    while (cap() < 2 * need) {
      const f = faculty.filter(x => !x.specializations.includes(area)).sort((x, y) => x.specializations.length - y.specializations.length || x.id - y.id)[0];
      if (!f) break;
      f.specializations.push(area);
    }
  });
}
function generateSyntheticData(nFaculty, nSections, nRooms, seed) {
  nFaculty = nFaculty || 10; nSections = nSections || 20; nRooms = nRooms || 7; seed = seed || 42;
  // Park–Miller "minimal standard" pseudo-random generator (deterministic for a given seed).
  let s = seed;
  function rng() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
  function rint(n) { return Math.floor(rng() * n); }
  function pick(arr) { return arr[rint(arr.length)]; }
  function sample(arr, k) {
    const copy = arr.slice(); const out = [];
    for (let i=0;i<k && copy.length;i++){ const idx=rint(copy.length); out.push(copy.splice(idx,1)[0]); }
    return out;
  }
  const SPECS = SPECIALIZATIONS;
  const timeSlots = buildTimeSlots();
  const faculty = [];
  const FIRST_NAMES = ["Maria","Jose","Ana","Juan","Liza","Mark","Carla","Paolo","Grace","Miguel","Rosa","Daniel","Nina","Carlo","Fe"];
  const LAST_NAMES = ["Santos","Reyes","Cruz","Bautista","Garcia","Torres","Ramos","Flores","Rivera","Gonzales","Mendoza","Castillo"];
  for (let i=0;i<nFaculty;i++){
    const firstName = pick(FIRST_NAMES), lastName = pick(LAST_NAMES);
    faculty.push({
      id: i, name: fullName({ firstName, lastName }), lastName, firstName, idNumber: sampleIdNumber(i),
      specializations: sample(SPECS, 1+rint(3)),
      maxUnits: pick([18,21,24]),          // replaced below by the status's maximum: still drawn, so the rest of the sample stays the same
      preferredDays: sample(DAYS, 2+rint(3)),
      unavailableSlotIds: sample(timeSlots.map(t=>t.id), 2+rint(5)),
      employmentStatus: pick(EMPLOYMENT_STATUSES),
    });
    faculty[i].maxUnits = maxHoursOf(faculty[i].employmentStatus);
    rng();       // the academic rank was drawn here (none since 2026-12-12): still drawn, so the rest of the sample stays the same
  }
  // Make every sample name unique: two "Maria Ramos" are confusing, and a teacher's
  // sign-in account is linked by name. A repeat gets the next unused last name. No random numbers
  // are drawn here, so everything else in the sample stays exactly the same.
  const usedNames = new Set();
  faculty.forEach(f => {
    if (usedNames.has(f.name)) {
      const lastName = LAST_NAMES.find(l => !usedNames.has(fullName({ firstName: f.firstName, lastName: l })));
      if (lastName) Object.assign(f, { lastName, name: fullName({ firstName: f.firstName, lastName }) });
    }
    usedNames.add(f.name);
  });
  // Guarantee: at least 2 faculty can teach every specialization.
  for (const spec of SPECS) {
    let qualified = faculty.filter(f => f.specializations.includes(spec));
    while (qualified.length < 2) {
      const p = pick(faculty);
      if (!p.specializations.includes(spec)) { p.specializations.push(spec); qualified.push(p); }
    }
  }
  // Only laboratory classes need a physical room (lectures are online),
  // so every room is a laboratory that seats 45–50.
  const rooms = [];
  for (let i=0;i<nRooms;i++){
    rooms.push({ id:i, name:"Lab " + (101+i), type: "laboratory", capacity: pick([45,45,50]) });
  }
  // Subject catalogue: [code, name, required specialization, class type].
  const pool = [
    ["IT101","Introduction to Computing","Programming","online"],
    ["IT102","Programming 1","Programming","laboratory"],
    ["IT201","Data Structures","Programming","laboratory"],
    ["IT202","Networking Fundamentals","Networking","online"],
    ["IT301","Database Management","Databases","laboratory"],
    ["IT302","Web Development","Web Development","laboratory"],
    ["IT401","Systems Analysis and Design","Systems Analysis","online"],
    ["GE101","Mathematics in the Modern World","Mathematics","online"],
    ["IT501","Artificial Intelligence","AI/ML","online"],
  ];
  const sections = [];
  for (let i=0;i<nSections;i++){
    const row = pool[i % pool.length];
    const yearLevel = 2 + (i % 3);
    const letter = String.fromCharCode(65 + Math.floor(i/pool.length));
    sections.push({
      id:i, subjectCode:row[0], subjectName:row[1], sectionName:"BSIT-"+yearLevel+letter,
      units: pick([3,3,3,5]), requiredSpecialization: row[2], roomTypeRequired: row[3], labUnits: row[3] === "laboratory" ? 1 : 0,
      enrolledStudents: row[3]==="online" ? 25+rint(21) : 25+rint(16),
      yearLevel: yearLevel, semester: pick(["1st Semester", "2nd Semester"]),
      category: row[0].startsWith("GE") ? "Minor" : "Major",   // GE (general education) subjects are minors
      schoolYear: currentSchoolYear(),
      fixedSlotId: null,                                        // no fixed day/period by default
      ...sampleCodes(i),
    });
  }
  coverHours(faculty, sections);
  return { faculty, rooms, sections, timeSlots };
}
// ---------------------------------------------------------------------
// generateExpandedData(seed)
// A LARGER, multi-program SAMPLE for testing: three curricula (BSIT, BSCS,
// BSIS), 1st to 4th year, one block (section "A") per year, each year with
// three major subjects and one General Education minor, all in the 1st
// semester of the current school year (one term, as a real schedule would be).
// About 22 faculty (some part-time with a 9–12 hour maximum) and 10 labs of
// different sizes (some only seat 30, so room capacity matters).
// The subject list is illustrative sample data, NOT an official curriculum.
// Seeded like generateSyntheticData, so the same seed gives the same data.
// ---------------------------------------------------------------------
function generateExpandedData(seed) {
  let s = seed || 7;
  function rng() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
  function rint(n) { return Math.floor(rng() * n); }
  function pick(arr) { return arr[rint(arr.length)]; }
  function sample(arr, k) { const c = arr.slice(), out = []; for (let i = 0; i < k && c.length; i++) out.push(c.splice(rint(c.length), 1)[0]); return out; }
  const timeSlots = buildTimeSlots();
  const SY = currentSchoolYear();

  // [code, name, specialization, class type, units, prerequisite code or null]
  const CURRICULA = {
    BSIT: [
      [["IT101", "Introduction to Computing", "Programming", "online", 3, null], ["IT102", "Computer Programming 1", "Programming", "laboratory", 3, null], ["IT103", "Fundamentals of Web Design", "Web Development", "laboratory", 3, null], ["GE101", "Mathematics in the Modern World", "Mathematics", "online", 3, null]],
      [["IT201", "Data Structures and Algorithms", "Programming", "laboratory", 3, "IT102"], ["IT202", "Networking 1", "Networking", "laboratory", 3, null], ["IT203", "Information Management", "Databases", "laboratory", 3, null], ["GE102", "Purposive Communication", "General Education", "online", 3, null]],
      [["IT301", "Web Systems and Technologies", "Web Development", "laboratory", 3, "IT103"], ["IT302", "Systems Integration and Architecture", "Systems Analysis", "online", 3, null], ["IT303", "Networking 2", "Networking", "laboratory", 3, "IT202"], ["GE103", "Science, Technology and Society", "General Education", "online", 3, null]],
      [["IT401", "Capstone Project 1", "Systems Analysis", "online", 3, null], ["IT402", "Elective: Intelligent Systems", "AI/ML", "laboratory", 3, null], ["IT403", "Information Assurance and Security", "Networking", "online", 3, null], ["GE104", "Ethics", "General Education", "online", 3, null]],
    ],
    BSCS: [
      [["CS101", "Introduction to Computing", "Programming", "online", 3, null], ["CS102", "Computer Programming 1", "Programming", "laboratory", 3, null], ["CS103", "Discrete Structures 1", "Mathematics", "online", 3, null], ["GE101", "Mathematics in the Modern World", "Mathematics", "online", 3, null]],
      [["CS201", "Data Structures and Algorithms", "Programming", "laboratory", 3, "CS102"], ["CS202", "Object-Oriented Programming", "Programming", "laboratory", 3, "CS102"], ["CS203", "Discrete Structures 2", "Mathematics", "online", 3, "CS103"], ["GE102", "Purposive Communication", "General Education", "online", 3, null]],
      [["CS301", "Automata Theory and Formal Languages", "Mathematics", "online", 3, "CS203"], ["CS302", "Software Engineering 1", "Systems Analysis", "online", 3, null], ["CS303", "Operating Systems", "Networking", "laboratory", 3, null], ["GE103", "Science, Technology and Society", "General Education", "online", 3, null]],
      [["CS401", "Thesis 1", "Systems Analysis", "online", 3, null], ["CS402", "Machine Learning", "AI/ML", "laboratory", 3, null], ["CS403", "Programming Languages", "Programming", "online", 3, null], ["GE104", "Ethics", "General Education", "online", 3, null]],
    ],
    BSIS: [
      [["IS101", "Fundamentals of Information Systems", "Systems Analysis", "online", 3, null], ["IS102", "Computer Programming 1", "Programming", "laboratory", 3, null], ["IS103", "Organization and Management Concepts", "General Education", "online", 3, null], ["GE101", "Mathematics in the Modern World", "Mathematics", "online", 3, null]],
      [["IS201", "Database Management Systems", "Databases", "laboratory", 3, null], ["IS202", "Web Development", "Web Development", "laboratory", 3, null], ["IS203", "Systems Analysis and Design", "Systems Analysis", "online", 3, "IS101"], ["GE102", "Purposive Communication", "General Education", "online", 3, null]],
      [["IS301", "Enterprise Architecture", "Systems Analysis", "online", 3, null], ["IS302", "Data Analytics", "AI/ML", "laboratory", 3, null], ["IS303", "IS Project Management", "Systems Analysis", "online", 3, null], ["GE103", "Science, Technology and Society", "General Education", "online", 3, null]],
      [["IS401", "Capstone Project 1", "Systems Analysis", "online", 3, null], ["IS402", "Data Mining", "AI/ML", "laboratory", 3, "IS302"], ["IS403", "IT Infrastructure", "Networking", "laboratory", 3, null], ["GE105", "Life and Works of Rizal", "General Education", "online", 3, null]],
    ],
  };

  const sections = [];
  Object.keys(CURRICULA).forEach(program => {
    CURRICULA[program].forEach((subjects, y) => {
      subjects.forEach(([code, name, spec, type, units, prereq]) => {
        sections.push({
          id: sections.length, subjectCode: code, subjectName: name, sectionName: program + "-" + (y + 1) + "A",
          program, units, requiredSpecialization: spec, roomTypeRequired: type, labUnits: type === "laboratory" ? 1 : 0,
          enrolledStudents: type === "online" ? 30 + rint(16) : 25 + rint(21),   // labs 25–45
          yearLevel: y + 1, semester: "1st Semester", category: code.startsWith("GE") ? "Minor" : "Major",
          schoolYear: SY, fixedSlotId: null, prerequisiteCode: prereq, ...sampleCodes(sections.length),
        });
      });
    });
  });

  const FIRST = ["Maria", "Jose", "Ana", "Juan", "Liza", "Mark", "Carla", "Paolo", "Grace", "Miguel", "Rosa", "Daniel", "Nina", "Carlo", "Fe", "Ramon", "Teresa", "Andres", "Lea", "Noel", "Joy", "Victor"];
  const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Torres", "Ramos", "Flores", "Rivera", "Gonzales", "Mendoza", "Castillo", "Aquino", "Villanueva", "Navarro", "Domingo"];
  const faculty = [];
  for (let i = 0; i < 22; i++) {
    const partTime = i >= 16;                       // the last 6 are part-time
    const firstName = FIRST[i], lastName = pick(LAST);
    faculty.push({
      id: i, name: fullName({ firstName, lastName }), lastName, firstName, idNumber: sampleIdNumber(i),
      specializations: sample(SPECIALIZATIONS, 1 + rint(2)),
      maxUnits: partTime ? pick([9, 12]) : pick([18, 21, 24]),   // replaced below by the status's maximum: still drawn, so the rest stays the same
      preferredDays: sample(DAYS, 3 + rint(3)),
      unavailableSlotIds: sample(timeSlots.map(t => t.id), 2 + rint(5)),
      employmentStatus: partTime ? "Part-time" : pick(["Full-time", "Full-time", "Part-time"]),
    });
    faculty[i].maxUnits = maxHoursOf(faculty[i].employmentStatus);
    rng();       // the academic rank was drawn here (none since 2026-12-12): still drawn, so the rest of the sample stays the same
  }
  // Guarantee: at least 3 faculty can teach every specialization.
  SPECIALIZATIONS.forEach(spec => {
    let q = faculty.filter(f => f.specializations.includes(spec));
    while (q.length < 3) { const f = pick(faculty); if (!f.specializations.includes(spec)) { f.specializations.push(spec); q.push(f); } }
  });

  // 10 labs: two large ones guarantee every lab section (up to 45 students) fits somewhere.
  const caps = [50, 45, 40, 40, 35, 35, 30, 30, 45, 40];
  const rooms = caps.map((c, i) => ({ id: i, name: "Lab " + (201 + i), type: "laboratory", capacity: c }));
  coverHours(faculty, sections);
  return { faculty, rooms, sections, timeSlots };
}

// ---------------------------------------------------------------------
// THE OVERVIEW'S SENTENCES — no drawing here, only the decisions, so they can be tested.
// ---------------------------------------------------------------------

// scheduleStage({ canGenerate, result }): where this term's schedule stands, for the Super Admin's Overview card.
// Its four steps: 1 School data, 2 Generate, 3 Review and approve, 4 Keep it up to date.
//   canGenerate: the school's data (or a sample loaded on purpose) is in; result: the current schedule or null.
//   -> { stage, step }  stage "upload" (1) no data yet · "generate" (2) data, no schedule · "review" (3) waiting for review
//      · "rejected" (2) make a new one · "update" (3 before approval, 4 after) a change waits for "Update affected classes"
//      · "approved" (4) approved and locked, nothing waiting. A waiting update is always the next thing to do.
function scheduleStage({ canGenerate, result }) {
  if (!result) return canGenerate ? { stage: "generate", step: 2 } : { stage: "upload", step: 1 };
  const status = result.approvalStatus || "Pending Review";
  if (result.needsRegeneration) return { stage: "update", step: status === "Approved" ? 4 : 3 };
  if (status === "Approved") return { stage: "approved", step: 4 };
  if (status === "Rejected") return { stage: "rejected", step: 2 };
  return { stage: "review", step: 3 };
}

// dayText(when, now): a day as the Overview says it: "Today", "Yesterday", "Nov 30", or "Dec 31, 2025" in another year.
// shortWhen(when, now): the same with the time, "Today, 1:37 PM". `when` is a Date, a time in ms or an ISO string (local time).
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function dayText(when, now) {
  const d = new Date(when), n = new Date(now);
  const dayStart = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const daysAgo = Math.round((dayStart(n) - dayStart(d)) / 86400000);   // rounded: a day with a clock change is 23 or 25 hours
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return MONTH_NAMES[d.getMonth()] + " " + d.getDate() + (d.getFullYear() === n.getFullYear() ? "" : ", " + d.getFullYear());
}
function shortWhen(when, now) {
  const d = new Date(when);
  return dayText(d, now) + ", " + clockLabel(d.getHours() * 60 + d.getMinutes());
}

// loadSentence(buckets, total): the teaching load in one sentence. buckets: teachers per load status (the Faculty page's six).
// A problem is said first; otherwise how many have a balanced load ("Most" when more than half).
function loadSentence(buckets, total) {
  const n = k => buckets[k] || 0;
  if (!total) return "There are no teachers yet.";
  if (n("No assignment yet") === total) return "No teacher has classes yet.";
  const over = n("Overloaded");
  if (over) return over + (over === 1 ? " teacher is" : " teachers are") + " over their maximum hours.";
  const balanced = n("Balanced");
  return balanced * 2 > total ? "Most teachers have a balanced load." : balanced + " of " + total + " teachers have a balanced load.";
}

// andList(["Mon", "Tue", "Wed"]) -> "Mon, Tue and Wed". requestAsk(type): what a request asks for, after the teacher's name.
function andList(items) {
  return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}
function requestAsk(type) {
  return type === "Leave Request" ? "asks for leave" : "asks to change their availability";
}

// leaveAt(requests, facultyId, slotId, today): the approved leave of this teacher at this weekly time that is not over
// (`today`, "2026-12-08", is not after its last day; one without a last day lasts until it is ended), or null. A leave
// changes nothing in the timetable: those classes are just not held then, and their rooms are free.
// leaveText(leave): "On leave Dec 10–12", "On leave from Dec 10", "On leave until Dec 12" or "On leave".
function leaveAt(requests, facultyId, slotId, today) {
  return (requests || []).find(r => r.type === "Leave Request" && r.status === "Approved" && r.facultyId === facultyId
    && (r.slotIds || []).includes(slotId) && !(r.dateTo && r.dateTo < today)) || null;
}
function leaveText(r) {
  const parts = s => s.split("-").map(Number);                     // "2026-12-10" -> [2026, 12, 10], no time zone involved
  const day = s => MONTH_NAMES[parts(s)[1] - 1] + " " + parts(s)[2];
  const from = r.dateFrom || "", to = r.dateTo || "";
  if (from && to) return "On leave " + day(from) + (to === from ? "" : "–" + (to.slice(0, 7) === from.slice(0, 7) ? parts(to)[2] : day(to)));
  return from ? "On leave from " + day(from) : to ? "On leave until " + day(to) : "On leave";
}

// pageNumbers(page, pageCount): the page buttons of a list shown a few at a time (the Super Admin's notifications), at most 7:
// every page when there are up to 7; otherwise the first, the last, the current page and its neighbours, with "…" for the
// pages between. Pages count from 1; a page out of range is taken as the first or the last. Fewer than 2 pages: none.
function pageNumbers(page, pageCount) {
  const n = Math.floor(pageCount) || 0;
  if (n < 2) return [];
  const p = Math.min(Math.max(1, Math.floor(page) || 1), n), range = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => from + k);
  if (n <= 7) return range(1, n);
  if (p <= 4) return range(1, 5).concat("…", n);
  if (p >= n - 3) return [1, "…"].concat(range(n - 4, n));
  return [1, "…", p - 1, p, p + 1, "…", n];
}

// ---------------------------------------------------------------------
// PUBLIC API — everything app.jsx is allowed to use from this file.
// ---------------------------------------------------------------------
window.SchedEngine = {
  buildTimeSlots, clockLabel, timeRangeLabel, halfHourRows, describeSlots, requestTimesText, requestSubject, newRequestText, fullName, cleanIdNumber, idNumberKey, checkIdNumber, PLATFORMS, cleanCode, checkCode, codesOf, withCodes, sameButCodes, qualifiedFaculty, validRooms, canBePlaced, runGA, countViolations, averageUnits, generateSyntheticData, DAYS, PERIODS,
  SPECIALIZATIONS, EMPLOYMENT_STATUSES, MAX_HOURS, maxHoursOf, LAB_HOURS_PER_UNIT, labUnitsOf, hoursOf, hoursByTeacher, overMaximum, withinMaximums, noRoomFor,
  CALENDAR_DAYS, DAY_NAMES, ONLINE_ROOM_ID, isOnline, suggestTeachers,
  repairSchedule, findConflictingIndices, listConflicts, fitness, preferredDayCounts, isLocked, giveClasses, withPicks, putBack, currentSchoolYear, schoolYearOptions,
  generateExpandedData, sectionKey, whyNotAt,
  upgradeSlotId, upgradeSlotList, TEACHING_TIMES, teachingTimeOf, canTeachAt,
  scheduleStage, dayText, shortWhen, loadSentence, andList, requestAsk, pageNumbers, leaveAt, leaveText,
};
