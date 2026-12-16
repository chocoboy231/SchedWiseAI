/* =====================================================================
   SchedWiseAI — engine tests  (tests/engine.test.js)
   ---------------------------------------------------------------------
   Tests for engine.js (the scheduling engine). No libraries are needed.

   RUN WITH NODE (from the repository folder):
       node tests/engine.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html

   The Genetic Algorithm uses random numbers, so the schedule tests check
   PROPERTIES of the result (no rule is broken, nothing moves that did not
   have to) rather than one exact timetable. A second, independent rule
   checker (`brokenRules`, below) is used on engine output, so the engine
   is not only graded by its own countViolations().
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../engine.js"); }   // engine.js sets window.SchedEngine
  const E = window.SchedEngine;

  // ---------------- tiny test runner ----------------
  const tests = [];
  function test(name, fn) { tests.push({ name, fn }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg || "values differ") + " — expected " + expected + ", got " + actual);
  }
  function show(line) {
    if (inNode) console.log(line);
    else { const el = document.getElementById("out"); if (el) el.textContent += line + "\n"; else console.log(line); }
  }

  // ---------------- small hand-made data ----------------
  const SLOTS = E.buildTimeSlots();
  // A period's number (0-53): what a teacher's can't-teach times and a fixed time are. A class's gene holds half-hour starts
  // instead (day x 27 + half hours after 7:00 AM since the real class lengths, 2026-12-14): slotAt("Wed", 2) is where Wed P2 begins.
  const periodAt = (day, period) => SLOTS.find(s => s.day === day && s.period === period).id;
  const slotAt = (day, period) => E.startOfPeriod(periodAt(day, period));
  const isEveningSlot = t => E.timeOf(t, 1).period > 6;                                          // 4:00 PM or later
  function sec(over) {
    return Object.assign({ requiredSpecialization: "Programming", roomTypeRequired: "laboratory", enrolledStudents: 30, units: 3,
      fixedSlotId: null, yearLevel: 1, semester: "1st Semester", program: "BSIT" }, over || {});
  }
  function mini() {
    return {
      faculty: [
        // maxUnits is in hours: a 3-unit laboratory class is 9 hours, a 3-unit online class 3 (E.hoursOf).
        { id: 0, name: "A", specializations: ["Programming"], maxUnits: 12, unavailableSlotIds: [], preferredDays: [] },
        { id: 1, name: "B", specializations: ["Networking"], maxUnits: 12, unavailableSlotIds: [], preferredDays: [] },
      ],
      rooms: [{ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }, { id: 1, name: "Lab 2", type: "laboratory", capacity: 20 }],
      sections: [sec(), sec({ requiredSpecialization: "Networking" }), sec({ roomTypeRequired: "online" })],
    };
  }
  function count(d, genes) { return E.countViolations(d.faculty, d.rooms, d.sections, SLOTS, genes); }
  // Clean schedule for mini(): a 9-hour lab block on Monday and another on Tuesday (both in Lab 1), and teacher A's online class
  // on Wednesday morning (6 half hours, P1-P2), so nothing clashes.
  const CLEAN = [{ facultyId: 0, roomId: 0, slotId: 0 }, { facultyId: 1, roomId: 0, slotId: 27 }, { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 54 }];
  const clone = g => g.map(x => Object.assign({}, x));

  // Independent rule checker: returns a list of strings, one per broken rule. It works out each class's meetings and the
  // half hours they cover itself, without the engine's meetingsOf: a lecture unit is 2 half hours online, a lab unit 6 in a
  // laboratory; a class with both meets twice (the lab at slotId, the lecture at lectureSlotId), and a gene's times are
  // half-hour starts (day x 27 + half hours after 7:00 AM).
  function brokenRules(d, genes) {
    const out = [], fb = {}, rb = {}, sb = {};
    const fById = Object.fromEntries(d.faculty.map(f => [f.id, f])), rById = Object.fromEntries(d.rooms.map(r => [r.id, r]));
    const periodOf = c => Math.floor(c / 27) * 9 + Math.floor((c % 27) / 3);                  // the period (0-53) a half hour is in
    const block = p => (p <= 3 ? "Morning" : p <= 6 ? "Afternoon" : "Evening");               // P1-P3, P4-P6, P7-P9
    genes.forEach((g, i) => {
      const s = d.sections[i], f = fById[g.facultyId];
      if (g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) return;          // manually removed
      const lab = s.labUnits != null ? s.labUnits : (s.roomTypeRequired === "laboratory" ? s.units : 0), lecture = s.units - lab, meets = [];
      if (lecture > 0) meets.push({ at: lab > 0 ? g.lectureSlotId : g.slotId, halves: lecture * 2 });
      if (lab > 0) meets.push({ at: g.slotId, halves: lab * 6 });
      if (!f || !f.specializations.includes(s.requiredSpecialization)) out.push("unqualified " + i);
      if (meets.some(m => !(m.at >= 0) || m.at % 27 + m.halves > 27)) { out.push("not-on-timetable " + i); return; }
      const cells = meets.flatMap(m => Array.from({ length: m.halves }, (_, k) => m.at + k)), once = [...new Set(cells)];
      if (f && cells.some(c => (f.unavailableSlotIds || []).includes(periodOf(c)))) out.push("unavailable " + i);
      if (f && (f.teachingTimes || []).length && cells.some(c => !f.teachingTimes.includes(block(periodOf(c) % 9 + 1)))) out.push("outside-teaching-time " + i);
      if (s.fixedSlotId != null && meets[0].at !== Math.floor(s.fixedSlotId / 9) * 27 + (s.fixedSlotId % 9) * 3) out.push("fixed " + i);
      if (once.length < cells.length) out.push("own-overlap " + i);                       // the lecture and the lab at once
      if (lab > 0) {
        const r = rById[g.roomId], labCells = Array.from({ length: lab * 6 }, (_, k) => g.slotId + k);
        if (!r || r.type !== "laboratory") out.push("room-type " + i);
        else if (r.capacity < s.enrolledStudents) out.push("capacity " + i);
        if (labCells.some(c => rb[g.roomId + "@" + c])) out.push("room-clash " + i);
        labCells.forEach(c => { rb[g.roomId + "@" + c] = true; });
      } else if (g.roomId !== E.ONLINE_ROOM_ID) out.push("online-room " + i);
      if (once.some(c => fb[g.facultyId + "@" + c])) out.push("teacher-clash " + i);
      once.forEach(c => { fb[g.facultyId + "@" + c] = true; });
      // One section's students cannot attend two classes at once (same program, section, semester and school year).
      if (String(s.sectionName || "").trim()) {
        const sk = [s.program, s.sectionName, s.semester, s.schoolYear].map(x => String(x || "").trim().toLowerCase()).join("|") + "@";
        if (once.some(c => sb[sk + c])) out.push("section-clash " + i);
        once.forEach(c => { sb[sk + c] = true; });
      }
    });
    // Nobody teaches more hours than their maximum (a rule since 2026-12-12).
    d.faculty.forEach(f => {
      const hours = genes.reduce((t, g, i) => (g.facultyId === f.id && g.roomId !== -1 && g.slotId !== -1 && f.specializations.includes(d.sections[i].requiredSpecialization) ? t + E.hoursOf(d.sections[i]) : t), 0);
      if (hours > f.maxUnits) out.push("over-maximum " + f.id);
    });
    return out;
  }
  const GA = { generations: 60, popSize: 30 };

  // ====================================================================
  // 1. TIME SLOTS AND LOOKUPS
  // ====================================================================
  test("buildTimeSlots: 6 days x 9 periods, ids 0..53, no Sunday, the last class ends at 8:30 PM", () => {
    eq(E.PERIODS, 9);
    eq(SLOTS.length, 54);
    SLOTS.forEach((s, i) => eq(s.id, i, "slot id order"));
    assert(SLOTS.every(s => E.DAYS.includes(s.day)) && !SLOTS.some(s => s.day === "Sun"), "unexpected day");
    eq(SLOTS[0].label, "Mon 7:00-8:30 AM");
    eq(SLOTS[3].label, "Mon 11:30 AM-1:00 PM", "a period across noon shows AM and PM");
    eq(SLOTS[5].label, "Mon 2:30-4:00 PM", "period 6 ends at 4:00 PM");
    eq(SLOTS[6].label, "Mon 4:00-5:30 PM", "period 7 is the first evening period");
    eq(SLOTS[7].label, "Mon 5:30-7:00 PM");
    eq(SLOTS[8].label, "Mon 7:00-8:30 PM", "period 9 is the last");
    eq(SLOTS[10].time, "8:30-10:00 AM", "the time without the day");
    eq(SLOTS[0].start, 7 * 60, "period 1 starts at 7:00 AM");
    eq(SLOTS[8].end, 20 * 60 + 30, "period 9 ends at 8:30 PM");
    eq(SLOTS[9].label, "Tue 7:00-8:30 AM", "each day has nine periods");
    eq(SLOTS[45].day, "Sat", "Saturday follows Friday");
    eq(SLOTS[53].label, "Sat 7:00-8:30 PM");
  });

  test("timeRangeLabel: one AM/PM when both times share it, both when the range crosses noon", () => {
    eq(E.timeRangeLabel(7 * 60, 8 * 60 + 30), "7:00-8:30 AM");
    eq(E.timeRangeLabel(10 * 60, 11 * 60 + 30), "10:00-11:30 AM");
    eq(E.timeRangeLabel(11 * 60 + 30, 13 * 60), "11:30 AM-1:00 PM");
    eq(E.timeRangeLabel(14 * 60 + 30, 16 * 60), "2:30-4:00 PM");
    eq(E.timeRangeLabel(19 * 60, 20 * 60 + 30), "7:00-8:30 PM");
  });

  test("clockLabel: 12-hour times with AM and PM", () => {
    eq(E.clockLabel(7 * 60), "7:00 AM");
    eq(E.clockLabel(11 * 60 + 30), "11:30 AM");
    eq(E.clockLabel(12 * 60), "12:00 PM", "noon");
    eq(E.clockLabel(12 * 60 + 30), "12:30 PM");
    eq(E.clockLabel(13 * 60), "1:00 PM");
    eq(E.clockLabel(16 * 60), "4:00 PM");
  });

  test("halfHourRows: the weekly grid has a row every 30 minutes from 7:00 AM to 8:00 PM, three per period", () => {
    const rows = E.halfHourRows();
    eq(rows.length, 27, "rows from 7:00 AM to 8:30 PM");
    rows.forEach((r, i) => { eq(r.minutes, 7 * 60 + 30 * i, "row " + i + " start"); eq(r.label, E.clockLabel(r.minutes), "row " + i + " label"); });
    eq(rows.slice(0, 4).map(r => r.label).join(", "), "7:00 AM, 7:30 AM, 8:00 AM, 8:30 AM");
    eq(rows[rows.length - 1].label, "8:00 PM", "the last row starts at 8:00 PM");
    for (let p = 1; p <= E.PERIODS; p++) {
      const own = rows.filter(r => r.period === p);
      eq(own.length, 3, "period " + p + " covers three rows");
      assert(own[0].first && !own[1].first && !own[2].first, "only the first row of period " + p + " is marked first");
      // The period's first row starts when its time slot starts (Mon 8:30-10:00 AM -> the 8:30 AM row).
      eq(own[0].minutes, SLOTS.find(s => s.day === "Mon" && s.period === p).start, "period " + p + " starts with its time slot");
    }
  });

  test("upgradeSlotId: a time saved when days had six periods keeps its day and period", () => {
    eq(E.upgradeSlotId(0, 6), 0, "Mon P1");
    eq(E.upgradeSlotId(5, 6), 5, "Mon P6");
    eq(E.upgradeSlotId(6, 6), 9, "Tue P1 was 6, is now 9");
    eq(SLOTS[E.upgradeSlotId(12, 6)].label, "Wed 7:00-8:30 AM", "Wed P1");
    eq(SLOTS[E.upgradeSlotId(35, 6)].label, "Sat 2:30-4:00 PM", "Sat P6, the last old slot");
    eq(E.upgradeSlotId(-1, 6), -1, "'not assigned' stays -1");
    eq(E.upgradeSlotId(20, 9), 20, "already nine periods: unchanged");
  });

  test("upgradeSlotList: a whole old day becomes the whole new day, a part stays a part", () => {
    const oldThursday = [18, 19, 20, 21, 22, 23];                             // Thu P1-P6 with six periods
    eq(JSON.stringify(E.upgradeSlotList(oldThursday, 6)), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9].map(p => periodAt("Thu", p))), "all of Thursday");
    eq(JSON.stringify(E.upgradeSlotList([6, 7, 30], 6)), JSON.stringify([periodAt("Tue", 1), periodAt("Tue", 2), periodAt("Sat", 1)]), "single periods keep day and period");
    eq(JSON.stringify(E.upgradeSlotList([], 6)), "[]");
    eq(JSON.stringify(E.upgradeSlotList([periodAt("Mon", 8)], 9)), JSON.stringify([periodAt("Mon", 8)]), "already nine periods: unchanged");
  });

  test("qualifiedFaculty returns only teachers with the required specialization", () => {
    const d = mini();
    assert(JSON.stringify(E.qualifiedFaculty(d.faculty, d.sections[0])) === "[0]");
    assert(JSON.stringify(E.qualifiedFaculty(d.faculty, d.sections[1])) === "[1]");
    eq(E.qualifiedFaculty(d.faculty, sec({ requiredSpecialization: "AI/ML" })).length, 0);
  });

  test("validRooms: online classes use no room; labs must be big enough", () => {
    const d = mini();
    assert(JSON.stringify(E.validRooms(d.rooms, d.sections[2])) === JSON.stringify([E.ONLINE_ROOM_ID]));
    assert(JSON.stringify(E.validRooms(d.rooms, sec({ enrolledStudents: 30 }))) === "[0]", "30 students fit only the 40-seat lab");
    assert(JSON.stringify(E.validRooms(d.rooms, sec({ enrolledStudents: 15 }))) === "[0,1]");
    eq(E.validRooms(d.rooms, sec({ enrolledStudents: 99 })).length, 0);
  });

  // ====================================================================
  // 2. RULE CHECKER (countViolations / findConflictingIndices)
  // ====================================================================
  test("countViolations: a clean schedule has no violations", () => {
    const v = count(mini(), CLEAN);
    eq(v.total, 0); eq(v.overload, 0); eq(v.unscheduled, 0);
  });

  test("countViolations: teacher double-booking (3 classes in one slot = 2 conflicts)", () => {
    const d = mini(); d.sections = [sec({ roomTypeRequired: "online" }), sec({ roomTypeRequired: "online" }), sec({ roomTypeRequired: "online" })];
    const same = [0, 1, 2].map(() => ({ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 4 }));   // one teacher, one time, three classes
    eq(count(d, same).facultyConflicts, 2);
    const two = same.slice(); two[2] = { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 10 };   // 3 hours (6 half hours) from 4 end at 10: back to back is no clash
    eq(count(d, two).facultyConflicts, 1);
  });

  test("countViolations: room double-booking, but online classes may share a time", () => {
    const d = mini();
    const clash = clone(CLEAN); clash[1] = { facultyId: 1, roomId: 0, slotId: 0 };          // same lab, same slot as class 0
    eq(count(d, clash).roomConflicts, 1);
    const d2 = { faculty: d.faculty, rooms: d.rooms, sections: [sec({ roomTypeRequired: "online" }), sec({ roomTypeRequired: "online" })] };
    const online = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 3 }, { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 4 }];
    eq(count(d2, online).roomConflicts, 0, "two online classes must not count as a room clash");
  });

  test("countViolations: unqualified teacher", () => {
    const g = clone(CLEAN); g[0].facultyId = 1;
    eq(count(mini(), g).unqualified, 1);
  });

  test("countViolations: teacher unavailable", () => {
    const d = mini(); d.faculty[0].unavailableSlotIds = [0];
    eq(count(d, CLEAN).unavailable, 1);
  });

  test("teaching time: Morning P1-P3, Afternoon P4-P6, Evening P7-P9; none listed means any time", () => {
    eq(JSON.stringify(E.TEACHING_TIMES.map(t => [t.name, t.periods])), JSON.stringify([["Morning", [1, 2, 3]], ["Afternoon", [4, 5, 6]], ["Evening", [7, 8, 9]]]));
    const evening = { teachingTimes: ["Evening"] };
    assert(E.canTeachAt(evening, SLOTS[periodAt("Mon", 7)]) && E.canTeachAt(evening, SLOTS[periodAt("Sat", 9)]), "evening periods are allowed");
    assert(!E.canTeachAt(evening, SLOTS[periodAt("Mon", 6)]) && !E.canTeachAt(evening, SLOTS[periodAt("Tue", 1)]), "daytime periods are not");
    assert(E.canTeachAt({ teachingTimes: [] }, SLOTS[0]) && E.canTeachAt({}, SLOTS[0]), "no teaching time: any time");
  });

  test("countViolations: a class outside its teacher's teaching time counts as 'teacher unavailable'", () => {
    const d = mini(); d.faculty[0] = Object.assign({}, d.faculty[0], { teachingTimes: ["Evening"] });
    // CLEAN gives teacher A class 0 (a 9-hour lab from Mon 7:00 AM) and class 2 (Wed 7:00-10:00 AM), both in the morning.
    eq(count(d, CLEAN).unavailable, 2); eq(count(d, CLEAN).total, 2, "it is a conflict");
    const g = clone(CLEAN); g[2].slotId = slotAt("Wed", 7);
    eq(count(d, g).unavailable, 1, "Wed P7 (4:00 PM) is in the evening");
    const marked = E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, g);
    assert(marked.size === 1 && marked.has(0), "only the morning class should be marked for an update");
    const spans = clone(CLEAN); spans[2].slotId = slotAt("Wed", 6);                   // 2:30-5:30 PM: starts in the afternoon, ends in the evening
    eq(count(d, spans).unavailable, 2, "a meeting that reaches outside the teaching time is outside it");
  });

  test("countViolations: room type mismatch (online class given a lab)", () => {
    const g = clone(CLEAN); g[2].roomId = 0;
    eq(count(mini(), g).roomTypeMismatch, 1);
  });

  test("countViolations: room capacity", () => {
    const g = clone(CLEAN); g[0].roomId = 1;                                               // 30 students in a 20-seat lab
    eq(count(mini(), g).capacityViol, 1);
  });

  test("countViolations: fixed time not respected", () => {
    const d = mini(); d.sections[0].fixedSlotId = periodAt("Thu", 1);                  // a fixed time is a period number; the class starts when it begins
    eq(count(d, CLEAN).fixedSlot, 1);
    const ok = clone(CLEAN); ok[0].slotId = slotAt("Thu", 1);
    eq(count(d, ok).fixedSlot, 0);
  });

  test("countViolations: a new class that no update has placed yet is 'waiting', apart from one removed by hand", () => {
    const { faculty, rooms, sections, timeSlots } = E.generateSyntheticData(9, 18, 6, 42);
    const r = E.runGA(faculty, rooms, sections, timeSlots, { generations: 30, popSize: 20 });
    const gone = { facultyId: -1, roomId: -1, slotId: -1 };
    const genes = r.genes.map((g, i) => (i === 0 ? gone : i === 1 || i === 2 ? Object.assign({ isNew: true }, gone) : g));
    const v = E.countViolations(faculty, rooms, sections, timeSlots, genes);
    eq(v.waiting, 2); eq(v.unscheduled, 1); eq(v.total, E.countViolations(faculty, rooms, sections, timeSlots, genes.map(g => (g.slotId === -1 ? gone : g))).total, "neither is a conflict");
    eq(E.countViolations(faculty, rooms, sections, timeSlots, r.genes).waiting, 0);
    // One that nobody can teach is reported as that, waiting or not.
    const impossible = sections.map((x, i) => (i === 1 ? Object.assign({}, x, { requiredSpecialization: "Nobody teaches this" }) : x));
    const w = E.countViolations(faculty, rooms, impossible, timeSlots, genes);
    eq(w.waiting, 1); eq(w.unplaceable, 1); eq(w.unscheduled, 1);
  });

  test("countViolations: a manually removed class is 'unscheduled', not a conflict", () => {
    const g = clone(CLEAN); g[1] = { facultyId: -1, roomId: -1, slotId: -1 };
    const v = count(mini(), g);
    eq(v.unscheduled, 1); eq(v.total, 0);
  });

  test("countViolations: a class that CANNOT be placed is a violation, not 'manually removed'", () => {
    const d = mini();
    d.sections.push(sec({ requiredSpecialization: "AI/ML" }));            // nobody teaches AI/ML
    d.sections.push(sec({ enrolledStudents: 99 }));                         // no lab seats 99
    const genes = clone(CLEAN).concat([{ facultyId: -1, roomId: -1, slotId: 3 }, { facultyId: -1, roomId: -1, slotId: 4 }]);
    const v = count(d, genes);
    eq(v.unplaceable, 2, "both impossible classes"); eq(v.unscheduled, 0); eq(v.total, 2, "they make the schedule not conflict-free");
    assert(!E.canBePlaced(d.faculty, d.rooms, d.sections[3]) && !E.canBePlaced(d.faculty, d.rooms, d.sections[4]) && E.canBePlaced(d.faculty, d.rooms, d.sections[0]), "canBePlaced");
  });

  // listConflicts: the conflicts countViolations counts, one entry each, so Conflict Detection can name them.
  const RULES = ["facultyConflicts", "roomConflicts", "sectionConflicts", "unqualified", "unavailable", "roomTypeMismatch", "capacityViol", "fixedSlot", "unplaceable", "overloaded"];
  const sumsOf = list => RULES.map(r => r + " " + list.filter(e => e.rule === r).reduce((n, e) => n + e.count, 0)).join(", ");
  const countsOf = v => RULES.map(r => r + " " + v[r]).join(", ");
  test("listConflicts names each conflict countViolations counts", () => {
    const d = mini(), at = slotAt, online = { roomTypeRequired: "online" }, net = { requiredSpecialization: "Networking" };
    d.faculty.forEach(f => { f.maxUnits = 60; });                                    // each teaches 27 hours here; over the maximum is tested on its own
    d.faculty[0] = Object.assign({}, d.faculty[0], { teachingTimes: ["Morning"], unavailableSlotIds: [periodAt("Tue", 1)] });
    d.faculty.push({ id: 2, name: "C", specializations: ["Programming", "Networking"], maxUnits: 60, unavailableSlotIds: [], preferredDays: [] });
    const S = (name, over) => sec(Object.assign({ sectionName: name }, over));
    // Online classes are 3 hours (6 half hours), the others 9-hour lab blocks (18 half hours).
    d.sections = [S("1A", online), S("1B", online), S("1C", online),                // 0-2: A teaches all three on Mon P1
      S("2A", net), S("2B"),                                                         // 3-4: both in Lab 1 on Tue 7:00 AM (B and C)
      S("3A", online), S("3A", Object.assign({}, online, net)),                      // 5-6: section 3A has two classes on Mon P3 (C and B)
      S("4A", online), S("4B", online), S("4C", online),                             // 7: B is not qualified; 8: A marked Tue P1 unavailable; 9: Wed P7 is not A's morning
      S("5A", Object.assign({}, online, net)), S("5B", net), S("5C", Object.assign({ fixedSlotId: periodAt("Sat", 1) }, online, net)),   // 10: online in a lab; 11: 30 in a 20-seat lab; 12: not at its fixed time
      S("6A", { requiredSpecialization: "AI/ML" }), S("7A")];                        // 13: nobody can teach it; 14: no class yet
    const G = (facultyId, roomId, slotId) => ({ facultyId, roomId, slotId }), ON = E.ONLINE_ROOM_ID;
    const genes = [G(0, ON, at("Mon", 1)), G(0, ON, at("Mon", 1)), G(0, ON, at("Mon", 1)), G(1, 0, at("Tue", 1)), G(2, 0, at("Tue", 1)),
      G(2, ON, at("Mon", 3)), G(1, ON, at("Mon", 3)), G(1, ON, at("Wed", 1)), G(0, ON, at("Tue", 1)), G(0, ON, at("Wed", 7)),
      G(1, 1, at("Thu", 1)), G(1, 1, at("Fri", 1)), G(1, ON, at("Sat", 2)), G(-1, -1, -1)];
    const list = E.listConflicts(d.faculty, d.rooms, d.sections, SLOTS, genes), v = count(d, genes);
    eq(sumsOf(list), countsOf(v), "every rule adds up to countViolations");
    eq(v.total, 11);
    const one = rule => { const l = list.filter(e => e.rule === rule); eq(l.length, 1, rule + ": one entry"); return l[0]; };
    const fc = one("facultyConflicts");
    eq(JSON.stringify([fc.indices, fc.count, fc.facultyId, fc.start, fc.halves]), JSON.stringify([[0, 1, 2], 2, 0, at("Mon", 1), 6]), "three classes at once: one entry that counts 2");
    const rc = one("roomConflicts"), sc = one("sectionConflicts");
    eq(JSON.stringify([rc.indices, rc.roomId, rc.start, rc.halves, sc.indices, sc.start, sc.halves]), JSON.stringify([[3, 4], 0, at("Tue", 1), 18, [5, 6], at("Mon", 3), 6]));
    eq(JSON.stringify(list.filter(e => e.rule === "unavailable").map(e => [e.indices[0], e.facultyId, e.start, e.why, e.outside])),
      JSON.stringify([[8, 0, at("Tue", 1), "unavailable", false], [9, 0, at("Wed", 7), "teachingTime", true]]), "marked unavailable, or outside the teaching time");
    eq(JSON.stringify(["unqualified", "roomTypeMismatch", "capacityViol", "fixedSlot", "unplaceable"].map(r => one(r).indices[0])), JSON.stringify([7, 10, 11, 12, 13]));
    eq(JSON.stringify([one("unqualified").facultyId, one("roomTypeMismatch").roomId, one("capacityViol").roomId, one("fixedSlot").start]), JSON.stringify([1, 1, 1, at("Sat", 2)]));
    assert(!list.some(e => e.indices.includes(14)), "a subject with no class yet is in no entry");
  });

  test("listConflicts adds up to countViolations on random schedules, with removed teachers and rooms", () => {
    let seed = 7;
    const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let k = 0; k < 6; k++) {
      const { faculty, rooms, sections } = E.generateSyntheticData(12, 60, 5, 100 + k);
      const teachers = faculty.map(f => f.id).concat(999), places = rooms.map(r => r.id).concat(E.ONLINE_ROOM_ID, 998);   // 999, 998: removed
      const genes = sections.slice(2).map(() => (rnd(10) === 0 ? { facultyId: -1, roomId: -1, slotId: -1 }
        : { facultyId: teachers[rnd(teachers.length)], roomId: places[rnd(places.length)], slotId: rnd(8) }));   // few times: many double-bookings
      const list = E.listConflicts(faculty, rooms, sections, SLOTS, genes);
      eq(sumsOf(list), countsOf(E.countViolations(faculty, rooms, sections, SLOTS, genes)), "seed " + (100 + k));
      assert(list.every(e => e.count >= 1 && e.indices.length >= 1 && e.indices.every(i => i < genes.length)), "every entry names its classes");
    }
  });

  // A teacher's maximum is a rule since 2026-12-12 (panel: "prevent faculty members from exceeding their allowed teaching units").
  test("a teacher over their maximum is a conflict: counted in total, named by listConflicts, and its extra classes are what an update moves", () => {
    const d = mini(); d.faculty[0].maxUnits = 9;                                           // teacher 0 has 12 hours: a laboratory class (9) and an online one (3)
    const v = count(d, CLEAN);
    eq(v.overload, 3, "hours over"); eq(v.overloaded, 1, "one teacher"); eq(v.total, 1);
    const list = E.listConflicts(d.faculty, d.rooms, d.sections, SLOTS, CLEAN).filter(e => e.rule === "overloaded");
    eq(JSON.stringify(list), JSON.stringify([{ rule: "overloaded", indices: [2], count: 1, facultyId: 0, hours: 3 }]), "the 3-hour class is enough");
    eq(JSON.stringify(Array.from(E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, CLEAN))), "[2]", "only that class moves");
    d.faculty[0].maxUnits = 12;
    eq(count(d, CLEAN).total, 0, "within the maximum: no conflict");
  });

  test("maximum hours come from the employment status: Full-time 24, Part-time 12, an empty status is read as Full-time", () => {
    eq(JSON.stringify(E.MAX_HOURS), JSON.stringify({ "Full-time": 24, "Part-time": 12 }));
    eq(E.maxHoursOf("Full-time"), 24); eq(E.maxHoursOf("Part-time"), 12);
    [undefined, null, ""].forEach(s => eq(E.maxHoursOf(s), 24, JSON.stringify(s)));
  });

  test("overMaximum: the classes that bring a teacher back within the maximum, as few hours as possible, the later class first", () => {
    const online = units => sec({ roomTypeRequired: "online", units });
    const faculty = [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 12 }, { id: 1, name: "B", specializations: ["Programming"], maxUnits: 4 }];
    const at = (facultyId, slotId, roomId) => ({ facultyId, roomId: roomId === undefined ? E.ONLINE_ROOM_ID : roomId, slotId });
    // A: 9 + 3 + 3 + 2 = 17 hours, 5 over: the 9-hour class alone is enough. B: 3 + 3 + 3 = 9, 5 over: no class alone is
    // enough, so the biggest goes (the later of equals), then the smallest that is enough.
    const sections = [sec(), online(3), online(3), online(2), online(3), online(3), online(3)];
    const genes = [at(0, 0, 0), at(0, 1), at(0, 2), at(0, 3), at(1, 4), at(1, 5), at(1, 6)];
    eq(JSON.stringify(E.overMaximum(faculty, sections, genes)), JSON.stringify([{ facultyId: 0, over: 5, indices: [0] }, { facultyId: 1, over: 5, indices: [6, 5] }]));
    eq(JSON.stringify(E.overMaximum(faculty, sections, genes, i => i !== 6)), JSON.stringify([{ facultyId: 0, over: 5, indices: [0] }, { facultyId: 1, over: 5, indices: [5, 4] }]), "only classes that may move");
    // A class with no place, a removed teacher's (9) and an unqualified one (Networking) count in nobody's hours: B has 6.
    const none = { facultyId: -1, roomId: -1, slotId: -1 };
    const more = sections.concat([online(9), online(9), sec({ requiredSpecialization: "Networking", roomTypeRequired: "online", units: 9 })]);
    const G = genes.slice(0, 5).concat([none, at(1, 6), none, at(9, 8), at(1, 9)]);
    eq(JSON.stringify(E.overMaximum(faculty, more, G)), JSON.stringify([{ facultyId: 0, over: 5, indices: [0] }, { facultyId: 1, over: 2, indices: [6] }]));
    eq(JSON.stringify(E.overMaximum(faculty, sections, genes.slice(0, 4))), JSON.stringify([{ facultyId: 0, over: 5, indices: [0] }]), "B has no class");
  });

  test("withinMaximums: the classes taken off a teacher wait for a teacher, as a new subject does; nothing else changes", () => {
    const d = mini(); d.faculty[0].maxUnits = 9;
    const out = E.withinMaximums(d.faculty, d.sections, CLEAN);
    eq(JSON.stringify(out), JSON.stringify([CLEAN[0], CLEAN[1], { facultyId: -1, roomId: -1, slotId: -1, isNew: true }]));
    assert(out[0] === CLEAN[0] && out[1] === CLEAN[1], "the other classes are the same objects");
    const v = count(d, out);
    eq(v.overloaded, 0); eq(v.waiting, 1); eq(v.total, 0);
    d.faculty[0].maxUnits = 12;
    assert(E.withinMaximums(d.faculty, d.sections, CLEAN) === CLEAN, "nobody over: the same list");
    d.faculty[0].maxUnits = 9;
    assert(E.withinMaximums(d.faculty, d.sections, CLEAN, i => i === 0)[2] === CLEAN[2], "only classes that may move");
  });

  // Load in hours since the panel revisions (2026-12-12): a laboratory unit is 3 hours a week, an online unit 1. A teacher's
  // maximum (still the field maxUnits, so saved data needs no change) is in hours.
  test("hoursOf: a laboratory unit is 3 hours, an online unit 1", () => {
    eq(E.LAB_HOURS_PER_UNIT, 3);
    eq(E.hoursOf(sec()), 9, "a 3-unit laboratory class"); eq(E.hoursOf(sec({ units: 5 })), 15);
    eq(E.hoursOf(sec({ roomTypeRequired: "online" })), 3, "a 3-unit online class");
    eq(E.hoursOf(sec({ roomTypeRequired: "lecture", units: 2 })), 2, "only laboratory counts triple");
  });

  // Lecture and lab units since 2026-12-13 (panel items 1 and 6): labUnits of a class's units are laboratory units (3 hours a
  // week each), the rest lecture units (1 hour each). A class saved before has no labUnits: a laboratory class's units were
  // all laboratory units, so it counts as before.
  test("hoursOf: lab units count 3 hours and lecture units 1; a class without labUnits counts as before", () => {
    eq(E.hoursOf(sec({ units: 3, labUnits: 1 })), 5, "2 lecture + 1 lab units");
    eq(E.hoursOf(sec({ units: 1, labUnits: 1 })), 3, "1 lab unit");
    eq(E.hoursOf(sec({ units: 3, labUnits: 0, roomTypeRequired: "online" })), 3, "3 lecture units");
    eq(E.labUnitsOf(sec()), 3, "a laboratory class saved before: all its units");
    eq(E.labUnitsOf(sec({ roomTypeRequired: "online" })), 0, "an online class saved before: none");
    eq(E.labUnitsOf(sec({ labUnits: 2 })), 2);
  });

  test("the samples' laboratory subjects have 1 lab unit (the rest lecture units), the online ones none", () => {
    for (const d of [E.generateSyntheticData(9, 18, 6, 42), E.generateExpandedData(7)])
      d.sections.forEach(s => eq(s.labUnits, s.roomTypeRequired === "laboratory" ? 1 : 0, s.subjectCode + " " + s.sectionName));
  });

  test("a teacher's load is in hours: overload and the average load count a laboratory class triple", () => {
    const d = mini(); d.faculty[0].maxUnits = 9;          // teacher 0 has a laboratory class (9 hours) and an online one (3)
    eq(count(d, CLEAN).overload, 3, "12 hours against a maximum of 9");
    eq(E.averageUnits(d.faculty, d.sections, CLEAN), 10.5, "(12 + 9) hours over 2 teachers");
  });

  test("countViolations follows edits to faculty (the app recounts live)", () => {
    const d = mini();
    eq(count(d, CLEAN).total, 0);
    d.faculty[0] = Object.assign({}, d.faculty[0], { specializations: ["AI/ML"] });         // teacher 0 loses Programming
    eq(count(d, CLEAN).unqualified, 2, "both of teacher 0's classes are now unqualified");
    d.rooms = d.rooms.map(r => Object.assign({}, r, { capacity: 10 }));
    eq(count(d, CLEAN).capacityViol, 2, "both 30-student lab classes no longer fit a 10-seat lab");
  });

  // Two online subjects of one section (BSIT-1A), taught by different teachers.
  const sameSection = () => [sec({ roomTypeRequired: "online", sectionName: "BSIT-1A" }), sec({ roomTypeRequired: "online", sectionName: "BSIT-1A", requiredSpecialization: "Networking" })];
  const atSameTime = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 4 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 4 }];

  test("countViolations: one section with two classes at the same time (its students can't attend both)", () => {
    const d = mini(); d.sections = sameSection();
    const v = count(d, atSameTime);
    eq(v.sectionConflicts, 1); eq(v.facultyConflicts, 0); eq(v.total, 1, "it is a conflict");
    eq(count(d, [atSameTime[0], Object.assign({}, atSameTime[1], { slotId: 10 })]).sectionConflicts, 0, "different times are fine (back to back)");
    eq(count(d, [atSameTime[0], Object.assign({}, atSameTime[1], { slotId: 5 })]).sectionConflicts, 1, "but a class that begins before the other ends clashes");
    d.sections[1] = Object.assign({}, d.sections[1], { sectionName: "BSIT-1B" });
    eq(count(d, atSameTime).sectionConflicts, 0, "different sections may share a time");
    d.sections[1] = Object.assign({}, d.sections[1], { sectionName: " bsit-1a", semester: "2nd Semester" });
    eq(count(d, atSameTime).sectionConflicts, 0, "the same section in another semester is another group of classes");
    d.sections[1] = Object.assign({}, d.sections[1], { semester: "1st Semester" });
    eq(count(d, atSameTime).sectionConflicts, 1, "section names match ignoring capitals and spaces around");
  });

  test("findConflictingIndices: a section's second class at the same time is marked", () => {
    const d = mini(); d.sections = sameSection();
    const bad = E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, atSameTime);
    assert(bad.size === 1 && bad.has(1), "only the later class should be marked");
  });

  test("findConflictingIndices: a double-booking marks only the later class", () => {
    const d = mini();
    const g = clone(CLEAN); g[1] = { facultyId: 1, roomId: 0, slotId: 0 };                  // clashes with class 0 in the same lab
    const bad = E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, g);
    assert(bad.size === 1 && bad.has(1), "only class 1 (the later one) should be marked");
    eq(E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, CLEAN).size, 0);
  });

  // ====================================================================
  // 3. SAMPLE DATA
  // ====================================================================
  test("the employment statuses are Full-time and Part-time; the samples are otherwise the same as before", () => {
    eq(JSON.stringify(E.EMPLOYMENT_STATUSES), JSON.stringify(["Full-time", "Part-time"]));
    const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
    // No rank, names in parts since 2026-12-12; lab units since 2026-12-13 (their own test).
    const blank = d => JSON.stringify(d, (k, v) => (["employmentStatus", "academicRank", "lastName", "firstName", "labUnits"].includes(k) ? undefined : v));
    const a = E.generateSyntheticData(9, 18, 6, 11), b = E.generateExpandedData(7);
    [a, b].forEach(d => assert(d.faculty.every(f => E.EMPLOYMENT_STATUSES.includes(f.employmentStatus)), "only the two statuses"));
    eq(fnv(blank(a)), "30c6d5ab", "the standard sample is the same as before (main on 2026-12-12 without its ranks, busy areas given to more teachers, maximum hours from the status; since 2026-12-13 a laboratory subject is 2 lecture + 1 lab units, so two teachers get one busy area fewer), apart from the statuses");
    eq(fnv(blank(b)), "3d445ddc", "the expanded sample is the same as before (main on 2026-12-12 without its ranks, busy areas given to more teachers, maximum hours from the status; since 2026-12-13 a laboratory subject is 2 lecture + 1 lab units, so two teachers get one busy area fewer), apart from the statuses");
  });

  test("the samples' teachers have no academic rank (panel revision, 2026-12-12)", () => {
    [E.generateSyntheticData(9, 18, 6, 11), E.generateExpandedData(7)].forEach(d => assert(d.faculty.every(f => !("academicRank" in f)), "no academic rank"));
    assert(!("ACADEMIC_RANKS" in E), "no list of ranks");
  });

  test("fullName: a teacher's name parts joined as First Middle Last, without extra spaces (panel revision, 2026-12-12)", () => {
    eq(E.fullName({ firstName: " Juan ", middleName: "Santos", lastName: "Dela Cruz" }), "Juan Santos Dela Cruz");
    eq(E.fullName({ firstName: "Juan", lastName: "Dela  Cruz" }), "Juan Dela Cruz", "no middle name");
    eq(E.fullName({ firstName: "Juan", middleName: "  ", lastName: "Cruz" }), "Juan Cruz", "a blank middle name");
  });

  test("the samples' teachers have their name in parts, and their name is made of them, also when a name was taken twice", () => {
    let renamed = 0;
    for (let seed = 1; seed <= 60; seed++) {
      [E.generateSyntheticData(9, 18, 6, seed), E.generateExpandedData(seed)].forEach(d => d.faculty.forEach(f => {
        assert(f.lastName && f.firstName && !("middleName" in f), f.name + ": not in parts"); eq(f.name, E.fullName(f));
      }));
      const d = E.generateSyntheticData(9, 18, 6, seed); renamed += d.faculty.length - new Set(d.faculty.map(f => f.firstName)).size;
    }
    assert(renamed > 0, "some seeds have two teachers with one first name, where a last name may have been changed");
  });

  test("the samples give a subject area teachers enough for its hours (a laboratory unit is 3 hours), so nobody is overloaded", () => {
    // Seeds whose Programming teachers could not take all its laboratory classes before (2026-12-12).
    for (const d of [E.generateSyntheticData(9, 18, 6, 370), E.generateExpandedData(190)]) {
      Array.from(new Set(d.sections.map(s => s.requiredSpecialization))).forEach(a => {
        const need = d.sections.filter(s => s.requiredSpecialization === a).reduce((t, s) => t + E.hoursOf(s), 0);
        const cap = d.faculty.filter(f => f.specializations.includes(a)).reduce((t, f) => t + f.maxUnits, 0);
        assert(cap >= 2 * need, a + ": " + cap + " hours of maximums for " + need + " hours of classes");
      });
      eq(E.runGA(d.faculty, d.rooms, d.sections, SLOTS, { generations: 140, popSize: 50 }).violations.overload, 0, "overload after generating");
    }
  });

  test("generateSyntheticData is repeatable for a seed and different for other seeds", () => {
    const a = JSON.stringify(E.generateSyntheticData(9, 18, 6, 11)), b = JSON.stringify(E.generateSyntheticData(9, 18, 6, 11));
    eq(a, b, "same seed must give the same data");
    assert(a !== JSON.stringify(E.generateSyntheticData(9, 18, 6, 12)), "different seeds should differ");
    const d = E.generateSyntheticData(9, 18, 6, 11);
    eq(d.faculty.length, 9); eq(d.sections.length, 18); eq(d.rooms.length, 6);
    E.SPECIALIZATIONS.forEach(s => assert(d.faculty.filter(f => f.specializations.includes(s)).length >= 2, "fewer than 2 teachers for " + s));
  });

  test("generateExpandedData: 3 programs, part-time staff, repeatable, enough teachers per subject area", () => {
    const d = E.generateExpandedData(5);
    eq(d.faculty.length, 22); eq(d.sections.length, 48); eq(d.rooms.length, 10);
    assert(JSON.stringify(Array.from(new Set(d.sections.map(s => s.program))).sort()) === '["BSCS","BSIS","BSIT"]', "programs");
    assert(d.faculty.some(f => f.employmentStatus === "Part-time"), "no part-time faculty");
    eq(JSON.stringify(d), JSON.stringify(E.generateExpandedData(5)), "same seed, same data");
    E.SPECIALIZATIONS.forEach(s => assert(d.faculty.filter(f => f.specializations.includes(s)).length >= 3, "fewer than 3 teachers for " + s));
  });

  test("the samples' teachers each have an ID number and their classes two codes, and nothing else in the samples changed", () => {
    const fnv = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; };
    const plain = s => { const c = Object.assign({}, s, { schoolYear: "" }); E.PLATFORMS.forEach(p => { delete c[p.key]; }); delete c.labUnits; return c; };
    // The employment status is left out: Contractual became Part-time on 2026-12-03; so is the academic rank, gone since 2026-12-12
    // (the values are main's engine.js on 2026-12-12 without it, and with coverHours: busy areas get more teachers; the maximum
    // hours come from the status since 2026-12-12, and coverHours follows them).
    const rest = d => JSON.stringify({ f: d.faculty.map(f => { const c = Object.assign({}, f); delete c.idNumber; delete c.employmentStatus; delete c.academicRank; delete c.lastName; delete c.firstName; return c; }), r: d.rooms, s: d.sections.map(plain) });
    // 2026-12-13: lab units left out (their own test); a laboratory subject's 1 lab unit gives two teachers one busy area fewer.
    for (const [d, before] of [[E.generateSyntheticData(9, 18, 6, 42), 1933489978], [E.generateExpandedData(7), 4065438003]]) {
      eq(new Set(d.faculty.map(f => E.idNumberKey(f.idNumber))).size, d.faculty.length, "all different");
      d.faculty.forEach(f => { assert(f.idNumber, "no ID number"); eq(E.checkIdNumber(f.idNumber), null); });
      eq(fnv(rest(d)), before, "the rest of the sample");
      const codes = d.sections.flatMap(s => E.codesOf(s).map(c => c.code));
      eq(codes.length, 2 * d.sections.length, "two codes per class"); eq(new Set(codes).size, codes.length, "all different");
      codes.forEach(c => eq(E.checkCode(c), null));
    }
  });

  // ====================================================================
  // 4. FULL GENERATION (runGA)
  // ====================================================================
  test("runGA: an empty subject list gives an empty, feasible schedule", () => {
    const d = mini(); const r = E.runGA(d.faculty, d.rooms, [], SLOTS, GA);
    eq(r.genes.length, 0); assert(r.feasible, "should be feasible");
  });

  test("runGA: conflict-free schedules on 10 different sample datasets (independent check)", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const d = E.generateSyntheticData(9, 18, 6, seed);
      const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA);
      eq(r.genes.length, d.sections.length, "one gene per subject (seed " + seed + ")");
      const bad = brokenRules(d, r.genes);
      assert(bad.length === 0, "seed " + seed + " broke rules: " + bad.slice(0, 3).join(", "));
      assert(r.feasible && r.violations.total === 0, "engine said infeasible for seed " + seed);
    }
  });

  test("runGA: online classes get no room; laboratory classes get a laboratory", () => {
    const d = E.generateSyntheticData(9, 18, 6, 3);
    const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA);
    const roomById = Object.fromEntries(d.rooms.map(x => [x.id, x]));
    r.genes.forEach((g, i) => {
      if (d.sections[i].roomTypeRequired === "online") eq(g.roomId, E.ONLINE_ROOM_ID, "online class " + i);
      else eq(roomById[g.roomId].type, "laboratory", "class " + i);
    });
  });

  test("runGA: respects a fixed day/period and teachers' unavailable times", () => {
    const d = E.generateSyntheticData(9, 18, 6, 4);
    d.sections[2].fixedSlotId = 13; d.sections[5].fixedSlotId = 23;                   // period numbers; the first meeting (here the lecture) starts when its period begins
    const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA);
    const first = g => (g.lectureSlotId >= 0 ? g.lectureSlotId : g.slotId);
    eq(first(r.genes[2]), E.startOfPeriod(13), "first fixed class"); eq(first(r.genes[5]), E.startOfPeriod(23), "second fixed class");
    eq(brokenRules(d, r.genes).join(", "), "", "no class is in a time its teacher cannot teach, or breaks another rule");
  });

  // One section (BSIT-1A) with six online subjects, each taught by its own teacher: nothing about
  // the teachers or rooms stops all six from landing in the same period.
  function oneSectionData() {
    const areas = ["Programming", "Networking", "Databases", "Web Development", "Mathematics", "Systems Analysis"];
    return {
      faculty: areas.map((a, i) => ({ id: i, name: "T" + i, specializations: [a], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] })),
      rooms: [],
      sections: areas.map((a, i) => sec({ id: i, requiredSpecialization: a, roomTypeRequired: "online", sectionName: "BSIT-1A", schoolYear: "2026–2027" })),
    };
  }

  test("runGA: no section is given two classes at the same time", () => {
    const d = oneSectionData();
    for (let run = 0; run < 3; run++) {
      const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, GA);
      eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
      eq(r.violations.sectionConflicts, 0); assert(r.feasible, "should be conflict-free");
    }
  });

  test("runGA: classes are spread over the week instead of piling onto Monday", () => {
    // Three sections with the same six subjects: 18 classes, 3 per teacher.
    const base = oneSectionData(), sections = [];
    ["BSIT-1A", "BSIT-1B", "BSIT-1C"].forEach(name => base.sections.forEach(s => sections.push(Object.assign({}, s, { id: sections.length, sectionName: name }))));
    const d = { faculty: base.faculty, rooms: [], sections };
    const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    const perDay = {}, perTeacherDay = {};
    r.genes.forEach(g => { const day = E.timeOf(g.slotId, 1).day; perDay[day] = (perDay[day] || 0) + 1; perTeacherDay[g.facultyId + day] = (perTeacherDay[g.facultyId + day] || 0) + 1; });
    assert(Math.max(...Object.values(perDay)) <= 6, "one day holds too many of the 18 classes: " + JSON.stringify(perDay));
    assert(Math.max(...Object.values(perTeacherDay)) <= 2, "a teacher has all 3 classes on one day");
  });

  test("runGA: classes are spread over the whole day, 7:00 AM to 8:30 PM, evening included", () => {
    // The Genetic Algorithm is random, so this checks what held in every one of 210 runs of the small
    // samples and 25 of the multi-program one: the evening is used, no period of the day holds more than
    // half of the classes (the most seen was a third), and the bigger sample uses most periods (8+ seen).
    const perPeriod = genes => {
      const c = {};
      genes.forEach(g => { if (g.slotId >= 0) c[E.timeOf(g.slotId, 1).period] = (c[E.timeOf(g.slotId, 1).period] || 0) + 1; });   // by the period a class starts in
      return c;
    };
    const check = (label, d, genes) => {
      eq(brokenRules(d, genes).length, 0, label + " broke a rule");
      const c = perPeriod(genes), placed = genes.filter(g => g.slotId >= 0).length;
      assert(genes.some(g => g.slotId >= 0 && isEveningSlot(g.slotId)), label + ": no class after 4:00 PM");
      assert(Math.max(...Object.values(c)) <= placed / 2, label + ": classes piled into one period " + JSON.stringify(c));
      return c;
    };
    for (const seed of [3, 4, 5]) {
      const d = E.generateSyntheticData(9, 18, 6, seed);
      check("seed " + seed, d, E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA).genes);
    }
    const x = E.generateExpandedData(2);
    const used = check("the multi-program sample", x, E.runGA(x.faculty, x.rooms, x.sections, x.timeSlots, { generations: 80, popSize: 30 }).genes);
    assert(Object.keys(used).length >= 7, "the multi-program sample uses only periods " + Object.keys(used).join(", "));
  });

  test("runGA: every teacher is scheduled only in their teaching time", () => {
    for (const seed of [11, 12, 13]) {
      const d = E.generateSyntheticData(9, 18, 6, seed);
      // A 5-unit online class is one 5-hour meeting, longer than a single teaching time (4.5 hours): a teacher with only one
      // cannot teach it, so these teachers keep at least two neighbouring times, a day of 9 hours or more.
      const times = [["Morning", "Afternoon"], ["Afternoon", "Evening"], ["Morning", "Afternoon", "Evening"], ["Afternoon", "Evening"], []];
      const faculty = d.faculty.map((f, i) => Object.assign({}, f, { teachingTimes: times[i % times.length] }));
      const r = E.runGA(faculty, d.rooms, d.sections, d.timeSlots, GA);
      eq(brokenRules(Object.assign({}, d, { faculty }), r.genes).join(", "), "", "seed " + seed + " broke a rule");
      eq(r.violations.total, 0, "seed " + seed + " has conflicts");
    }
  });

  test("runGA: a teacher who can only teach in the evening gets evening classes", () => {
    const daytime = SLOTS.filter(s => s.period <= 6).map(s => s.id);
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: daytime, preferredDays: [] }],
      rooms: [], sections: [0, 1, 2].map(i => sec({ id: i, roomTypeRequired: "online", sectionName: "BSIT-1A" })),
    };
    const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    assert(r.genes.every(g => isEveningSlot(g.slotId)), "every class should be in the evening");
  });

  test("runGA: a subject nobody can teach is reported (not 'conflict-free'), the rest still scheduled", () => {
    const d = E.generateSyntheticData(9, 18, 6, 5);
    const faculty = d.faculty.map(f => Object.assign({}, f, { specializations: f.specializations.filter(s => s !== "AI/ML") }));
    const sections = d.sections.filter(s => s.requiredSpecialization !== "AI/ML")
      .concat([Object.assign({}, d.sections[0], { id: 901, requiredSpecialization: "AI/ML", roomTypeRequired: "online" })]);
    // 300 generations of headroom: it normally stops after 40–60, so running all 300 means the
    // impossible subject wrongly blocked the early stop (with only 60 the margin was too thin).
    const LONG = { generations: 300, popSize: 30 };
    const r = E.runGA(faculty, d.rooms, sections, d.timeSlots, LONG);
    assert(!r.feasible, "must not be called conflict-free");
    eq(r.violations.unplaceable, 1); eq(r.violations.total, 1, "the impossible subject is the only problem");
    eq(brokenRules({ faculty, rooms: d.rooms, sections }, r.genes).length, 0, "every other class follows the rules");
    assert(r.convergence.length < LONG.generations, "the engine still stops early: the impossible subject cannot get better");
  });

  test("runGA: a laboratory class bigger than every lab is reported", () => {
    const d = E.generateSyntheticData(9, 18, 6, 6);
    const sections = d.sections.concat([Object.assign({}, d.sections[0], { id: 902, roomTypeRequired: "laboratory", enrolledStudents: 99 })]);
    const r = E.runGA(d.faculty, d.rooms, sections, d.timeSlots, GA);
    assert(!r.feasible, "must not be called conflict-free"); eq(r.violations.unplaceable, 1);
  });

  test("runGA: the expanded multi-program sample can be scheduled without conflicts", () => {
    const d = E.generateExpandedData(1);
    const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, { generations: 80, popSize: 30 });
    const bad = brokenRules(d, r.genes);
    assert(bad.length === 0, "broke rules: " + bad.slice(0, 3).join(", "));
  });

  // Teaching loads. Two part-timers (maximum 3 units) and two full-timers (maximum 12) share
  // 8 lab classes (24 units) and two labs, so at most two lab classes fit in a period. The
  // first teachers on the list used to get a class in almost every period, and evening out
  // the units alone puts 6 units on each part-timer.
  function loadsData() {
    const faculty = [9, 9, 36, 36].map((max, i) => ({ id: i, name: "T" + i, specializations: ["Programming"], maxUnits: max, unavailableSlotIds: [], preferredDays: [] }));
    const rooms = [{ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }, { id: 1, name: "Lab 2", type: "laboratory", capacity: 40 }];
    return { faculty, rooms, sections: Array.from({ length: 8 }, (_, i) => sec({ id: i })) };
  }
  const hoursByTeacher = (d, genes) => {
    const u = {}; d.faculty.forEach(f => { u[f.id] = 0; });
    genes.forEach((g, i) => { if (g.facultyId >= 0) u[g.facultyId] += E.hoursOf(d.sections[i]); });
    return u;
  };

  test("runGA: nobody is given more than their maximum hours while other qualified teachers have room", () => {
    const d = loadsData();
    for (let run = 0; run < 3; run++) {
      const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, { generations: 140, popSize: 50 });
      eq(brokenRules(d, r.genes).length, 0, "broke a rule");
      const units = hoursByTeacher(d, r.genes);
      const over = d.faculty.filter(f => units[f.id] > f.maxUnits).map(f => f.name + " has " + units[f.id] + " of " + f.maxUnits);
      eq(over.length, 0, "over their maximum: " + over.join(", "));
      eq(r.violations.overload, 0, "overload reported");
      eq(r.violations.waiting, 0, "there are hours enough: no class waits for a teacher");
    }
  });

  // Too few teacher hours: one Programming teacher with a maximum of 6 and three 3-hour classes.
  const shortData = () => ({ faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 6, unavailableSlotIds: [], preferredDays: [] }], rooms: [],
    sections: [0, 1, 2].map(i => sec({ id: i, roomTypeRequired: "online", sectionName: "S" + i })) });
  test("runGA never leaves a teacher over their maximum: a class nobody has hours for waits for a teacher", () => {
    const d = shortData(), r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, GA);
    eq(hoursByTeacher(d, r.genes)[0], 6, "the teacher is at the maximum, not over it");
    eq(JSON.stringify(r.genes.filter(g => g.facultyId === -1)), JSON.stringify([{ facultyId: -1, roomId: -1, slotId: -1, isNew: true }]), "one class waits");
    eq(r.violations.waiting, 1); eq(r.violations.overloaded, 0); eq(r.violations.overload, 0); assert(r.feasible, "no rule is broken");
    eq(JSON.stringify(E.noRoomFor(d.faculty, d.sections, r.genes)), JSON.stringify([r.genes.findIndex(g => g.facultyId === -1)]), "nobody has hours for it");
    eq(E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, r.genes).size, 0, "an update cannot place it, so it is not one to update");
    const more = d.faculty.concat([{ id: 1, name: "B", specializations: ["Programming"], maxUnits: 12, unavailableSlotIds: [], preferredDays: [] }]);
    eq(E.noRoomFor(more, d.sections, r.genes).length, 0, "a teacher with hours: it can be placed");
    eq(E.findConflictingIndices(more, d.rooms, d.sections, SLOTS, r.genes).size, 1, "and an update places it");
  });

  test("an update gives a teacher's extra classes to teachers with hours left; when nobody has any, they wait for a teacher", () => {
    // A had 12 hours (four 3-hour classes) and B 3, both with a maximum of 12; A becomes Part-time with a maximum of 6.
    const online = i => sec({ id: i, roomTypeRequired: "online", sectionName: "S" + i });
    const teacher = (id, maxUnits) => ({ id, name: "T" + id, specializations: ["Programming"], maxUnits, unavailableSlotIds: [], preferredDays: [] });
    const sections = [0, 1, 2, 3, 4].map(online), rooms = [];
    const genes = [[0, 0], [0, 6], [0, 12], [0, 18], [1, 27]].map(([f, s]) => ({ facultyId: f, roomId: E.ONLINE_ROOM_ID, slotId: s }));   // 3-hour classes (6 half hours): four on Monday, one on Tuesday
    [false, true].forEach(keepOthers => {
      let faculty = [teacher(0, 6), teacher(1, 12)];
      let r = E.repairSchedule(faculty, rooms, sections, SLOTS, genes, Object.assign({ keepOthers }, GA));
      eq(JSON.stringify(r.changes.map(c => [c.index, c.to.facultyId])), "[[2,1],[3,1]]", "the two later classes go to B");
      const h = hoursByTeacher({ faculty, sections }, r.genes);
      eq(h[0] + " " + h[1], "6 9"); eq(r.violations.total, 0); eq(brokenRules({ faculty, rooms, sections }, r.genes).length, 0);
      faculty = [teacher(0, 6), teacher(1, 3)];                                     // B has no hours left
      r = E.repairSchedule(faculty, rooms, sections, SLOTS, genes, Object.assign({ keepOthers }, GA));
      eq(JSON.stringify(r.changes.map(c => [c.index, c.to.facultyId, !!c.to.isNew])), "[[2,-1,true],[3,-1,true]]", "keepOthers " + keepOthers + ": they wait");
      eq(JSON.stringify(r.unplaced), "[2,3]"); eq(r.violations.overloaded, 0); eq(r.violations.waiting, 2);
      eq(E.repairSchedule(faculty, rooms, sections, SLOTS, r.genes, Object.assign({ keepOthers }, GA)).changes.length, 0, "the next update changes nothing");
    });
  });

  test("the samples' maximum hours come from the employment status", () => {
    for (let seed = 1; seed <= 20; seed++) [E.generateSyntheticData(9, 18, 6, seed), E.generateExpandedData(seed)].forEach(d =>
      d.faculty.forEach(f => eq(f.maxUnits, E.maxHoursOf(f.employmentStatus), "seed " + seed + ", " + f.name)));
  });

  // ====================================================================
  // 5. INCREMENTAL UPDATE (repairSchedule)
  // ====================================================================
  function baseSchedule(seed) {
    const d = E.generateSyntheticData(9, 18, 6, seed);
    const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA);
    return { d, genes: r.genes };
  }

  test("repairSchedule: a schedule with no conflicts is returned unchanged", () => {
    const { d, genes } = baseSchedule(6);
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, d.timeSlots, genes, GA);
    eq(r.changes.length, 0); eq(JSON.stringify(r.genes), JSON.stringify(genes));
  });

  test("repairSchedule: after a teacher becomes unavailable, only the affected classes move", () => {
    const { d, genes } = baseSchedule(6);
    // Block one busy teacher at the time of one of their classes.
    const victim = genes.findIndex(g => g.facultyId !== -1 && g.slotId !== -1);
    const fid = genes[victim].facultyId, period = E.periodOfStart(genes[victim].slotId);      // can't-teach times are periods
    const faculty = d.faculty.map(f => f.id === fid ? Object.assign({}, f, { unavailableSlotIds: f.unavailableSlotIds.concat([period]) }) : f);
    const affected = E.findConflictingIndices(faculty, d.rooms, d.sections, d.timeSlots, genes);
    assert(affected.size >= 1 && affected.has(victim), "the blocked class should be flagged");
    const r = E.repairSchedule(faculty, d.rooms, d.sections, d.timeSlots, genes, GA);
    eq(brokenRules(Object.assign({}, d, { faculty }), r.genes).length, 0, "repaired schedule should break no rule");
    assert(r.changes.length >= 1, "the blocked class must move");
    // Everything outside `changes` is exactly where it was.
    const moved = new Set(r.changes.map(c => c.index));
    genes.forEach((g, i) => { if (!moved.has(i)) eq(JSON.stringify(r.genes[i]), JSON.stringify(g), "class " + i + " moved without being listed"); });
    assert(r.changes.length <= affected.size + (r.shiftedToMakeRoom || 0), "more classes moved than were affected or shifted to make room");
    assert(r.changes.length < genes.length / 2, "an update should not rebuild the whole schedule");
  });

  test("repairSchedule: a new subject (no gene yet) is placed without moving the others", () => {
    const { d, genes } = baseSchedule(7);
    const sections = d.sections.concat([Object.assign({}, d.sections[0], { id: 99, sectionName: "NEW-1A", subjectCode: "NEW101" })]);
    const r = E.repairSchedule(d.faculty, d.rooms, sections, d.timeSlots, genes, GA);
    eq(r.genes.length, sections.length, "new subject needs a gene");
    assert(r.genes[sections.length - 1].slotId !== -1, "new subject was not placed");
    eq(brokenRules({ faculty: d.faculty, rooms: d.rooms, sections }, r.genes).length, 0, "result breaks a rule");
  });

  test("repairSchedule: a new subject goes to a qualified teacher who still has room", () => {
    // A (maximum 6) already teaches 6 units; B (maximum 24) teaches 9. A has fewer units,
    // but one more class would take A over the maximum, so the new class must go to B.
    const online = over => sec(Object.assign({ roomTypeRequired: "online" }, over));
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 6, unavailableSlotIds: [], preferredDays: [] },
                { id: 1, name: "B", specializations: ["Programming"], maxUnits: 24, unavailableSlotIds: [], preferredDays: [] }],
      rooms: [],
      sections: [0, 1, 2, 3, 4].map(i => online({ id: i })),
    };
    const genes = [[0, 0], [0, 6], [1, 12], [1, 18], [1, 27]].map(([f, s]) => ({ facultyId: f, roomId: E.ONLINE_ROOM_ID, slotId: s }));
    const sections = d.sections.concat([online({ id: 5 })]);
    const r = E.repairSchedule(d.faculty, d.rooms, sections, SLOTS, genes, GA);
    eq(r.genes[5].facultyId, 1, "the new class should go to B");
    eq(r.violations.overload, 0, "nobody should be over their maximum");
    eq(brokenRules(Object.assign({}, d, { sections }), r.genes).length, 0, "result breaks a rule");
  });

  test("repairSchedule: a moved class never lands where its section already has a class", () => {
    // BSIT-1A has class 0 (teacher A, Mon 10:00 AM-1:00 PM) and class 1 (teacher B, Mon 7:00-10:00 AM). B can no longer teach
    // in Mon P1, so class 1 must move, and B's first free time is the one that meets class 0 (Mon P2), where BSIT-1A already has it.
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] },
                { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [0], preferredDays: [] }],
      rooms: [], sections: sameSection(),
    };
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 6 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 0 }];
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    eq(JSON.stringify(r.genes[0]), JSON.stringify(genes[0]), "class 0 stays where it is");
  });

  // Leave and availability requests were removed (2026-12-14). A teacher may still hold the times an old request asked
  // for (preferredSlotIds): they no longer count. Teacher A's class 0 at Monday P2 must move (A can no longer teach then);
  // A once asked for Wednesday P2, where A teaches class 1. Monday is A's preferred day.
  test("repairSchedule and fitness: times once asked for in a request no longer count (2026-12-14)", () => {
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [periodAt("Mon", 2)], preferredSlotIds: [periodAt("Wed", 2)], preferredDays: ["Mon"] }],
      rooms: [],
      sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" }), sec({ id: 1, roomTypeRequired: "online", sectionName: "BSIT-1B" })],
    };
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 2) }, { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Wed", 2) }];
    for (let run = 0; run < 3; run++) {
      const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
      eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
      eq(E.timeOf(r.genes[0].slotId, 6).day, "Mon", "run " + run + ": the preferred day, not the day once asked for; went to " + E.timeOf(r.genes[0].slotId, 6).label);
    }
    const score = more => E.fitness([Object.assign({}, d.faculty[0], more)], d.rooms, d.sections, SLOTS, genes);
    eq(score({}), score({ preferredSlotIds: [] }), "the same score with or without them");
  });

  test("repairSchedule: an exact preferred period guides a class moved from an unavailable time", () => {
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [periodAt("Mon", 1)], preferredDays: [],
        preferredTimeSlotIds: [periodAt("Tue", 1)] }],
      rooms: [], sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" })],
    };
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 1) }];
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "the preference cannot break a hard rule");
    eq(E.timeOf(r.genes[0].slotId, 6).day + " P" + E.timeOf(r.genes[0].slotId, 6).period, "Tue P1");
  });

  test("preferredTimeSlotCounts: exact period starts count per meeting; teachers with no preference are neutral", () => {
    const facultyById = { 7: { id: 7, preferredTimeSlotIds: [periodAt("Mon", 1)] }, 8: { id: 8 } };
    const r = E.preferredTimeSlotCounts([{ facultyId: 7, slotId: slotAt("Mon", 1) }, { facultyId: 8, slotId: slotAt("Tue", 1) }], facultyById);
    eq(r.preferred + " " + r.other, "1 0");
    eq(E.preferredTimeSlotCounts([{ facultyId: 8, slotId: slotAt("Tue", 1) }], facultyById).preferred, 0);
  });

  test("repairSchedule: a class whose time is still allowed keeps its time when only its room must change", () => {
    // Class 0 (a 9-hour lab) starts Tuesday P3 in Lab 1. Lab 1 is removed; Lab 2 is free then. Monday is the teacher's
    // preferred day, which used to pull the class to Monday morning instead.
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: ["Mon"] }],
      rooms: [{ id: 1, name: "Lab 2", type: "laboratory", capacity: 40 }],
      sections: [sec({ id: 0, sectionName: "BSIT-1A" })],
    };
    const genes = [{ facultyId: 0, roomId: 0, slotId: slotAt("Tue", 3) }];
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(JSON.stringify(r.genes[0]), JSON.stringify({ facultyId: 0, roomId: 1, slotId: slotAt("Tue", 3) }), "same teacher and time, new room");
  });

  test("repairSchedule: a moved class stays inside its teacher's teaching time", () => {
    // Teacher A teaches only in the evening; A's class (3 hours, Mon 5:30-8:30 PM) must move: A can no longer teach in P8,
    // which every Monday evening start covers, so it goes to another day's evening.
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, preferredDays: ["Mon"], teachingTimes: ["Evening"],
                  unavailableSlotIds: [periodAt("Mon", 8)] }],
      rooms: [], sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" })],
    };
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 8) }], GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    assert(E.timeOf(r.genes[0].slotId, 6).period >= 7, "went outside the evening: " + E.timeOf(r.genes[0].slotId, 6).label);
  });

  test("whyNotAt: names what stops a class from being at a time", () => {
    // Times are half-hour starts: a 3-hour lab or online class is 6 half hours (class 0 at 7:00-10:00 AM is 0..5).
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [periodAt("Tue", 1)], preferredDays: [] },
                { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }],
      rooms: [{ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }],
      sections: [sec({ sectionName: "BSIT-1A", units: 1, labUnits: 1 }),                                    // 0: A's lab class
                 sec({ sectionName: "BSIT-1A", roomTypeRequired: "online", requiredSpecialization: "Networking" }),   // 1: same section
                 sec({ sectionName: "BSIT-1B", roomTypeRequired: "online" }),                                  // 2: A's online class
                 sec({ sectionName: "BSIT-2A", requiredSpecialization: "Networking", units: 1, labUnits: 1 })],   // 3: B's lab class
    };
    const genes = [{ facultyId: 0, roomId: 0, slotId: 0 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 12 },
                   { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 6 }, { facultyId: 1, roomId: 0, slotId: 18 }];
    const why = (sections, i, start) => JSON.stringify(E.whyNotAt(d.faculty, d.rooms, sections, SLOTS, genes, i, 0, start));
    eq(why(d.sections, 0, 6), '[{"kind":"teacher","index":2}]', "A already teaches class 2 then");
    eq(why(d.sections, 0, 12), '[{"kind":"section","index":1}]', "BSIT-1A already has class 1 then");
    eq(why(d.sections, 0, 18), '[{"kind":"room"}]', "the only lab is taken then");
    eq(why(d.sections, 0, hh("Tue", 0)), '[{"kind":"unavailable"}]', "A is unavailable then");
    eq(why(d.sections, 0, hh("Wed", 0)), "[]", "nothing stops it");
    eq(why(d.sections, 0, 21), '[{"kind":"room"}]', "a meeting that begins after another one began still meets it: 3:00-6:00 PM with the lab until 5:30 PM");
    eq(why(d.sections, 0, 24), "[{\"kind\":\"tooLong\"}]", "it would end after 8:30 PM");
    eq(why(d.sections, 2, 18), "[]", "an online class needs no room");
    const fixed = d.sections.map((s, i) => i === 0 ? Object.assign({}, s, { fixedSlotId: 3 }) : s);   // period 3 = Mon P4, 11:30 AM
    eq(why(fixed, 0, hh("Wed", 0)), '[{"kind":"fixed"}]', "a subject with a fixed time can only be then");
  });

  test("whyNotAt: a time outside the teacher's teaching time is named", () => {
    const faculty = [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [], teachingTimes: ["Morning"] }];
    const sections = [sec({ sectionName: "BSIT-1A", roomTypeRequired: "online" })];
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 1) }];
    eq(JSON.stringify(E.whyNotAt(faculty, [], sections, SLOTS, genes, 0, 0, slotAt("Mon", 8))), '[{"kind":"teachingTime","times":["Morning"]}]');
    eq(JSON.stringify(E.whyNotAt(faculty, [], sections, SLOTS, genes, 0, 0, slotAt("Tue", 2))), "[]", "Tue P2 is in the morning");
  });

  test("ID numbers: what one may look like, and how two are compared", () => {
    ["", null, undefined, "   ", "2023-0145", "WCC/19 001", "Ñ-7", "a_b.c", "7", "x".repeat(30)].forEach(x => eq(E.checkIdNumber(x), null, JSON.stringify(x)));
    eq(E.checkIdNumber("x".repeat(31)), "An ID number can have at most 30 characters.");
    ["<b>", "a@b", "1,2", "#5", "a\\b", "a;b"].forEach(x => eq(E.checkIdNumber(x), "An ID number can use only letters, numbers, spaces, dashes (-), dots (.), slashes (/) and underscores (_).", x));
    ["---", ". /", "_"].forEach(x => eq(E.checkIdNumber(x), "An ID number needs at least one letter or number.", x));
    eq(E.cleanIdNumber("  2023   0145 "), "2023 0145"); eq(E.cleanIdNumber(20230145), "20230145"); eq(E.cleanIdNumber(null), ""); eq(E.cleanIdNumber(undefined), "");
    eq(E.idNumberKey(" wcc 01 "), E.idNumberKey("WCC01"), "capitals and spaces do not matter");
    eq(E.idNumberKey("Ñ-7"), E.idNumberKey("ñ-7"));
    assert(E.idNumberKey("2023-0145") !== E.idNumberKey("20230145"), "a dash does");
    eq(E.idNumberKey(""), ""); eq(E.idNumberKey(null), "");
  });

  test("platform codes: cleaning, the limit, and a class's codes in the platforms' order", () => {
    eq(JSON.stringify(E.PLATFORMS.map(p => [p.key, p.label, p.header])), JSON.stringify([["orangeAppsCode", "OrangeApps", "OrangeApps code"], ["classInCode", "ClassIn", "ClassIn code"]]));
    eq(E.cleanCode("  0012\n 345  "), "0012 345"); eq(E.cleanCode("00123"), "00123", "leading zeros stay"); eq(E.cleanCode(284000001), "284000001"); eq(E.cleanCode(0), "0");
    [null, undefined, "", "   "].forEach(x => { eq(E.cleanCode(x), ""); eq(E.checkCode(x), null); });
    ["12345678", "AB-12/3.4:x", "Ñ 7", "=1+1", "x".repeat(40)].forEach(x => eq(E.checkCode(x), null, x));
    eq(E.checkCode("x".repeat(41)), "A code can have at most 40 characters.");
    eq(E.checkCode("12\u000034"), "A code cannot have invisible characters."); eq(E.checkCode("12\u200b34"), "A code cannot have invisible characters."); eq(E.checkCode("\ufeff1234"), null, "spaces around it, of any kind, are dropped");
    const both = { id: 1, classInCode: "2", orangeAppsCode: "1", units: 3 };
    eq(JSON.stringify(E.codesOf(both)), JSON.stringify([{ key: "orangeAppsCode", label: "OrangeApps", code: "1" }, { key: "classInCode", label: "ClassIn", code: "2" }]));
    eq(JSON.stringify(E.codesOf({ id: 1, classInCode: "2", orangeAppsCode: "" })), JSON.stringify([{ key: "classInCode", label: "ClassIn", code: "2" }]));
    [{ id: 1 }, {}, null, undefined, { orangeAppsCode: null }].forEach(s => eq(E.codesOf(s).length, 0));
  });

  test("platform codes: withCodes changes only the codes it is given; sameButCodes sees everything else", () => {
    const s = { id: 1, subjectCode: "IT101", note: "kept", orangeAppsCode: "1" };
    const a = E.withCodes(s, { classInCode: "  2 " });
    eq(JSON.stringify(a), JSON.stringify({ id: 1, subjectCode: "IT101", note: "kept", orangeAppsCode: "1", classInCode: "2" })); eq("classInCode" in s, false, "the class itself is not changed");
    const b = E.withCodes(a, { orangeAppsCode: "", classInCode: "3" });
    eq("orangeAppsCode" in b, false, "an empty code is left out"); eq(b.classInCode, "3");
    eq(JSON.stringify(E.withCodes(s, {})), JSON.stringify(s));
    assert(E.sameButCodes(s, b) && E.sameButCodes(a, s)); assert(E.sameButCodes({ id: 1, x: null }, { x: null, id: 1, classInCode: "9" }), "the order of the fields does not matter");
    assert(E.sameButCodes({ id: 1, prerequisiteCode: null, subjectName: "" }, { id: 1 }), "an empty field and none are the same (the form writes null, the database nothing)");
    assert(!E.sameButCodes({ id: 1, fixedSlotId: 0 }, { id: 1, fixedSlotId: null }), "but 0 is not empty (Monday, first period)");
    assert(!E.sameButCodes(s, Object.assign({}, s, { units: 3 }))); assert(!E.sameButCodes(s, Object.assign({}, s, { note: "other" })));
    assert(!E.sameButCodes({ id: 1, list: [1, 2] }, { id: 1, list: [2, 1] })); assert(E.sameButCodes({ id: 1, list: [1, 2] }, { id: 1, list: [1, 2] }));
  });

  test("describeSlots: times grouped by day, back-to-back periods as a range, whole days named", () => {
    const byId = Object.fromEntries(SLOTS.map(s => [s.id, s]));
    const sat = SLOTS.filter(s => s.day === "Sat").map(s => s.id);
    eq(E.describeSlots([periodAt("Fri", 4), periodAt("Fri", 5), periodAt("Fri", 6)].concat(sat), byId), "Fri P4–P6 · Sat (all day)");
    eq(E.describeSlots([periodAt("Mon", 5), periodAt("Wed", 1), periodAt("Mon", 1), periodAt("Mon", 2)], byId), "Mon P1–P2, P5 · Wed P1", "days in week order, periods sorted");
    eq(E.describeSlots([], byId), "No time slots selected");
    eq(E.describeSlots([periodAt("Tue", 3), 9999], byId), "Tue P3", "an unknown time is left out");
  });

  test("leave and availability requests are gone (2026-12-14): the engine has nothing for them", () => {
    ["requestTimesText", "requestSubject", "newRequestText", "requestAsk", "leaveAt", "leaveText", "putBack"].forEach(k => eq(typeof E[k], "undefined", k));
  });

  test("averageUnits: all assigned units divided by the number of teachers", () => {
    const faculty = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }];
    const sections = [{ units: 3 }, { units: 2 }, { units: 3 }, { units: 4 }, { units: 5 }];
    const genes = [{ facultyId: 0 }, { facultyId: 0 }, { facultyId: 1 }, { facultyId: -1 }, { facultyId: 9 }];
    eq(E.averageUnits(faculty, sections, genes), 2, "8 units over 4 teachers; no teacher, or one no longer listed, is not counted");
    eq(E.averageUnits([], sections, genes), 0, "no teachers");
  });

  test("repairSchedule: removing a room that classes used re-places only those classes", () => {
    const { d, genes } = baseSchedule(8);
    const used = genes.find((g, i) => g.roomId !== E.ONLINE_ROOM_ID && g.roomId !== -1).roomId;
    const rooms = d.rooms.filter(r => r.id !== used);
    const r = E.repairSchedule(d.faculty, rooms, d.sections, d.timeSlots, genes, GA);
    eq(brokenRules({ faculty: d.faculty, rooms, sections: d.sections }, r.genes).length, 0, "repaired schedule should break no rule");
    r.genes.forEach(g => assert(g.roomId !== used, "a class is still in the removed room"));
  });

  // ====================================================================
  // 7. A LOCKED SCHEDULE: updates that move nobody else, and classes for a new teacher
  // ====================================================================
  const sameGene = (a, b) => a.facultyId === b.facultyId && a.roomId === b.roomId && a.slotId === b.slotId;
  const pad = (genes, sections) => genes.concat(sections.slice(genes.length).map(() => ({ facultyId: -1, roomId: -1, slotId: -1, isNew: true })));

  test("a schedule is locked exactly when it is approved", () => {
    eq(E.isLocked({ approvalStatus: "Approved" }), true);
    [null, undefined, {}, { approvalStatus: "Pending Review" }, { approvalStatus: "Rejected" }, { approvalStatus: "approved" }].forEach(s => eq(E.isLocked(s), false, JSON.stringify(s)));
  });

  test("an update that keeps the others: only classes that break a rule change, over leaves, removed teachers and rooms, and new subjects", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const { d, genes } = baseSchedule(seed);
      let { faculty, rooms, sections } = d; const kind = seed % 4;
      if (kind === 0) { const t = faculty.slice().sort((a, b) => genes.filter(g => g.facultyId === b.id).length - genes.filter(g => g.facultyId === a.id).length)[0];
        const mine = genes.filter(g => g.facultyId === t.id).map(g => E.periodOfStart(g.slotId)).slice(0, 2); faculty = faculty.map(f => f.id === t.id ? { ...f, unavailableSlotIds: f.unavailableSlotIds.concat(mine) } : f); }
      if (kind === 1) faculty = faculty.filter(f => f.id !== genes[0].facultyId);
      if (kind === 2) { const used = genes.find(g => g.roomId >= 0); if (used) rooms = rooms.filter(r => r.id !== used.roomId); }
      if (kind === 3) sections = sections.concat([{ ...sections[0], id: 901, subjectCode: "N1", roomTypeRequired: "online", labUnits: 0 }, { ...sections[1], id: 902, subjectCode: "N2", sectionName: "BSIT-9Z", roomTypeRequired: "online", labUnits: 0 }]);
      const before = pad(genes, sections), affected = E.findConflictingIndices(faculty, rooms, sections, SLOTS, before);
      const r = E.repairSchedule(faculty, rooms, sections, SLOTS, genes, { generations: 30, popSize: 20, keepOthers: true });
      eq(r.genes.length, sections.length);
      r.genes.forEach((g, i) => { if (!affected.has(i)) assert(sameGene(g, before[i]), "seed " + seed + ": class " + i + " was not affected, but changed"); });
      r.changes.forEach(c => assert(affected.has(c.index), "a change that was not affected"));
      eq(r.shiftedToMakeRoom, 0);
      r.unplaced.forEach(i => assert(affected.has(i)));
      const broken = new Set(brokenRules({ faculty, rooms, sections }, r.genes).map(x => Number(x.split(" ")[1])));
      broken.forEach(i => assert(r.unplaced.length, "seed " + seed + ": class " + i + " breaks a rule, and nothing is listed as not placed"));
    }
  });

  test("Generate: a class with a fixed time is placed before a class only one teacher can take, so it keeps its time free", () => {
    // Found 2026-12-17 with a college workbook: a BSHM-1A lab that only one teacher could take was placed first, at Sat 8:00 AM,
    // and its students' class fixed at Sat P2 then had nowhere to go. Here: teacher A can only teach Sat P1-P6, so the lab first
    // took the start of Saturday, on top of the 3-hour lecture fixed at Sat P1.
    const free = [1, 2, 3, 4, 5, 6].map(p => periodAt("Sat", p));
    const faculty = [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 24, unavailableSlotIds: SLOTS.map(s => s.id).filter(id => !free.includes(id)), preferredDays: [] },
      { id: 1, name: "B", specializations: ["Networking"], maxUnits: 24, unavailableSlotIds: [], preferredDays: [] },
      { id: 2, name: "C", specializations: ["Networking"], maxUnits: 24, unavailableSlotIds: [], preferredDays: [] }];
    const rooms = [{ id: 0, name: "Lab", type: "laboratory", capacity: 40 }];
    const sections = [sec({ sectionName: "BSHM-1A", units: 1, labUnits: 1 }),                                     // a 3-hour lab only A can take
      sec({ sectionName: "BSHM-1A", requiredSpecialization: "Networking", roomTypeRequired: "online", fixedSlotId: periodAt("Sat", 1) })];
    const r = E.runGA(faculty, rooms, sections, SLOTS, { generations: 1, popSize: 1 });   // the seed alone: no random schedule can hide it
    eq(r.violations.total, 0, JSON.stringify(r.violations));
    eq(r.genes[1].slotId, slotAt("Sat", 1), "the fixed class is at its time");
    assert(r.genes[0].slotId >= slotAt("Sat", 1) + 6, "the lab after it, on Saturday: " + r.genes[0].slotId);
  });

  test("a class that fits nowhere without moving others keeps its place and is listed, now and at the next update", () => {
    const faculty = [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }, { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }];
    const online = over => sec(Object.assign({ roomTypeRequired: "online", sectionName: "BSIT-1A" }, over));
    // The first class is now fixed to Mon P2 (3 hours from 8:30 AM), when its students already have the second one (from 10:00 AM).
    const sections = [online({ fixedSlotId: periodAt("Mon", 2) }), online({ requiredSpecialization: "Networking" })];
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 0 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 6 }];
    const before = E.repairSchedule(faculty, [], sections, SLOTS, genes, GA);
    assert(before.genes[1].slotId !== 6, "an ordinary update makes room by moving the other class");
    let now = genes;
    for (let k = 0; k < 2; k++) {
      const r = E.repairSchedule(faculty, [], sections, SLOTS, now, Object.assign({ keepOthers: true }, GA));
      eq(JSON.stringify(r.genes), JSON.stringify(genes), "nothing changes"); eq(r.changes.length, 0); eq(JSON.stringify(r.unplaced), "[0]");
      now = r.genes;
    }
    // Two affected classes: the one that can move does, and not onto the place the other one keeps.
    const rooms = [{ id: 0, name: "Lab", type: "laboratory", capacity: 40 }];
    const short = over => sec(Object.assign({ units: 1, labUnits: 1 }, over));                            // a 3-hour lab
    const two = [short({ sectionName: "BSIT-1A", fixedSlotId: periodAt("Mon", 2) }), short({ sectionName: "BSIT-2A" }), sec({ sectionName: "BSIT-1A", requiredSpecialization: "Networking", roomTypeRequired: "online" })];
    const free = [periodAt("Mon", 1), periodAt("Mon", 2), periodAt("Mon", 3), periodAt("Tue", 1), periodAt("Tue", 2)];   // the only periods A can teach
    const f2 = [{ ...faculty[0], unavailableSlotIds: SLOTS.map(s => s.id).filter(id => !free.includes(id)) }, faculty[1]];
    const g2 = [{ facultyId: 0, roomId: 0, slotId: 0 }, { facultyId: 0, roomId: 0, slotId: hh("Wed", 0) }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 6 }];
    // (A run this short has no polish that could put a mistake right.)
    const r2 = E.repairSchedule(f2, rooms, two, SLOTS, g2, { keepOthers: true, generations: 1, popSize: 2 });
    assert(sameGene(r2.genes[0], g2[0]) && sameGene(r2.genes[2], g2[2]), "the stuck class and the other keep their places");
    eq(r2.genes[1].slotId, hh("Tue", 0), "not on top of the stuck class: the only free time left for it"); eq(JSON.stringify(r2.unplaced), "[0]");
    // A class that breaks two rules where it is, and would break only one on top of a class of its students: still not moved there.
    const f3 = [{ ...faculty[0], unavailableSlotIds: [periodAt("Mon", 1)] }, faculty[1]];
    const r3 = E.repairSchedule(f3, [], sections, SLOTS, genes, Object.assign({ keepOthers: true }, GA));
    eq(JSON.stringify(r3.genes), JSON.stringify(genes)); eq(JSON.stringify(r3.unplaced), "[0]");
    // The same beside an affected class that can be placed, so the polish does run.
    const three = sections.concat([online({ sectionName: "BSIT-3A" })]), g4 = genes.concat([{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Tue", 1) }]);
    const f4 = [{ ...f3[0], unavailableSlotIds: [periodAt("Mon", 1), periodAt("Tue", 1)] }, faculty[1]];
    const r4 = E.repairSchedule(f4, [], three, SLOTS, g4, Object.assign({ keepOthers: true }, GA));
    assert(sameGene(r4.genes[0], g4[0]) && sameGene(r4.genes[1], g4[1]), "neither the stuck class nor the other moved"); assert(r4.genes[2].slotId !== slotAt("Tue", 1)); eq(JSON.stringify(r4.unplaced), "[0]");
  });

  // ---- classes for a new teacher (giveClasses) ----
  const teach = (id, specs, maxUnits, more) => Object.assign({ id, name: "T" + id, specializations: specs, maxUnits, preferredDays: [], unavailableSlotIds: [], preferredSlotIds: [], teachingTimes: [] }, more);
  const cls = (n, over) => sec(Object.assign({ id: n, sectionName: "S-" + n, roomTypeRequired: "online" }, over));
  // A 3-hour class takes two periods, so these tests count in 3-hour blocks of a day: 1 is 7:00-10:00 AM, 2 10:00 AM-1:00 PM,
  // 3 1:00-4:00 PM, 4 4:00-7:00 PM.
  const at = (facultyId, day, block, roomId) => ({ facultyId, roomId: roomId == null ? E.ONLINE_ROOM_ID : roomId, slotId: hh(day, (block - 1) * 6) });
  const give = (faculty, sections, genes, id, rooms) => E.giveClasses(faculty, rooms || [], sections, SLOTS, genes, id);
  const brief = r => r.picks.map(p => p.index + ":" + p.why + ":" + p.from.facultyId + ">" + p.to.facultyId).join(" ");

  test("a new teacher's fair share: from the busiest teachers of the same areas, until the loads are even; only the teacher changes", () => {
    const faculty = [teach(1, ["Programming"], 12), teach(2, ["Programming"], 12), teach(3, ["Networking"], 12), teach(9, ["Programming"], 12)];
    const sections = [0, 1, 2, 3, 4, 5].map(n => cls(n)).concat([cls(6, { requiredSpecialization: "Networking" })]);
    const genes = [at(1, "Mon", 1), at(1, "Mon", 2), at(1, "Mon", 3), at(1, "Mon", 4), at(2, "Tue", 1), at(2, "Tue", 2), at(3, "Wed", 1)];
    const r = give(faculty, sections, genes, 9);
    eq(brief(r), "0:share:1>9 1:share:1>9", "two of teacher 1's four classes; teacher 2 (half full) and the other area keep theirs");
    eq(r.load, 0); eq(r.max, 12); eq(r.target, 6, "18 units of 36, so half of the newcomer's 12"); eq(r.none, null);
    r.picks.forEach(p => { eq(p.to.slotId, genes[p.index].slotId); eq(p.to.roomId, genes[p.index].roomId); });
    const after = E.withPicks(genes, sections, r.picks);
    after.forEach((g, i) => { if (!r.picks.some(p => p.index === i)) assert(g === genes[i], "the other classes are untouched"); });
    eq(brokenRules({ faculty, rooms: [], sections }, after).length, 0);
    eq(JSON.stringify(give(faculty, sections, genes, 9)), JSON.stringify(r), "the same situation, the same list");
    // The fair share is the average of everyone who shares an area: with a colleague who teaches nothing it is lower.
    const idle = faculty.concat(teach(4, ["Programming"], 24)), low = give(idle, sections, genes, 9);
    eq(low.picks.length, 1, "18 units of 60 is 30%, so about 3.6 of the newcomer's 12: " + brief(low)); eq(low.target, 3.6);
    // Asked again after it was applied: nothing more.
    const again = give(faculty, sections, after, 9); eq(again.picks.length, 0); eq(again.none, "even"); eq(again.load, 6);
  });

  test("a new teacher's classes: first those nobody can teach, then those whose teacher left, then those of teachers over their maximum", () => {
    const rooms = [{ id: 0, name: "Small", type: "laboratory", capacity: 20 }, { id: 1, name: "Lab", type: "laboratory", capacity: 40 }];
    const faculty = [teach(1, ["Programming"], 6), teach(2, ["Programming"], 21), teach(9, ["Programming", "Arts"], 21, { preferredDays: ["Wed"] })];
    const sections = [cls(0), cls(1), cls(2), cls(3), cls(4, { requiredSpecialization: "Arts", roomTypeRequired: "laboratory", enrolledStudents: 30 }), cls(5), cls(6)];
    const none = { facultyId: -1, roomId: -1, slotId: -1 };
    const genes = [at(1, "Mon", 1), at(1, "Mon", 2), at(1, "Mon", 3), at(77, "Tue", 1), none, none, at(2, "Thu", 1)];   // 5: removed by hand (others could teach it)
    const r = give(faculty, sections, genes, 9, rooms);
    eq(r.picks.map(p => p.index + ":" + p.why).join(" "), "4:noTeacher 3:left 0:over", "then enough: teacher 1 is within the maximum, and nobody is busier than the newcomer");
    const arts = r.picks[0].to; eq(arts.roomId, 1, "a lab with enough seats"); eq(E.timeOf(arts.slotId, 18).day, "Wed", "the first free time on a preferred day"); eq(E.timeOf(arts.slotId, 18).period, 1);
    eq(brokenRules({ faculty, rooms, sections }, E.withPicks(genes, sections, r.picks)).length, 0);
    // A new class that still waits is offered; its students' and the lab's other classes are respected.
    const late = sections.concat([cls(7, { sectionName: "S-7", roomTypeRequired: "laboratory", enrolledStudents: 30 })]);
    const busyLab = [1, 2, 3, 4].map(b => at(2, "Wed", b, 1));                          // the big lab all Wednesday: four 3-hour blocks
    const many = late.slice(0, 7).concat(busyLab.map((g, k) => cls(20 + k, { units: 1, labUnits: 1, roomTypeRequired: "laboratory", enrolledStudents: 30, requiredSpecialization: "Networking" })), [late[7]]);
    const f2 = faculty.concat([teach(2000, ["Networking"], 40)]);
    const g2 = genes.slice(0, 4).concat([at(9, "Fri", 1, 1), none, genes[6]], busyLab.map(g => ({ ...g, facultyId: 2000 })));
    const r2 = give(f2, many, g2, 9, rooms), w = r2.picks.find(p => p.index === many.length - 1);
    assert(w && w.why === "noTeacher", "the waiting class: " + brief(r2)); assert(E.timeOf(w.to.slotId, 18).day !== "Wed", "the only big enough lab is taken all Wednesday");
    // Teacher 1 (9 hours of 6) was over before; the newcomer, full, cannot relieve them.
    eq(brokenRules({ faculty: f2, rooms, sections: many }, E.withPicks(g2, many, r2.picks)).filter(x => !/left|unqualified 3$|over-maximum (1|2000)$/.test(x)).length, 0);
  });

  test("on an approved schedule a new teacher gets only classes nobody teaches or whose teacher left: a class keeps its teacher", () => {
    const rooms = [{ id: 0, name: "Small", type: "laboratory", capacity: 20 }, { id: 1, name: "Lab", type: "laboratory", capacity: 40 }];
    const faculty = [teach(1, ["Programming"], 6), teach(2, ["Programming"], 21), teach(9, ["Programming", "Arts"], 21, { preferredDays: ["Wed"] })];
    const sections = [cls(0), cls(1), cls(2), cls(3), cls(4, { requiredSpecialization: "Arts", roomTypeRequired: "laboratory", enrolledStudents: 30 }), cls(5), cls(6)];
    const none = { facultyId: -1, roomId: -1, slotId: -1 };
    const genes = [at(1, "Mon", 1), at(1, "Mon", 2), at(1, "Mon", 3), at(77, "Tue", 1), none, none, at(2, "Thu", 1)];
    const r = E.giveClasses(faculty, rooms, sections, SLOTS, genes, 9, { locked: true });
    eq(r.picks.map(p => p.index + ":" + p.why).join(" "), "4:noTeacher 3:left", "teacher 1 stays over their maximum: nothing is taken from them");
    const f2 = [teach(1, ["Programming"], 12), teach(2, ["Programming"], 12), teach(9, ["Programming"], 12)];
    const s2 = [0, 1, 2, 3].map(n => cls(n)), g2 = [at(1, "Mon", 1), at(1, "Mon", 2), at(1, "Mon", 3), at(2, "Tue", 1)];
    assert(give(f2, s2, g2, 9).picks.length > 0, "not approved: a fair share");
    const locked = E.giveClasses(f2, [], s2, SLOTS, g2, 9, { locked: true });
    eq(locked.picks.length, 0); eq(locked.none, "locked", "every class here has a teacher who keeps it");
  });

  test("a new teacher never gets more than their maximum, a time they cannot teach, or two classes at once", () => {
    const base = [teach(1, ["Programming"], 21)], sections = [0, 1, 2, 3, 4, 5].map(n => cls(n));
    const genes = [at(1, "Mon", 1), at(1, "Mon", 3), at(1, "Tue", 1), at(1, "Mon", 2), at(1, "Tue", 3), at(1, "Mon", 4)];
    eq(give(base.concat(teach(9, ["Programming"], 5)), sections, genes, 9).picks.length, 1, "5 units hold one class of 3");
    const only = give(base.concat(teach(9, ["Programming"], 21, { unavailableSlotIds: [periodAt("Mon", 1), periodAt("Mon", 2)], teachingTimes: ["Morning", "Evening"] })), sections, genes, 9);
    eq(only.picks.map(p => p.index).sort().join(), "2,5", "not Mon P1-P2 (unavailable), and not a class that reaches the afternoon (10:00 AM-1:00 PM, 1:00-4:00 PM)");
    const two = [teach(1, ["Programming"], 6), teach(2, ["Programming"], 6), teach(9, ["Programming"], 21)];
    const same = give(two, sections.slice(0, 4), [at(1, "Mon", 1), at(1, "Mon", 2), at(2, "Mon", 1), at(2, "Mon", 2)], 9);
    eq(new Set(same.picks.map(p => p.to.slotId)).size, same.picks.length, "never two at one time");
    const busy = give(two, sections.slice(0, 5), [at(1, "Mon", 1), at(1, "Mon", 2), at(2, "Mon", 1), at(2, "Mon", 2), at(9, "Mon", 1)], 9);
    assert(!busy.picks.some(p => p.to.slotId === hh("Mon", 0)), "nor at a time they already teach");
  });

  test("a new teacher's classes: no rule is broken and nobody is left with less than the newcomer, on ten schedules", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const d = seed % 2 ? E.generateExpandedData(seed) : E.generateSyntheticData(9, 18, 6, seed);
      const genes = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, GA).genes;
      const me = teach(5000, [E.SPECIALIZATIONS[seed % 8], E.SPECIALIZATIONS[(seed + 3) % 8]], 18), faculty = d.faculty.concat(me);
      const r = E.giveClasses(faculty, d.rooms, d.sections, SLOTS, genes, me.id), after = E.withPicks(genes, d.sections, r.picks);
      const units = (g, id) => g.reduce((t, x, i) => t + (x.facultyId === id ? E.hoursOf(d.sections[i]) : 0), 0);   // hours
      assert(units(after, me.id) <= me.maxUnits);
      eq(brokenRules({ faculty, rooms: d.rooms, sections: d.sections }, after).length, brokenRules({ faculty, rooms: d.rooms, sections: d.sections }, genes).length, "seed " + seed);
      const share = units(after, me.id) / me.maxUnits;
      r.picks.filter(p => p.why === "share").forEach(p => { const t = d.faculty.find(f => f.id === p.from.facultyId); assert(units(after, t.id) / t.maxUnits >= share - 1e-9, "seed " + seed + ": " + t.name + " ends below the newcomer"); });
      after.forEach((g, i) => { if (!r.picks.some(p => p.index === i)) assert(sameGene(g, genes[i])); });
    }
  });

  // engine.js and app.jsx run as plain page scripts, so their top-level names share one scope: a const, let or class
  // name declared in both stops the app from starting ("Identifier ... has already been declared"), a blank page.
  // shortcut: reads only the first name of a line like "const a = 1, b = 2"; parse the files if that style appears.
  if (inNode) test("engine.js and app.jsx never both declare a top-level name that one of them declares with const, let or class", () => {
    const fs = require("fs"), path = require("path");
    const top = (file, kinds) => new Set([...fs.readFileSync(path.join(__dirname, "..", file), "utf8")
      .matchAll(new RegExp("^(?:" + kinds + ")\\s*(?:([A-Za-z_$][\\w$]*)|\\{([^}]*)\\})", "gm"))]
      .flatMap(m => m[1] ? [m[1]] : m[2].split(",").map(p => p.split(":").pop().split("=")[0].trim()).filter(Boolean)));
    const ALL = "const|let|var|class|function\\*?|async function", LEXICAL = "const|let|class";
    const clash = (a, b) => [...top(a, LEXICAL)].filter(n => top(b, ALL).has(n));
    eq(clash("engine.js", "app.jsx").concat(clash("app.jsx", "engine.js")).join(", "), "", "declared in both");
    assert(top("app.jsx", LEXICAL).has("useState") && top("engine.js", LEXICAL).has("DAY_NAMES"), "the names are read (destructuring too)");
  });

  // ---- the AI's suggestions in Edit Assignment (suggestTeachers, panel revision 2026-12-12) ----
  const mon1 = () => ({ slotId: hh("Mon", 0) }), order = list => list.map(x => x.id).join();   // the times chosen in Edit Assignment
  test("suggestTeachers: free before busy, under the maximum before over it, then a preferred day, then the lighter share", () => {
    const sections = [0, 1, 2, 3, 4, 5].map(n => cls(n));            // online, 3 units: 3 hours each
    // Class 0 is edited, at Mon P1. T1 teaches class 1 then; T2 has classes 2 and 3 on other days (6 of 21 hours); T3 class 4
    // (3 of 21) and prefers Monday; T4 class 5 (3 of 9) and prefers Monday too; T5 nothing, but a maximum of 2; T6 another area.
    const faculty = [teach(1, ["Programming"], 21), teach(2, ["Programming"], 21), teach(3, ["Programming"], 21, { preferredDays: ["Mon"] }),
      teach(4, ["Programming"], 9, { preferredDays: ["Mon"] }), teach(5, ["Programming"], 2), teach(6, ["Arts"], 21)];
    const genes = [at(1, "Mon", 1), at(1, "Mon", 1), at(2, "Tue", 1), at(2, "Wed", 1), at(3, "Thu", 1), at(4, "Fri", 1)];
    const s = E.suggestTeachers(faculty, sections, genes, 0, mon1());
    eq(order(s), "3,4,2,5,1", "only the qualified, best first");
    eq(order(s.filter(x => x.ok)), "3,4,2", "free and under the maximum");
    eq(s[0].reason, "Free at this time · 3 of 21 hours · prefers Monday");
    eq(s[3].reason, "Free at this time · 0 of 2 hours · over the maximum with this class");
    eq(s[4].reason, "Teaches another class at this time"); eq(s[4].hours, 3);
  });

  test("suggestTeachers: what stops a teacher is said; the class being edited is neither busy nor counted", () => {
    const sections = [cls(0), cls(1)], slot = mon1(), mon = periodAt("Mon", 1);
    const faculty = [teach(1, ["Programming"], 21), teach(2, ["Programming"], 21, { unavailableSlotIds: [mon] }),
      teach(3, ["Programming"], 21, { teachingTimes: ["Evening"] }), teach(4, ["Programming"], 21), teach(5, ["Programming"], 21, { unitsElsewhere: 6, preferredSlotIds: [mon] })];
    const genes = [at(1, "Mon", 1), at(4, "Tue", 2)];
    const busy = [{ facultyId: 4, roomId: -2, slotId: 3, halves: 6, units: 3 }];   // another department's class from 8:30 AM: it meets this time partly
    const s = E.suggestTeachers(faculty, sections, genes, 0, slot, busy), by = id => s.find(x => x.id === id);
    eq(by(1).reason, "Free at this time · 0 of 21 hours", "its own class: not busy, not counted");
    eq(by(2).problem, "Can't teach at this time"); eq(by(3).problem, "Teaches only in the Evening");
    eq(by(4).problem, "Teaches for another department at this time"); eq(by(4).hours, 3);
    eq(by(5).reason, "Free at this time · 6 of 21 hours", "a shared teacher's hours elsewhere count; a time once asked for in a request is no preference (2026-12-14)");
    eq(order(s.filter(x => x.ok)), "1,5", "the lighter load first");
    eq(E.suggestTeachers(faculty, sections, genes, 0, null)[0].reason, "0 of 21 hours", "no time chosen: nothing is said about one");
  });

  test("suggestTeachers: a matching exact preferred period ranks before preferred days; legacy request periods stay ignored", () => {
    const sections = [cls(0)], exact = periodAt("Mon", 1);
    const faculty = [teach(1, ["Programming"], 21, { preferredDays: ["Mon"] }),
      teach(2, ["Programming"], 21, { preferredTimeSlotIds: [exact] }),
      teach(3, ["Programming"], 21, { preferredSlotIds: [exact] })];
    const r = E.suggestTeachers(faculty, sections, [{ facultyId: -1, roomId: -1, slotId: -1 }], 0, mon1());
    eq(order(r), "2,1,3");
    assert(/matches preferred time/.test(r[0].reason));
    assert(!/matches preferred/.test(r[2].reason), "legacy request periods remain ignored");
  });

  test("when no class can be given, the reason is said", () => {
    const sections = [cls(0), cls(1)], genes = [at(1, "Mon", 1), at(1, "Mon", 2)], busy = teach(1, ["Programming"], 6);
    const why = (me, g, s) => { const r = give([busy, me], s || sections, g || genes, 9); eq(r.picks.length, 0); return r.none; };
    eq(why(teach(9, ["Arts"], 12)), "area", "no class needs the area");
    eq(why(teach(9, ["Programming"], 2)), "full", "no room for even one class");
    eq(why(teach(9, ["Programming"], 12, { teachingTimes: ["Evening"] })), "time", "never free when they are");
    eq(why(teach(9, ["Programming"], 3), [at(1, "Mon", 1), at(9, "Tue", 1)]), "full", "already at the maximum");
    eq(why(teach(9, ["Programming"], 6), [at(1, "Mon", 1), at(9, "Tue", 1)]), "even", "nobody carries more");
  });

  // ---------------- the Overview's sentences (engine.js, used by app.jsx) ----------------
  const stage = (canGenerate, result) => { const s = E.scheduleStage({ canGenerate, result }); return s.stage + " " + s.step; };
  test("the term's schedule card: before any data, data in, waiting for review, approved", () => {
    eq(stage(false, null), "upload 1", "a first visit: the school's data comes first");
    eq(stage(true, null), "generate 2", "data in, nothing generated");
    eq(stage(true, { approvalStatus: "Pending Review" }), "review 3", "a new schedule waits for review");
    eq(stage(true, {}), "review 3", "a schedule saved before approval statuses counts as waiting for review");
    eq(stage(true, { approvalStatus: "Approved" }), "approved 4", "approved and locked: keep it up to date");
    eq(stage(false, { approvalStatus: "Pending Review" }), "review 3", "a schedule that exists is shown whatever the data source");
  });

  test("the term's schedule card: a change waiting for an update comes first; a rejected schedule goes back to Generate", () => {
    const waiting = { reason: "Approved leave", triggers: [] };
    eq(stage(true, { approvalStatus: "Approved", needsRegeneration: waiting }), "update 4", "after approval: step 4");
    eq(stage(true, { approvalStatus: "Pending Review", needsRegeneration: waiting }), "update 3", "before approval: still step 3");
    eq(stage(true, { approvalStatus: "Rejected", needsRegeneration: waiting }), "update 3", "the update is the next thing to do");
    eq(stage(true, { approvalStatus: "Rejected" }), "rejected 2", "rejected: make a new one");
  });

  test("dates on the Overview: today, yesterday, a date this year, a date in another year", () => {
    const now = new Date(2026, 11, 3, 13, 38);
    eq(E.dayText(new Date(2026, 11, 3, 0, 5), now), "Today");
    eq(E.dayText(new Date(2026, 11, 2, 23, 59), now), "Yesterday");
    eq(E.dayText(new Date(2026, 10, 30, 9, 0), now), "Nov 30");
    eq(E.dayText(new Date(2025, 11, 31, 9, 0), now), "Dec 31, 2025", "another year names it");
    eq(E.dayText(new Date(2027, 0, 1, 9, 0).toISOString(), new Date(2027, 0, 1, 10, 0)), "Today", "an ISO string works too");
    eq(E.dayText(new Date(2026, 11, 31, 22, 0), new Date(2027, 0, 1, 8, 0)), "Yesterday", "across the new year");
    eq(E.shortWhen(new Date(2026, 11, 3, 13, 37), now), "Today, 1:37 PM");
    eq(E.shortWhen(new Date(2026, 10, 30, 0, 5), now), "Nov 30, 12:05 AM");
  });

  test("the teaching load in one sentence: problems first, then how many are balanced", () => {
    const b = over => Object.assign({ "Overloaded": 0, "Near capacity": 0, "Balanced": 0, "Light load": 0, "Underloaded": 0, "No assignment yet": 0 }, over);
    eq(E.loadSentence(b({}), 0), "There are no teachers yet.");
    eq(E.loadSentence(b({ "No assignment yet": 5 }), 5), "No teacher has classes yet.");
    eq(E.loadSentence(b({ "Overloaded": 1, "Balanced": 9 }), 10), "1 teacher is over their maximum hours.");
    eq(E.loadSentence(b({ "Overloaded": 3, "Balanced": 7 }), 10), "3 teachers are over their maximum hours.");
    eq(E.loadSentence(b({ "Balanced": 18, "Near capacity": 1, "Light load": 3 }), 22), "Most teachers have a balanced load.");
    eq(E.loadSentence(b({ "Balanced": 5, "Light load": 5 }), 10), "5 of 10 teachers have a balanced load.", "exactly half is not most");
    eq(E.loadSentence(b({ "Balanced": 1 }), 1), "Most teachers have a balanced load.");
  });

  test("lists in sentences", () => {
    eq(E.andList([]), "");
    eq(E.andList(["Mon"]), "Mon");
    eq(E.andList(["Mon", "Tue"]), "Mon and Tue");
    eq(E.andList(["Mon", "Tue", "Wed", "Fri", "Sat"]), "Mon, Tue, Wed, Fri and Sat");
  });

  test("page buttons: every page up to 7, otherwise the first, the last, the current one and its neighbours, with … for a gap", () => {
    const pages = (p, n) => JSON.stringify(E.pageNumbers(p, n));
    eq(pages(1, 0), "[]", "no pages");
    eq(pages(1, 1), "[]", "one page needs no buttons");
    eq(pages(1, 3), "[1,2,3]");
    eq(pages(4, 7), "[1,2,3,4,5,6,7]", "7 pages: all of them");
    eq(pages(1, 20), '[1,2,3,4,5,"…",20]');
    eq(pages(4, 20), '[1,2,3,4,5,"…",20]', "near the start: no gap before");
    eq(pages(5, 20), '[1,"…",4,5,6,"…",20]');
    eq(pages(10, 20), '[1,"…",9,10,11,"…",20]');
    eq(pages(17, 20), '[1,"…",16,17,18,19,20]', "near the end: no gap after");
    eq(pages(20, 20), '[1,"…",16,17,18,19,20]');
    eq(pages(99, 20), pages(20, 20), "a page past the end is the last");
    eq(pages(0, 20), pages(1, 20), "a page before the start is the first");
    for (let n = 2; n <= 30; n++) for (let p = 1; p <= n; p++) {
      const list = E.pageNumbers(p, n);
      eq(list.length <= 7 && list[0] === 1 && list[list.length - 1] === n && list.includes(p), true, p + " of " + n + ": " + JSON.stringify(list));
      list.forEach((x, k) => { if (k && x !== "…" && list[k - 1] !== "…") eq(x, list[k - 1] + 1, "in order, without a hidden gap: " + JSON.stringify(list)); });
    }
  });

  test("preferredDayCounts: placed classes on their teacher's preferred days; removed and unplaced ones are skipped", () => {
    const facultyById = { 7: { id: 7, preferredDays: ["Mon"] } };
    const genes = [{ facultyId: 7, slotId: 0 }, { facultyId: 7, slotId: 27 },   // one on a preferred day (Mon), one not (Tue)
      { facultyId: -1, slotId: 0 }, { facultyId: 7, slotId: -1 }, { facultyId: 99, slotId: 0 }];   // removed, unplaced, a deleted teacher
    const r = E.preferredDayCounts(genes, facultyById, SLOTS);
    eq(r.preferred, 1, "on a preferred day");
    eq(r.other, 1, "on another day");
    const both = E.preferredDayCounts([{ facultyId: 7, slotId: 27, lectureSlotId: 0 }], facultyById, SLOTS);
    eq(both.preferred + " " + both.other, "1 1", "a class with a lecture and a lab counts each meeting");
  });

  test("preferredTimeSlotCounts: lecture and lab starts are both checked", () => {
    const facultyById = { 7: { id: 7, preferredTimeSlotIds: [periodAt("Mon", 1), periodAt("Tue", 1)] } };
    const r = E.preferredTimeSlotCounts([{ facultyId: 7, slotId: slotAt("Tue", 1), lectureSlotId: slotAt("Mon", 1) }], facultyById);
    eq(r.preferred + " " + r.other, "2 0");
  });

  // Department approval: Full Regenerate keeps the approved departments' classes and builds the others again around them.
  test("keepGenes: the kept classes stay, the others are built again around them without conflicts", () => {
    const s = E.generateSyntheticData(20, 48, 12, 1), settings = { generations: 140, popSize: 50 };
    const first = E.runGA(s.faculty, s.rooms, s.sections, s.timeSlots, settings);
    const keepGenes = first.genes.map((g, i) => (i % 2 === 0 ? g : null));
    const again = E.runGA(s.faculty, s.rooms, s.sections, s.timeSlots, Object.assign({ keepGenes }, settings));
    keepGenes.forEach((g, i) => { if (g) eq(JSON.stringify(again.genes[i]), JSON.stringify(g), "class " + i + " moved"); });
    const rebuilt = again.genes.filter((g, i) => !keepGenes[i] && JSON.stringify(g) !== JSON.stringify(first.genes[i])).length;
    assert(rebuilt > 0, "nothing was built again");
    assert(again.violations.total <= first.violations.total, "conflicts went up: " + first.violations.total + " → " + again.violations.total);
  });

  // ====================================================================
  // 8. REAL CLASS LENGTHS (2026-12-14): a lecture unit is 1 hour online, a lab unit 3 hours in a laboratory
  // ====================================================================
  const L = o => sec(Object.assign({ units: 1, labUnits: 1, sectionName: "1A" }, o));                 // a 3-hour lab
  const O = o => sec(Object.assign({ units: 2, labUnits: 0, roomTypeRequired: "online", sectionName: "1A" }, o));
  const B = o => sec(Object.assign({ units: 3, labUnits: 1, sectionName: "1A" }, o));                 // 2 h lecture + 3 h lab
  const hh = (day, h) => E.DAYS.indexOf(day) * 27 + h;                                                // h: half hours after 7:00 (a half-hour start: hh("Tue", 3) is Tue 8:30 AM)

  test("times: a period starts 3 half hours after the one before, and a meeting ends within its day", () => {
    eq(E.HALVES, 27); eq(E.startOfPeriod(10), 30); eq(E.periodOfStart(30), 10); eq(E.periodOfStart(29), 9);
    eq(E.fits(hh("Mon", 21), 6), true); eq(E.fits(hh("Mon", 22), 6), false); eq(E.fits(-1, 6), false);
    eq(E.timeOf(hh("Tue", 2), 4).label, "Tue 8:00-10:00 AM");
    eq(E.overlaps(0, 4, 4, 2), false); eq(E.overlaps(0, 5, 4, 2), true); eq(E.overlaps(26, 6, 27, 6), false);
  });
  test("meetings: lecture units are hours online, lab units 3 hours in a laboratory", () => {
    eq(JSON.stringify(E.needsOf(B())), '[{"kind":"lecture","halves":4},{"kind":"lab","halves":6}]');
    eq(JSON.stringify(E.needsOf(L())), '[{"kind":"lab","halves":6}]');
    eq(JSON.stringify(E.needsOf(O())), '[{"kind":"lecture","halves":4}]');
    eq(E.needsOf(sec({ units: 3 })).map(n => n.kind + n.halves).join(), "lab18");      // saved before: all lab
    const g = { facultyId: 0, roomId: 0, slotId: hh("Wed", 12), lectureSlotId: hh("Mon", 0) };
    eq(E.meetingsOf(B(), g).map(m => [m.kind, m.start, m.halves, m.roomId].join(":")).join(), "lecture:0:4:-2,lab:66:6:0");
    eq(E.timeText(B(), g), "Mon 7:00-9:00 AM + Wed 1:00-4:00 PM");
    const noLecture = Object.assign({}, g, { lectureSlotId: undefined });
    eq(E.isPlaced(B(), noLecture), false); eq(E.meetingsOf(B(), noLecture).length, 1);
    eq(E.meetingsOf(L(), g).length, 1);                                               // a lecture time left over is ignored
    eq(E.meetingsOf(L(), Object.assign({}, g, { facultyId: -1 })).length, 0);
  });
  test("meetings: can't teach and teaching time cover the whole meeting", () => {
    const fac = { unavailableSlotIds: [1] };                                          // Mon 8:30-10:00 AM
    eq(E.blockedAt(fac, hh("Mon", 0), 4), "unavailable"); eq(E.blockedAt(fac, hh("Mon", 0), 3), null);
    eq(E.blockedAt({ teachingTimes: ["Morning"] }, hh("Mon", 6), 6), "teachingTime");
    eq(E.blockedAt({ busy: [{ start: hh("Mon", 2), halves: 4 }] }, hh("Mon", 5), 2), "elsewhere");
  });

  const T = o => Object.assign({ id: 0, name: "T", specializations: ["Programming"], maxUnits: 24, preferredDays: [], teachingTimes: [], unavailableSlotIds: [] }, o);
  const R = o => Object.assign({ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }, o);
  const gn = (slotId, o) => Object.assign({ facultyId: 0, roomId: 0, slotId }, o);
  const tally = (sections, genes, fac, rooms) => E.countViolations(fac || [T()], rooms || [R()], sections, SLOTS, genes);

  test("overlap: two meetings with different starts clash, back to back does not", () => {
    const v = tally([L(), L()], [gn(hh("Mon", 0)), gn(hh("Mon", 2))]);
    eq([v.facultyConflicts, v.roomConflicts, v.sectionConflicts, v.total].join(), "1,1,1,3");
    eq(tally([L(), L()], [gn(hh("Mon", 0)), gn(hh("Mon", 6))]).total, 0);
    const e = E.listConflicts([T()], [R()], [L(), L()], SLOTS, [gn(hh("Mon", 0)), gn(hh("Mon", 2))]).find(x => x.rule === "facultyConflicts");
    eq([e.start, e.halves, e.count].join(), [hh("Mon", 2), 4, 1].join());
  });
  test("overlap: a class's lecture and lab cannot be at once", () => {
    const v = tally([B()], [gn(hh("Mon", 0), { lectureSlotId: hh("Mon", 2) })]);
    eq([v.facultyConflicts, v.sectionConflicts, v.roomConflicts].join(), "1,1,0");
  });
  test("fixed time is the first meeting's start", () => {
    const s = [B({ fixedSlotId: 1 })];                                                  // Mon 8:30 AM
    eq(tally(s, [gn(hh("Tue", 0), { lectureSlotId: hh("Mon", 3) })]).fixedSlot, 0);
    eq(tally(s, [gn(hh("Tue", 0), { lectureSlotId: hh("Mon", 0) })]).fixedSlot, 1);
  });
  test("a day ends at 8:30 PM, and a meeting longer than it cannot be placed", () => {
    eq(tally([L()], [gn(hh("Mon", 23))]).unavailable, 1);
    const long = L({ units: 5, labUnits: 5 }), late = L({ fixedSlotId: 8 });           // 15 hours; 3 hours from 7:00 PM
    [long, late].forEach(s => { eq(E.canBePlaced([T()], [R()], s), false); eq(tally([s], [gn(-1, { facultyId: -1, roomId: -1 })]).unplaceable, 1); });
    eq(E.whyNotAt([T()], [R()], [L()], SLOTS, [gn(0)], 0, 0, hh("Mon", 24)).some(w => w.kind === "tooLong"), true);
  });
  test("busy elsewhere: a room and a shared teacher", () => {
    eq(tally([L()], [gn(hh("Mon", 2))], [T()], [R({ busy: [{ start: 0, halves: 6 }] })]).roomConflicts, 1);
    eq(tally([L()], [gn(hh("Mon", 2))], [T({ busy: [{ start: 0, halves: 6 }] })]).unavailable, 1);
  });
  test("placing avoids a room another department holds (an update, give classes, why not)", () => {
    const rooms = [R({ busy: [{ start: 0, halves: 6 }] }), R({ id: 1, name: "Lab 2" })];
    const up = E.repairSchedule([T()], rooms, [L()], SLOTS, [], { keepOthers: true, generations: 5, popSize: 4 }).genes[0];
    assert(!(up.roomId === 0 && up.slotId < 6), "an update put it in the held room: " + JSON.stringify(up));
    const only = [R({ busy: [0, 1, 2, 3, 4, 5].map(d => ({ start: d * 27, halves: 27 })) })];
    eq(E.giveClasses([T()], only, [L()], SLOTS, [{ facultyId: -1, roomId: -1, slotId: -1, isNew: true }], 0).picks.length, 0, "the only lab is held all week");
    eq(JSON.stringify(E.whyNotAt([T()], only, [L()], SLOTS, [gn(-1, { facultyId: -1, roomId: -1 })], 0, 0, 0)), '[{"kind":"room"}]');
  });
  test("lab units added later: an update gives the class its lecture and keeps the lab", () => {
    const genes = [gn(hh("Tue", 4))], v = tally([B()], genes);
    eq([v.waiting, v.total].join(), "1,0"); assert(E.findConflictingIndices([T()], [R()], [B()], SLOTS, genes).has(0));
    const g = E.repairSchedule([T()], [R()], [B()], SLOTS, genes).genes[0];
    eq(g.slotId, hh("Tue", 4)); assert(E.isPlaced(B(), g));
  });
  test("an update that only needs another room keeps both times", () => {
    const g = E.repairSchedule([T()], [R({ id: 1 })], [B()], SLOTS, [gn(hh("Mon", 4), { lectureSlotId: hh("Tue", 0) })]).genes[0];
    eq([g.roomId, g.slotId, g.lectureSlotId].join(), [1, hh("Mon", 4), hh("Tue", 0)].join());
  });
  test("give classes and suggestions see a teacher busy for part of a meeting", () => {
    const left = h => [gn(hh("Mon", 0), { facultyId: 1 }), gn(hh("Mon", h), { facultyId: 99, roomId: 1 })];
    const give = h => E.giveClasses([T({ id: 1 })], [R(), R({ id: 1 })], [L(), L({ sectionName: "1B" })], SLOTS, left(h), 1).picks.length;
    eq(give(2), 0); eq(give(6), 1);
    eq(E.suggestTeachers([T()], [L(), L()], [gn(hh("Mon", 0)), gn(hh("Tue", 0))], 1, { slotId: hh("Mon", 2) })[0].problem, "Teaches another class at this time");
  });
  test("class lengths: meetings of one day go side by side only when they overlap", () => {
    eq(E.lanes([{ start: 0, halves: 6 }, { start: 2, halves: 4 }, { start: 6, halves: 2 }]).map(l => l.map(x => x.start).join()).join("|"), "0,6|2");
    eq(E.lanes([{ start: 3, halves: 2 }, { start: 0, halves: 3 }]).map(l => l.map(x => x.start).join()).join("|"), "0,3");
    eq(E.lanes([]).length, 0);
  });
  test("a teacher whose time is shorter than the lab: a conflict, not a hang", () => {
    const r = E.runGA([T({ teachingTimes: ["Morning"] })], [R()], [L({ units: 2, labUnits: 2 })], SLOTS, { generations: 5 });
    assert(r.violations.total > 0);
  });
  test("samples: every class placed with all its meetings and no conflict", () => {
    [E.generateSyntheticData(10, 20, 7, 42), E.generateExpandedData(7)].forEach(d => {
      const r = E.runGA(d.faculty, d.rooms, d.sections, SLOTS, { generations: 40 });
      eq(r.violations.total, 0);
      d.sections.forEach((s, i) => {
        assert(E.isPlaced(s, r.genes[i]), s.subjectCode);
        E.meetingsOf(s, r.genes[i]).forEach(m => assert((m.start % 27) % 2 === 0 || m.start % 27 + m.halves === 27, "odd start"));
      });
    });
  });

  // ---------------- run everything ----------------
  const t0 = Date.now();
  let passed = 0, failed = 0;
  tests.forEach(t => {
    const s = Date.now();
    try { t.fn(); passed++; show("  ok   " + t.name + "  (" + (Date.now() - s) + " ms)"); }
    catch (e) { failed++; show("  FAIL " + t.name + "\n         " + e.message); }
  });
  show("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  window.__testResult = { passed, failed };
  if (inNode) process.exit(failed ? 1 : 0);
})();
