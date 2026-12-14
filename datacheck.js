/* =====================================================================
   SchedWiseAI — data checks  (datacheck.js)
   ---------------------------------------------------------------------
   Exposed as window.SchedData. Plain JavaScript, no libraries. Needs
   engine.js first (time slots and teaching times).

   checkData(data, { where }) -> null when the data is complete and every
   field the pages show has the right type, otherwise a message naming the
   first problem ("Entry 3 of the faculty list in the backup is damaged.").

   One wrong type (for example a notification whose message is an object)
   would stop the whole app from drawing, on every load, so the browser runs
   these checks before restoring a backup (parseBackup in app.jsx) and the
   server runs the same checks before saving data it is sent. `where` names
   the source in the messages: "the backup" or "the data" (the default).
   The data is never changed.
   ===================================================================== */
(function () {
  const E = window.SchedEngine;
  const OPTIONAL_LISTS = ["leaveRequests", "notifications", "scheduleHistory", "activityLog"];   // left out = empty
  const NAMES = { faculty: "faculty", rooms: "room", sections: "subject", leaveRequests: "request", notifications: "notification", activityLog: "activity log" };

  function checkData(d, options) {
    const where = (options && options.where) || "the data";
    if (!d || typeof d !== "object" || Array.isArray(d)) return "The data is missing or damaged.";
    const num = Number.isFinite, str = x => typeof x === "string", obj = x => !!x && typeof x === "object" && !Array.isArray(x);
    const opt = test => x => x == null || test(x);
    const arrOf = test => x => Array.isArray(x) && x.every(test);
    const optStr = opt(str), optNum = opt(num), numArr = arrOf(num), optNumArr = opt(numArr), strArr = arrOf(str);
    const id = x => num(x) || str(x);
    const gene = x => obj(x) && num(x.facultyId) && num(x.roomId) && num(x.slotId) && opt(y => typeof y === "boolean")(x.isNew);
    const periodsInFile = d.periodsPerDay === E.PERIODS ? E.PERIODS : 6;          // six: saved before the evening periods
    const slotId = x => x == null || (Number.isInteger(x) && x >= 0 && x < E.DAYS.length * periodsInFile);
    const list = k => (d[k] == null && OPTIONAL_LISTS.includes(k) ? [] : d[k]);
    const checks = {
      faculty: f => num(f.id) && str(f.name) && strArr(f.specializations) && num(f.maxUnits) && opt(strArr)(f.preferredDays)
        && opt(arrOf(x => E.TEACHING_TIMES.some(t => t.name === x)))(f.teachingTimes)
        && optNumArr(f.unavailableSlotIds) && optNumArr(f.preferredSlotIds) && optStr(f.employmentStatus) && optStr(f.idNumber)
        && optStr(f.lastName) && optStr(f.firstName) && optStr(f.middleName),
      rooms: r => num(r.id) && str(r.name) && str(r.type) && num(r.capacity),
      sections: s => num(s.id) && str(s.subjectCode) && optStr(s.subjectName) && str(s.sectionName) && str(s.requiredSpecialization)
        && ["online", "laboratory", "lecture"].includes(s.roomTypeRequired) && num(s.units) && num(s.enrolledStudents)
        && opt(x => Number.isInteger(x) && x >= 0 && x <= s.units)(s.labUnits)   // lab units (2026-12-13); none in older data
        && optNum(s.yearLevel) && optStr(s.semester) && slotId(s.fixedSlotId) && optStr(s.prerequisiteCode)
        && optStr(s.program) && optStr(s.schoolYear) && optStr(s.category) && E.PLATFORMS.every(p => optStr(s[p.key])),
      leaveRequests: r => id(r.id) && num(r.facultyId) && str(r.type) && str(r.status) && optNumArr(r.slotIds) && optNumArr(r.preferredSlotIds)
        && optNumArr(r.addedSlotIds) && optNumArr(r.addedPreferredSlotIds) && optStr(r.description) && optStr(r.dateFrom) && optStr(r.dateTo)
        && optStr(r.decidedAt) && optStr(r.endedAt) && optNum(r.subjectId) && optStr(r.subjectText)
        && opt(arrOf(p => obj(p) && num(p.subjectId) && num(p.roomId) && p.slotId != null && slotId(p.slotId)))(r.classesBefore),
      notifications: n => id(n.id) && str(n.message) && optStr(n.timestamp) && opt(x => typeof x === "boolean")(n.read)
        && opt(x => x === "all")(n.audience) && optNum(n.facultyId) && opt(strArr)(n.readBy) && opt(x => typeof x === "boolean")(n.request),
      activityLog: a => id(a.id) && str(a.kind) && str(a.detail) && optStr(a.timestamp),
    };
    for (const k of Object.keys(checks)) {
      const items = list(k);
      if (!Array.isArray(items)) return "The " + NAMES[k] + " list in " + where + " is missing or damaged.";
      const bad = items.findIndex(x => !obj(x) || !checks[k](x));
      if (bad >= 0) return "Entry " + (bad + 1) + " of the " + NAMES[k] + " list in " + where + " is damaged.";
    }
    for (const k of ["faculty", "rooms", "sections"]) {
      if (new Set(d[k].map(x => x.id)).size !== d[k].length) return "The " + NAMES[k] + " list in " + where + " has repeated ids.";
    }
    // A schedule (the current one or a saved version): its classes must match the subject list, and every
    // value the Schedules, History and Reports pages show must have the right type. Its classes go by the
    // subjects' positions, and subjects added after it was made come last in the list: they have no class
    // in it until an update places them, so it may be shorter than the list, never longer.
    const n = d.sections.length;
    const trigger = t => obj(t) && optStr(t.kind) && optStr(t.reason) && optNum(t.facultyId) && optNumArr(t.slotIds) && optNumArr(t.preferredSlotIds);
    const honoured = h => obj(h) && optNum(h.facultyId) && optStr(h.name) && optStr(h.slots) && optStr(h.prefSlots) && optNum(h.clashes) && optNum(h.moved) && optNum(h.inPref)
      && opt(strArr)(h.notes);
    const change = c => obj(c) && Number.isInteger(c.index) && c.index >= 0 && c.index < n && gene(c.from) && gene(c.to);
    const summary = u => obj(u) && arrOf(change)(u.changes) && optNum(u.moved) && optNum(u.unchanged) && optNum(u.shifted)
      && opt(arrOf(honoured))(u.honoured) && opt(strArr)(u.reasons) && optStr(u.gaveTo);
    const schedule = s => obj(s) && Array.isArray(s.genes) && s.genes.length <= n && s.genes.every(gene)
      && arrOf(c => obj(c) && num(c.best) && num(c.avg))(s.convergence) && num(s.fitness)
      && opt(v => obj(v) && Object.values(v).every(num) && num(v.total))(s.violations)
      && optStr(s.approvalStatus) && optStr(s.approvalComment) && optStr(s.approvedAt) && optStr(s.approvedBy) && optStr(s.generatedAt) && optStr(s.kind) && opt(id)(s.id)
      && optNum(s.elapsedMs) && opt(obj)(s.settings)
      && opt(r => obj(r) && optStr(r.reason) && opt(arrOf(trigger))(r.triggers))(s.needsRegeneration)
      && opt(summary)(s.updateSummary);
    if (d.result != null && !schedule(d.result)) return "The saved schedule in " + where + " does not match its subject list, or is damaged.";
    const history = list("scheduleHistory");
    if (!Array.isArray(history)) return "The schedule history in " + where + " is missing or damaged.";
    const badVersion = history.findIndex(h => !schedule(h) || !obj(h.violations));
    if (badVersion >= 0) return "Version " + (badVersion + 1) + " in " + where + "'s schedule history does not match its subject list, or is damaged.";
    // datasetKind: which sample is loaded, or "school" for uploaded data (datasetInfo then says which file and when).
    // sampleChosen: the sample was loaded on purpose, so a schedule may be generated from it.
    if (!optStr(d.chairDept) || !opt(k => ["standard", "expanded", "school"].includes(k))(d.datasetKind)
      || !opt(x => obj(x) && optStr(x.fileName) && optStr(x.uploadedAt))(d.datasetInfo)
      || !opt(x => typeof x === "boolean")(d.sampleChosen)
      || !opt(p => p === 6 || p === E.PERIODS)(d.periodsPerDay)) return "The settings part of " + where + " is damaged.";
    return null;
  }

  // employmentStatusOf(value): a teacher's employment status as it is kept now. Contractual is no longer used
  // (2026-12-03): it is Part-time, in any capitals. Anything else is returned as it is. The browser and the server
  // both read saved data through it, so a Dean's or Program Chair's copy and the data it is compared with always agree.
  function employmentStatusOf(value) {
    return typeof value === "string" && value.trim().toLowerCase() === "contractual" ? "Part-time" : value;
  }

  window.SchedData = { checkData, employmentStatusOf };
})();
