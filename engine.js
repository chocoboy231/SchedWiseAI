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

         genes[i] = { facultyId, roomId, slotId, lectureSlotId? }   // for sections[i]

     slotId (and lectureSlotId) is where a meeting starts: a half-hour number,
     day x 27 + half hours after 7:00 AM. A class with lecture and lab units
     meets twice, an online lecture and a lab (see "Meetings" below): slotId is
     the lab, lectureSlotId the lecture. A teacher's can't-teach times and a
     subject's fixed time stay period numbers (0-53, buildTimeSlots).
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
                                                    // else one class can change in the score (preferred days 50,
                                                    // a room change 3, a time change 1), so the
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
// day by day (id = day × 9 + period − 1): a teacher's can't-teach times and a
// subject's fixed time. (A gene's slotId is a half-hour start: see "Meetings".)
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
// three rows. Classes are placed at half-hour starts (see "Meetings").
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
// Meetings (real class lengths, 2026-12-14). A lecture unit is 1 hour a week, online; a lab unit is 3 hours, in a
// laboratory; a class with both meets twice. A meeting starts at a half-hour number, day x 27 + half hours after
// 7:00 AM. Can't-teach and fixed times stay period numbers (0-53, buildTimeSlots).
// A gene's slotId is its lab's start (or its only meeting's); lectureSlotId is the lecture's when it has both.
// shortcut: one online lecture + one other meeting; a list of meetings when classrooms or split lectures are added (step 2)
//   startOfPeriod(10) -> 30 (Tue 8:30 AM); periodOfStart(29) -> 9 (the period that half hour is in)
//   fits(t, halves): t is a start on the timetable and the meeting ends that day
//   overlaps(a, aHalves, b, bHalves): the same day, sharing a half hour
//   timeOf(t, halves) -> { id, day, period, start, end (minutes), time, label: "Tue 8:00-10:00 AM" }
//   needsOf(section) -> [{ kind: "lecture" | "lab", halves }], the lecture first
//   meetingsOf(section, gene) -> [{ kind, start, halves, roomId }]: those the gene has; none without a teacher or room
//   blockedAt(fac, t, halves): why a teacher cannot then: "unavailable", "teachingTime", "elsewhere" (fac.busy) or null
// ---------------------------------------------------------------------
const PERIOD_HALVES = PERIOD_MINUTES / ROW_MINUTES;             // 3 half hours in a period
const HALVES = PERIODS * PERIOD_HALVES;                         // 27 half hours in a day
const startOfPeriod = id => Math.floor(id / PERIODS) * HALVES + (id % PERIODS) * PERIOD_HALVES;
const periodOfStart = t => Math.floor(t / HALVES) * PERIODS + Math.floor((t % HALVES) / PERIOD_HALVES);
const fits = (t, halves) => Number.isInteger(t) && t >= 0 && t < DAYS.length * HALVES && t % HALVES + halves <= HALVES;
const endOf = (t, halves) => Math.min(t + halves, (Math.floor(t / HALVES) + 1) * HALVES);
const overlaps = (a, aHalves, b, bHalves) => a < endOf(b, bHalves) && b < endOf(a, aHalves);
function timeOf(t, halves) {
  const day = DAYS[Math.floor(t / HALVES)], into = t % HALVES;
  const start = DAY_START_MINUTES + into * ROW_MINUTES, end = start + halves * ROW_MINUTES, time = timeRangeLabel(start, end);
  return { id: t, day, period: Math.floor(into / PERIOD_HALVES) + 1, start, end, time, label: day + " " + time };
}
const needsCache = new WeakMap();                               // like sectionKeyCache: a changed subject is a new object
function needsOf(section) {
  let needs = needsCache.get(section);
  if (!needs) {
    const lab = labUnitsOf(section), lecture = section.units - lab;
    needs = [];
    if (lecture > 0) needs.push({ kind: "lecture", halves: lecture * 60 / ROW_MINUTES });
    if (lab > 0) needs.push({ kind: "lab", halves: lab * LAB_HOURS_PER_UNIT * 60 / ROW_MINUTES });
    needsCache.set(section, needs);
  }
  return needs;
}
function meetingsOf(section, gene) {
  if (!gene || gene.facultyId === -1 || gene.roomId === -1) return [];
  const needs = needsOf(section), out = [];
  needs.forEach((n, k) => {
    const lecture = needs.length > 1 && k === 0;                // the lecture of a class that also has a lab
    const start = lecture ? gene.lectureSlotId : gene.slotId;
    if (start >= 0) out.push({ kind: n.kind, start, halves: n.halves, roomId: lecture ? ONLINE_ROOM_ID : gene.roomId });
  });
  return out;
}
const isPlaced = (section, gene) => needsOf(section).length > 0 && meetingsOf(section, gene).length === needsOf(section).length;
function blockedAt(fac, t, halves) {
  if (!fac) return null;
  const last = periodOfStart(endOf(t, halves) - 1);
  let outside = false;
  for (let p = periodOfStart(t); p <= last; p++) {
    if ((fac.unavailableSlotIds || []).includes(p)) return "unavailable";
    if (!canTeachAt(fac, { period: p % PERIODS + 1 })) outside = true;
  }
  if (outside) return "teachingTime";
  return (fac.busy || []).some(b => overlaps(t, halves, b.start, b.halves)) ? "elsewhere" : null;
}
const timeText = (section, gene) => meetingsOf(section, gene).map(m => timeOf(m.start, m.halves).label).join(" + ");
// ---------------------------------------------------------------------
// describeSlots(slotIds, slotById)
// Time slots as short readable text, grouped by day; back-to-back periods
// are shown as a range (P4–P6).
// lanes(items) -> items[][]: the meetings of one day ({ start, halves }) side by side for the Weekly Grid: in start order,
// the longer one first, each in the first lane that is free by its start.
function lanes(items) {
  const out = [];
  items.slice().sort((a, b) => a.start - b.start || b.halves - a.halves).forEach(x => {
    const lane = out.find(l => l[l.length - 1].start + l[l.length - 1].halves <= x.start);
    if (lane) lane.push(x); else out.push([x]);
  });
  return out;
}
// describeSlots([30,31,...], slotById)  -> "Fri P4–P6 · Sat (all day)"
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
// Saved schedules and teachers' times store slot ids. Data saved when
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
// placementRank(fac, t, oldStart): how well a start suits a meeting that an update has to re-place, taught by `fac`
// (higher is better):
//   4 = the meeting's own old start, so a class that only needs a new room keeps its time
//   2 = one of the teacher's preferred exact periods
//   1 = one of the teacher's preferred days
//   0 = any other time
// Every time of the day, 7:00 AM to 8:30 PM, counts the same.
// The update's own search (repairSchedule) and its Genetic Algorithm polish (fitness) both
// use it, so the polish cannot undo the order.
function placementRank(fac, t, oldStart) {
  if (!fac || !(t >= 0)) return 0;
  if (t === oldStart) return 4;
  if ((fac.preferredTimeSlotIds || []).includes(periodOfStart(t))) return 2;
  return (fac.preferredDays || []).includes(DAYS[Math.floor(t / HALVES)]) ? 1 : 0;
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
// fitsTheDay(section): every meeting is short enough for a day, and the first can start at the fixed time, if any.
function fitsTheDay(section) {
  const needs = needsOf(section);
  return needs.length > 0 && needs.every(n => n.halves <= HALVES)
    && (section.fixedSlotId == null || fits(startOfPeriod(section.fixedSlotId), needs[0].halves));
}
// A gene from one start per need of the class, in needsOf order: the lecture's goes in lectureSlotId when there are two.
const geneFor = (needs, facultyId, roomId, starts) => needs.length > 1
  ? { facultyId, roomId, slotId: starts[1], lectureSlotId: starts[0] } : { facultyId, roomId, slotId: starts[0] };
// Whether a gene has a teacher, a room and a time at all (a class whose lecture is still missing does, too: isPlaced).
const hasPlace = g => g.facultyId !== -1 && g.roomId !== -1 && g.slotId !== -1;
// startsFor(halves, also): the starts the generator tries for a meeting: on the hour (7:00, 8:00 …) or so that it ends
// at 8:30 PM; `also` (the meeting's old start) too when it fits.
const startsCache = new Map();
function startsFor(halves, also) {
  let list = startsCache.get(halves);
  if (!list) {
    list = [];
    for (let d = 0; d < DAYS.length; d++)
      for (let h = 0; h + halves <= HALVES; h++)
        if (h % 2 === 0 || h + halves === HALVES) list.push(d * HALVES + h);
    startsCache.set(halves, list);
  }
  return fits(also, halves) && !list.includes(also) ? list.concat(also).sort((a, b) => a - b) : list;
}
// starts ordered by rank(t), a list of numbers compared first number first; ties in week order.
const sortedBy = (starts, rank) => starts.map(t => ({ t, r: rank(t) }))
  .sort((a, b) => (lexLess(a.r, b.r) ? -1 : lexLess(b.r, a.r) ? 1 : a.t - b.t)).map(x => x.t);
// makeBoard(sections): what is taken, half hour by half hour: "f<teacher>@t", "r<room>@t" and "s<section key>@t", each
// holding the class there. The seed, the update and giveClasses place classes around it.
function makeBoard(sections, rooms) {
  const at = new Map();
  (rooms || []).forEach(r => (r.busy || []).forEach(b => {           // held by another department: by nobody (-1) here
    for (let t = b.start, end = endOf(b.start, b.halves); t < end; t++) at.set("r" + r.id + "@" + t, -1);
  }));
  function cells(i, facultyId, m) {
    const key = keyOf(sections[i]), out = [];
    for (let t = m.start, end = endOf(m.start, m.halves); t < end; t++) {
      out.push("f" + facultyId + "@" + t);
      if (m.roomId !== ONLINE_ROOM_ID) out.push("r" + m.roomId + "@" + t);
      if (key !== null) out.push("s" + key + "@" + t);
    }
    return out;
  }
  const all = (i, g) => [].concat(...meetingsOf(sections[i], g).map(m => cells(i, g.facultyId, m)));
  return {
    add(i, g) { all(i, g).forEach(c => at.set(c, i)); },
    remove(i, g) { all(i, g).forEach(c => { if (at.get(c) === i) at.delete(c); }); },
    // meeting m ({ start, halves, roomId }) of class i could be taught by facultyId: teacher, room and students all free
    free: (i, facultyId, m) => cells(i, facultyId, m).every(c => !at.has(c)),
    teacherFree(facultyId, m) {
      for (let t = m.start, end = endOf(m.start, m.halves); t < end; t++) if (at.has("f" + facultyId + "@" + t)) return false;
      return true;
    },
    holders: (i, g) => new Set(all(i, g).filter(c => at.has(c)).map(c => at.get(c))),
  };
}
// placeFor(board, sections, i, fac, roomIds, starts): class i's place taught by `fac`, around what the board holds: the
// first free start of its lab (or only meeting) with the first suitable room free then, and for a class with both the
// first free lecture start that does not overlap it. starts(need, isFirst) gives each need's starts, best first.
// null: there is none.
function placeFor(board, sections, i, fac, roomIds, starts) {
  const needs = needsOf(sections[i]);
  if (!needs.length) return null;
  const ok = (t, n, roomId) => fits(t, n.halves) && !blockedAt(fac, t, n.halves) && board.free(i, fac.id, { start: t, halves: n.halves, roomId });
  const two = needs.length > 1, main = needs[needs.length - 1];
  const lectures = two ? starts(needs[0], true).filter(t => ok(t, needs[0], ONLINE_ROOM_ID)) : [];
  if (two && !lectures.length) return null;
  for (const t of starts(main, !two)) {
    const roomId = roomIds.find(r => ok(t, main, r));
    if (roomId === undefined) continue;
    if (!two) return geneFor(needs, fac.id, roomId, [t]);
    const lecture = lectures.find(l => !overlaps(l, needs[0].halves, t, main.halves));
    if (lecture !== undefined) return geneFor(needs, fac.id, roomId, [lecture, t]);
  }
  return null;
}
// ---------------------------------------------------------------------
// randomGene(faculty, rooms, timeSlots, section)
// Makes one random assignment for a section. It only picks from
// QUALIFIED faculty and VALID rooms, so randomness never breaks those two
// rules; the times are random (on the hour, or ending at 8:30 PM), which is
// where double-bookings can appear (the GA then works to remove them).
// If nobody/nowhere qualifies, or a meeting fits no day, it returns -1 placeholders.
// ---------------------------------------------------------------------
// A section with a FIXED day/period (section.fixedSlotId) always starts its first meeting there.
function randomGene(faculty, rooms, timeSlots, section) {
  const qf = qualifiedFaculty(faculty, section), qr = validRooms(rooms, section);
  if (!qf.length || !qr.length || !fitsTheDay(section)) return { facultyId: -1, roomId: -1, slotId: -1 };
  const needs = needsOf(section);
  const starts = needs.map((n, k) => (k === 0 && section.fixedSlotId != null ? startOfPeriod(section.fixedSlotId) : choice(startsFor(n.halves))));
  return geneFor(needs, choice(qf), choice(qr), starts);
}
// ---------------------------------------------------------------------
// greedySeed(faculty, rooms, timeSlots, sections)   — the CSP seed step
// Builds ONE schedule by walking through the sections in order. Each section
// goes to the qualified teacher with the most room left (byRoomForUnits:
// teachers who can take it without going over their maximum hours first,
// least loaded first). Each meeting (lecture, then lab) takes the start when
// that teacher is free and available, the section (its students) has no other
// class and, for a lab, a suitable room is free, that spreads the week best: an
// exact period the teacher prefers, then a day they prefer, then the day this section has the fewest meetings
// on, then the day this teacher has the fewest on, then the period of the day
// (P1 7:00 AM to P9 7:00 PM) with the fewest meetings so far across the week,
// then the start with the fewest meetings school-wide, then the earliest. This respects the
// hard constraints wherever possible and spreads the teaching load and the
// classes over the whole week and the whole day, giving the GA a strong
// starting individual. (Taking the first free time instead put most classes on
// Monday mornings, often a teacher's six in a row.)
// Online classes never compete for rooms, so only the teacher is checked.
// If a section cannot be placed without a clash, it falls back to a
// random gene and lets the GA repair it later.
// keep[i] (optional): a gene that stays as it is; its teacher, room, time and hours are taken before any other class.
// ---------------------------------------------------------------------
function greedySeed(faculty, rooms, timeSlots, sections, keep) {
  const board = makeBoard(sections, rooms);          // what is taken, to avoid double-booking
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const load = {};                                   // hours given to each teacher so far
  const placedCount = {};                            // meetings so far per section-day ("s…"), teacher-day ("f…"),
                                                     // period of the day across the week ("p…") and start ("t…")
  const count = k => placedCount[k] || 0, add = k => { placedCount[k] = count(k) + 1; };
  const genes = [];
  // The classes fewest teachers can take (qualified, with a maximum that holds the class) go first, the bigger first: a
  // 15-hour laboratory only a few full-timers can teach is not left until every one of them is full (2026-12-12).
  const can = sec => qualifiedFaculty(faculty, sec).filter(id => facultyById[id].maxUnits >= hoursOf(sec)).length;
  // A class with a fixed day/period has one possible time: it goes before everything, or a class placed earlier can take it (2026-12-17).
  const order = sections.map((sec, i) => ({ i, fixed: sec.fixedSlotId != null ? 0 : 1, can: can(sec), hours: hoursOf(sec) }))
    .sort((a, b) => a.fixed - b.fixed || a.can - b.can || b.hours - a.hours || a.i - b.i);
  // Records class i at `g` as taken, for the classes placed after it.
  const occupy = (i, g) => {
    const sec = sections[i], skey = keyOf(sec);
    board.add(i, g);
    meetingsOf(sec, g).forEach(m => {
      const day = DAYS[Math.floor(m.start / HALVES)];
      add("p" + periodOfStart(m.start) % PERIODS);
      if (skey !== null) add("s" + skey + "|" + day);
      add("f" + g.facultyId + "|" + day);
      add("t" + m.start);
    });
    load[g.facultyId] = (load[g.facultyId] || 0) + hoursOf(sec);
  };
  (keep || []).forEach((g, i) => { if (g) { genes[i] = g; if (hasPlace(g)) occupy(i, g); } });
  for (const { i } of order) {
    if (genes[i]) continue;                            // kept
    const sec = sections[i], skey = keyOf(sec);
    const teachers = qualifiedFaculty(faculty, sec).sort(byRoomForUnits(load, facultyById, hoursOf(sec)));
    const qr = validRooms(rooms, sec);
    let placed = null;
    for (const fid of teachers) {
      const fac = facultyById[fid], preferred = fac.preferredDays || [], preferredSlots = fac.preferredTimeSlotIds || [];
      const rank = t => {
        const day = DAYS[Math.floor(t / HALVES)];
        return [preferredSlots.includes(periodOfStart(t)) ? 0 : 1, preferred.includes(day) ? 0 : 1, skey !== null ? count("s" + skey + "|" + day) : 0,
          count("f" + fid + "|" + day), count("p" + periodOfStart(t) % PERIODS), count("t" + t)];
      };
      // best start first; a section with a fixed day/period only tries it for its first meeting
      const starts = (need, isFirst) => (isFirst && sec.fixedSlotId != null ? [startOfPeriod(sec.fixedSlotId)] : sortedBy(startsFor(need.halves), rank));
      placed = placeFor(board, sections, i, fac, qr, starts);
      if (placed) break;
    }
    if (placed) {
      genes[i] = placed;
      occupy(i, placed);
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
// canBePlaced(faculty, rooms, section): is there at least one qualified teacher AND one suitable room (or online) for
// this section, and can its meetings fit a day (and start at its fixed time)? If not, no schedule can ever place it.
function canBePlaced(faculty, rooms, section) {
  return qualifiedFaculty(faculty, section).length > 0 && validRooms(rooms, section).length > 0 && fitsTheDay(section);
}
// faults(sec, g, meetings, fac, room): the rules one class breaks by itself (double-bookings need the others: clashes),
// as [{ rule, ...details }], rule being the name of its count in countViolations. unavailable is one per class: why says
// "unavailable" (marked), "teachingTime" (outside: true), "elsewhere" (busy for another department) or "late" (past 8:30 PM).
function faults(sec, g, meetings, fac, room) {
  const out = [];
  if (!fac || !fac.specializations.includes(sec.requiredSpecialization)) out.push({ rule: "unqualified", facultyId: g.facultyId });
  for (const m of meetings) {
    const why = !fits(m.start, m.halves) ? "late" : blockedAt(fac, m.start, m.halves);
    if (why) { out.push({ rule: "unavailable", facultyId: g.facultyId, start: m.start, halves: m.halves, why, outside: why === "teachingTime" }); break; }
  }
  for (const m of meetings) {                        // a room another department holds then (room.busy)
    const held = m.roomId !== ONLINE_ROOM_ID && room && (room.busy || []).find(b => overlaps(m.start, m.halves, b.start, b.halves));
    if (held) {
      const start = Math.max(m.start, held.start);
      out.push({ rule: "roomConflicts", roomId: m.roomId, start, halves: Math.min(endOf(m.start, m.halves), endOf(held.start, held.halves)) - start });
    }
  }
  if (sec.fixedSlotId != null) {                     // the first meeting is the one with the fixed time
    const needs = needsOf(sec), first = needs.length > 1 ? g.lectureSlotId : g.slotId;
    if (first >= 0 && first !== startOfPeriod(sec.fixedSlotId)) out.push({ rule: "fixedSlot", start: first, halves: needs[0].halves });
  }
  if (isOnline(sec)) {
    if (g.roomId !== ONLINE_ROOM_ID) out.push({ rule: "roomTypeMismatch", roomId: g.roomId });   // online class wrongly given a room
  } else {
    if (!room || room.type !== sec.roomTypeRequired) out.push({ rule: "roomTypeMismatch", roomId: g.roomId });
    if (room && room.capacity < sec.enrolledStudents) out.push({ rule: "capacityViol", roomId: g.roomId });
  }
  return out;
}
// book(booked, sec, g, meetings, i): each meeting of class i under its teacher ("f…"), its room unless online ("r…") and
// its section ("s…"), for clashes().
function book(booked, sec, g, meetings, i) {
  const key = keyOf(sec);
  const put = (k, who, m) => {
    const entry = { i, who, start: m.start, halves: m.halves }, list = booked.get(k);
    if (list) list.push(entry); else booked.set(k, [entry]);
  };
  meetings.forEach(m => {
    put("f" + g.facultyId, g.facultyId, m);
    if (m.roomId !== ONLINE_ROOM_ID) put("r" + m.roomId, m.roomId, m);
    if (key !== null) put("s" + key, null, m);
  });
}
const CLASH_RULES = { f: "facultyConflicts", r: "roomConflicts", s: "sectionConflicts" };
// clashes(list): the double-bookings among one teacher's, room's or section's meetings: those that overlap one another,
// chained, each as { indices, count (meetings too many), start, halves (the time the first two share) }.
function clashes(list) {
  if (list.length < 2) return [];
  list.sort((a, b) => a.start - b.start || a.i - b.i);
  const out = [];
  let group = [list[0]], end = endOf(list[0].start, list[0].halves);
  const close = () => {
    if (group.length < 2) return;
    const [a, b] = group;
    out.push({ indices: Array.from(new Set(group.map(x => x.i))), count: group.length - 1,
      start: b.start, halves: Math.min(endOf(a.start, a.halves), endOf(b.start, b.halves)) - b.start });
  };
  for (let k = 1; k < list.length; k++) {
    const m = list[k];
    if (m.start < end) { group.push(m); end = Math.max(end, endOf(m.start, m.halves)); }
    else { close(); group = [m]; end = endOf(m.start, m.halves); }
  }
  close();
  return out;
}
function countViolations(faculty, rooms, sections, timeSlots, genes) {
  // Lookup tables so we can find a faculty member / room by id quickly.
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const n = { facultyConflicts: 0, roomConflicts: 0, sectionConflicts: 0, unqualified: 0, unavailable: 0, roomTypeMismatch: 0, capacityViol: 0, fixedSlot: 0, unplaceable: 0 };
  let unscheduled = 0, waiting = 0;
  const booked = new Map();                          // teacher, room and section -> their meetings
  const unitsPerFaculty = {};
  faculty.forEach(f => unitsPerFaculty[f.id] = 0);
  genes.forEach((g, i) => {
    const sec = sections[i], meetings = sec ? meetingsOf(sec, g) : [];
    // A class without all its meetings. If it COULD be placed, it is new or has a lecture still to be placed (waiting),
    // or an admin removed it on purpose (both tracked separately, not a conflict). If it cannot be placed at all (no
    // qualified teacher / no big-enough lab / too long), that IS a problem to report.
    if (!sec || !meetings.length || meetings.length < needsOf(sec).length) {
      if (sec && !canBePlaced(faculty, rooms, sec)) n.unplaceable++; else if (g.isNew || meetings.length) waiting++; else unscheduled++;
      if (!meetings.length) return;
    }
    book(booked, sec, g, meetings, i);
    const fac = facultyById[g.facultyId];
    faults(sec, g, meetings, fac, roomById[g.roomId]).forEach(f => { n[f.rule]++; });
    if (fac && fac.specializations.includes(sec.requiredSpecialization)) unitsPerFaculty[fac.id] += hoursOf(sec);
  });
  booked.forEach((list, key) => { clashes(list).forEach(c => { n[CLASH_RULES[key[0]]] += c.count; }); });
  // overload: the hours over the teachers' maximums; overloaded: how many teachers are over (one conflict each).
  const overload = faculty.reduce((s, f) => s + Math.max(0, unitsPerFaculty[f.id] - f.maxUnits), 0);
  const overloaded = faculty.filter(f => unitsPerFaculty[f.id] > f.maxUnits).length;
  const total = Object.values(n).reduce((a, b) => a + b, overloaded);
  return Object.assign(n, { overloaded, overload, unscheduled, waiting, total });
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
// Conflict Detection can name them: { rule, indices, count, facultyId, roomId, start, halves, outside, why }. rule is the
// name of the count in countViolations, and a rule's counts add up to it (three classes of one teacher at one time: one
// entry, count 2). start and halves are a meeting's time (for a double-booking, the time shared); why and outside: faults.
function listConflicts(faculty, rooms, sections, timeSlots, genes) {
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const out = [], booked = new Map();
  genes.forEach((g, i) => {
    const sec = sections[i], meetings = sec ? meetingsOf(sec, g) : [];
    if (sec && (!meetings.length || meetings.length < needsOf(sec).length) && !canBePlaced(faculty, rooms, sec)) out.push({ rule: "unplaceable", indices: [i], count: 1 });
    if (!meetings.length) return;
    book(booked, sec, g, meetings, i);
    faults(sec, g, meetings, facultyById[g.facultyId], roomById[g.roomId]).forEach(f => out.push(Object.assign({ indices: [i], count: 1 }, f)));
  });
  booked.forEach((list, key) => {
    const who = key[0] === "f" ? { facultyId: list[0].who } : key[0] === "r" ? { roomId: list[0].who } : {};
    clashes(list).forEach(c => out.push(Object.assign({ rule: CLASH_RULES[key[0]] }, who, c)));
  });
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
// preferredDayCounts(genes, facultyById, timeSlots): of the placed meetings (a teacher and a time), how many are on a
// day their teacher prefers, and how many on another day. The fitness scores the first; Class Schedules shows both.
// Removed classes, unplaced ones and a deleted teacher's are in neither.
function preferredDayCounts(genes, facultyById, timeSlots) {
  let preferred = 0, other = 0;
  genes.forEach(g => {
    const fac = facultyById[g.facultyId];
    if (!fac) return;
    [g.lectureSlotId, g.slotId].forEach(t => {
      if (!(t >= 0)) return;
      if ((fac.preferredDays || []).includes(DAYS[Math.floor(t / HALVES)])) preferred++; else other++;
    });
  });
  return { preferred, other };
}
// preferredTimeSlotCounts(genes, facultyById): placed meeting starts matching each teacher's exact preferred periods.
function preferredTimeSlotCounts(genes, facultyById) {
  let preferred = 0, other = 0;
  genes.forEach(g => {
    const fac = facultyById[g.facultyId];
    if (!fac || !(fac.preferredTimeSlotIds || []).length) return;
    [g.lectureSlotId, g.slotId].forEach(t => {
      if (!(t >= 0)) return;
      if ((fac.preferredTimeSlotIds || []).includes(periodOfStart(t))) preferred++; else other++;
    });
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
//           + (preferred-day share × 50)     honour faculty day preferences (each meeting counts)
//           + (preferred-slot share × 75)    honour exact preferred periods (only teachers who set them count)
//           - (average empty seats × 0.5)    don't waste big rooms on small classes
//   UPDATE mode only (repairSchedule), for each re-placed class:
//           - stability: teacher changed 20, room changed 3, time changed 1
//           + placementRank × 120 when it keeps its teacher (its old time, then
//             preferred exact periods, then preferred days)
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
  const days = preferredDayCounts(genes, facultyById, timeSlots);
  const prefScore = days.preferred / (days.preferred + days.other || 1);
  const exactSlots = preferredTimeSlotCounts(genes, facultyById);
  const slotPrefScore = exactSlots.preferred / (exactSlots.preferred + exactSlots.other || 1);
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
  //    order the update's own search uses, so the polish cannot undo that order.
  let changePenalty = 0, placementScore = 0;
  if (opts.anchorGenes && opts.mutableIndices) {
    opts.mutableIndices.forEach(i => {
      const a = opts.anchorGenes[i], g = genes[i];
      if (g.facultyId !== a.facultyId) changePenalty += 20;
      if (g.roomId !== a.roomId) changePenalty += 3;
      if (g.slotId !== a.slotId) changePenalty += 1;
      if (g.lectureSlotId !== a.lectureSlotId) changePenalty += 1;
      if (a.facultyId !== -1 && g.facultyId === a.facultyId) {
        const fac = facultyById[g.facultyId];
        placementScore += PLACEMENT_STEP * (placementRank(fac, g.slotId, a.slotId) + placementRank(fac, g.lectureSlotId, a.lectureSlotId));
      }
    });
  }
  return -hardPenalty - v.overload * OVERLOAD_PENALTY - variance * 2.0 + prefScore * 50.0 + slotPrefScore * 75.0 - avgWaste * 0.5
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
//   keepGenes      (Full Regenerate while some departments have approved) a gene for each class that stays,
//                  null for each to build again: the start is built around the kept ones.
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
  // UPDATE mode, or keepGenes: only these gene positions may change (null = all may change).
  const kept = opts.keepGenes || null;
  const mutable = kept ? sections.map((_, i) => i).filter(i => !kept[i]) : opts.mutableIndices || null;
  const mutableSet = mutable ? new Set(mutable) : null;
  const allIdx = sections.map((_, i) => i);
  const fitOpts = { anchorGenes: opts.anchorGenes, mutableIndices: mutable };
  const n = sections.length;
  if (n === 0) return { genes: [], fitness: 0, convergence: [], violations: countViolations(faculty,rooms,sections,timeSlots,[]), feasible: true };

  // --- Step 1: initial population ---
  // Each "individual" is { genes: [...], fit: score }.
  let population = [];
  const seedGenes = opts.seedGenes ? opts.seedGenes.slice() : greedySeed(faculty, rooms, timeSlots, sections, kept);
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
//   Pass 1: a class missing a meeting (its units changed), or breaking a rule
//           by itself (teacher unqualified or unavailable, wrong room/too
//           small, fixed time not respected, a meeting outside the day).
//   Pass 2: double-bookings (a teacher, a room or a section's students in two
//           meetings at once, or the class's own lecture and lab). When two
//           classes clash, the first one keeps its place and only the later one
//           is marked, so we move as few as possible.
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
    if (!hasPlace(g)) return;
    const sec = sections[i];
    // missing a meeting (its lab units changed), or breaking a rule by itself
    if (!isPlaced(sec, g) || faults(sec, g, meetingsOf(sec, g), facultyById[g.facultyId], roomById[g.roomId]).length) bad.add(i);
  });
  const board = makeBoard(sections);
  genes.forEach((g, i) => {
    if (bad.has(i) || !hasPlace(g)) return;
    const [a, b] = meetingsOf(sections[i], g);
    if ((b && overlaps(a.start, a.halves, b.start, b.halves)) || board.holders(i, g).size) bad.add(i);
    else board.add(i, g);
  });
  const staying = genes.map((g, i) => (bad.has(i) ? { facultyId: -1, roomId: -1, slotId: -1 } : g));
  overMaximum(faculty, sections, staying).forEach(o => o.indices.forEach(i => bad.add(i)));
  return bad;
}

// ---------------------------------------------------------------------
// whyNotAt(faculty, rooms, sections, timeSlots, genes, i, facultyId, start)
// What stops class i, taught by `facultyId`, from having its first meeting at `start` (a half-hour number), given
// where every OTHER class is in `genes`? Returns a list, empty when nothing does:
//   { kind: "tooLong" }          the meeting would end after 8:30 PM
//   { kind: "unavailable" }      the teacher marked part of that time unavailable
//   { kind: "teachingTime", times }  part of it is outside the teacher's teaching time
//                                (times: the ones they teach in, e.g. ["Evening"])
//   { kind: "elsewhere" }        the teacher teaches for another department then
//   { kind: "fixed" }            the subject has a fixed day/period, and this is not its start
//   { kind: "teacher", index }   the teacher already teaches class `index` then
//   { kind: "section", index }   the class's section already has class `index` then
//   { kind: "room" }             a class with only a lab, and every suitable lab is taken then
// The app uses it to explain why a class cannot be at its fixed time.
// ---------------------------------------------------------------------
function whyNotAt(faculty, rooms, sections, timeSlots, genes, i, facultyId, start) {
  const sec = sections[i], fac = faculty.find(f => f.id === facultyId), needs = sec ? needsOf(sec) : [], out = [];
  if (!needs.length) return out;
  const halves = needs[0].halves;
  const others = [];                         // the other classes' meetings at that time, with their class
  genes.forEach((g, k) => {
    if (k !== i && sections[k]) meetingsOf(sections[k], g).forEach(m => { if (overlaps(start, halves, m.start, m.halves)) others.push({ k, facultyId: g.facultyId, roomId: m.roomId }); });
  });
  if (!fits(start, halves)) out.push({ kind: "tooLong" });
  if (fac) {
    if (blockedAt({ unavailableSlotIds: fac.unavailableSlotIds }, start, halves)) out.push({ kind: "unavailable" });
    if (blockedAt({ teachingTimes: fac.teachingTimes }, start, halves)) out.push({ kind: "teachingTime", times: fac.teachingTimes.slice() });
    if (blockedAt({ busy: fac.busy }, start, halves)) out.push({ kind: "elsewhere" });
  }
  if (sec.fixedSlotId != null && startOfPeriod(sec.fixedSlotId) !== start) out.push({ kind: "fixed" });
  const t = others.find(o => o.facultyId === facultyId);
  if (t) out.push({ kind: "teacher", index: t.k });
  const key = keyOf(sec);
  const s = key === null ? undefined : others.find(o => keyOf(sections[o.k]) === key);
  if (s) out.push({ kind: "section", index: s.k });
  const held = r => (rooms.find(x => x.id === r).busy || []).some(b => overlaps(start, halves, b.start, b.halves));   // by another department
  if (needs.length === 1 && !isOnline(sec) && !validRooms(rooms, sec).some(r => !held(r) && !others.some(o => o.roomId === r))) out.push({ kind: "room" });
  return out;
}

// ---------------------------------------------------------------------
// suggestTeachers(faculty, sections, genes, index, times, busy) -> [{ id, ok, problem, over, prefers, hours, max, reason }]
// The AI's suggestions in Edit Assignment (panel revision, 2026-12-12): the teachers qualified for class `index`, best
// first, by the GA's own rules for that class at `times` ({ slotId, lectureSlotId }, as in its gene; null when none is
// chosen):
//   1. free then: no other class of theirs then, not busy for another department (busy: a Dean's or Program Chair's
//      list of other departments' meetings, { facultyId, slotId, halves }), not marked unavailable, within their
//      teaching time (`problem` says which);
//   2. within their maximum hours with this class (`over` when not);
//   3. a day they prefer (`prefers`, the lab's day, or the only meeting's);
//   4. the lighter load, as a share of their maximum. Ties keep the list's order.
// hours: what they teach now without class `index` (a shared teacher's hours elsewhere included). ok: free and not over.
// ---------------------------------------------------------------------
function suggestTeachers(faculty, sections, genes, index, times, busy) {
  const sec = sections[index], add = hoursOf(sec), hours = {};
  const mine = times ? meetingsOf(sec, { facultyId: 0, roomId: 0, slotId: times.slotId, lectureSlotId: times.lectureSlotId }) : [];
  faculty.forEach(f => { hours[f.id] = f.unitsElsewhere || 0; });
  genes.forEach((g, i) => { if (i !== index && g.facultyId in hours && sections[i]) hours[g.facultyId] += hoursOf(sections[i]); });
  const clash = (start, halves) => mine.some(m => overlaps(m.start, m.halves, start, halves));
  const teachesThen = id => genes.some((g, i) => i !== index && g.facultyId === id && sections[i] && meetingsOf(sections[i], g).some(m => clash(m.start, m.halves)));
  const share = s => s.hours / Math.max(1, s.max);
  const day = mine.length ? DAYS[Math.floor(mine[mine.length - 1].start / HALVES)] : null;
  return qualifiedFaculty(faculty, sec).map(id => {
    const f = faculty.find(x => x.id === id), max = f.maxUnits, h = hours[id], days = f.preferredDays || [], preferredSlots = f.preferredTimeSlotIds || [];
    const blocked = part => mine.some(m => blockedAt(part, m.start, m.halves));
    const problem = !mine.length ? null
      : teachesThen(id) ? "Teaches another class at this time"
      : (busy || []).some(b => b.facultyId === id && clash(b.slotId, b.halves)) ? "Teaches for another department at this time"
      : blocked({ unavailableSlotIds: f.unavailableSlotIds }) ? "Can't teach at this time"
      : blocked({ teachingTimes: f.teachingTimes }) ? "Teaches only in the " + f.teachingTimes.join(" and ")
      : null;
    const over = h + add > max;
    const slotPreferenceCount = mine.filter(m => preferredSlots.includes(periodOfStart(m.start))).length;
    const prefers = day && days.length < DAYS.length && days.includes(day) ? DAY_NAMES[day] : "";   // all days: no preference
    const reason = problem || [mine.length ? "Free at this time" : "", h + " of " + max + " hours", over ? "over the maximum with this class" : "",
      slotPreferenceCount ? "matches preferred time" + (slotPreferenceCount > 1 ? "s" : "") : "", prefers ? "prefers " + prefers : ""].filter(Boolean).join(" · ");
    return { id, ok: !problem && !over, problem, over, prefers: !!prefers, preferredSlots: slotPreferenceCount, hours: h, max, reason };
  }).sort((a, b) => !!a.problem - !!b.problem || a.over - b.over || b.preferredSlots - a.preferredSlots || b.prefers - a.prefers || share(a) - share(b));
}

// ---------------------------------------------------------------------
// repairSchedule(faculty, rooms, sections, timeSlots, currentGenes, opts)
// UPDATE mode — used when something under the current schedule changes (a teacher's times, a removed room, a new subject, a fixed time).
//   1. Find the classes that now break a rule (findConflictingIndices).
//      If none, the schedule is returned unchanged.
//   2. Everything else is FROZEN: its teacher/room/time is treated as taken.
//   3. Greedy repair: for each affected class, try the SAME teacher first (at
//      one of their free, available times, in placementRank order: its old time
//      if still allowed, their preferred exact periods, preferred days, then the rest), then other qualified teachers who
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

  // Step 2: the board holds who has which teacher, room and section half hour; load, each teacher's hours.
  const cur = genes.slice();        // working copy of the schedule
  let board = makeBoard(sections, rooms);
  const load = {};
  faculty.forEach(f => { load[f.id] = 0; });
  function occupy(k, g) {
    cur[k] = g;
    board.add(k, g);
    load[g.facultyId] = (load[g.facultyId] || 0) + hoursOf(sections[k]);
  }
  function vacate(k) {
    const g = cur[k];
    board.remove(k, g);
    load[g.facultyId] = (load[g.facultyId] || 0) - hoursOf(sections[k]);
  }
  genes.forEach((g, i) => {       // frozen classes keep their places
    if (affectedSet.has(i) || !hasPlace(g)) return;
    occupy(i, g);   // (placeholders for new subjects are affected, so never occupy here)
  });

  // What to try for class i, best first: the class's current teacher first, then the teachers who still have room for
  // it (least loaded, as a share of their maximum, first); never a teacher it would take over their maximum. For each
  // teacher the starts of each meeting in placementRank order (its old start if still allowed, preferred exact periods,
  // preferred days, then the rest; ties in week order); the current room first. Times the teacher cannot teach are never used (placeFor).
  function teachersFor(i) {
    const sec = sections[i], old = genes[i], byRoom = byRoomForUnits(load, facultyById, hoursOf(sec));
    return qualifiedFaculty(faculty, sec).sort((a, b) =>
      (a === old.facultyId ? -1 : 0) - (b === old.facultyId ? -1 : 0) || byRoom(a, b))
      .filter(fid => load[fid] + hoursOf(sec) <= facultyById[fid].maxUnits);
  }
  const roomsFor = i => validRooms(rooms, sections[i]).sort((a, b) => (a === genes[i].roomId ? -1 : 0) - (b === genes[i].roomId ? -1 : 0));
  function startsOf(i, fac) {
    const sec = sections[i], old = genes[i], two = needsOf(sec).length > 1;
    return (need, isFirst) => {
      if (isFirst && sec.fixedSlotId != null) return [startOfPeriod(sec.fixedSlotId)];
      const was = two && need.kind === "lecture" ? old.lectureSlotId : old.slotId;
      return sortedBy(startsFor(need.halves, was), t => [-placementRank(fac, t, was)]);
    };
  }

  // Place class i in the first free place. Returns true if it fit.
  function placeFree(i) {
    const rids = roomsFor(i);
    for (const fid of teachersFor(i)) {
      const o = placeFor(board, sections, i, facultyById[fid], rids, startsOf(i, facultyById[fid]));
      if (o) { occupy(i, o); return true; }
    }
    return false;
  }

  // "Make room": when class i has no free place, try one that is blocked by up to three OTHER classes (holding the
  // teacher, the room and/or the section's students then), move those blockers to a free place of their own, then put
  // i in. If a blocker can't be moved, everything is put back exactly as it was.
  const bumped = new Set();
  function tryAt(i, o) {
    const blockers = board.holders(i, o);
    if (blockers.size > 3 || blockers.has(-1)) return false;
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
    return false;
  }
  function placeWithBump(i) {
    const needs = needsOf(sections[i]), main = needs[needs.length - 1], two = needs.length > 1, rids = roomsFor(i);
    for (const fid of teachersFor(i)) {
      const fac = facultyById[fid], starts = startsOf(i, fac);
      const usable = (need, isFirst) => starts(need, isFirst).filter(t => fits(t, need.halves) && !blockedAt(fac, t, need.halves));
      const lectures = two ? usable(needs[0], true) : [];
      for (const t of usable(main, !two)) {
        const apart = lectures.filter(l => !overlaps(l, needs[0].halves, t, main.halves));
        if (two && !apart.length) continue;
        // the lecture: the best one that is free, else the best one (its blockers move too)
        const lecture = two ? [apart.find(l => board.free(i, fid, { start: l, halves: needs[0].halves, roomId: ONLINE_ROOM_ID })) ?? apart[0]] : [];
        for (const rid of rids) if (tryAt(i, geneFor(needs, fid, rid, lecture.concat(t)))) return true;
      }
    }
    return false;
  }

  // Step 3: place each affected class in a free spot; if that fails, make room.
  const stuck = new Set();            // keepOthers: the classes that fit nowhere, and so keep their places
  if (opts.keepOthers) {
    // Each round places the affected classes around everything that stays, the stuck ones included;
    // when one more fits nowhere it stays too, and the round starts again.
    for (;;) {
      board = makeBoard(sections, rooms);
      faculty.forEach(f => { load[f.id] = 0; });
      genes.forEach((g, i) => {
        cur[i] = g;
        if ((!affectedSet.has(i) || stuck.has(i)) && hasPlace(g)) occupy(i, g);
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
    .filter(c => c.to.facultyId !== c.from.facultyId || c.to.roomId !== c.from.roomId || c.to.slotId !== c.from.slotId || c.to.lectureSlotId !== c.from.lectureSlotId);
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
// isLocked(schedule): an approved schedule is locked. What must still change (a new teacher, a new subject,
// someone who left) changes only its own classes; the app and the server ask this.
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
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const capacity = Object.fromEntries(rooms.map(r => [r.id, r.capacity]));
  const all = sections.map((s, i) => genes[i] || { facultyId: -1, roomId: -1, slotId: -1, isNew: true });   // a subject added later has no class yet
  const board = makeBoard(sections, rooms);           // every class's teacher, room and students, half hour by half hour
  const load = {};
  faculty.forEach(f => { load[f.id] = 0; });
  all.forEach((g, i) => {
    if (!hasPlace(g)) return;
    board.add(i, g);
    if (g.facultyId in load) load[g.facultyId] += hoursOf(sections[i]);
  });
  const before = load[me.id], max = Math.max(1, me.maxUnits);
  let mine = before;
  const picks = [], taken = new Set();
  const open = i => !taken.has(i) && all[i].facultyId !== me.id && me.specializations.includes(sections[i].requiredSpecialization);
  const roomFor = i => mine + hoursOf(sections[i]) <= me.maxUnits;
  // class i as it is now could be mine: each of its meetings fits a day, I can teach then and I teach nothing else then
  const free = i => meetingsOf(sections[i], all[i]).every(m => fits(m.start, m.halves) && !blockedAt(me, m.start, m.halves) && board.teacherFree(me.id, m));
  const liked = t => ((me.preferredDays || []).includes(DAYS[Math.floor(t / HALVES)]) ? 0 : 1);
  const byTime = (a, b) => liked(all[a].slotId) - liked(all[b].slotId) || all[a].slotId - all[b].slotId || a - b;
  const share = f => load[f.id] / Math.max(1, f.maxUnits);
  const waits = i => !hasPlace(all[i]) && (!!all[i].isNew || !canBePlaced(others, rooms, sections[i]));
  function take(i, to, why) {
    picks.push({ index: i, from: all[i], to, why });
    taken.add(i); mine += hoursOf(sections[i]);
    if (hasPlace(all[i]) && all[i].facultyId in load) load[all[i].facultyId] -= hoursOf(sections[i]);
    board.add(i, to);
  }
  const keepPlace = i => Object.assign({}, all[i], { facultyId: me.id });
  const index = sections.map((_, i) => i);
  // 1. classes nobody could teach
  index.filter(waits).forEach(i => {
    const s = sections[i];
    if (!open(i) || !roomFor(i)) return;
    const labs = validRooms(rooms, s).sort((a, b) => (capacity[a] || 0) - (capacity[b] || 0));
    const starts = (need, isFirst) => (isFirst && s.fixedSlotId != null ? [startOfPeriod(s.fixedSlotId)] : sortedBy(startsFor(need.halves), t => [liked(t)]));
    const place = placeFor(board, sections, i, me, labs, starts);
    if (place) take(i, place, "noTeacher");
  });
  // 2. classes whose teacher is gone
  index.filter(i => hasPlace(all[i]) && !facultyById[all[i].facultyId]).sort(byTime)
    .forEach(i => { if (open(i) && roomFor(i) && free(i)) take(i, keepPlace(i), "left"); });
  // 3. and 4.: the classes of a teacher that could be taken over now, best first
  const classesOf = f => index.filter(i => hasPlace(all[i]) && all[i].facultyId === f.id && open(i) && roomFor(i) && free(i)).sort(byTime);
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
    const inArea = index.filter(i => open(i) && (hasPlace(all[i]) || waits(i)));
    none = !inArea.length ? "area" : !inArea.some(roomFor) ? "full" : locked ? "locked"
      : !inArea.some(i => roomFor(i) && (!hasPlace(all[i]) || free(i))) ? "time" : "even";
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

// andList(["Mon", "Tue", "Wed"]) -> "Mon, Tue and Wed".
function andList(items) {
  return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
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
  buildTimeSlots, clockLabel, timeRangeLabel, halfHourRows, describeSlots, fullName, cleanIdNumber, idNumberKey, checkIdNumber, PLATFORMS, cleanCode, checkCode, codesOf, withCodes, sameButCodes, qualifiedFaculty, validRooms, canBePlaced, runGA, countViolations, averageUnits, generateSyntheticData, DAYS, PERIODS,
  SPECIALIZATIONS, EMPLOYMENT_STATUSES, MAX_HOURS, maxHoursOf, LAB_HOURS_PER_UNIT, labUnitsOf, hoursOf, hoursByTeacher, overMaximum, withinMaximums, noRoomFor,
  CALENDAR_DAYS, DAY_NAMES, ONLINE_ROOM_ID, isOnline, suggestTeachers,
  repairSchedule, findConflictingIndices, listConflicts, fitness, preferredDayCounts, preferredTimeSlotCounts, isLocked, giveClasses, withPicks, currentSchoolYear, schoolYearOptions,
  generateExpandedData, sectionKey, whyNotAt,
  upgradeSlotId, upgradeSlotList, TEACHING_TIMES, teachingTimeOf, canTeachAt,
  scheduleStage, dayText, shortWhen, loadSentence, andList, pageNumbers,
  HALVES, startOfPeriod, periodOfStart, fits, overlaps, timeOf, needsOf, meetingsOf, isPlaced, blockedAt, timeText, lanes,
};
