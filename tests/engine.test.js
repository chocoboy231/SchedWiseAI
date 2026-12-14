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
  const slotAt = (day, period) => SLOTS.find(s => s.day === day && s.period === period).id;   // slotAt("Wed", 2) -> its id
  const isEveningSlot = id => SLOTS[id].period > 6;                                              // 4:00 PM or later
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
  // Clean schedule for mini(): three different times, so nothing clashes.
  const CLEAN = [{ facultyId: 0, roomId: 0, slotId: 0 }, { facultyId: 1, roomId: 0, slotId: 1 }, { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 2 }];
  const clone = g => g.map(x => Object.assign({}, x));

  // Independent rule checker: returns a list of strings, one per broken rule.
  function brokenRules(d, genes) {
    const out = [], fb = {}, rb = {}, sb = {};
    const fById = Object.fromEntries(d.faculty.map(f => [f.id, f])), rById = Object.fromEntries(d.rooms.map(r => [r.id, r]));
    genes.forEach((g, i) => {
      const s = d.sections[i], f = fById[g.facultyId];
      if (g.facultyId === -1 || g.roomId === -1 || g.slotId === -1) return;          // manually removed
      if (!f || !f.specializations.includes(s.requiredSpecialization)) out.push("unqualified " + i);
      if (f && (f.unavailableSlotIds || []).includes(g.slotId)) out.push("unavailable " + i);
      // Teaching time: Morning = P1-P3, Afternoon = P4-P6, Evening = P7-P9; none listed = any time.
      const block = p => (p <= 3 ? "Morning" : p <= 6 ? "Afternoon" : "Evening");
      if (f && (f.teachingTimes || []).length && !f.teachingTimes.includes(block(SLOTS[g.slotId].period))) out.push("outside-teaching-time " + i);
      if (s.fixedSlotId != null && g.slotId !== s.fixedSlotId) out.push("fixed " + i);
      if (s.roomTypeRequired === "online") { if (g.roomId !== E.ONLINE_ROOM_ID) out.push("online-room " + i); }
      else {
        const r = rById[g.roomId];
        if (!r || r.type !== s.roomTypeRequired) out.push("room-type " + i);
        else if (r.capacity < s.enrolledStudents) out.push("capacity " + i);
        const rk = g.roomId + "@" + g.slotId; if (rb[rk]) out.push("room-clash " + i); rb[rk] = true;
      }
      const fk = g.facultyId + "@" + g.slotId; if (fb[fk]) out.push("teacher-clash " + i); fb[fk] = true;
      // One section's students cannot attend two classes at once (same program, section, semester and school year).
      if (String(s.sectionName || "").trim()) {
        const sk = [s.program, s.sectionName, s.semester, s.schoolYear].map(x => String(x || "").trim().toLowerCase()).join("|") + "@" + g.slotId;
        if (sb[sk]) out.push("section-clash " + i); sb[sk] = true;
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
    eq(JSON.stringify(E.upgradeSlotList(oldThursday, 6)), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9].map(p => slotAt("Thu", p))), "all of Thursday");
    eq(JSON.stringify(E.upgradeSlotList([6, 7, 30], 6)), JSON.stringify([slotAt("Tue", 1), slotAt("Tue", 2), slotAt("Sat", 1)]), "single periods keep day and period");
    eq(JSON.stringify(E.upgradeSlotList([], 6)), "[]");
    eq(JSON.stringify(E.upgradeSlotList([slotAt("Mon", 8)], 9)), JSON.stringify([slotAt("Mon", 8)]), "already nine periods: unchanged");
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
    const two = same.slice(); two[2] = { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 5 };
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
    assert(E.canTeachAt(evening, SLOTS[slotAt("Mon", 7)]) && E.canTeachAt(evening, SLOTS[slotAt("Sat", 9)]), "evening periods are allowed");
    assert(!E.canTeachAt(evening, SLOTS[slotAt("Mon", 6)]) && !E.canTeachAt(evening, SLOTS[slotAt("Tue", 1)]), "daytime periods are not");
    assert(E.canTeachAt({ teachingTimes: [] }, SLOTS[0]) && E.canTeachAt({}, SLOTS[0]), "no teaching time: any time");
  });

  test("countViolations: a class outside its teacher's teaching time counts as 'teacher unavailable'", () => {
    const d = mini(); d.faculty[0] = Object.assign({}, d.faculty[0], { teachingTimes: ["Evening"] });
    // CLEAN gives teacher A class 0 on Mon P1 and class 2 on Mon P3, both in the morning.
    eq(count(d, CLEAN).unavailable, 2); eq(count(d, CLEAN).total, 2, "it is a conflict");
    const g = clone(CLEAN); g[0].slotId = slotAt("Mon", 7);
    eq(count(d, g).unavailable, 1, "Mon P7 (4:00 PM) is in the evening");
    const marked = E.findConflictingIndices(d.faculty, d.rooms, d.sections, SLOTS, g);
    assert(marked.size === 1 && marked.has(2), "only the morning class should be marked for an update");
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
    const d = mini(); d.sections[0].fixedSlotId = 7;
    eq(count(d, CLEAN).fixedSlot, 1);
    const ok = clone(CLEAN); ok[0].slotId = 7;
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
    d.faculty[0] = Object.assign({}, d.faculty[0], { teachingTimes: ["Morning"], unavailableSlotIds: [at("Tue", 1)] });
    const S = (name, over) => sec(Object.assign({ sectionName: name }, over));
    d.sections = [S("1A", online), S("1B", online), S("1C", online),                // 0-2: A teaches all three on Mon P1
      S("2A", net), S("2B"),                                                         // 3-4: both in Lab 1 on Mon P2
      S("3A", online), S("3A", Object.assign({}, online, net)),                      // 5-6: section 3A has two classes on Mon P3
      S("4A", online), S("4B", online), S("4C", online),                             // 7: B is not qualified; 8: A marked Tue P1 unavailable; 9: Wed P7 is not A's morning
      S("5A", Object.assign({}, online, net)), S("5B", net), S("5C", Object.assign({ fixedSlotId: at("Fri", 1) }, online, net)),   // 10: online in a lab; 11: 30 in a 20-seat lab; 12: not at its fixed time
      S("6A", { requiredSpecialization: "AI/ML" }), S("7A")];                        // 13: nobody can teach it; 14: no class yet
    const G = (facultyId, roomId, slotId) => ({ facultyId, roomId, slotId }), ON = E.ONLINE_ROOM_ID;
    const genes = [G(0, ON, at("Mon", 1)), G(0, ON, at("Mon", 1)), G(0, ON, at("Mon", 1)), G(1, 0, at("Mon", 2)), G(0, 0, at("Mon", 2)),
      G(0, ON, at("Mon", 3)), G(1, ON, at("Mon", 3)), G(1, ON, at("Tue", 2)), G(0, ON, at("Tue", 1)), G(0, ON, at("Wed", 7)),
      G(1, 1, at("Thu", 1)), G(1, 1, at("Thu", 2)), G(1, ON, at("Fri", 2)), G(-1, -1, -1)];
    const list = E.listConflicts(d.faculty, d.rooms, d.sections, SLOTS, genes), v = count(d, genes);
    eq(sumsOf(list), countsOf(v), "every rule adds up to countViolations");
    eq(v.total, 11);
    const one = rule => { const l = list.filter(e => e.rule === rule); eq(l.length, 1, rule + ": one entry"); return l[0]; };
    const fc = one("facultyConflicts");
    eq(JSON.stringify([fc.indices, fc.count, fc.facultyId, fc.slotId]), JSON.stringify([[0, 1, 2], 2, 0, at("Mon", 1)]), "three classes at once: one entry that counts 2");
    const rc = one("roomConflicts"), sc = one("sectionConflicts");
    eq(JSON.stringify([rc.indices, rc.roomId, rc.slotId, sc.indices, sc.slotId]), JSON.stringify([[3, 4], 0, at("Mon", 2), [5, 6], at("Mon", 3)]));
    eq(JSON.stringify(list.filter(e => e.rule === "unavailable").map(e => [e.indices[0], e.facultyId, e.slotId, e.outside])),
      JSON.stringify([[8, 0, at("Tue", 1), false], [9, 0, at("Wed", 7), true]]), "marked unavailable, or outside the teaching time");
    eq(JSON.stringify(["unqualified", "roomTypeMismatch", "capacityViol", "fixedSlot", "unplaceable"].map(r => one(r).indices[0])), JSON.stringify([7, 10, 11, 12, 13]));
    eq(JSON.stringify([one("unqualified").facultyId, one("roomTypeMismatch").roomId, one("capacityViol").roomId, one("fixedSlot").slotId]), JSON.stringify([1, 1, 1, at("Fri", 2)]));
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
    eq(count(d, [atSameTime[0], Object.assign({}, atSameTime[1], { slotId: 5 })]).sectionConflicts, 0, "different times are fine");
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
    d.sections[2].fixedSlotId = 13; d.sections[5].fixedSlotId = 25;
    const r = E.runGA(d.faculty, d.rooms, d.sections, d.timeSlots, GA);
    eq(r.genes[2].slotId, 13, "first fixed class"); eq(r.genes[5].slotId, 25, "second fixed class");
    r.genes.forEach((g, i) => assert(!d.faculty.find(f => f.id === g.facultyId).unavailableSlotIds.includes(g.slotId), "class " + i + " is in an unavailable time"));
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
    r.genes.forEach(g => { const day = SLOTS[g.slotId].day; perDay[day] = (perDay[day] || 0) + 1; perTeacherDay[g.facultyId + day] = (perTeacherDay[g.facultyId + day] || 0) + 1; });
    assert(Math.max(...Object.values(perDay)) <= 6, "one day holds too many of the 18 classes: " + JSON.stringify(perDay));
    assert(Math.max(...Object.values(perTeacherDay)) <= 2, "a teacher has all 3 classes on one day");
  });

  test("runGA: classes are spread over the whole day, 7:00 AM to 8:30 PM, evening included", () => {
    // The Genetic Algorithm is random, so this checks what held in every one of 210 runs of the small
    // samples and 25 of the multi-program one: the evening is used, no period of the day holds more than
    // half of the classes (the most seen was a third), and the bigger sample uses most periods (8+ seen).
    const perPeriod = genes => {
      const c = {};
      genes.forEach(g => { if (g.slotId >= 0) c[SLOTS[g.slotId].period] = (c[SLOTS[g.slotId].period] || 0) + 1; });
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
      const times = [["Morning"], ["Afternoon"], ["Evening"], ["Morning", "Evening"], []];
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
    const genes = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 4]].map(([f, s]) => ({ facultyId: f, roomId: E.ONLINE_ROOM_ID, slotId: s }));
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
    const fid = genes[victim].facultyId, slot = genes[victim].slotId;
    const faculty = d.faculty.map(f => f.id === fid ? Object.assign({}, f, { unavailableSlotIds: f.unavailableSlotIds.concat([slot]) }) : f);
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
    const genes = [[0, 0], [0, 1], [1, 2], [1, 3], [1, 4]].map(([f, s]) => ({ facultyId: f, roomId: E.ONLINE_ROOM_ID, slotId: s }));
    const sections = d.sections.concat([online({ id: 5 })]);
    const r = E.repairSchedule(d.faculty, d.rooms, sections, SLOTS, genes, GA);
    eq(r.genes[5].facultyId, 1, "the new class should go to B");
    eq(r.violations.overload, 0, "nobody should be over their maximum");
    eq(brokenRules(Object.assign({}, d, { sections }), r.genes).length, 0, "result breaks a rule");
  });

  test("repairSchedule: a moved class never lands where its section already has a class", () => {
    // BSIT-1A has class 0 (teacher A, Mon P2) and class 1 (teacher B, Mon P1). B can no longer teach on
    // Mon P1, so class 1 must move, and B's first free time is Mon P2, where BSIT-1A already has class 0.
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] },
                { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [0], preferredDays: [] }],
      rooms: [], sections: sameSection(),
    };
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 1 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 0 }];
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    eq(JSON.stringify(r.genes[0]), JSON.stringify(genes[0]), "class 0 stays where it is");
  });

  // Teacher A asked to move class 0 from Monday P2 to Wednesday P2, but A already teaches
  // class 1 (another section) at Wednesday P2. Both classes are online.
  function askedOntoWednesday(preferredDays) {
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [slotAt("Mon", 2)], preferredSlotIds: [slotAt("Wed", 2)], preferredDays }],
      rooms: [],
      sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" }), sec({ id: 1, roomTypeRequired: "online", sectionName: "BSIT-1B" })],
    };
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 2) }, { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Wed", 2) }];
    return { d, genes };
  }

  test("repairSchedule: a class asked onto Wednesday stays on Wednesday when the exact time is taken", () => {
    // Monday and Wednesday are both preferred days; Monday comes first in the week, which used to win.
    const { d, genes } = askedOntoWednesday(["Mon", "Wed"]);
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    eq(SLOTS[r.genes[0].slotId].day, "Wed", "class 0 should stay on the day asked for, went to " + SLOTS[r.genes[0].slotId].label);
    eq(JSON.stringify(r.genes[1]), JSON.stringify(genes[1]), "class 1 stays where it is");
  });

  test("repairSchedule: the update's polish does not pull a moved class back to a preferred day", () => {
    // Only Monday is a preferred day: the Genetic Algorithm's polish used to undo the move to Wednesday.
    const { d, genes } = askedOntoWednesday(["Mon"]);
    for (let run = 0; run < 3; run++) {
      const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
      eq(SLOTS[r.genes[0].slotId].day, "Wed", "run " + run + ": class 0 went to " + SLOTS[r.genes[0].slotId].label);
    }
  });

  test("repairSchedule: a class whose time is still allowed keeps its time when only its room must change", () => {
    // Class 0 is on Tuesday P3 in Lab 1. Lab 1 is removed; Lab 2 is free then. Monday is the teacher's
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

  // Teacher A's class on Tuesday P2 has to move (A can no longer teach then). A prefers Mondays,
  // but A cannot teach on Monday in the daytime, so Monday's only free times are in the evening.
  function mondayEveningOnly(preferredSlotIds) {
    const mondayDaytime = [1, 2, 3, 4, 5, 6].map(p => slotAt("Mon", p));
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, preferredDays: ["Mon"], preferredSlotIds,
                  unavailableSlotIds: mondayDaytime.concat([slotAt("Tue", 2)]) }],
      rooms: [], sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" })],
    };
    return { d, genes: [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Tue", 2) }] };
  }

  test("repairSchedule: a moved class stays inside its teacher's teaching time", () => {
    // Teacher A teaches only in the evening; A's class on Mon P8 must move (A can no longer teach then).
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, preferredDays: ["Mon"], teachingTimes: ["Evening"],
                  unavailableSlotIds: [slotAt("Mon", 8)] }],
      rooms: [], sections: [sec({ id: 0, roomTypeRequired: "online", sectionName: "BSIT-1A" })],
    };
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 8) }], GA);
    eq(brokenRules(d, r.genes).join(", "), "", "broke a rule");
    assert(SLOTS[r.genes[0].slotId].period >= 7, "went outside the evening: " + SLOTS[r.genes[0].slotId].label);
  });

  test("repairSchedule: an evening time the teacher asked for is still used first", () => {
    const { d, genes } = mondayEveningOnly([slotAt("Mon", 8)]);
    const r = E.repairSchedule(d.faculty, d.rooms, d.sections, SLOTS, genes, GA);
    eq(SLOTS[r.genes[0].slotId].label, "Mon 5:30-7:00 PM", "the time asked for");
  });

  test("whyNotAt: names what stops a class from being at a time", () => {
    const d = {
      faculty: [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [9], preferredDays: [] },
                { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }],
      rooms: [{ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }],
      sections: [sec({ sectionName: "BSIT-1A" }),                                                          // 0: A's lab class
                 sec({ sectionName: "BSIT-1A", roomTypeRequired: "online", requiredSpecialization: "Networking" }),   // 1: same section
                 sec({ sectionName: "BSIT-1B", roomTypeRequired: "online" }),                                  // 2: A's online class
                 sec({ sectionName: "BSIT-2A", requiredSpecialization: "Networking" })],                      // 3: B's lab class
    };
    const genes = [{ facultyId: 0, roomId: 0, slotId: 0 }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: 6 },
                   { facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: 5 }, { facultyId: 1, roomId: 0, slotId: 7 }];
    const why = (sections, i, slot) => JSON.stringify(E.whyNotAt(d.faculty, d.rooms, sections, SLOTS, genes, i, 0, slot));
    eq(why(d.sections, 0, 5), '[{"kind":"teacher","index":2}]', "A already teaches class 2 then");
    eq(why(d.sections, 0, 6), '[{"kind":"section","index":1}]', "BSIT-1A already has class 1 then");
    eq(why(d.sections, 0, 7), '[{"kind":"room"}]', "the only lab is taken then");
    eq(why(d.sections, 0, 9), '[{"kind":"unavailable"}]', "A is unavailable then");
    eq(why(d.sections, 0, 10), "[]", "nothing stops it");
    eq(why(d.sections, 2, 7), "[]", "an online class needs no room");
    const fixed = d.sections.map((s, i) => i === 0 ? Object.assign({}, s, { fixedSlotId: 3 }) : s);
    eq(why(fixed, 0, 10), '[{"kind":"fixed"}]', "a subject with a fixed time can only be then");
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
    eq(E.describeSlots([slotAt("Fri", 4), slotAt("Fri", 5), slotAt("Fri", 6)].concat(sat), byId), "Fri P4–P6 · Sat (all day)");
    eq(E.describeSlots([slotAt("Mon", 5), slotAt("Wed", 1), slotAt("Mon", 1), slotAt("Mon", 2)], byId), "Mon P1–P2, P5 · Wed P1", "days in week order, periods sorted");
    eq(E.describeSlots([], byId), "No time slots selected");
    eq(E.describeSlots([slotAt("Tue", 3), 9999], byId), "Tue P3", "an unknown time is left out");
  });

  test("requestTimesText: the times a request blocks, and the times it prefers", () => {
    const byId = Object.fromEntries(SLOTS.map(s => [s.id, s]));
    const wed = SLOTS.filter(s => s.day === "Wed").map(s => s.id);
    eq(E.requestTimesText({ type: "Leave Request", slotIds: [slotAt("Mon", 1)], preferredSlotIds: [] }, byId), "Away: Mon P1");
    eq(E.requestTimesText({ type: "Availability Change", slotIds: [slotAt("Mon", 1)], preferredSlotIds: wed }, byId), "Can't teach: Mon P1 · Prefers: Wed (all day)");
    eq(E.requestTimesText({ type: "Availability Change", slotIds: [], preferredSlotIds: [] }, byId), "No time slots selected");
  });

  test("requestSubject and newRequestText: the subject a request is about, and the notice about a new one", () => {
    const byId = Object.fromEntries(SLOTS.map(s => [s.id, s]));
    eq(E.requestSubject({ subjectText: "IT302 · BSIT-3A" }), "IT302 · BSIT-3A");
    [{}, { subjectText: null }, { subjectText: 5 }, null, undefined].forEach(r => eq(E.requestSubject(r), "", JSON.stringify(r)));
    const times = { slotIds: [slotAt("Mon", 1)], preferredSlotIds: [] };
    eq(E.newRequestText({ type: "Availability Change", ...times }, "Ana Cruz", byId), "New availability change from Ana Cruz: Can't teach: Mon P1.", "without a subject: as before");
    eq(E.newRequestText({ type: "Leave Request", ...times, subjectText: "IT302 · BSIT-3A" }, "Ana Cruz", byId), "New leave request from Ana Cruz for IT302 · BSIT-3A: Away: Mon P1.");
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
        const mine = genes.filter(g => g.facultyId === t.id).map(g => g.slotId).slice(0, 2); faculty = faculty.map(f => f.id === t.id ? { ...f, unavailableSlotIds: f.unavailableSlotIds.concat(mine) } : f); }
      if (kind === 1) faculty = faculty.filter(f => f.id !== genes[0].facultyId);
      if (kind === 2) { const used = genes.find(g => g.roomId >= 0); if (used) rooms = rooms.filter(r => r.id !== used.roomId); }
      if (kind === 3) sections = sections.concat([{ ...sections[0], id: 901, subjectCode: "N1", roomTypeRequired: "online" }, { ...sections[1], id: 902, subjectCode: "N2", sectionName: "BSIT-9Z", roomTypeRequired: "online" }]);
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

  test("a class that fits nowhere without moving others keeps its place and is listed, now and at the next update", () => {
    const faculty = [{ id: 0, name: "A", specializations: ["Programming"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }, { id: 1, name: "B", specializations: ["Networking"], maxUnits: 21, unavailableSlotIds: [], preferredDays: [] }];
    const online = over => sec(Object.assign({ roomTypeRequired: "online", sectionName: "BSIT-1A" }, over));
    // The first class is now fixed to Mon P2, when its students already have the second one.
    const sections = [online({ fixedSlotId: slotAt("Mon", 2) }), online({ requiredSpecialization: "Networking" })];
    const genes = [{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 1) }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 2) }];
    const before = E.repairSchedule(faculty, [], sections, SLOTS, genes, GA);
    assert(before.genes[1].slotId !== slotAt("Mon", 2), "an ordinary update makes room by moving the other class");
    let now = genes;
    for (let k = 0; k < 2; k++) {
      const r = E.repairSchedule(faculty, [], sections, SLOTS, now, Object.assign({ keepOthers: true }, GA));
      eq(JSON.stringify(r.genes), JSON.stringify(genes), "nothing changes"); eq(r.changes.length, 0); eq(JSON.stringify(r.unplaced), "[0]");
      now = r.genes;
    }
    // Two affected classes: the one that can move does, and not onto the place the other one keeps.
    const rooms = [{ id: 0, name: "Lab", type: "laboratory", capacity: 40 }];
    const two = [sec({ sectionName: "BSIT-1A", fixedSlotId: slotAt("Mon", 2) }), sec({ sectionName: "BSIT-2A" }), sec({ sectionName: "BSIT-1A", requiredSpecialization: "Networking", roomTypeRequired: "online" })];
    const f2 = [{ ...faculty[0], unavailableSlotIds: SLOTS.map(s => s.id).filter(id => id !== slotAt("Mon", 1) && id !== slotAt("Mon", 2) && id !== slotAt("Tue", 1)) }, faculty[1]];
    const g2 = [{ facultyId: 0, roomId: 0, slotId: slotAt("Mon", 1) }, { facultyId: 0, roomId: 0, slotId: slotAt("Wed", 1) }, { facultyId: 1, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Mon", 2) }];
    // (A run this short has no polish that could put a mistake right.)
    const r2 = E.repairSchedule(f2, rooms, two, SLOTS, g2, { keepOthers: true, generations: 1, popSize: 2 });
    assert(sameGene(r2.genes[0], g2[0]) && sameGene(r2.genes[2], g2[2]), "the stuck class and the other keep their places");
    assert(r2.genes[1].slotId !== slotAt("Mon", 1), "not on top of the stuck class"); eq(JSON.stringify(r2.unplaced), "[0]");
    // A class that breaks two rules where it is, and would break only one on top of a class of its students: still not moved there.
    const f3 = [{ ...faculty[0], unavailableSlotIds: [slotAt("Mon", 1)] }, faculty[1]];
    const r3 = E.repairSchedule(f3, [], sections, SLOTS, genes, Object.assign({ keepOthers: true }, GA));
    eq(JSON.stringify(r3.genes), JSON.stringify(genes)); eq(JSON.stringify(r3.unplaced), "[0]");
    // The same beside an affected class that can be placed, so the polish does run.
    const three = sections.concat([online({ sectionName: "BSIT-3A" })]), g4 = genes.concat([{ facultyId: 0, roomId: E.ONLINE_ROOM_ID, slotId: slotAt("Tue", 1) }]);
    const f4 = [{ ...f3[0], unavailableSlotIds: [slotAt("Mon", 1), slotAt("Tue", 1)] }, faculty[1]];
    const r4 = E.repairSchedule(f4, [], three, SLOTS, g4, Object.assign({ keepOthers: true }, GA));
    assert(sameGene(r4.genes[0], g4[0]) && sameGene(r4.genes[1], g4[1]), "neither the stuck class nor the other moved"); assert(r4.genes[2].slotId !== slotAt("Tue", 1)); eq(JSON.stringify(r4.unplaced), "[0]");
  });

  // ---- classes for a new teacher (giveClasses) ----
  const teach = (id, specs, maxUnits, more) => Object.assign({ id, name: "T" + id, specializations: specs, maxUnits, preferredDays: [], unavailableSlotIds: [], preferredSlotIds: [], teachingTimes: [] }, more);
  const cls = (n, over) => sec(Object.assign({ id: n, sectionName: "S-" + n, roomTypeRequired: "online" }, over));
  const at = (facultyId, day, period, roomId) => ({ facultyId, roomId: roomId == null ? E.ONLINE_ROOM_ID : roomId, slotId: slotAt(day, period) });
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
    const arts = r.picks[0].to; eq(arts.roomId, 1, "a lab with enough seats"); eq(SLOTS[arts.slotId].day, "Wed", "the first free time on a preferred day"); eq(SLOTS[arts.slotId].period, 1);
    eq(brokenRules({ faculty, rooms, sections }, E.withPicks(genes, sections, r.picks)).length, 0);
    // A new class that still waits is offered; its students' and the lab's other classes are respected.
    const late = sections.concat([cls(7, { sectionName: "S-7", roomTypeRequired: "laboratory", enrolledStudents: 30 })]);
    const busyLab = SLOTS.filter(s => s.day === "Wed").map(s => ({ ...at(2, "Wed", s.period, 1) }));
    const many = late.slice(0, 7).concat(busyLab.map((g, k) => cls(20 + k, { roomTypeRequired: "laboratory", enrolledStudents: 30, requiredSpecialization: "Networking" })), [late[7]]);
    const f2 = faculty.concat([teach(2000, ["Networking"], 40)]);
    const g2 = genes.slice(0, 4).concat([at(9, "Fri", 9, 1), none, genes[6]], busyLab.map(g => ({ ...g, facultyId: 2000 })));
    const r2 = give(f2, many, g2, 9, rooms), w = r2.picks.find(p => p.index === many.length - 1);
    assert(w && w.why === "noTeacher", "the waiting class: " + brief(r2)); assert(SLOTS[w.to.slotId].day !== "Wed", "the only big enough lab is taken all Wednesday");
    // Teacher 1 (9 hours of 6) and 2000 (the Wednesday lab, 81 of 40) were over before; the newcomer, full, cannot relieve them.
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
    const genes = [at(1, "Mon", 1), at(1, "Mon", 2), at(1, "Mon", 3), at(1, "Mon", 4), at(1, "Mon", 5), at(1, "Mon", 8)];
    eq(give(base.concat(teach(9, ["Programming"], 5)), sections, genes, 9).picks.length, 1, "5 units hold one class of 3");
    const only = give(base.concat(teach(9, ["Programming"], 21, { unavailableSlotIds: [slotAt("Mon", 1), slotAt("Mon", 2)], teachingTimes: ["Morning", "Evening"] })), sections, genes, 9);
    eq(only.picks.map(p => p.index).join(), "2,5", "not P1, P2 (unavailable) or P4, P5 (afternoon)");
    const two = [teach(1, ["Programming"], 6), teach(2, ["Programming"], 6), teach(9, ["Programming"], 21)];
    const same = give(two, sections.slice(0, 4), [at(1, "Mon", 1), at(1, "Mon", 2), at(2, "Mon", 1), at(2, "Mon", 2)], 9);
    eq(new Set(same.picks.map(p => p.to.slotId)).size, same.picks.length, "never two at one time");
    const busy = give(two, sections.slice(0, 5), [at(1, "Mon", 1), at(1, "Mon", 2), at(2, "Mon", 1), at(2, "Mon", 2), at(9, "Mon", 1)], 9);
    assert(!busy.picks.some(p => p.to.slotId === slotAt("Mon", 1)), "nor at a time they already teach");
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
  const mon1 = () => SLOTS.find(s => s.id === slotAt("Mon", 1)), order = list => list.map(x => x.id).join();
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
    const sections = [cls(0), cls(1)], slot = mon1();
    const faculty = [teach(1, ["Programming"], 21), teach(2, ["Programming"], 21, { unavailableSlotIds: [slot.id] }),
      teach(3, ["Programming"], 21, { teachingTimes: ["Evening"] }), teach(4, ["Programming"], 21), teach(5, ["Programming"], 21, { unitsElsewhere: 6, preferredSlotIds: [slot.id] })];
    const genes = [at(1, "Mon", 1), at(4, "Tue", 2)];
    const s = E.suggestTeachers(faculty, sections, genes, 0, slot, [{ facultyId: 4, roomId: -2, slotId: slot.id, units: 3 }]), by = id => s.find(x => x.id === id);
    eq(by(1).reason, "Free at this time · 0 of 21 hours", "its own class: not busy, not counted");
    eq(by(2).problem, "Can't teach at this time"); eq(by(3).problem, "Teaches only in the Evening");
    eq(by(4).problem, "Teaches for another department at this time"); eq(by(4).hours, 3);
    eq(by(5).reason, "Free at this time · 6 of 21 hours · prefers this time", "a shared teacher's hours elsewhere count");
    eq(order(s.filter(x => x.ok)), "5,1");
    eq(E.suggestTeachers(faculty, sections, genes, 0, null)[0].reason, "0 of 21 hours", "no time chosen: nothing is said about one");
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

  // ---- an ended leave: its classes go back (putBack) ----
  test("an ended leave: its classes go back to where they were, unless that breaks a rule there; the others are left alone", () => {
    const rooms = [{ id: 0, name: "Lab 1", type: "laboratory", capacity: 40 }];
    const lab = n => cls(n, { roomTypeRequired: "laboratory" }), none = { facultyId: -1, roomId: -1, slotId: -1 };
    const faculty = [teach(1, ["Programming"], 30, { unavailableSlotIds: [slotAt("Tue", 3)] }), teach(2, ["Programming"], 30)];
    const sections = [lab(0), lab(1), cls(2), cls(3), lab(4), cls(5), cls(6)];
    // The leave moved teacher 1's Tuesday classes to Wednesday. Since then class 3 went to teacher 2, class 5 was taken off
    // the schedule, and teacher 2's class 4 took Lab 1 at Tue P2. Teacher 1 is still unavailable at Tue P3 (another request).
    const genes = [at(1, "Wed", 1, 0), at(1, "Wed", 2, 0), at(1, "Wed", 3), at(2, "Wed", 4), at(2, "Tue", 2, 0), none, at(1, "Tue", 6)];
    const before = [[0, "Tue", 1, 0], [1, "Tue", 2, 0], [2, "Tue", 3], [3, "Tue", 4], [5, "Tue", 5], [6, "Tue", 6], [99, "Tue", 7]]
      .map(([subjectId, day, period, roomId]) => ({ subjectId, roomId: roomId == null ? E.ONLINE_ROOM_ID : roomId, slotId: slotAt(day, period) }));
    const r = E.putBack(faculty, rooms, sections, SLOTS, genes, 1, before);
    eq(r.changes.map(c => c.index).join(), "0", "only class 0 can go back");
    eq(JSON.stringify(r.changes[0]), JSON.stringify({ index: 0, from: genes[0], to: at(1, "Tue", 1, 0) }));
    eq(r.stays.map(x => x.index).join(), "1,2", "Lab 1 is taken at Tue P2, and the teacher is still unavailable at Tue P3");
    eq(JSON.stringify(r.stays[0].to), JSON.stringify(at(1, "Tue", 2, 0)), "where it would have gone");
    eq(JSON.stringify(r.genes[0]), JSON.stringify(at(1, "Tue", 1, 0)));
    r.genes.forEach((g, i) => { if (i !== 0) assert(g === genes[i], "class " + i + " is untouched"); });
    eq(brokenRules({ faculty, rooms, sections }, r.genes).length, 0);
    // By the subjects' ids, not their positions.
    const rev = E.putBack(faculty, rooms, sections.slice().reverse(), SLOTS, genes.slice().reverse(), 1, before);
    eq(rev.changes.map(c => c.index).join() + " " + rev.stays.map(x => x.index).join(), "6 5,4");
    // Nothing recorded (a leave approved before this version), or nothing moved: nothing to do.
    eq(JSON.stringify(E.putBack(faculty, rooms, sections, SLOTS, genes, 1, undefined)), JSON.stringify({ genes, changes: [], stays: [] }));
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

  test("lists in sentences, and what a request asks for", () => {
    eq(E.andList([]), "");
    eq(E.andList(["Mon"]), "Mon");
    eq(E.andList(["Mon", "Tue"]), "Mon and Tue");
    eq(E.andList(["Mon", "Tue", "Wed", "Fri", "Sat"]), "Mon, Tue, Wed, Fri and Sat");
    eq(E.requestAsk("Leave Request"), "asks for leave");
    eq(E.requestAsk("Availability Change"), "asks to change their availability");
  });

  test("a leave covers its teacher's classes at its times until its last day, and says when", () => {
    const L = { id: 1, type: "Leave Request", status: "Approved", facultyId: 7, slotIds: [3, 4], dateFrom: "2026-12-10", dateTo: "2026-12-12" };
    const others = [{ ...L, id: 2, status: "Pending" }, { ...L, id: 3, type: "Availability Change" }, { ...L, id: 4, status: "Ended" }];
    eq(E.leaveAt(others.concat([L]), 7, 3, "2026-12-08"), L, "approved: shown from before it starts");
    eq(E.leaveAt([L], 7, 4, "2026-12-12"), L, "its last day");
    eq(E.leaveAt([L], 7, 3, "2026-12-13"), null, "the week after: the normal schedule");
    eq(E.leaveAt([L], 7, 5, "2026-12-10"), null, "another time");
    eq(E.leaveAt([L], 8, 3, "2026-12-10"), null, "another teacher");
    eq(E.leaveAt(others, 7, 3, "2026-12-10"), null, "pending, an availability change, an ended leave");
    eq(E.leaveAt(undefined, 7, 3, "2026-12-10"), null, "no requests");
    const open = { ...L, dateTo: "" };
    eq(E.leaveAt([open], 7, 3, "2027-06-01"), open, "no last day: until it is ended");
    eq(E.leaveText(L), "On leave Dec 10–12");
    eq(E.leaveText({ ...L, dateTo: "2026-12-10" }), "On leave Dec 10");
    eq(E.leaveText({ ...L, dateTo: "2027-01-02" }), "On leave Dec 10–Jan 2");
    eq(E.leaveText(open), "On leave from Dec 10");
    eq(E.leaveText({ ...L, dateFrom: "" }), "On leave until Dec 12");
    eq(E.leaveText({ ...L, dateFrom: "", dateTo: "" }), "On leave");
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
    const slots = [{ id: 0, day: "Mon" }, { id: 1, day: "Tue" }];
    const facultyById = { 7: { id: 7, preferredDays: ["Mon"] } };
    const genes = [{ facultyId: 7, slotId: 0 }, { facultyId: 7, slotId: 1 },   // one on a preferred day, one not
      { facultyId: -1, slotId: 0 }, { facultyId: 7, slotId: -1 }, { facultyId: 99, slotId: 0 }];   // removed, unplaced, a deleted teacher
    const r = E.preferredDayCounts(genes, facultyById, slots);
    eq(r.preferred, 1, "on a preferred day");
    eq(r.other, 1, "on another day");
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
