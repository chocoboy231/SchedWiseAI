/* =====================================================================
   SchedWiseAI — a school with ten departments, for the tests  (tests/ten-departments.js)
   ---------------------------------------------------------------------
   Used by tests/accounts.test.js and tests/server.test.js. Needs engine.js
   and departments.js first. Exposed as window.TenDepartments.
   ===================================================================== */
(function () {
  const D = window.SchedDepartments, E = window.SchedEngine;
  const clone = x => JSON.parse(JSON.stringify(x));
  // The ten departments of the list; those without a program code get one here, so every one of them has classes.
  const DEPTS = () => D.DEFAULT_DEPARTMENTS.map(d => Object.assign(clone(d), d.programs.length ? {} : { programs: ["P_" + d.id] }));
  // A school with all of them. Of each department: two teachers of its own, six classes (two sections; one of them General
  // Education) and notices. Shared: three General Education teachers, and one who can teach for the first two
  // departments. In no department: a class of the program NONE with its teacher, a class without a program, a teacher of
  // an area nobody needs. Every name and code says whose it is. Three laboratories, used by all.
  function school() {
    const depts = DEPTS(), faculty = [], sections = [], genes = [], notes = [];
    const teacher = (name, areas, more) => { faculty.push(Object.assign({ id: 100 + faculty.length, name, idNumber: "ID_" + name.replace(/ /g, "_"), specializations: areas, maxUnits: 30, preferredDays: E.DAYS.slice(),
      teachingTimes: [], unavailableSlotIds: [], preferredSlotIds: [], employmentStatus: "Full-time" }, more)); return faculty[faculty.length - 1]; };
    const used = new Set(), rooms = [1, 2, 3].map(n => ({ id: n, name: "Lab " + n, type: "laboratory", capacity: 50 }));
    let turn = 0;
    // the first half-hour start, from a point that turns through the week, where the teacher, the students and, for a
    // lab, a laboratory are free for the whole meeting
    const find = (t, s, need) => {
      const week = E.DAYS.length * E.HALVES;
      for (let k = 0; k < week; k++) {
        const start = (turn + k) % week, at = Array.from({ length: need.halves }, (_, n) => start + n);
        if (!E.fits(start, need.halves) || at.some(x => used.has("t" + t.id + "@" + x) || used.has("s" + s.sectionName + "@" + x))) continue;
        const room = need.kind === "lab" ? rooms.find(r => !at.some(x => used.has("r" + r.id + "@" + x))) : null;
        if (room === undefined) continue;
        at.forEach(x => { used.add("t" + t.id + "@" + x); used.add("s" + s.sectionName + "@" + x); if (room) used.add("r" + room.id + "@" + x); });
        turn += 21;
        return { start, roomId: room ? room.id : E.ONLINE_ROOM_ID };
      }
      throw new Error("no place");
    };
    const place = (t, s) => {
      const needs = E.needsOf(s), found = needs.map(n => find(t, s, n)), main = found[found.length - 1];
      return Object.assign({ facultyId: t.id, roomId: main.roomId, slotId: main.start }, needs.length > 1 ? { lectureSlotId: found[0].start } : {});
    };
    const ge = ["A", "B", "C"].map(x => teacher("Shared GE " + x, ["General Education"]));
    const both = teacher("Shared Two", ["Area_" + depts[0].id, "Area_" + depts[1].id], { firstName: "Shared", lastName: "Two" });   // a name in parts
    const add = (over, t) => { const s = Object.assign({ id: 500 + sections.length, subjectName: "Subject_x", units: 3, roomTypeRequired: "online", enrolledStudents: 30, yearLevel: 1, semester: "1st Semester", schoolYear: "2026–2027",
      category: "Major", fixedSlotId: null, prerequisiteCode: null, orangeAppsCode: "OA_" + sections.length, classInCode: "CI_" + sections.length }, over); sections.push(s); genes.push(place(t, s)); return s; };
    depts.forEach((d, k) => {
      const own = ["1", "2"].map(n => teacher("Own_" + d.id + "_" + n, ["Area_" + d.id]));
      ["1A", "2A"].forEach((sec, j) => {
        const base = { program: d.programs[j % d.programs.length], sectionName: "Sec_" + d.id + "_" + sec, subjectName: "Subject_" + d.id + "_" + sec };
        add(Object.assign({ subjectCode: "C_" + d.id + "_1", requiredSpecialization: "Area_" + d.id }, base), own[0]);
        add(Object.assign({ subjectCode: "C_" + d.id + "_2", requiredSpecialization: "Area_" + d.id }, base, { roomTypeRequired: "laboratory", labUnits: 1 }), k < 2 && j === 1 ? both : own[1]);
        add(Object.assign({ subjectCode: "G_" + d.id + "_3", requiredSpecialization: "General Education" }, base), ge[(k + j) % 3]);
      });
      notes.push({ id: 7000 + k, message: "Notice_" + d.id, timestamp: "2026-12-01T00:00:00.000Z", readBy: [], facultyId: own[0].id });
    });
    notes.push({ id: 7900, message: "Notice_shared", timestamp: "2026-12-01T00:00:00.000Z", readBy: [], facultyId: ge[0].id }, { id: 7901, message: "News_all", timestamp: "2026-12-01T00:00:00.000Z", readBy: [], audience: "all" },
      { id: 7902, message: "System_notice", timestamp: "2026-12-01T00:00:00.000Z", readBy: [] });
    add({ subjectCode: "N_none_1", sectionName: "Sec_none_1A", program: "NONE", requiredSpecialization: "Area_none" }, teacher("Own_none_1", ["Area_none"]));
    add({ subjectCode: "N_noprogram_1", sectionName: "Sec_noprogram_1A", requiredSpecialization: "Area_none" }, faculty[faculty.length - 1]);
    teacher("Own_nobody_1", ["Astronomy"]);
    const slots = E.buildTimeSlots(), violations = E.countViolations(faculty, rooms, sections, slots, genes);
    const result = { id: 1, kind: "full", generatedAt: "2026-12-01T00:00:00.000Z", approvalStatus: "Pending Review", approvalComment: "", genes, violations, feasible: violations.total === 0, fitness: 12.5,
      convergence: [{ best: 1, avg: 0 }], elapsedMs: 5, settings: { generations: 1, popSize: 2 }, needsRegeneration: null, updateSummary: null };
    const data = { faculty, rooms, sections, result, notifications: notes, scheduleHistory: [clone(result), Object.assign(clone(result), { id: 0 })],
      activityLog: [{ id: 1, kind: "Export", detail: "Activity_x", timestamp: "2026-12-01T00:00:00.000Z" }], chairDept: "All", datasetKind: "school", datasetInfo: { fileName: "school.xlsx", uploadedAt: "2026-12-01T00:00:00.000Z" }, sampleChosen: false, periodsPerDay: E.PERIODS };
    return { depts, data, ge, both, of: id => ({ dept: depts.find(d => d.id === id), classes: sections.filter(s => (depts.find(d => d.id === id).programs).includes(s.program)), teachers: faculty.filter(f => f.name.startsWith("Own_" + id + "_")) }) };
  }

  window.TenDepartments = { clone, DEPTS, school };
  if (typeof module !== "undefined" && module.exports) module.exports = window.TenDepartments;
})();
