/* =====================================================================
   SchedWiseAI — data check tests  (tests/datacheck.test.js)
   ---------------------------------------------------------------------
   Tests for datacheck.js: the checks that a backup being restored, or data
   sent to the server, has every field the pages show in the right type
   (one wrong type could stop the whole app from drawing).

   RUN WITH NODE (from the repository folder):
       node tests/datacheck.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../engine.js"); require("../datacheck.js"); }
  const E = window.SchedEngine, D = window.SchedData;

  // ---------------- tiny test runner ----------------
  const tests = [];
  function test(name, fn) { tests.push({ name, fn }); }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg || "values differ") + " — expected " + expected + ", got " + actual);
  }
  function show(line) {
    if (inNode) console.log(line);
    else { const el = document.getElementById("out"); if (el) el.textContent += line + "\n"; else console.log(line); }
  }

  // A complete, correct dataset like the one the app saves: a sample, its schedule (also kept as a
  // version), a notification, an activity entry and the settings.
  function sample() {
    const s = E.generateSyntheticData(9, 18, 6, 7);
    const r = E.runGA(s.faculty, s.rooms, s.sections, s.timeSlots);
    const t0 = new Date(0).toISOString();
    const sched = Object.assign({}, r, { id: 1, generatedAt: t0, approvalStatus: "Pending Review", kind: "full" });
    return JSON.parse(JSON.stringify({
      faculty: s.faculty, rooms: s.rooms, sections: s.sections, result: sched, scheduleHistory: [sched],
      notifications: [{ id: 7, message: "Hello", timestamp: t0, audience: "all", readBy: [] }],
      activityLog: [{ id: 9, kind: "Upload", detail: "x", timestamp: t0 }],
      chairDept: "All", datasetKind: "standard", datasetInfo: null, sampleChosen: true, periodsPerDay: E.PERIODS,
    }));
  }
  const damaged = change => { const d = sample(); change(d); return d; };

  test("a correct dataset passes", () => {
    eq(D.checkData(sample()), null);
  });

  test("preferred exact periods are optional and must name a current period id", () => {
    eq(D.checkData(damaged(d => { d.faculty[0].preferredTimeSlotIds = [0, E.DAYS.length * E.PERIODS - 1]; })), null);
    eq(D.checkData(damaged(d => { d.faculty[0].preferredTimeSlotIds = [E.DAYS.length * E.PERIODS]; })), "Entry 1 of the faculty list in the data is damaged.");
    eq(D.checkData(damaged(d => { d.faculty[0].preferredTimeSlotIds = ["Mon P1"]; })), "Entry 1 of the faculty list in the data is damaged.");
  });

  test("a schedule and its versions may be shorter than the subject list: subjects added later wait to be placed", () => {
    eq(D.checkData(damaged(d => { d.sections.push(Object.assign({}, d.sections[0], { id: 99001, subjectCode: "NEW1" })); })), null, "one subject added after the schedule was made");
    eq(D.checkData(damaged(d => { d.result.genes = d.result.genes.slice(0, -1); })), null, "the current schedule is one shorter");
    eq(D.checkData(damaged(d => { d.scheduleHistory[0].genes = d.scheduleHistory[0].genes.slice(0, -3); })), null, "an older version is three shorter");
  });

  test("a class may be marked as still waiting, and a schedule may say who approved it and when", () => {
    const set = change => D.checkData(damaged(d => change(d.result, d)));
    eq(set(r => { r.genes[0] = { facultyId: -1, roomId: -1, slotId: -1, isNew: true }; }), null);
    eq(set(r => { r.approvedAt = new Date(0).toISOString(); r.approvedBy = "Demo Admin"; }), null);
    eq(set(r => { r.approvedAt = null; r.approvedBy = null; }), null);
    const bad = "The saved schedule in the data does not match its subject list, or is damaged.";
    eq(set(r => { r.genes[0] = { facultyId: -1, roomId: -1, slotId: -1, isNew: "yes" }; }), bad);
    eq(set(r => { r.approvedBy = { name: "x" }; }), bad);
    eq(set(r => { r.approvedAt = 5; }), bad);
    eq(set((r, d) => { d.scheduleHistory[0].approvedBy = ["x"]; }), "Version 1 in the data's schedule history does not match its subject list, or is damaged.");
    const given = to => set(r => { r.kind = "update"; r.updateSummary = { changes: [{ index: 0, from: r.genes[0], to: r.genes[0] }], moved: 1, unchanged: 17, shifted: 0, honoured: [], reasons: [], gaveTo: to }; });
    eq(given("Juan Cruz"), null); eq(given(undefined), null); eq(given({ name: "x" }), bad);
  });

  test("department answers are checked: each is approved or notyet, with text for who, when and why", () => {
    const set = signoffs => D.checkData(damaged(d => { d.result.signoffs = signoffs; }));
    eq(set({ it: { status: "approved", by: "A", at: "2026-12-14T00:00:00.000Z", comment: "" }, _other: { status: "notyet", comment: "Labs overlap" } }), null);
    eq(set(undefined), null); eq(set({}), null);
    const bad = "The saved schedule in the data does not match its subject list, or is damaged.";
    for (const x of [[], "x", { it: "approved" }, { it: { status: "maybe" } }, { it: { status: "approved", comment: 5 } }, { it: null }]) eq(set(x), bad);
  });

  test("leave and availability requests are gone (2026-12-14): an old backup's list of them is not looked at, even a damaged one", () => {
    eq(D.checkData(damaged(d => { d.leaveRequests = [{ id: 5, facultyId: "x", type: "Leave Request", status: "Pending", slotIds: ["x"] }]; })), null);
    eq(D.checkData(damaged(d => { d.leaveRequests = "damaged"; })), null);
  });

  test("a teacher may have no ID number (older data), or one as text", () => {
    eq(D.checkData(damaged(d => { d.faculty.forEach(f => { delete f.idNumber; }); })), null);
    eq(D.checkData(damaged(d => { d.faculty[0].idNumber = ""; d.faculty[1].idNumber = "2023-0145"; })), null);
  });

  test("a class may have no codes (older data), one, or both, as text", () => {
    eq(D.checkData(damaged(d => { d.sections.forEach(s => { E.PLATFORMS.forEach(p => { delete s[p.key]; }); }); })), null);
    eq(D.checkData(damaged(d => { d.sections[0].orangeAppsCode = "00123"; d.sections[1].classInCode = ""; d.sections[2].classInCode = null; })), null);
    eq(D.checkData(damaged(d => { d.sections[0].classInCode = 284; })), "Entry 1 of the subject list in the data is damaged.");
    eq(D.checkData(damaged(d => { d.sections[1].orangeAppsCode = { x: 1 }; })), "Entry 2 of the subject list in the data is damaged.");
  });

  test("lists that may be empty can be left out", () => {
    eq(D.checkData(damaged(d => { delete d.notifications; delete d.scheduleHistory; delete d.activityLog; d.result = null; })), null);
  });

  test("the workbook roster is optional and checked like the faculty list (2026-12-15)", () => {
    const last = E.DAYS.length * E.PERIODS - 1;
    const entry = { name: "Maria Lopez Santos", lastName: "Santos", firstName: "Maria", middleName: "Lopez", idNumber: "2023-0145",
      specializations: ["Programming"], employmentStatus: "Full-time", preferredDays: ["Mon", "Wed"], unavailableSlotIds: [0, 2],
      preferredTimeSlotIds: [1, last], teachingTimes: ["Morning"] };
    eq(D.checkData(damaged(d => { d.facultyRoster = [entry]; })), null);
    eq(D.checkData(damaged(d => { d.facultyRoster = [{ name: "Whole Name Old", specializations: ["Accounting"] }]; })), null, "a whole-name row with only the required fields");
    eq(D.checkData(damaged(d => { d.facultyRoster = null; })), null, "null is empty");
    eq(D.checkData(damaged(d => { delete d.facultyRoster; })), null, "an older backup without one passes");
    eq(D.checkData(damaged(d => { d.facultyRoster = "x"; })), "The faculty roster list in the data is missing or damaged.");
    const bad = "Entry 2 of the faculty roster list in the data is damaged.";
    const wrong = [
      { ...entry, name: 5 }, { ...entry, lastName: 5 }, { ...entry, firstName: 5 }, { ...entry, middleName: 5 },
      { ...entry, idNumber: 5 }, { ...entry, employmentStatus: 5 }, { ...entry, specializations: "Programming" },
      { ...entry, specializations: [5] }, { ...entry, preferredDays: "Mon" }, { ...entry, preferredDays: [5] },
      { ...entry, teachingTimes: ["Lunch"] }, { ...entry, teachingTimes: "Morning" },
      { ...entry, unavailableSlotIds: ["0"] }, { ...entry, unavailableSlotIds: "0" },
      { ...entry, preferredTimeSlotIds: [E.DAYS.length * E.PERIODS] }, { ...entry, preferredTimeSlotIds: [last + 0.5] },
    ];
    for (const x of wrong) eq(D.checkData(damaged(d => { d.facultyRoster = [entry, x]; })), bad, JSON.stringify(x));
  });

  test("a teacher's name parts may be there, as text (2026-12-12)", () => {
    eq(D.checkData(damaged(d => { Object.assign(d.faculty[0], { lastName: "Cruz", firstName: "Ana", middleName: "Lopez" }); })), null);
  });

  test("a class may have no lab units (older data), or a whole number from 0 to its units (2026-12-13)", () => {
    eq(D.checkData(damaged(d => { d.sections.forEach(s => { delete s.labUnits; }); })), null);
    eq(D.checkData(damaged(d => { Object.assign(d.sections[0], { units: 3, labUnits: 1 }); Object.assign(d.sections[1], { units: 3, labUnits: 0 }); Object.assign(d.sections[2], { units: 2, labUnits: 2 }); })), null);
    [4, -1, 0.5, "1"].forEach(lab => eq(D.checkData(damaged(d => { Object.assign(d.sections[0], { units: 3, labUnits: lab }); })), "Entry 1 of the subject list in the data is damaged.", "labUnits " + JSON.stringify(lab)));
  });

  test("class lengths: a class's lecture time may be there, as a number", () => {
    const set = v => D.checkData(damaged(d => { d.result.genes[0].lectureSlotId = v; }));
    eq(set(30), null); eq(set("x"), "The saved schedule in the data does not match its subject list, or is damaged.");
  });

  test("each kind of damage is named", () => {
    const cases = [
      [d => { d.faculty[0].name = 5; }, "Entry 1 of the faculty list in the data is damaged."],
      [d => { d.faculty[0].idNumber = 5; }, "Entry 1 of the faculty list in the data is damaged."],
      [d => { d.faculty[0].lastName = 5; }, "Entry 1 of the faculty list in the data is damaged."],
      [d => { d.faculty[1].middleName = {}; }, "Entry 2 of the faculty list in the data is damaged."],
      [d => { d.faculty = "x"; }, "The faculty list in the data is missing or damaged."],
      [d => { d.sections[1].id = d.sections[0].id; }, "The subject list in the data has repeated ids."],
      [d => { d.result.genes = d.result.genes.concat([d.result.genes[0]]); }, "The saved schedule in the data does not match its subject list, or is damaged."],
      [d => { d.result.genes = "x"; }, "The saved schedule in the data does not match its subject list, or is damaged."],
      [d => { d.result.violations = { total: "x" }; }, "The saved schedule in the data does not match its subject list, or is damaged."],
      [d => { d.scheduleHistory[0].genes.push(d.result.genes[0]); }, "Version 1 in the data's schedule history does not match its subject list, or is damaged."],
      [d => { d.scheduleHistory = "x"; }, "The schedule history in the data is missing or damaged."],
      [d => { d.notifications[0].message = {}; }, "Entry 1 of the notification list in the data is damaged."],
      [d => { d.datasetKind = "weird"; }, "The settings part of the data is damaged."],
      [d => { d.rooms[0].capacity = "big"; }, "Entry 1 of the room list in the data is damaged."],
      [d => { d.activityLog[0].kind = 3; }, "Entry 1 of the activity log list in the data is damaged."],
      [d => { d.faculty[0].teachingTimes = ["Midnight"]; }, "Entry 1 of the faculty list in the data is damaged."],
      [d => { d.sections[0].fixedSlotId = 999; }, "Entry 1 of the subject list in the data is damaged."],
    ];
    cases.forEach(([change, message], i) => eq(D.checkData(damaged(change)), message, "case " + (i + 1)));
  });

  test("`where` changes only the wording (the backup restore's messages stay as they were)", () => {
    eq(D.checkData(damaged(d => { d.faculty[0].name = 5; }), { where: "the backup" }), "Entry 1 of the faculty list in the backup is damaged.");
    eq(D.checkData(damaged(d => { d.scheduleHistory[0].genes.push(d.result.genes[0]); }), { where: "the backup" }),
      "Version 1 in the backup's schedule history does not match its subject list, or is damaged.");
    eq(D.checkData(damaged(d => { d.datasetKind = "weird"; }), { where: "the backup" }), "The settings part of the backup is damaged.");
  });

  test("data saved with six periods a day is checked against six", () => {
    eq(D.checkData(damaged(d => { delete d.periodsPerDay; d.sections[0].fixedSlotId = 40; })), "Entry 1 of the subject list in the data is damaged.", "6 days x 6 periods: slot 40 does not exist");
    eq(D.checkData(damaged(d => { d.sections[0].fixedSlotId = 40; })), null, "6 days x 9 periods: slot 40 exists");
  });

  test("Contractual becomes Part-time, everything else stays", () => {
    eq(D.employmentStatusOf(" contractual "), "Part-time");
    eq(D.employmentStatusOf("CONTRACTUAL"), "Part-time");
    ["Full-time", "Part-time", "", null, undefined].forEach(x => eq(D.employmentStatusOf(x), x, JSON.stringify(x)));
  });

  test("it does not change what it checks", () => {
    const d = damaged(x => { delete x.notifications; x.faculty[0].preferredDays = undefined; });
    const before = JSON.stringify(d);
    D.checkData(d);
    eq(JSON.stringify(d), before);
  });

  // ---------------- run ----------------
  show("\nData check tests");
  let passed = 0, failed = 0; const t0 = Date.now();
  for (const t of tests) {
    try { t.fn(); passed++; show("  ok   " + t.name); }
    catch (e) { failed++; show("  FAIL " + t.name + "\n         " + e.message); }
  }
  show("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  window.__datacheckTestResult = { passed, failed };
  if (inNode) process.exit(failed ? 1 : 0);
})();
