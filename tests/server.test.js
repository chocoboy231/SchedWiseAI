/* =====================================================================
   SchedWiseAI — server and database tests  (tests/server.test.js)
   ---------------------------------------------------------------------
   Tests for the local server (server/): the database (server/db.js) and
   the server's rules. Every test uses a temporary database (in memory or
   a file in the system's temp folder), never data/schedwiseai.db.

   RUN WITH NODE (from the repository folder, Node 24.16 or newer; 26 recommended):
       node tests/server.test.js
   These tests need Node.js (the server is Node.js); tests/run.html does
   not run them.
   ===================================================================== */
"use strict";
const assert = require("node:assert/strict");
const { E, SA, SD } = require("../server/shared.js");
const DB = require("../server/db.js");

// ---------------- tiny test runner (awaits async tests) ----------------
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

// The same data compared ignoring what the database may leave out: null or missing values, empty
// lists, and read marks (kept per account by the server, not in the school's data).
function canon(x) {
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === "object") {
    const out = {};
    for (const k of Object.keys(x).sort()) {
      const v = x[k];
      if (v == null || k === "readBy" || (Array.isArray(v) && v.length === 0)) continue;
      out[k] = canon(v);
    }
    return out;
  }
  return x;
}

// A full dataset such as the app saves: the expanded sample, a schedule with every kind of figure,
// an older version (with a text id), notifications (for all, for one teacher, an old-style read one), the activity log, and the settings of an uploaded file.
function richData() {
  const s = E.generateExpandedData(11);
  s.faculty[0].teachingTimes = ["Morning", "Evening"]; s.faculty[0].preferredSlotIds = [3, 4]; s.faculty[0].unavailableSlotIds = [10, 11];
  s.faculty[1].teachingTimes = []; s.faculty[1].nickname = "kept in extra";   // a field the tables do not name
  s.sections[0].note = "also kept";
  const r = E.runGA(s.faculty, s.rooms, s.sections, s.timeSlots, { generations: 10, popSize: 10 });
  const t = new Date(1764400000000).toISOString();
  const current = Object.assign({}, r, { id: 1764400000000, kind: "full", generatedAt: t, approvalStatus: "Pending Review", approvalComment: "Looks good",
    elapsedMs: 412.5, settings: { popSize: 10, generations: 10 },
    needsRegeneration: { reason: "x", triggers: [{ kind: "blocked", facultyId: s.faculty[0].id, slotIds: [1, 2], preferredSlotIds: [3], reason: "y" }], at: t },
    updateSummary: { changes: [{ index: 0, from: r.genes[0], to: r.genes[0] }], moved: 1, unchanged: 47, shifted: 0,
      honoured: [{ facultyId: s.faculty[0].id, name: "A", slots: "Mon", prefSlots: "", clashes: 1, moved: 1, inPref: 0, notes: ["n"] }], reasons: ["r"] } });
  const older = Object.assign({}, r, { id: "v-older", kind: "update", generatedAt: t, approvalStatus: "Approved", approvalComment: "", affectedCount: 0 });
  return JSON.parse(JSON.stringify({
    faculty: s.faculty, rooms: s.rooms, sections: s.sections, result: current, scheduleHistory: [current, older],
    notifications: [
      { id: 1764400000000.123, message: "Schedule approved.", timestamp: t, audience: "all", readBy: [] },
      { id: 1764400000002.5, message: "New leave from A", timestamp: t, facultyId: s.faculty[0].id, request: true, readBy: [] },
      { id: 17, message: "Old one", timestamp: t, read: true },
    ],
    activityLog: [{ id: 1764400000003.25, kind: "Upload", detail: "college.xlsx", timestamp: t }],
    chairDept: "BSIT", datasetKind: "school", datasetInfo: { fileName: "college.xlsx", uploadedAt: t }, sampleChosen: false, periodsPerDay: E.PERIODS,
  }));
}
const TD = require("./ten-departments.js"), clone = TD.clone;
const count = (db, sql, ...args) => db.prepare(sql).get(...args).n;
async function account(username, role) {
  return SA.normalizeAccounts([(await SA.makeAccount({ name: "Zz " + username, username, role, facultyName: role === "faculty" ? "Zz Teacher" : "", password: "a-long-test-pass" }, [])).account])[0];
}

// ---------------- 1. The database (server/db.js) ----------------
test("the sample data passes the shared checks (so these tests use realistic data)", () => {
  assert.equal(SD.checkData(richData()), null);
});

test("nothing saved yet gives no data, version 0", () => {
  const db = DB.openDatabase(":memory:");
  assert.deepEqual(DB.loadSchoolData(db), { data: null, version: 0 });
});

test("the time slots table is filled from engine.js", () => {
  const db = DB.openDatabase(":memory:");
  assert.equal(count(db, "SELECT count(*) AS n FROM time_slots"), E.DAYS.length * E.PERIODS);
  const first = db.prepare("SELECT * FROM time_slots WHERE id = 0").get();
  assert.deepEqual({ ...first }, { id: 0, day: "Mon", period: 1, start_minutes: 420, end_minutes: 510, label: E.buildTimeSlots()[0].label });
});

test("the school's data round-trips through the tables", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  d.faculty[0].preferredTimeSlotIds = [5, 14];
  DB.saveSchoolData(db, d);
  const back = DB.loadSchoolData(db).data;
  assert.deepEqual(canon(back), canon(d));
  assert.equal(back.faculty[1].nickname, "kept in extra");
  assert.deepEqual(back.faculty[0].preferredTimeSlotIds, [5, 14], "preferred exact periods survive in faculty extra data");
  assert.deepEqual({ ...db.prepare("SELECT id_number, extra FROM faculty WHERE position = 2").get() }, { id_number: d.faculty[2].idNumber, extra: null }, "the ID number has its own column");
  assert.ok(d.faculty[2].idNumber);
  assert.deepEqual({ ...db.prepare("SELECT orangeapps_code, classin_code FROM subjects WHERE position = 3").get() }, { orangeapps_code: d.sections[3].orangeAppsCode, classin_code: d.sections[3].classInCode }, "the codes have their own columns");
  assert.ok(d.sections[3].orangeAppsCode && d.sections[3].classInCode);
  assert.equal(db.prepare("SELECT extra FROM subjects WHERE position = 3").get().extra, null);
  assert.equal(back.notifications[0].id, 1764400000000.123, "a number id stays a number");
  assert.equal(back.scheduleHistory[1].id, "v-older", "a text id stays text");
  assert.deepEqual(back.faculty.map(f => f.id), d.faculty.map(f => f.id), "order is kept");
  assert.equal(back.result.feasible, d.result.feasible);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_subject_areas"), d.faculty.reduce((a, f) => a + f.specializations.length, 0), "subject areas are rows");
  assert.equal(count(db, "SELECT count(*) AS n FROM schedule_classes"), d.sections.length * 3, "the classes of the current schedule and of both versions are rows");
});

test("the workbook roster is saved in its own tables and read back in order; older data without one has no roster (2026-12-15)", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  assert.ok(!("facultyRoster" in d));
  d.facultyRoster = [
    { name: "Roster One", lastName: "One", firstName: "Roster", middleName: "M", idNumber: "R-1", specializations: ["Programming", "Databases"],
      employmentStatus: "Full-time", preferredDays: ["Mon", "Wed"], unavailableSlotIds: [3, 4], preferredTimeSlotIds: [5, 14], teachingTimes: ["Morning", "Evening"] },
    { name: "Roster Two", specializations: ["Accounting"], preferredDays: E.DAYS, unavailableSlotIds: [], preferredTimeSlotIds: [], teachingTimes: [] },
  ];
  DB.saveSchoolData(db, d);
  const back = DB.loadSchoolData(db).data;
  assert.deepEqual(canon(back), canon(d));
  assert.deepEqual(back.facultyRoster, d.facultyRoster, "order and fields");
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster"), 2);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_subject_areas"), 3);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_days"), 2 + E.DAYS.length);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_teaching_times"), 2);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_slots"), 4);
  assert.deepEqual(db.prepare("SELECT roster_position, kind, position, slot_id FROM faculty_roster_slots ORDER BY roster_position, kind, position").all()
    .map(r => [r.roster_position, r.kind, r.position, r.slot_id]), [[0, "preferred", 0, 5], [0, "preferred", 1, 14], [0, "unavailable", 0, 3], [0, "unavailable", 1, 4]]);
  assert.deepEqual(db.prepare("SELECT position, name, employment_status, id_number, last_name, first_name, middle_name FROM faculty_roster ORDER BY position").all()
    .map(r => [r.position, r.name, r.employment_status, r.id_number, r.last_name, r.first_name, r.middle_name]),
    [[0, "Roster One", "Full-time", "R-1", "One", "Roster", "M"], [1, "Roster Two", null, null, null, null, null]]);
  // Saving without a roster clears it and leaves no list in the data, as before.
  delete d.facultyRoster;
  DB.saveSchoolData(db, d);
  const cleared = DB.loadSchoolData(db).data;
  assert.ok(!("facultyRoster" in cleared), "left out when empty");
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster"), 0);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_subject_areas"), 0);
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_roster_slots"), 0);
});

test("an academic rank is never kept (panel revision, 2026-12-12): not in its old column, not in extra, not read back", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  d.faculty[0] = { ...d.faculty[0], academicRank: "Professor" };            // from an old backup or an old browser tab
  DB.saveSchoolData(db, d);
  assert.ok(!("academicRank" in DB.loadSchoolData(db).data.faculty[0]));
  assert.deepEqual({ ...db.prepare("SELECT academic_rank, extra FROM faculty WHERE position = 0").get() }, { academic_rank: null, extra: null });
  db.prepare("UPDATE faculty SET academic_rank = 'Instructor I' WHERE position = 1").run();     // saved by an older version
  assert.ok(!("academicRank" in DB.loadSchoolData(db).data.faculty[1]), "a rank already in the database is not read");
});

test("a teacher's maximum hours come from the employment status (panel revision, 2026-12-13): Full-time 24, Part-time 12, whatever was saved", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  [["Part-time", 40], ["Full-time", 3], ["Contractual", 99], [null, 7]].forEach(([status, max], i) => {
    const { employmentStatus, ...rest } = d.faculty[i];
    d.faculty[i] = Object.assign(rest, { maxUnits: max }, status ? { employmentStatus: status } : {});
  });
  DB.saveSchoolData(db, d);
  assert.deepEqual(DB.loadSchoolData(db).data.faculty.slice(0, 4).map(f => f.maxUnits), [12, 24, 12, 24], "no status: Full-time; Contractual: Part-time");
  assert.deepEqual(db.prepare("SELECT max_units FROM faculty WHERE position < 4 ORDER BY position").all().map(r => r.max_units), [12, 24, 12, 24], "and so in the database");
  db.prepare("UPDATE faculty SET max_units = 50 WHERE position = 0").run();          // saved by an older version
  assert.equal(DB.loadSchoolData(db).data.faculty[0].maxUnits, 12, "a number already in the database is not read");
});

test("a teacher's name parts are kept in their own columns and read back; a teacher with a whole name has none (2026-12-12)", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  d.faculty[0] = { ...d.faculty[0], lastName: "Dela Cruz", firstName: "Juan", middleName: "Santos", name: "Juan Santos Dela Cruz" };
  d.faculty[1] = { ...d.faculty[1], lastName: "Reyes", firstName: "Ana", name: "Ana Reyes" };
  const { lastName, firstName, ...named } = d.faculty[2]; d.faculty[2] = { ...named, name: "Whole Name Only" };   // named before 2026-12-12
  DB.saveSchoolData(db, d);
  const back = DB.loadSchoolData(db).data.faculty;
  assert.deepEqual([back[0].name, back[0].lastName, back[0].firstName, back[0].middleName], ["Juan Santos Dela Cruz", "Dela Cruz", "Juan", "Santos"]);
  assert.ok(!("middleName" in back[1]), "no middle name: left out");
  assert.deepEqual([back[2].name, "lastName" in back[2], "firstName" in back[2], "middleName" in back[2]], ["Whole Name Only", false, false, false], "a whole name only");
  assert.deepEqual(canon(DB.loadSchoolData(db).data), canon(d), "the rest as it was");
  assert.deepEqual({ ...db.prepare("SELECT last_name, first_name, middle_name, extra FROM faculty WHERE position = 0").get() },
    { last_name: "Dela Cruz", first_name: "Juan", middle_name: "Santos", extra: null }, "in their own columns, not in extra");
});

test("a class that still waits to be placed keeps its mark through a save and a load, also in an older database", () => {
  const { DatabaseSync } = require("node:sqlite");
  const old = new DatabaseSync(":memory:");
  old.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE schedules (row_id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL CHECK (role IN ('current', 'version')), position INTEGER NOT NULL,
      version_id TEXT, kind TEXT, generated_at TEXT, approval_status TEXT, approval_comment TEXT, fitness REAL, feasible INTEGER,
      elapsed_ms REAL, settings TEXT, violations TEXT, convergence TEXT, needs_regeneration TEXT, update_summary TEXT, extra TEXT);
    CREATE TABLE schedule_classes (schedule_row_id INTEGER NOT NULL REFERENCES schedules(row_id) ON DELETE CASCADE, position INTEGER NOT NULL,
      subject_id INTEGER, faculty_id INTEGER NOT NULL, room_id INTEGER NOT NULL, slot_id INTEGER NOT NULL, PRIMARY KEY (schedule_row_id, position));`);
  for (const db of [DB.openDatabase(":memory:"), DB.prepareDatabase(old)]) {
    const d = richData(), n = d.result.genes.length;
    d.result.genes[n - 1] = { facultyId: -1, roomId: -1, slotId: -1, isNew: true };
    d.result.genes[n - 2] = { facultyId: -1, roomId: -1, slotId: -1 };                 // removed by hand
    DB.saveSchoolData(db, d);
    const back = DB.loadSchoolData(db).data;
    assert.deepEqual(back.result.genes.slice(-2), d.result.genes.slice(-2));
    assert.ok(!back.result.genes.slice(0, -1).some(g => "isNew" in g), "only that one");
    assert.equal(count(db, "SELECT count(*) AS n FROM schedule_classes WHERE is_new = 1"), 1);
  }
});

test("the database itself refuses a second teacher for one class: one row per class in each schedule, also in an older database", () => {
  const db = DB.openDatabase(":memory:");
  DB.saveSchoolData(db, richData());
  const row = db.prepare("SELECT schedule_row_id, subject_id FROM schedule_classes ORDER BY schedule_row_id, position").get();
  const again = () => db.prepare("INSERT INTO schedule_classes (schedule_row_id, position, subject_id, faculty_id, room_id, slot_id) VALUES (?, 9999, ?, 1, 1, 1)")
    .run(row.schedule_row_id, row.subject_id);
  assert.throws(again, /UNIQUE constraint failed/);
  db.exec("DROP INDEX one_teacher_per_class");
  DB.prepareDatabase(db);                                   // a database made before the rule gets it when it is opened
  assert.throws(again, /UNIQUE constraint failed/);
});

test("a database from before teachers had ID numbers gets the column and keeps its teachers", () => {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings (key, value) VALUES ('data.version', '3');
    CREATE TABLE faculty (id INTEGER PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, max_units REAL NOT NULL, employment_status TEXT, academic_rank TEXT, extra TEXT);
    INSERT INTO faculty (id, position, name, max_units) VALUES (4, 0, 'Ana Cruz', 21);`);
  DB.prepareDatabase(db);
  const f = DB.loadSchoolData(db).data.faculty[0];
  assert.deepEqual([f.id, f.name, "idNumber" in f, "lastName" in f, "firstName" in f], [4, "Ana Cruz", false, false, false], "a whole name, from before names had parts");
  const d = richData();
  DB.saveSchoolData(db, d);
  assert.deepEqual(canon(DB.loadSchoolData(db).data), canon(d));
  assert.equal(db.prepare("SELECT id_number FROM faculty WHERE position = 0").get().id_number, d.faculty[0].idNumber);
});

test("a database from before classes had codes gets the columns and keeps its subjects; codes keep their zeros, and empty ones are left out", () => {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings (key, value) VALUES ('data.version', '3');
    CREATE TABLE subjects (id INTEGER PRIMARY KEY, position INTEGER NOT NULL, subject_code TEXT NOT NULL, subject_name TEXT, section_name TEXT NOT NULL,
      program TEXT, required_specialization TEXT NOT NULL, room_type TEXT NOT NULL, units REAL NOT NULL, enrolled_students INTEGER NOT NULL,
      year_level INTEGER, semester TEXT, school_year TEXT, category TEXT, fixed_slot_id INTEGER, prerequisite_code TEXT, extra TEXT);
    INSERT INTO subjects (id, position, subject_code, section_name, required_specialization, room_type, units, enrolled_students) VALUES (4, 0, 'IT101', 'BSIT-1A', 'Programming', 'online', 3, 30);`);
  DB.prepareDatabase(db);
  const s = DB.loadSchoolData(db).data.sections[0];
  assert.deepEqual([s.id, s.subjectCode, "orangeAppsCode" in s, "classInCode" in s], [4, "IT101", false, false]);
  const d = richData();
  d.sections[0].orangeAppsCode = "00012"; delete d.sections[0].classInCode; d.sections[1].classInCode = "";
  DB.saveSchoolData(db, d);
  const back = DB.loadSchoolData(db).data.sections;
  assert.deepEqual([back[0].orangeAppsCode, "classInCode" in back[0], "classInCode" in back[1]], ["00012", false, false]);
  delete d.sections[1].classInCode; assert.deepEqual(canon(back), canon(d.sections));
});

test("a subject's lab units have their own column; a subject saved without them loads without them, so it counts as before (2026-12-13)", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  Object.assign(d.sections[2], { units: 3, labUnits: 1, roomTypeRequired: "laboratory" });
  Object.assign(d.sections[3], { units: 3, roomTypeRequired: "laboratory" }); delete d.sections[3].labUnits;
  DB.saveSchoolData(db, d);
  assert.deepEqual({ ...db.prepare("SELECT lab_units, extra FROM subjects WHERE position = 2").get() }, { lab_units: 1, extra: null }, "its own column");
  assert.equal(db.prepare("SELECT lab_units FROM subjects WHERE position = 3").get().lab_units, null);
  const back = DB.loadSchoolData(db).data.sections;
  assert.deepEqual([back[2].labUnits, E.hoursOf(back[2]), "labUnits" in back[3], E.hoursOf(back[3])], [1, 5, false, 9]);
  const { DatabaseSync } = require("node:sqlite"), old = new DatabaseSync(":memory:");
  old.exec(`CREATE TABLE subjects (id INTEGER PRIMARY KEY, position INTEGER NOT NULL, subject_code TEXT NOT NULL, subject_name TEXT, section_name TEXT NOT NULL,
    program TEXT, required_specialization TEXT NOT NULL, room_type TEXT NOT NULL, units REAL NOT NULL, enrolled_students INTEGER NOT NULL,
    year_level INTEGER, semester TEXT, school_year TEXT, category TEXT, fixed_slot_id INTEGER, prerequisite_code TEXT, extra TEXT);`);
  DB.prepareDatabase(old);
  assert.ok(old.prepare("SELECT 1 FROM pragma_table_info('subjects') WHERE name = 'lab_units'").get(), "a database from before gets the column");
});

test("leave and availability requests are gone (2026-12-14): a database that holds some opens and saves; its request rows are left as they were and never read", () => {
  const fresh = DB.openDatabase(":memory:");
  assert.equal(count(fresh, "SELECT count(*) AS n FROM sqlite_master WHERE name IN ('requests', 'request_slots')"), 0, "a new database has no tables for them");
  fresh.close();
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedwise-old-")), file = path.join(dir, "old.db");
  let db = null;
  try {
    const old = new (require("node:sqlite").DatabaseSync)(file);
    old.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO settings (key, value) VALUES ('data.version', '3');
      CREATE TABLE requests (id TEXT PRIMARY KEY, position INTEGER NOT NULL, faculty_id INTEGER NOT NULL, type TEXT NOT NULL, status TEXT NOT NULL,
        reason TEXT, date_from TEXT, date_to TEXT, created_at TEXT, decided_at TEXT, ended_at TEXT, extra TEXT);
      INSERT INTO requests (id, position, faculty_id, type, status, reason) VALUES ('7', 0, 1, 'Leave Request', 'Pending', 'Seminar');`);
    old.close();
    db = DB.openDatabase(file);
    assert.equal("leaveRequests" in DB.loadSchoolData(db).data, false, "nobody gets them");
    const d = richData();
    DB.saveSchoolData(db, d);
    assert.deepEqual(canon(DB.loadSchoolData(db).data), canon(d));
    assert.deepEqual(db.prepare("SELECT id, reason FROM requests").all().map(r => ({ ...r })), [{ id: "7", reason: "Seminar" }], "the old row is left as it was");
  } finally { if (db) db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("saving again removes what was removed, with the rows that belonged to it", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  DB.saveSchoolData(db, d);
  const removed = d.faculty.slice(3).map(f => f.id);
  const d2 = Object.assign({}, d, { faculty: d.faculty.slice(0, 3), notifications: d.notifications.slice(0, 1), scheduleHistory: d.scheduleHistory.slice(0, 1) });
  DB.saveSchoolData(db, d2);
  assert.deepEqual(canon(DB.loadSchoolData(db).data), canon(d2));
  assert.equal(count(db, "SELECT count(*) AS n FROM faculty_subject_areas WHERE faculty_id IN (" + removed.join(",") + ")"), 0);
  assert.equal(count(db, "SELECT count(*) AS n FROM schedule_classes"), d.sections.length * 2, "the current schedule and one version are left");
});

test("read marks are per account, survive a save that keeps the notification, and go with a removed one", async () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  const a = await account("zz-reader", "admin"), b = await account("zz-other", "chair");
  DB.insertAccount(db, a); DB.insertAccount(db, b);
  DB.saveSchoolData(db, d);
  const [n0, n1, n2] = d.notifications.map(n => n.id);
  DB.markRead(db, a.id, [n0, n1]);
  assert.deepEqual(DB.readIdsOf(db, a.id).sort(), [n0, n1].sort());
  assert.deepEqual(DB.readIdsOf(db, b.id), []);
  DB.saveSchoolData(db, Object.assign({}, d, { notifications: [d.notifications[0], d.notifications[2]] }));
  assert.deepEqual(DB.readIdsOf(db, a.id), [n0]);
  const mine = DB.loadSchoolData(db, { readerId: a.id }).data.notifications;
  assert.deepEqual(mine[0].readBy, [a.id]);
  assert.equal(mine[1].id, n2);
});

test("a notification from before read lists gets one only from this account's mark", async () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  const a = await account("zz-reader", "admin");
  DB.insertAccount(db, a);
  DB.saveSchoolData(db, d);
  const load = id => DB.loadSchoolData(db, { readerId: a.id }).data.notifications.find(n => n.id === id);
  assert.equal(load(17).readBy, undefined, "no read list, as it was saved");
  assert.equal(SA.canSeeNotification(load(17), "chair"), true);
  DB.markRead(db, a.id, [17]);
  assert.deepEqual(load(17).readBy, [a.id]);
  assert.deepEqual(load(d.notifications[0].id).readBy, [], "a newer notification always has a list");
});

test("accounts round-trip, two-step fields included, and usernames are found ignoring capitals", async () => {
  const db = DB.openDatabase(":memory:"), a = await account("zz-acct", "admin");
  const withTwoStep = Object.assign({}, a, { totpSecret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", totpLastStep: 123, twoStepSince: "2026-11-29T00:00:00.000Z" });
  DB.insertAccount(db, withTwoStep);
  assert.deepEqual(DB.findAccountById(db, a.id), withTwoStep);
  assert.deepEqual(DB.findAccountByUsername(db, "  ZZ-ACCT "), withTwoStep);
  DB.updateAccount(db, Object.assign({}, withTwoStep, { name: "Zz Renamed", disabled: true }));
  assert.equal(DB.findAccountById(db, a.id).name, "Zz Renamed");
  assert.equal(DB.findAccountById(db, a.id).disabled, true);
  assert.equal(DB.listAccounts(db).length, 1);
  DB.deleteAccount(db, a.id);
  assert.equal(DB.findAccountById(db, a.id), null);
});

test("a session stores only a hash of its token, and ends with its account", async () => {
  const db = DB.openDatabase(":memory:"), a = await account("zz-sess", "admin");
  DB.insertAccount(db, a);
  const token = DB.createSession(db, a.id, "signed-in", 1000);
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(count(db, "SELECT count(*) AS n FROM sessions WHERE token_hash = ?", token), 0, "the token itself is not stored");
  assert.deepEqual(DB.findSession(db, token), { rowid: 1, accountId: a.id, stage: "signed-in", createdAt: 1000, lastSeenAt: 1000, pendingTotpSecret: null });
  DB.touchSession(db, token, 5000);
  DB.updateSession(db, token, { stage: "code", pendingTotpSecret: "ABC" });
  assert.deepEqual(DB.findSession(db, token), { rowid: 1, accountId: a.id, stage: "code", createdAt: 1000, lastSeenAt: 5000, pendingTotpSecret: "ABC" });
  const other = DB.createSession(db, a.id, "signed-in", 1000);
  DB.deleteSession(db, token);
  assert.equal(DB.findSession(db, token), null);
  DB.deleteAccount(db, a.id);
  assert.equal(DB.findSession(db, other), null, "deleting the account ends its sessions");
});

test("the lockout record round-trips and is replaced as a whole", () => {
  const db = DB.openDatabase(":memory:");
  let g = SA.afterFailedSignIn({}, "msantos", 1000).guard;
  g = SA.afterFailedSignIn(g, "nobody", 2000).guard;
  DB.saveGuard(db, g);
  assert.deepEqual(DB.loadGuard(db), g);
  const cleared = SA.afterSignIn(g, "msantos");
  DB.saveGuard(db, cleared);
  assert.deepEqual(DB.loadGuard(db), cleared);
});

test("the log keeps the newest 500, newest first", () => {
  const db = DB.openDatabase(":memory:");
  for (let i = 0; i < 505; i++) DB.addLogEntry(db, { id: "e" + i, at: new Date(1764400000000 + i).toISOString(), kind: "Sign-in", who: "user" + i, detail: "" });
  const log = DB.listLog(db);
  assert.equal(log.length, 500);
  assert.equal(log[0].who, "user504"); assert.equal(log[499].who, "user5");
  assert.deepEqual(Object.keys(log[0]).sort(), ["at", "detail", "id", "kind", "who"]);
});

test("the version goes up by one per save, and settings keep their values", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  assert.equal(DB.saveSchoolData(db, d), 1);
  assert.equal(DB.saveSchoolData(db, d), 2);
  assert.equal(DB.loadSchoolData(db).version, 2);
  DB.setSetting(db, "privacy.dpoName", "Atty. Zz"); DB.setSetting(db, "x.obj", { a: [1, 2] });
  assert.equal(DB.getSetting(db, "privacy.dpoName"), "Atty. Zz");
  assert.deepEqual(DB.getSetting(db, "x.obj"), { a: [1, 2] });
  assert.equal(DB.getSetting(db, "missing", "default"), "default");
});

test("teacher, room and subject ids that are not whole numbers are refused, and nothing changes", () => {
  const db = DB.openDatabase(":memory:"), d = richData();
  DB.saveSchoolData(db, d);
  const bad = Object.assign({}, d, { faculty: d.faculty.map((f, i) => (i === 0 ? Object.assign({}, f, { id: 1.5 }) : f)) });
  assert.throws(() => DB.saveSchoolData(db, bad), /whole numbers/);
  assert.equal(DB.loadSchoolData(db).version, 1);
  assert.deepEqual(canon(DB.loadSchoolData(db).data), canon(d));
});

test("a database file is created on disk with its folder", () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedwise-test-")), file = path.join(dir, "sub", "test.db");
  try {
    const db = DB.openDatabase(file);
    DB.saveSchoolData(db, richData());
    db.close();
    assert.ok(fs.existsSync(file));
    assert.equal(DB.loadSchoolData(DB.openDatabase(file)).version, 1, "it reopens with its data");
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold the file */ } }
});

// ---------------- 2. The server's frame (server/app.js) ----------------
const http = require("node:http");
const { ROOT } = require("../server/shared.js");
// startServer(): the app on a free port with an in-memory database and a test clock (clock.now).
async function startServer() {
  const APP = require("../server/app.js");
  const db = DB.openDatabase(":memory:");
  const clock = { now: 1764400000000 };
  const server = http.createServer(APP.createApp({ db, root: ROOT, now: () => clock.now, apis: require("../server/apis.js") }));
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const url = "http://127.0.0.1:" + server.address().port;
  return { url, db, clock, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}
// raw(url, method, path, headers, body): a request with the path exactly as written (fetch would tidy "../" away).
function raw(url, method, p, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ host: u.hostname, port: u.port, path: p, method, headers: headers || {} }, res => {
      let text = ""; res.setEncoding("utf8"); res.on("data", c => { text += c; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("only the app's own files are served", async () => {
  const s = await startServer();
  try {
    for (const p of ["/", "/index.html", "/app.jsx", "/app.js", "/loader.js", "/engine.js", "/accounts.js", "/cipher.js", "/datacheck.js",
      "/styles.css", "/vendor/react.production.min.js", "/vendor/fonts/" + require("node:fs").readdirSync(require("node:path").join(ROOT, "vendor", "fonts"))[0],
      "/tests/run.html", "/tools/build.html"]) {
      assert.equal((await raw(s.url, "GET", p)).status, 200, p);
    }
    const index = await raw(s.url, "GET", "/");
    assert.match(index.headers["content-type"], /^text\/html/);
    assert.match(index.text, /<div id="root"><\/div>/);
    for (const p of ["/data/schedwiseai.db", "/data/schedwiseai-unlocked-copy.db", "/server/app.js", "/server/db.js", "/.git/config", "/.gitignore", "/test-data/x.xlsx", "/README.md",
      "/../app.jsx", "/vendor/../server/db.js", "/%2e%2e/app.jsx", "/vendor/%2e%2e/server/db.js", "/..%5capp.jsx", "/vendor/..%5c..%5cserver%5cdb.js",
      "/C:/Windows/win.ini", "/%00index.html", "/vendor/", "/nothing-here.js"]) {
      const r = await raw(s.url, "GET", p);
      assert.equal(r.status, 404, p);
      assert.ok(!/require\(|CREATE TABLE/.test(r.text), p + " must not leak server code");
    }
    assert.equal((await raw(s.url, "POST", "/index.html", { "X-SchedWiseAI": "1" })).status, 405, "only GET and HEAD for files");
  } finally { await s.close(); }
});

test("every answer carries the security headers", async () => {
  const s = await startServer();
  try {
    for (const p of ["/", "/app.js", "/api/health", "/api/nothing", "/server/db.js"]) {
      const h = (await raw(s.url, "GET", p)).headers;
      assert.equal(h["x-content-type-options"], "nosniff", p);
      assert.equal(h["x-frame-options"], "DENY", p);
      assert.equal(h["referrer-policy"], "no-referrer", p);
    }
  } finally { await s.close(); }
});

test("API answers are JSON and never cached; an unknown /api path is a JSON 404", async () => {
  const s = await startServer();
  try {
    const ok = await fetch(s.url + "/api/health");
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "no-store");
    assert.deepEqual(await ok.json(), { ok: true, app: "SchedWiseAI" });
    const missing = await fetch(s.url + "/api/nothing");
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get("content-type"), /^application\/json/);
    assert.ok((await missing.json()).error);
  } finally { await s.close(); }
});

test("a change without the X-SchedWiseAI header is refused (another website cannot add it)", async () => {
  const s = await startServer();
  try {
    const r = await fetch(s.url + "/api/health", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 403);
    assert.match((await r.json()).error, /X-SchedWiseAI/);
  } finally { await s.close(); }
});

test("a request for another site's name is refused (a website pointing its name at this computer)", async () => {
  const s = await startServer();
  try {
    const u = new URL(s.url);
    for (const p of ["/api/session", "/index.html"]) {
      const r = await raw(s.url, "GET", p, { Host: "evil.example:" + u.port });
      assert.equal(r.status, 403, p);
    }
    const setup = await raw(s.url, "POST", "/api/setup", { Host: "evil.example", "X-SchedWiseAI": "1", "Content-Type": "application/json" },
      JSON.stringify({ name: "Zz Evil", username: "zz-evil", password: "zz-evil-pass-1", acceptPrivacy: true }));
    assert.equal(setup.status, 403);
    assert.equal(DB.listAccounts(s.db).length, 0, "no account was made");
    for (const host of ["localhost:" + u.port, "127.0.0.1:" + u.port, "[::1]:" + u.port]) {
      assert.equal((await raw(s.url, "GET", "/api/session", { Host: host })).status, 200, host);
    }
  } finally { await s.close(); }
});

test("a body over the size limit, or one that is not JSON, is refused", async () => {
  const s = await startServer();
  try {
    const big = JSON.stringify({ x: "a".repeat(70 * 1024) });
    assert.equal((await raw(s.url, "POST", "/api/health", { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, big)).status, 413);
    assert.equal((await raw(s.url, "POST", "/api/health", { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, "{not json")).status, 400);
  } finally { await s.close(); }
});

test("server.js asks for a database password, starts on this computer only, creates its locked database, and answers", async () => {
  const { spawn } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const LF = require("../server/locked-file.js");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedwise-srv-"));
  const child = spawn(process.execPath, [path.join(ROOT, "server", "server.js"), "--port", "0", "--db", path.join(dir, "t.db")], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  child.stderr.on("data", c => { out += c; });
  child.stdin.write("zz-db-pass-123\nzz-db-pass-123\n");     // a new database: the password, typed twice
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no start message: " + out)), 20000);
      child.stdout.on("data", c => { out += c; const m = out.match(/running at (http:\/\/localhost:\d+)/); if (m) { clearTimeout(timer); resolve(m[1]); } });
      child.on("exit", code => { clearTimeout(timer); reject(new Error("the server stopped (" + code + "): " + out)); });
    });
    const port = url.split(":").pop();
    assert.equal((await fetch("http://127.0.0.1:" + port + "/api/health")).status, 200);
    const session = await fetch("http://127.0.0.1:" + port + "/api/session");
    assert.deepEqual([session.status, (await session.json()).setupNeeded], [200, true], "a new database asks for set-up");
    assert.equal(LF.kindOf(fs.readFileSync(path.join(dir, "t.db"))), "locked", "the database file is created, locked");
    assert.match(out, /password/i, "it asked for a password");
    assert.ok(!out.includes("zz-db-pass-123"), "the password is never shown");
    // From this computer's own network address (as another device would see it), it must not answer.
    const lan = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === "IPv4" && !a.internal);
    if (lan) await assert.rejects(fetch("http://" + lan.address + ":" + port + "/api/health", { signal: AbortSignal.timeout(3000) }), "not reachable from the network");
  } finally {
    child.kill();
    await new Promise(r => setTimeout(r, 300));
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold the file */ }
  }
});

test("server.js --hosted (Railway) will not start without a Railway volume for the database, and asks for nothing", async () => {
  const { spawn } = require("node:child_process"), path = require("node:path");
  const dir = tempDir(), file = path.join(dir, "t.db");          // --db only in case --hosted were ignored: never data/schedwiseai.db
  try {
    const child = spawn(process.execPath, [path.join(ROOT, "server", "server.js"), "--hosted", "--db", file],
      { env: Object.assign({}, process.env, { RAILWAY_VOLUME_MOUNT_PATH: "", SCHEDWISE_DB_PASSWORD: DBPW }), stdio: ["pipe", "pipe", "pipe"] });
    const { code, out } = await exitOf(child, "server.js --hosted");  // a password question would wait for input until the time runs out
    assert.equal(code, 1, out);
    assert.match(out, /volume/i);
    assert.ok(!out.includes(DBPW), "the password is never shown");
    assert.ok(!lockFs.existsSync(file), "no database file was made");
  } finally { removeDir(dir); }
});

test("start-server.cmd says how to get Node.js when this computer does not have it", async () => {
  if (process.platform !== "win32") return;                // a Windows file; elsewhere the server is started with node
  const { spawn } = require("node:child_process"), path = require("node:path");
  const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
  const child = spawn(path.join(system, "cmd.exe"), ["/d", "/c", "start-server.cmd"],
    { cwd: ROOT, env: { SystemRoot: process.env.SystemRoot, PATH: system }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", c => { out += c; }); child.stderr.on("data", c => { out += c; });
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error("start-server.cmd did not finish: " + out)); }, 15000);
    child.on("exit", c => { clearTimeout(timer); resolve(c); });
  });
  assert.equal(code, 1, out);
  assert.match(out, /needs Node\.js/); assert.match(out, /https:\/\/nodejs\.org/);
});

// An older Node.js: Node.js 22 has node:sqlite, but not the serialize and deserialize that the locked database needs
// (server/store.js). A file run first with --require takes the two away from this Node.js, so it behaves as Node.js 22 would.
function asNode22(dir) {
  const fs = require("node:fs"), path = require("node:path"), file = path.join(dir, "as-node-22.js");
  fs.writeFileSync(file, "const P = require('node:sqlite').DatabaseSync.prototype;\ndelete P.serialize;\ndelete P.deserialize;\n");
  return file;
}
// exitOf(child, what): the exit code of a started program and everything it printed.
async function exitOf(child, what) {
  let out = "";
  child.stdout.on("data", c => { out += c; }); child.stderr.on("data", c => { out += c; });
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(what + " did not stop: " + out)); }, 15000);
    child.on("exit", c => { clearTimeout(timer); resolve(c); });
  });
  return { code, out };
}

test("NODE.JS VERSION: this Node.js can keep the locked database; one whose SQLite has no serialize and deserialize (Node.js 22), or no SQLite at all, cannot, and the message says what to install", () => {
  const { nodeProblem, thisNodeProblem } = require("../server/node-check.js");
  assert.equal(nodeProblem(require("node:sqlite"), process.version), null, "this Node.js has them");
  assert.equal(thisNodeProblem(), null);
  const half = function () {}; half.prototype.serialize = () => null;       // one of the two is not enough
  for (const sqlite of [{ DatabaseSync: function () {} }, { DatabaseSync: half }, null]) {
    const m = nodeProblem(sqlite, "v22.13.0");
    assert.match(m, /needs a newer Node\.js/); assert.match(m, /This computer has Node\.js v22\.13\.0/);
    assert.match(m, /24\.16 or newer; 26 recommended/); assert.match(m, /https:\/\/nodejs\.org/);
  }
});

test("NODE.JS VERSION: server.js on a Node.js as old as 22 says which Node.js to install, before it asks for a password, and makes no database", async () => {
  const { spawn } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedwise-node22-"));
  try {
    const child = spawn(process.execPath, ["--require", asNode22(dir), path.join(ROOT, "server", "server.js"), "--port", "0", "--db", path.join(dir, "t.db")], { stdio: ["pipe", "pipe", "pipe"] });
    child.stdin.write("zz-db-pass-123\nzz-db-pass-123\n");     // were a password asked, it would be typed: it must not be asked
    const { code, out } = await exitOf(child, "server.js");
    assert.equal(code, 1, out);
    assert.match(out, /needs a newer Node\.js/); assert.match(out, /24\.16 or newer; 26 recommended/); assert.ok(out.includes(process.version), out);
    assert.doesNotMatch(out, /password/i, "no password was asked");
    assert.ok(!fs.existsSync(path.join(dir, "t.db")), "no database file was made");
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold a file */ } }
});

test("NODE.JS VERSION: start-server.cmd on a Node.js as old as 22 stops before the server, saying which Node.js to install", async () => {
  if (process.platform !== "win32") return;                // a Windows file; elsewhere the server is started with node
  const { spawn } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schedwise-node22-"));
  const system = path.join(process.env.SystemRoot || "C:\\Windows", "System32");
  try {
    // --port 0 and --db: had the check let it through, the server still would not touch data\schedwiseai.db.
    const child = spawn(path.join(system, "cmd.exe"), ["/d", "/c", "start-server.cmd", "--port", "0", "--db", path.join(dir, "t.db")],
      { cwd: ROOT, env: { SystemRoot: process.env.SystemRoot, PATH: path.dirname(process.execPath) + ";" + system, NODE_OPTIONS: "--require " + asNode22(dir) }, stdio: ["ignore", "pipe", "pipe"] });
    const { code, out } = await exitOf(child, "start-server.cmd");
    assert.equal(code, 1, out);
    assert.match(out, /needs a newer Node\.js/); assert.match(out, /24\.16 or newer; 26 recommended/); assert.match(out, /https:\/\/nodejs\.org/);
    assert.doesNotMatch(out, /password/i, "the server was not started");
    assert.ok(!fs.existsSync(path.join(dir, "t.db")), "no database file was made");
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold a file */ } }
});

// ---------------- 3. Signing in and your own account (server/api-auth.js) ----------------
// client(url): a small browser stand-in that keeps the session cookie and sends the app's header.
function client(url) {
  let cookie = "";
  async function call(method, p, body) {
    const headers = { "X-SchedWiseAI": "1" };
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const r = await fetch(url + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get("set-cookie");
    if (set) { const m = set.match(/(?:^|,\s*)sid=([^;]*)/); cookie = m && m[1] ? "sid=" + m[1] : ""; }
    let json = null; try { json = await r.json(); } catch (e) { /* not JSON */ }
    return { status: r.status, body: json, setCookie: set };
  }
  // A save says it has the half-hour times, as the app's saves do, unless a test says otherwise.
  const save = b => (b && b.data && !("timeGrid" in b.data) ? Object.assign({}, b, { data: Object.assign({}, b.data, { timeGrid: 30 }) }) : b || {});
  return { get: p => call("GET", p), post: (p, b) => call("POST", p, b || {}), put: (p, b) => call("PUT", p, p === "/api/data" ? save(b) : b || {}), del: p => call("DELETE", p),
    get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
}
const PW = { admin: "zz-admin-pass-1", dean: "zz-dean-pass-1", chair: "zz-chair-pass-1", faculty: "zz-teacher-pass-1" };
async function setUp(s) {
  const c = client(s.url);
  const r = await c.post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: PW.admin, acceptPrivacy: true });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}
// addAccount(s, role, extra): an account put straight into the database (the accounts API is tested apart).
async function addAccount(s, role, extra) {
  const username = "zz-" + role + (extra && extra.suffix ? extra.suffix : "");
  const r = await SA.makeAccount({ name: "Zz " + role, username, role, facultyName: role === "faculty" ? ((extra && extra.facultyName) || "Zz Teacher") : "",
    password: (extra && extra.password) || PW[role], mustChangePassword: !!(extra && extra.mustChange) }, DB.listAccounts(s.db));
  assert.ok(!r.error, r.error);
  const a = Object.assign(SA.normalizeAccounts([r.account])[0], (extra && extra.fields) || {});
  DB.insertAccount(s.db, a);
  return a;
}
async function signIn(s, username, password) {
  const c = client(s.url);
  const r = await c.post("/api/login", { username, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c;
}
const logOf = s => DB.listLog(s.db);

// ---------------- class lengths (real hours, 2026-12-14) ----------------
test("class lengths: a class's lecture time is saved and read back", () => {
  const db = DB.openDatabase(":memory:"), d = richData(); d.result.genes[4].lectureSlotId = 6;
  DB.saveSchoolData(db, d);
  assert.deepEqual(DB.loadSchoolData(db).data.result.genes[4], d.result.genes[4]);
  db.close();
});

test("class lengths: a page from before cannot save a timetable: it is told to reload", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const r = await admin.put("/api/data", { data: Object.assign({}, d, { timeGrid: null }), baseVersion: 0 });
    assert.equal(r.status, 409); assert.match(r.body.error, /Reload this page/);
    assert.equal(DB.dataVersion(s.db), 0);
    assert.equal((await admin.put("/api/data", { data: d, baseVersion: 0 })).status, 200);
  } finally { await s.close(); }
});

test("set-up works once, needs the privacy notice accepted, and records it", async () => {
  const s = await startServer();
  try {
    const c = client(s.url);
    assert.deepEqual([(await c.get("/api/session")).body.setupNeeded, (await c.get("/api/session")).body.signedIn], [true, false]);
    let r = await c.post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: PW.admin });
    assert.equal(r.status, 400); assert.match(r.body.error, /privacy notice/i);
    r = await c.post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: "short", acceptPrivacy: true });
    assert.equal(r.status, 400); assert.match(r.body.error, /8 characters/);
    assert.equal(DB.listAccounts(s.db).length, 0);
    r = await c.post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: PW.admin, acceptPrivacy: true });
    assert.equal(r.status, 200);
    assert.equal(r.body.signedIn, true); assert.equal(r.body.account.role, "admin");
    for (const secret of ["salt", "hash", "iterations", "totpSecret", "totpLastStep"]) assert.ok(!(secret in r.body.account), secret + " is never sent");
    assert.equal(r.body.privacy.acceptedBy, "zz-admin");
    const kinds = logOf(s).map(e => e.kind);
    assert.ok(kinds.includes("Account") && kinds.includes("Privacy"));
    assert.equal((await client(s.url).post("/api/setup", { name: "Zz Two", username: "zz-two", password: PW.admin, acceptPrivacy: true })).status, 409, "only once");
    assert.equal((await c.get("/api/session")).body.setupNeeded, false);
  } finally { await s.close(); }
});

test("the session cookie is HttpOnly and SameSite=Strict, and the database holds only a hash of it", async () => {
  const s = await startServer();
  try {
    const c = client(s.url);
    const r = await c.post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: PW.admin, acceptPrivacy: true });
    assert.match(r.setCookie, /^sid=[0-9a-f]{64};/);
    assert.match(r.setCookie, /HttpOnly/); assert.match(r.setCookie, /SameSite=Strict/); assert.match(r.setCookie, /Path=\//);
    assert.doesNotMatch(r.setCookie, /Secure/, "on this computer (http) it is not Secure; only the hosted copy (https) is");
    const token = c.cookie.slice(4);
    assert.equal(count(s.db, "SELECT count(*) AS n FROM sessions WHERE token_hash = ?", token), 0);
    assert.equal(count(s.db, "SELECT count(*) AS n FROM sessions"), 1);
  } finally { await s.close(); }
});

test("a stray cookie that is not valid URL encoding (another localhost app's progress=50%) breaks no request", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    c.cookie = "progress=50%; " + c.cookie;
    const r = await c.get("/api/session");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.signedIn, true);
    const other = client(s.url);
    other.cookie = "progress=50%";
    assert.equal((await other.post("/api/login", { username: "zz-admin", password: PW.admin })).status, 200, "signing in works too");
  } finally { await s.close(); }
});

test("a sign-in deletes the sessions without activity for over 12 hours; newer ended ones stay for their sign-out message", async () => {
  const s = await startServer();
  try {
    const start = s.clock.now, admin = await setUp(s);
    await addAccount(s, "chair"); await addAccount(s, "dean");
    s.clock.now = start + (11 * 60 + 50) * 60000;
    const chair = await signIn(s, "zz-chair", PW.chair);
    assert.equal(count(s.db, "SELECT count(*) AS n FROM sessions"), 2, "the admin's session is not 12 hours idle yet");
    s.clock.now = start + (12 * 60 + 10) * 60000;
    await signIn(s, "zz-dean", PW.dean);
    assert.equal(count(s.db, "SELECT count(*) AS n FROM sessions"), 2, "the admin's session (12 h 10 min idle) is gone; the chair's and the dean's stay");
    assert.match((await chair.get("/api/session")).body.notice, /15 minutes without activity/, "the chair, 20 minutes idle, still gets the reason");
    assert.equal((await admin.get("/api/session")).body.signedIn, false);
  } finally { await s.close(); }
});

test("an account of the removed IT role cannot sign in and its open session ends; a Super Admin sees it, gives it another role or deletes it", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const old = await addAccount(s, "admin", { suffix: "2", fields: { role: "it" } });          // made before the role was removed
    const open = client(s.url); open.cookie = "sid=" + DB.createSession(s.db, old.id, "signed-in", s.clock.now);
    assert.equal((await open.get("/api/session")).body.signedIn, false, "its open session ends");
    assert.equal((await open.get("/api/data")).status, 401);
    const r = await client(s.url).post("/api/login", { username: "zz-admin2", password: PW.admin });
    assert.deepEqual([r.status, r.body.error], [403, "This account's role was removed. Ask a Super Admin to give it another role."]);
    assert.equal(count(s.db, "SELECT count(*) AS n FROM sessions WHERE account_id = ?", old.id), 0, "no session is left or made");
    assert.ok(logOf(s).some(e => e.kind === "Failed sign-in" && e.who === "zz-admin2" && e.detail === "The account's role was removed"));
    assert.equal((await admin.get("/api/accounts")).body.accounts.find(a => a.id === old.id).role, "it", "the Super Admin still sees it");
    const made = await admin.post("/api/accounts", { name: "Zz New", username: "zz-new", role: "it", password: "zz-temp-pass-1" });
    assert.deepEqual([made.status, made.body.error], [400, "That role does not exist."], "nobody is given the role");
    assert.equal((await admin.put("/api/accounts/" + old.id, { name: "Zz Old", role: "it" })).status, 400, "nor keeps it");
    assert.equal((await admin.put("/api/accounts/" + old.id, { name: "Zz Old", role: "faculty", facultyName: "Zz Teacher" })).status, 200);
    await signIn(s, "zz-admin2", PW.admin);
    assert.equal((await admin.del("/api/accounts/" + old.id)).status, 200);
  } finally { await s.close(); }
});

test("five wrong passwords lock the username, unknown usernames too, and the lock holds for the right password", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const c = client(s.url);
    assert.equal((await c.post("/api/login", { username: "zz-admin", password: "" })).status, 400, "an empty box is not an attempt");
    for (let i = 1; i <= 4; i++) {
      const r = await c.post("/api/login", { username: "zz-admin", password: "wrong-" + i });
      assert.equal(r.status, 401); assert.equal(r.body.error, "Wrong username or password.");
    }
    let r = await c.post("/api/login", { username: "zz-admin", password: "wrong-5" });
    assert.equal(r.status, 429); assert.match(r.body.error, /Too many wrong attempts for this username\. Try again in 5 minutes\./);
    r = await c.post("/api/login", { username: "ZZ-ADMIN ", password: PW.admin });
    assert.equal(r.status, 429, "the right password is refused while locked");
    const log = logOf(s);
    assert.equal(log.filter(e => e.kind === "Failed sign-in" && e.who === "zz-admin").length, 5);
    assert.ok(log.some(e => e.kind === "Locked out" && e.who === "zz-admin"));
    for (let i = 1; i <= 5; i++) await c.post("/api/login", { username: "zz-ghost-73", password: "x" + i });
    assert.equal((await c.post("/api/login", { username: "zz-ghost-73", password: "x" })).status, 429, "unknown usernames lock too");
    assert.ok(!JSON.stringify(logOf(s)).includes("zz-ghost-73"), "a username that does not exist is never written down");
    s.clock.now += 5 * 60 * 1000 + 1;
    assert.equal((await c.post("/api/login", { username: "zz-admin", password: PW.admin })).status, 200, "free again after five minutes");
  } finally { await s.close(); }
});

test("a turned-off account cannot sign in, and the attempt is logged", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    await addAccount(s, "chair", { fields: { disabled: true } });
    const r = await client(s.url).post("/api/login", { username: "zz-chair", password: PW.chair });
    assert.equal(r.status, 403); assert.match(r.body.error, /turned off/);
    assert.ok(logOf(s).some(e => e.kind === "Failed sign-in" && e.who === "zz-chair" && /turned off/.test(e.detail)));
  } finally { await s.close(); }
});

test("an account with two-step needs the code; a wrong code counts; a used code is refused", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const secret = SA.newTotpSecret();
    await addAccount(s, "chair", { fields: { totpSecret: secret, twoStepSince: new Date(0).toISOString() } });
    const c = client(s.url);
    let r = await c.post("/api/login", { username: "zz-chair", password: PW.chair });
    assert.equal(r.status, 200); assert.equal(r.body.needsCode, true); assert.equal(r.body.signedIn, false);
    const firstCookie = c.cookie;
    assert.equal((await c.get("/api/session")).body.needsCode, true);
    assert.equal((await c.get("/api/security-log")).status, 401, "not signed in until the code");
    assert.equal((await c.post("/api/login/code", { code: "12345" })).status, 400, "not 6 digits: not counted");
    const near = [-30000, 0, 30000].map(d => SA.totpCode(secret, s.clock.now + d));
    let bad = 0; while (near.includes(String(bad).padStart(6, "0"))) bad++;
    r = await c.post("/api/login/code", { code: String(bad).padStart(6, "0") });
    assert.equal(r.status, 401); assert.match(r.body.error, /Wrong code/);
    assert.ok(logOf(s).some(e => e.kind === "Failed sign-in" && /Wrong two-step code/.test(e.detail)));
    const code = SA.totpCode(secret, s.clock.now);
    r = await c.post("/api/login/code", { code });
    assert.equal(r.status, 200); assert.equal(r.body.signedIn, true);
    assert.notEqual(c.cookie, firstCookie, "a new session token after the code");
    assert.ok(Number.isInteger(DB.findAccountByUsername(s.db, "zz-chair").totpLastStep));
    assert.equal(logOf(s)[0].detail, "Password and two-step code");
    await c.post("/api/logout");
    await c.post("/api/login", { username: "zz-chair", password: PW.chair });
    r = await c.post("/api/login/code", { code });
    assert.equal(r.status, 401); assert.match(r.body.error, /already used/);
    assert.equal((await client(s.url).post("/api/login/code", { code })).status, 401, "no code step without the password first");
  } finally { await s.close(); }
});

test("15 minutes without a request ends the session; requests keep it alive; 12 hours ends any session", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    for (let i = 0; i < 3; i++) { s.clock.now += 14 * 60 * 1000; assert.equal((await c.post("/api/session/touch")).status, 200, "touch " + i); }
    s.clock.now += 15 * 60 * 1000 + 1;
    const r = await c.get("/api/session");
    assert.equal(r.body.signedIn, false); assert.match(r.body.notice, /15 minutes without activity/);
    assert.ok(logOf(s).some(e => e.kind === "Sign-out" && e.who === "zz-admin" && /15 minutes/.test(e.detail)));
    const c2 = await signIn(s, "zz-admin", PW.admin);
    for (let i = 0; i < 12 * 6; i++) { s.clock.now += 10 * 60 * 1000; await c2.post("/api/session/touch"); }
    s.clock.now += 1;
    assert.equal((await c2.get("/api/session")).body.signedIn, false, "no session lasts more than 12 hours");
  } finally { await s.close(); }
});

test("signing in on another browser signs the first one out and says why; the last sign-in wins; other accounts stay", async () => {
  const s = await startServer();
  try {
    const first = await setUp(s);                                      // zz-admin in one browser
    await addAccount(s, "chair");
    const chair = await signIn(s, "zz-chair", PW.chair);
    const second = await signIn(s, "zz-admin", PW.admin);              // the same account in another browser
    assert.equal((await second.get("/api/data")).status, 200, "the new browser works");
    let r = await first.get("/api/session");
    assert.equal(r.body.signedIn, false);
    assert.match(r.body.notice, /signed in on another device or browser/);
    assert.equal((await first.get("/api/data")).status, 401, "the old cookie no longer works");
    const third = await signIn(s, "zz-admin", PW.admin);               // and back: the newest sign-in wins
    r = await second.get("/api/data");
    assert.equal(r.status, 401); assert.equal(r.body.signedOut, true);
    assert.match(r.body.error, /signed in on another device or browser/);
    assert.equal((await third.get("/api/data")).status, 200);
    assert.equal((await chair.get("/api/data")).status, 200, "another account is not signed out");
    assert.equal(logOf(s).filter(e => e.kind === "Sign-out" && e.who === "zz-admin" && /another device or browser/.test(e.detail)).length, 2);
  } finally { await s.close(); }
});

test("with two-step on, the other browser is signed out only once the code is right", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const secret = SA.newTotpSecret();
    await addAccount(s, "chair", { fields: { totpSecret: secret, twoStepSince: new Date(0).toISOString() } });
    const first = client(s.url);
    await first.post("/api/login", { username: "zz-chair", password: PW.chair });
    assert.equal((await first.post("/api/login/code", { code: SA.totpCode(secret, s.clock.now) })).status, 200);
    const second = client(s.url);
    assert.equal((await second.post("/api/login", { username: "zz-chair", password: PW.chair })).body.needsCode, true);
    assert.equal((await first.get("/api/data")).status, 200, "the password alone signs nobody out");
    s.clock.now += 30 * 1000;                                          // the next code: a used one is refused
    assert.equal((await second.post("/api/login/code", { code: SA.totpCode(secret, s.clock.now) })).status, 200);
    const r = await first.get("/api/data");
    assert.equal(r.status, 401); assert.match(r.body.error, /signed in on another device or browser/);
  } finally { await s.close(); }
});

test("signing out ends the session, clears the cookie, and is logged", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    const old = c.cookie;
    const r = await c.post("/api/logout");
    assert.match(r.setCookie, /Max-Age=0/);
    assert.equal(logOf(s)[0].kind, "Sign-out"); assert.equal(logOf(s)[0].detail, "Signed out");
    c.cookie = old;
    assert.equal((await c.get("/api/session")).body.signedIn, false, "the old cookie no longer works");
  } finally { await s.close(); }
});

test("a must-change account can only choose its own password, then works normally", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    await addAccount(s, "chair", { mustChange: true });
    const c = await signIn(s, "zz-chair", PW.chair);
    assert.equal((await c.get("/api/session")).body.account.mustChangePassword, true);
    assert.equal((await c.put("/api/privacy", { dpoName: "x", dpoContact: "y" })).status, 403);
    let r = await c.post("/api/me/password", { next: PW.chair });
    assert.equal(r.status, 400); assert.match(r.body.error, /different from the one you were given/);
    r = await c.post("/api/me/password", { next: "zz-chair-own-pass-2" });
    assert.equal(r.status, 200); assert.equal(r.body.account.mustChangePassword, false);
    assert.ok(logOf(s).some(e => e.kind === "Password" && e.detail === "Chose their own password"));
    assert.equal((await client(s.url).post("/api/login", { username: "zz-chair", password: PW.chair })).status, 401, "the temporary password no longer works");
    await signIn(s, "zz-chair", "zz-chair-own-pass-2");
  } finally { await s.close(); }
});

test("changing your password needs the current one; five wrong ones end the session and lock", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    for (let i = 1; i <= 4; i++) {
      const r = await c.post("/api/me/password", { current: "wrong-" + i, next: "zz-new-pass-9" });
      assert.equal(r.status, 400); assert.equal(r.body.error, "Your current password is not right.");
    }
    const r = await c.post("/api/me/password", { current: "wrong-5", next: "zz-new-pass-9" });
    assert.equal(r.status, 401); assert.equal(r.body.signedOut, true);
    assert.equal((await c.get("/api/session")).body.signedIn, false);
    assert.equal((await client(s.url).post("/api/login", { username: "zz-admin", password: PW.admin })).status, 429, "the username is locked");
    const log = logOf(s);
    assert.equal(log.filter(e => e.kind === "Password" && /Wrong current password/.test(e.detail)).length, 5);
    assert.ok(log.some(e => e.kind === "Locked out") && log.some(e => e.kind === "Sign-out" && /too many wrong passwords/.test(e.detail)));
    s.clock.now += 5 * 60 * 1000 + 1;
    const c2 = await signIn(s, "zz-admin", PW.admin);
    assert.equal((await c2.post("/api/me/password", { current: PW.admin, next: "zz-new-pass-9" })).status, 200);
    assert.ok(logOf(s).some(e => e.kind === "Password" && e.detail === "Changed their password"));
    await signIn(s, "zz-admin", "zz-new-pass-9");
  } finally { await s.close(); }
});

test("two-step on needs the password, then a code from the app; off needs the password", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    assert.equal((await c.post("/api/me/two-step/start", { password: "wrong" })).status, 400);
    const start = await c.post("/api/me/two-step/start", { password: PW.admin });
    assert.equal(start.status, 200); assert.match(start.body.secret, /^[A-Z2-7]{32}$/);
    assert.equal(start.body.otpauthUri, SA.otpauthUri(start.body.secret, "zz-admin"));
    assert.equal(DB.findAccountByUsername(s.db, "zz-admin").totpSecret, null, "nothing saved before a code");
    assert.equal((await c.post("/api/me/two-step/confirm", { code: "000000" === SA.totpCode(start.body.secret, s.clock.now) ? "111111" : "000000" })).status, 400);
    const on = await c.post("/api/me/two-step/confirm", { code: SA.totpCode(start.body.secret, s.clock.now) });
    assert.equal(on.status, 200); assert.equal(on.body.account.twoStep, true);
    assert.equal(DB.findAccountByUsername(s.db, "zz-admin").totpSecret, start.body.secret);
    assert.equal((await c.post("/api/me/two-step/start", { password: PW.admin })).status, 409, "already on");
    assert.equal((await c.post("/api/me/two-step/off", { password: "wrong" })).status, 400);
    const off = await c.post("/api/me/two-step/off", { password: PW.admin });
    assert.equal(off.body.account.twoStep, false);
    assert.deepEqual(logOf(s).filter(e => e.kind === "Two-step").map(e => e.detail), ["Turned off two-step sign-in", "Turned on two-step sign-in"]);
  } finally { await s.close(); }
});

test("anyone reads the privacy notice details; only the Administrator changes them", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "chair");
    assert.equal((await client(s.url).get("/api/privacy")).status, 200);
    assert.equal((await client(s.url).put("/api/privacy", { dpoName: "x", dpoContact: "y" })).status, 401);
    assert.equal((await (await signIn(s, "zz-chair", PW.chair)).put("/api/privacy", { dpoName: "x", dpoContact: "y" })).status, 403);
    const r = await admin.put("/api/privacy", { dpoName: "  Atty.   Zz Officer ", dpoContact: "dpo@school.example" });
    assert.equal(r.status, 200); assert.equal(r.body.dpoName, "Atty. Zz Officer");
    assert.equal((await client(s.url).get("/api/privacy")).body.dpoContact, "dpo@school.example");
    assert.ok(logOf(s).some(e => e.kind === "Privacy" && /Data Protection Officer/.test(e.detail)));
  } finally { await s.close(); }
});

test("only the Super Admin reads the security log", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "chair"); await addAccount(s, "faculty");
    assert.equal((await admin.get("/api/security-log")).status, 200);
    assert.ok(Array.isArray((await admin.get("/api/security-log")).body.log));
    assert.equal((await (await signIn(s, "zz-chair", PW.chair)).get("/api/security-log")).status, 403);
    assert.equal((await (await signIn(s, "zz-faculty", PW.faculty)).get("/api/security-log")).status, 403);
    assert.equal((await client(s.url).get("/api/security-log")).status, 401);
  } finally { await s.close(); }
});

test("audit lines are accepted only for their kinds and roles, and record who", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "faculty");
    let r = await admin.post("/api/audit", { kind: "Backup", detail: "Downloaded a password-protected backup of all data" });
    assert.equal(r.status, 200);
    assert.deepEqual([logOf(s)[0].kind, logOf(s)[0].who], ["Backup", "zz-admin"]);
    r = await admin.post("/api/audit", { kind: "Sign-in", detail: "pretend" });
    assert.equal(r.status, 400, "kinds the server writes itself cannot be sent");
    r = await (await signIn(s, "zz-faculty", PW.faculty)).post("/api/audit", { kind: "Backup", detail: "x" });
    assert.equal(r.status, 403);
  } finally { await s.close(); }
});

// ---------------- 4. Accounts (server/api-accounts.js) ----------------
// newAccount(c, fields): an account made through the API (with a temporary password). A Dean's or Program Chair's has a department.
async function newAccount(c, fields) {
  const r = await c.post("/api/accounts", Object.assign({ name: "Zz " + fields.role, username: "zz-" + fields.role, password: "zz-temp-pass-1" }, SA.isScoped(fields.role) ? { department: "it" } : {}, fields));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.account;
}
// firstSignIn(s, username): signs in with the temporary password and chooses an own password, as a new person does.
async function firstSignIn(s, username, temp, own) {
  const c = await signIn(s, username, temp || "zz-temp-pass-1");
  assert.equal((await c.post("/api/me/password", { next: own || "zz-own-pass-1" })).status, 200);
  return c;
}

test("the account list never contains a password hash, salt or two-step key", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await newAccount(admin, { role: "chair" });
    const r = await admin.get("/api/accounts");
    assert.equal(r.status, 200); assert.equal(r.body.accounts.length, 2);
    for (const a of r.body.accounts) {
      for (const secret of ["salt", "hash", "iterations", "totpSecret", "totpLastStep"]) assert.ok(!(secret in a), secret + " is never sent");
      assert.equal(typeof a.twoStep, "boolean");
    }
  } finally { await s.close(); }
});

test("an Administrator adds accounts with a temporary password", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const teacher = await newAccount(admin, { role: "faculty", facultyName: "Ana Cruz", username: "zz-ana" });
    assert.equal(teacher.mustChangePassword, true);
    assert.ok(logOf(s).some(e => e.kind === "Account" && /Created the account “zz-ana”/.test(e.detail)));
    let r = await admin.post("/api/accounts", { name: "Zz Other", username: "zz-other", role: "faculty", facultyName: "ana  CRUZ", password: "zz-temp-pass-1" });
    assert.equal(r.status, 400); assert.match(r.body.error, /already has an account \(zz-ana\)/);
    r = await admin.post("/api/accounts", { name: "Zz NoTeacher", username: "zz-noteacher", role: "faculty", password: "zz-temp-pass-1" });
    assert.equal(r.status, 400);
    r = await admin.post("/api/accounts", { name: "Zz Dup", username: "ZZ-ANA", role: "chair", department: "it", password: "zz-temp-pass-1" });
    assert.equal(r.status, 400, "usernames are unique ignoring capitals");
  } finally { await s.close(); }
});

test("nobody turns off, deletes or demotes their own account", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const me = DB.findAccountByUsername(s.db, "zz-admin").id;
    assert.equal((await admin.post("/api/accounts/" + me + "/disabled", { disabled: true })).status, 403);
    assert.equal((await admin.del("/api/accounts/" + me)).status, 403);
    assert.equal((await admin.put("/api/accounts/" + me, { name: "Zz Admin", role: "chair" })).status, 403);
    const r = await admin.put("/api/accounts/" + me, { name: "Zz Admin Renamed", role: "admin" });
    assert.equal(r.status, 200, "but a name may change");
    assert.equal(DB.findAccountById(s.db, me).name, "Zz Admin Renamed");
  } finally { await s.close(); }
});

test("a reset gives a temporary password and ends that person's sessions", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const chair = await newAccount(admin, { role: "chair" });
    const c = await firstSignIn(s, "zz-chair");
    const r = await admin.post("/api/accounts/" + chair.id + "/password", { password: "zz-reset-pass-2" });
    assert.equal(r.status, 200);
    assert.equal((await c.get("/api/session")).body.signedIn, false, "signed out everywhere");
    const again = await signIn(s, "zz-chair", "zz-reset-pass-2");
    assert.equal((await again.get("/api/session")).body.account.mustChangePassword, true);
    assert.ok(logOf(s).some(e => e.kind === "Password" && /Reset the password of “zz-chair”/.test(e.detail)));
  } finally { await s.close(); }
});

test("turning an account off ends its sessions; turning it on lets it sign in again", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const chair = await newAccount(admin, { role: "chair" });
    const c = await firstSignIn(s, "zz-chair");
    assert.equal((await admin.post("/api/accounts/" + chair.id + "/disabled", { disabled: true })).status, 200);
    assert.equal((await c.get("/api/session")).body.signedIn, false);
    assert.equal((await client(s.url).post("/api/login", { username: "zz-chair", password: "zz-own-pass-1" })).status, 403);
    assert.equal((await admin.post("/api/accounts/" + chair.id + "/disabled", { disabled: false })).status, 200);
    await signIn(s, "zz-chair", "zz-own-pass-1");
    assert.deepEqual(logOf(s).filter(e => e.kind === "Account" && /Turned (off|on) the account/.test(e.detail)).map(e => e.detail),
      ["Turned on the account “zz-chair”", "Turned off the account “zz-chair”"]);
  } finally { await s.close(); }
});

test("for a lost phone, a Super Admin turns two-step off (a Program Chair cannot)", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "chair", { fields: { totpSecret: SA.newTotpSecret(), twoStepSince: new Date(0).toISOString() } });
    const chairId = DB.findAccountByUsername(s.db, "zz-chair").id;
    assert.equal((await admin.post("/api/accounts/" + chairId + "/two-step-off")).status, 200);
    assert.equal((await client(s.url).post("/api/login", { username: "zz-chair", password: PW.chair })).body.signedIn, true, "no code needed now");
    assert.ok(logOf(s).some(e => e.kind === "Two-step" && e.detail === "Turned off two-step sign-in for “zz-chair”"));
    const adminRow = DB.findAccountByUsername(s.db, "zz-admin");
    DB.updateAccount(s.db, Object.assign({}, adminRow, { totpSecret: SA.newTotpSecret(), twoStepSince: new Date(0).toISOString() }));
    assert.equal((await (await signIn(s, "zz-chair", PW.chair)).post("/api/accounts/" + adminRow.id + "/two-step-off")).status, 403);
  } finally { await s.close(); }
});

test("deleting an account ends its sessions and is logged", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const chair = await newAccount(admin, { role: "chair" });
    const c = await firstSignIn(s, "zz-chair");
    assert.equal((await admin.del("/api/accounts/" + chair.id)).status, 200);
    assert.equal((await c.get("/api/session")).body.signedIn, false);
    assert.equal(DB.findAccountById(s.db, chair.id), null);
    assert.ok(logOf(s).some(e => e.kind === "Account" && e.detail === "Deleted the account “zz-chair”"));
  } finally { await s.close(); }
});

test("a Chair or Faculty Member cannot see or manage accounts", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    await addAccount(s, "chair"); await addAccount(s, "faculty");
    for (const [u, p] of [["zz-chair", PW.chair], ["zz-faculty", PW.faculty]]) {
      const c = await signIn(s, u, p);
      assert.equal((await c.get("/api/accounts")).status, 403, u);
      assert.equal((await c.post("/api/accounts", { name: "Zz X", username: "zz-x", role: "faculty", facultyName: "X", password: "zz-temp-pass-1" })).status, 403, u);
    }
  } finally { await s.close(); }
});

// ---------------- 5. The school's data (server/api-data.js) ----------------
// sharedData(): the rich dataset, with schedule notices that name other teachers, as real ones do.
// "me" (the first teacher) and "other" (the third) each have a flagged request, an entry in the
// update summary and a moved class; a removed teacher is named in another flag; "other" has a
// request notice and there is a staff-only data notice.
function sharedData() {
  const d = richData();
  const [me, , other, third] = d.faculty;
  const t = d.result.generatedAt, g = d.result.genes;
  d.sections.forEach((s, i) => { s.orangeAppsCode = "OA" + i + "Z"; s.classInCode = "CI" + i + "Z"; });      // none is a part of another
  g[0].facultyId = me.id; g[1].facultyId = other.id;
  const changes = [{ index: 0, from: g[0], to: g[0] }, { index: 1, from: g[1], to: g[1] }];
  Object.assign(d.result, { kind: "update", changes,
    needsRegeneration: { reason: other.name + "'s availability changed (Mon P1) — 1 current class(es) now clash.", at: t, triggers: [
      { kind: "blocked", facultyId: me.id, slotIds: [1, 2], preferredSlotIds: [3], reason: me.name + "'s availability changed (Mon P2–P3) — 2 current class(es) now clash." },
      { kind: "removed", reason: third.name + " was removed — 3 class(es) need a new teacher." },
      { kind: "blocked", facultyId: other.id, slotIds: [0], preferredSlotIds: [], reason: other.name + "'s availability changed (Mon P1) — 1 current class(es) now clash." }] },
    approvalStatus: "Approved", approvedAt: t, approvedBy: other.name,
    updateSummary: { changes, moved: 2, unchanged: g.length - 2, shifted: 1, reasons: [other.name + "'s availability changed (Mon P1)"], gaveTo: other.name,
      honoured: [
        { facultyId: me.id, name: me.name, slots: "Mon P2–P3", prefSlots: "Mon P4", clashes: 0, moved: 1, inPref: 0, notes: ["Wed P2: " + other.name + " already teaches IT101 then."] },
        { facultyId: other.id, name: other.name, slots: "Mon P1", prefSlots: "", clashes: 0, moved: 1, inPref: 0, notes: [] }] } });
  d.notifications.push({ id: 1764400000004.5, message: "New availability change from " + other.name + ": Can't teach: Mon P1.", timestamp: t, facultyId: other.id, readBy: [] },
    { id: 1764400000005.5, message: "Uploaded college.xlsx (22 teachers).", timestamp: t, readBy: [] });
  assert.equal(SD.checkData(d), null);
  return { d, me, other };
}
const slotAt = (day, period) => E.buildTimeSlots().find(t => t.day === day && t.period === period).id;

test("before anything is saved the data is empty (version 0), and only someone signed in may ask", async () => {
  const s = await startServer();
  try {
    assert.equal((await client(s.url).get("/api/data")).status, 401);
    const admin = await setUp(s);
    assert.deepEqual((await admin.get("/api/data")).body, { data: null, version: 0 });
  } finally { await s.close(); }
});

test("live: the version the browser has gives only the version back; a newer one gives what GET /api/data gives, for each role", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const { d, me, other } = sharedData();
    const version = DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: me.name });
    const teacher = await signIn(s, "zz-faculty", PW.faculty);
    for (const c of [admin, teacher]) assert.deepEqual((await c.get("/api/live/" + version)).body, { version }, "nothing changed");
    DB.saveSchoolData(s.db, Object.assign({}, d, { notifications: [{ id: 99, message: "News", timestamp: d.result.generatedAt, audience: "all", readBy: [] }].concat(d.notifications) }));   // somebody saves a change
    for (const c of [admin, teacher]) {
      const live = await c.get("/api/live/" + version);
      assert.equal(live.status, 200);
      assert.ok(live.body.version > version, "the newer version");
      assert.deepEqual(live.body, (await c.get("/api/data")).body, "the same answer as GET /api/data");
    }
    const mine = (await teacher.get("/api/live/" + version)).body.data;
    assert.ok(!JSON.stringify(mine).includes(other.name), "a teacher's live answer is their own copy");
    assert.equal((await client(s.url).get("/api/live/" + version)).status, 401, "only someone signed in");
    assert.equal((await admin.get("/api/live/x")).status, 404, "a version is a number");
  } finally { await s.close(); }
});

test("asking /api/live is not activity: the 15-minute sign-out still comes", async () => {
  const s = await startServer();
  try {
    const c = await setUp(s);
    for (let i = 0; i < 3; i++) { s.clock.now += 5 * 60 * 1000; assert.equal((await c.get("/api/live/0")).status, 200, "ask " + i); }
    s.clock.now += 1;
    const r = await c.get("/api/live/0");
    assert.equal(r.status, 401); assert.equal(r.body.signedOut, true);
    assert.match(r.body.error, /15 minutes without activity/);
  } finally { await s.close(); }
});

test("leave and availability requests are gone (2026-12-14): POST /api/requests is an unknown path for every role, and nobody's data has a list of them", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const { d, me } = sharedData();
    const version = DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: me.name });
    await addAccount(s, "chair", { fields: { department: "it" } });
    const teacher = await signIn(s, "zz-faculty", PW.faculty), chair = await signIn(s, "zz-chair", PW.chair);
    for (const [who, c] of [["Super Admin", admin], ["Program Chair", chair], ["Faculty Member", teacher]]) {
      const r = await c.post("/api/requests", { facultyId: me.id, type: "Leave Request", description: "Seminar", slotIds: [3], preferredSlotIds: [] });
      assert.equal(r.status, 404, who + ": " + JSON.stringify(r.body));
      const got = await c.get("/api/data");
      assert.deepEqual([got.status, "leaveRequests" in got.body.data], [200, false], who);
    }
    assert.equal(DB.dataVersion(s.db), version, "nothing was saved");
  } finally { await s.close(); }
});

test("the Super Admin receives everything", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const { d } = sharedData();
    const version = DB.saveSchoolData(s.db, d);
    for (const c of [admin]) {                                                          // a Chair: only their department (5d)
      const r = await c.get("/api/data");
      assert.equal(r.status, 200);
      assert.equal(r.body.version, version);
      assert.deepEqual(canon(r.body.data), canon(d));
    }
  } finally { await s.close(); }
});

test("faculty receive only their own: no other teacher's name anywhere in the JSON", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const { d, me } = sharedData();
    DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: "  " + me.name.toUpperCase() });   // linked by name, ignoring capitals and spaces
    const r = await (await signIn(s, "zz-faculty", PW.faculty)).get("/api/data");
    assert.equal(r.status, 200);
    const got = r.body.data, text = JSON.stringify(r.body);
    assert.deepEqual(canon(got.faculty), canon([me]), "only their own teacher record");
    assert.deepEqual(got.notifications.map(n => n.id), d.notifications.filter(n => SA.canSeeNotification(n, "faculty", me.id)).map(n => n.id));
    assert.ok(got.notifications.every(n => Array.isArray(n.readBy) && n.readBy.length === 0), "nobody else's read marks");
    assert.deepEqual([got.scheduleHistory, got.activityLog], [[], []]);
    assert.deepEqual([canon(got.sections.map(x => E.withCodes(x, { orangeAppsCode: "", classInCode: "" }))), canon(got.rooms)], [canon(d.sections.map(x => E.withCodes(x, { orangeAppsCode: "", classInCode: "" }))), canon(d.rooms)]);
    d.sections.forEach((x, i) => {
      const own = d.result.genes[i].facultyId === me.id;
      assert.deepEqual(E.codesOf(got.sections[i]), own ? E.codesOf(x) : [], "codes of " + x.subjectCode + " " + x.sectionName);
      if (!own) E.codesOf(x).forEach(c => assert.ok(!text.includes(c.code), "another class's code"));
    });
    assert.ok(d.result.genes.some(g => g.facultyId === me.id));
    assert.deepEqual(got.result.genes, d.result.genes, "the whole timetable, other teachers by number only");
    assert.equal(got.averageUnits, E.averageUnits(d.faculty, d.sections, d.result.genes), "the average load, for their own load status");
    // The update notices still work for them, and name nobody else.
    assert.deepEqual(got.result.needsRegeneration.triggers.map(t => [t.kind, t.facultyId]), [["blocked", me.id]]);
    const u = got.result.updateSummary;
    assert.deepEqual(u.honoured.map(h => [h.name, h.notes]), [[me.name, []]]);
    assert.deepEqual([u.changes.map(c => c.index), got.result.changes.map(c => c.index)], [[0], [0]]);
    assert.deepEqual([u.moved, u.unchanged, u.shifted, u.given], [2, d.result.genes.length - 2, 1, true], "that classes were given to somebody, not to whom");
    assert.deepEqual([got.result.approvalStatus, got.result.approvedAt], ["Approved", d.result.approvedAt], "that it is approved and when, not by whom");
    for (const f of d.faculty.filter(f => f.id !== me.id)) assert.ok(!text.includes(f.name), "no other teacher's name: " + f.name);
    assert.ok(!text.includes("Uploaded college.xlsx"), "no staff-only notice");
  } finally { await s.close(); }
});

test("a Faculty Member's data never has the workbook roster; the Super Admin's does (2026-12-15)", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), { d, me } = sharedData();
    d.facultyRoster = [{ name: "Roster Private", lastName: "Private", firstName: "Roster", idNumber: "ID_ROSTER_PRIVATE",
      specializations: ["Programming"], employmentStatus: "Full-time", preferredDays: ["Mon"], unavailableSlotIds: [], preferredTimeSlotIds: [], teachingTimes: [] }];
    DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: me.name });
    const r = await (await signIn(s, "zz-faculty", PW.faculty)).get("/api/data");
    assert.equal(r.status, 200);
    assert.ok(!("facultyRoster" in r.body.data), "no roster in a Faculty Member's data");
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes("Roster Private") && !text.includes("ID_ROSTER_PRIVATE"), "no roster name or ID sent");
    const a = await admin.get("/api/data");
    assert.deepEqual(a.body.data.facultyRoster, d.facultyRoster, "the Super Admin keeps it");
  } finally { await s.close(); }
});

test("a teacher receives no code at all without a schedule, or when the account is not linked; after another teacher takes a class, its codes go with it", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const d = richData(), me = d.faculty[0], k = d.result.genes.findIndex(g => g.facultyId === me.id);
    assert.ok(k >= 0); DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: me.name }); await addAccount(s, "faculty", { suffix: "2", facultyName: "Nobody In The List" });
    const c = await signIn(s, "zz-faculty", PW.faculty), other = await signIn(s, "zz-faculty2", PW.faculty);
    const codes = async who => (await who.get("/api/data")).body.data.sections.flatMap((x, i) => E.codesOf(x).map(() => i));
    assert.ok((await codes(c)).includes(k)); assert.deepEqual(await codes(other), []);
    const given = JSON.parse(JSON.stringify(d)); given.result.genes[k].facultyId = d.faculty[1].id; DB.saveSchoolData(s.db, given);
    assert.ok(!(await codes(c)).includes(k), "no longer theirs");
    DB.saveSchoolData(s.db, Object.assign({}, d, { result: null, scheduleHistory: [] }));
    assert.deepEqual(await codes(c), []);
  } finally { await s.close(); }
});

test("faculty cannot replace the data", async () => {
  const s = await startServer();
  try {
    await setUp(s);
    const { d, me } = sharedData();
    const version = DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty", { facultyName: me.name });
    const r = await (await signIn(s, "zz-faculty", PW.faculty)).put("/api/data", { data: Object.assign({}, d, { notifications: [] }), baseVersion: version });
    assert.equal(r.status, 403);
    assert.equal(DB.loadSchoolData(s.db).version, version, "nothing saved");
  } finally { await s.close(); }
});

test("a stale version is refused, so two editors never overwrite each other", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "admin", { suffix: "2" });
    const other = await signIn(s, "zz-admin2", PW.admin);                                // two chairs: 5d
    const d = richData();
    let r = await admin.put("/api/data", { data: d, baseVersion: 0 });
    assert.deepEqual([r.status, r.body.version], [200, 1]);
    r = await other.put("/api/data", { data: Object.assign({}, d, { chairDept: "BSCS" }), baseVersion: 1 });
    assert.deepEqual([r.status, r.body.version], [200, 2]);
    r = await admin.put("/api/data", { data: Object.assign({}, d, { chairDept: "BSEd" }), baseVersion: 1 });
    assert.equal(r.status, 409);
    assert.deepEqual([r.body.changed, r.body.version], [true, 2]);
    assert.match(r.body.error, /someone else saved/i);
    assert.equal(DB.loadSchoolData(s.db).data.chairDept, "BSCS", "the newer save stays");
  } finally { await s.close(); }
});

test("a subject added after the schedule was made is saved with it, and is there after a reload", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const d = richData();
    let version = DB.saveSchoolData(s.db, d);
    const late = Object.assign({}, d.sections[0], { id: 99001, subjectCode: "LATE101" });
    const next = Object.assign({}, d, { sections: d.sections.concat([late]) });          // the schedule and its versions do not have it yet
    const r = await admin.put("/api/data", { data: next, baseVersion: version });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const back = (await admin.get("/api/data")).body;
    assert.equal(back.version, r.body.version);
    assert.equal(back.data.sections[back.data.sections.length - 1].subjectCode, "LATE101");
    assert.equal(back.data.result.genes.length, d.sections.length, "the schedule keeps its own classes");
    assert.deepEqual(back.data.scheduleHistory.map(h => h.genes.length), [d.sections.length, d.sections.length]);
    // Once placed, the schedule has it; a schedule longer than the subject list is still refused.
    const placed = Object.assign({}, next, { result: Object.assign({}, next.result, { genes: next.result.genes.concat([{ facultyId: d.faculty[0].id, roomId: E.ONLINE_ROOM_ID, slotId: 3 }]) }) });
    const ok = await admin.put("/api/data", { data: placed, baseVersion: back.version });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const tooLong = await admin.put("/api/data", { data: Object.assign({}, placed, { sections: d.sections }), baseVersion: ok.body.version });
    assert.deepEqual([tooLong.status, tooLong.body.error], [400, "The saved schedule in the data does not match its subject list, or is damaged."]);
  } finally { await s.close(); }
});

test("damaged data is refused with the reason, and nothing changes", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const d = richData();
    assert.equal((await admin.put("/api/data", { data: d, baseVersion: 0 })).status, 200);
    const bad = JSON.parse(JSON.stringify(d)); bad.faculty[0].name = 5;
    let r = await admin.put("/api/data", { data: bad, baseVersion: 1 });
    assert.equal(r.status, 400); assert.equal(r.body.error, SD.checkData(bad, { where: "the data" }));
    assert.match(r.body.error, /the data/);
    const odd = JSON.parse(JSON.stringify(d)); odd.rooms[0].id = 1.5;
    r = await admin.put("/api/data", { data: odd, baseVersion: 1 });
    assert.deepEqual([r.status, r.body.error], [400, "Room ids must be whole numbers."]);
    r = await admin.put("/api/data", { baseVersion: 1 });
    assert.deepEqual([r.status, r.body.error], [400, "The data is missing or damaged."]);
    assert.equal(DB.loadSchoolData(s.db).version, 1);
  } finally { await s.close(); }
});

test("the audit line is logged with who saved; a kind the role may not use stops the save", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "chair", { fields: { department: "it" } });
    const chair = await signIn(s, "zz-chair", PW.chair);
    const d = richData();
    let r = await admin.put("/api/data", { data: d, baseVersion: 0, audit: { kind: "Schedule", detail: "Approved the schedule" } });
    assert.equal(r.status, 200);
    assert.deepEqual([logOf(s)[0].kind, logOf(s)[0].who, logOf(s)[0].detail], ["Schedule", "zz-admin", "Approved the schedule"]);
    r = await chair.put("/api/data", { data: d, baseVersion: 1, audit: { kind: "Data", detail: "Uploaded college.xlsx" } });
    assert.equal(r.status, 403, "a Program Chair does not upload the school's data");
    r = await chair.put("/api/data", { data: d, baseVersion: 1, audit: { kind: "Sign-in", detail: "pretend" } });
    assert.equal(r.status, 400, "kinds the server writes itself cannot be sent");
    assert.equal(DB.loadSchoolData(s.db).version, 1, "neither was saved");
    r = await admin.put("/api/data", { data: d, baseVersion: 1, audit: { kind: "Data", detail: "Uploaded college.xlsx" } });
    assert.equal(r.status, 200);
    assert.deepEqual([logOf(s)[0].kind, logOf(s)[0].who], ["Data", "zz-admin"]);
  } finally { await s.close(); }
});

test("several audit lines in one save are all logged, in order, and all are checked first", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const d = richData();
    const lines = [{ kind: "Schedule", detail: "Moved IT101 · BSIT-1A" }, { kind: "Data", detail: "Reset the data" }];
    let r = await admin.put("/api/data", { data: d, baseVersion: 0, audit: lines });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(logOf(s).slice(0, 2).map(e => [e.kind, e.who, e.detail]).reverse(), lines.map(l => [l.kind, "zz-admin", l.detail]));
    r = await admin.put("/api/data", { data: d, baseVersion: 1, audit: [lines[0], { kind: "Sign-in", detail: "pretend" }] });
    assert.equal(r.status, 400);
    assert.equal(DB.loadSchoolData(s.db).version, 1, "nothing saved, nothing logged");
    assert.equal(logOf(s).filter(e => e.detail === lines[0].detail).length, 1);
  } finally { await s.close(); }
});

test("renaming a teacher moves their account with them", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const d = richData();
    assert.equal((await admin.put("/api/data", { data: d, baseVersion: 0 })).status, 200);
    const teacher = await addAccount(s, "faculty", { facultyName: d.faculty[0].name.toUpperCase() });
    const renamed = JSON.parse(JSON.stringify(d)); renamed.faculty[0].name = "Zz Renamed Teacher";
    let r = await admin.put("/api/data", { data: renamed, baseVersion: 1, renamed: [{ from: d.faculty[0].name, to: "Zz Renamed Teacher" }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(DB.findAccountById(s.db, teacher.id).facultyName, "Zz Renamed Teacher");
    assert.ok(logOf(s).some(e => e.kind === "Account" && e.who === "zz-admin" && e.detail === "Linked the account “zz-faculty” to the renamed teacher “Zz Renamed Teacher”"));
    r = await admin.put("/api/data", { data: renamed, baseVersion: 2, renamed: [{ from: "Zz Renamed Teacher", to: "Nobody In The List" }] });
    assert.deepEqual([r.status, r.body.error], [400, "A renamed teacher must be in the Faculty list."]);
    assert.equal(DB.loadSchoolData(s.db).version, 2);
  } finally { await s.close(); }
});

// The teachers' maximum hours (2026-12-13): a teacher with room for a class (roomy) and one without (full), each with such a
// class of someone else's that they are qualified for; give(data, pick) gives it to them.
function maximumPicks(d) {
  const hours = E.hoursByTeacher(d.faculty, d.sections, d.result.genes), maxOf = f => E.maxHoursOf(f.employmentStatus);
  const pick = fits => {
    for (const f of d.faculty) {
      const k = d.result.genes.findIndex((g, i) => g.facultyId !== -1 && g.slotId !== -1 && g.facultyId !== f.id && f.specializations.includes(d.sections[i].requiredSpecialization)
        && fits(hours[f.id] + E.hoursOf(d.sections[i]), maxOf(f)));
      if (k !== -1) return { f, k, total: hours[f.id] + E.hoursOf(d.sections[k]), max: maxOf(f) };
    }
    throw new Error("no such teacher in the sample");
  };
  const give = (data, p) => { const c = clone(data); c.result.genes[p.k] = Object.assign({}, c.result.genes[p.k], { facultyId: p.f.id }); return c; };
  return { hours, roomy: pick((total, max) => total <= max), full: pick((total, max) => total > max), give };
}

test("a teacher's maximum hours: assignments and status changes cannot leave them above their employment cap", () => {
  const { overMaximum } = require("../server/lock.js"), d = richData(), { hours, roomy, full, give } = maximumPicks(d);
  assert.equal(overMaximum(d, give(d, roomy)), null, "a teacher with room");
  const why = full.f.name + " would teach " + full.total + " hours a week, more than their maximum of " + full.max + ". Give the class to a teacher with room.";
  assert.equal(overMaximum(d, give(d, full)), why);
  const sneaky = give(d, full); sneaky.faculty.find(f => f.id === full.f.id).maxUnits = 60;
  assert.equal(overMaximum(d, sneaky), why, "the maximum comes from the employment status, not from the save");
  const added = clone(d); added.sections.push(Object.assign({}, d.sections[full.k], { id: 99999, sectionName: "New" })); added.result.genes.push(Object.assign({}, d.result.genes[full.k], { facultyId: full.f.id }));
  assert.match(overMaximum(d, added) || "", /would teach/, "a new subject's class counts as given");
  // A lower status cannot be saved while existing assignments exceed its maximum.
  const busy = d.faculty.find(f => f.employmentStatus === "Full-time" && hours[f.id] > E.MAX_HOURS["Part-time"]);
  const partTime = clone(d); partTime.faculty.find(f => f.id === busy.id).employmentStatus = "Part-time";
  const statusWhy = busy.name + " is assigned " + hours[busy.id] + " hours a week, above the Part-time maximum of 12. Resolve the schedule before changing their employment status.";
  assert.equal(overMaximum(d, partTime), statusWhy, "status change alone cannot leave an over-limit schedule");
  const k = partTime.result.genes.findIndex(g => g.facultyId === busy.id), later = clone(partTime); later.result.genes[k] = Object.assign({}, later.result.genes[k], { slotId: (later.result.genes[k].slotId + 1) % 54 });
  assert.equal(overMaximum(d, later), statusWhy, "a combined status and time change still cannot leave an overage");
  assert.match(overMaximum(null, give(d, full)) || "", /is assigned .* above the .* maximum/, "the first save is checked too");
  assert.equal(overMaximum(d, Object.assign(clone(d), { result: null })), null, "no schedule");
});

test("a teacher's maximum hours: the server refuses overages from assignments, status changes, and backups", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData(), { roomy, full, give } = maximumPicks(d);
    DB.saveSchoolData(s.db, d);
    let r = await admin.put("/api/data", { data: give(d, full), baseVersion: DB.dataVersion(s.db) });
    assert.deepEqual([r.status, r.body.overMaximum], [403, true]); assert.match(r.body.error, /would teach .* more than their maximum of/);
    assert.equal(DB.loadSchoolData(s.db).data.result.genes[full.k].facultyId, d.result.genes[full.k].facultyId, "nothing saved");
    r = await admin.put("/api/data", { data: give(d, roomy), baseVersion: DB.dataVersion(s.db) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const hours = E.hoursByTeacher(d.faculty, d.sections, d.result.genes);
    const target = d.faculty.find(f => f.employmentStatus === "Full-time" && hours[f.id] > E.MAX_HOURS["Part-time"]);
    assert.ok(target, "the fixture has a Full-time teacher whose load exceeds the Part-time cap");
    const partTime = clone(DB.loadSchoolData(s.db).data);
    const partTimeTarget = partTime.faculty.find(f => f.id === target.id);
    partTimeTarget.employmentStatus = "Part-time";
    r = await admin.put("/api/data", { data: partTime, baseVersion: DB.dataVersion(s.db) });
    assert.deepEqual([r.status, r.body.overMaximum], [403, true], "status-only update is refused");
    const saved = DB.loadSchoolData(s.db).data, savedHours = E.hoursByTeacher(saved.faculty, saved.sections, saved.result.genes);
    const repairTarget = saved.faculty.find(f => f.employmentStatus === "Full-time" && savedHours[f.id] > E.MAX_HOURS["Part-time"]);
    assert.ok(repairTarget, "the saved fixture still has an over-12-hour Full-time teacher");
    const invalidRepair = clone(saved), invalidFaculty = invalidRepair.faculty.find(f => f.id === repairTarget.id);
    invalidFaculty.employmentStatus = "Part-time"; invalidFaculty.maxUnits = E.MAX_HOURS["Part-time"];
    let invalidIndex = saved.result.genes.findIndex((g, i) => g.facultyId === repairTarget.id
      && savedHours[repairTarget.id] - E.hoursOf(saved.sections[i]) <= E.MAX_HOURS["Part-time"]);
    assert.ok(invalidIndex >= 0, "one class brings the target under the Part-time cap when removed");
    invalidRepair.result.genes[invalidIndex].facultyId = -1;
    // Make the final schedule invalid in a guaranteed way: two classes for one
    // teacher occupy the same slot, so the server must reject the combined save.
    let conflict = null;
    for (let i = 0; i < saved.result.genes.length && !conflict; i++) {
      const a = saved.result.genes[i];
      if (a.facultyId < 0) continue;
      for (let j = i + 1; j < saved.result.genes.length; j++) {
        const b = saved.result.genes[j];
        if (a.facultyId === b.facultyId) { conflict = { i, j }; break; }
      }
    }
    assert.ok(conflict, "the fixture has two classes assigned to one teacher");
    invalidRepair.result.genes[conflict.j].slotId = invalidRepair.result.genes[conflict.i].slotId;
    assert.ok(E.countViolations(invalidRepair.faculty, invalidRepair.rooms, invalidRepair.sections, E.buildTimeSlots(), invalidRepair.result.genes).total > 0);
    r = await admin.put("/api/data", { data: invalidRepair, baseVersion: DB.dataVersion(s.db) });
    assert.deepEqual([r.status, r.body.statusRepairInvalid], [403, true], "the server refuses a status change that leaves classes unresolved");
    const repaired = clone(saved), repairedTarget = repaired.faculty.find(f => f.id === repairTarget.id);
    repairedTarget.employmentStatus = "Part-time"; repairedTarget.maxUnits = E.MAX_HOURS["Part-time"];
    const proposal = E.repairSchedule(repaired.faculty, repaired.rooms, repaired.sections, E.buildTimeSlots(), saved.result.genes, { generations: 40, popSize: 30 });
    assert.equal(proposal.violations.total, 0, "the fixture has a conflict-free workload repair");
    repaired.result = { ...saved.result, genes: proposal.genes, violations: proposal.violations, feasible: true };
    r = await admin.put("/api/data", { data: repaired, baseVersion: DB.dataVersion(s.db) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(DB.loadSchoolData(s.db).data.faculty.find(f => f.id === repairTarget.id).employmentStatus, "Part-time", "status and repaired schedule save together");
    r = await admin.put("/api/data", { data: give(d, full), baseVersion: DB.dataVersion(s.db), lock: { kind: "restore" } });
    assert.deepEqual([r.status, r.body.overMaximum], [403, true], "an over-limit backup is refused");
    const still = DB.loadSchoolData(s.db).data;
    assert.deepEqual(still.result.genes, repaired.result.genes, "refused backup keeps the repaired schedule");
  } finally { await s.close(); }
});

// ---------------- 5a. A locked schedule (server/lock.js) ----------------
const LOCKED ="The schedule is approved and locked. Unlock it first (Class Schedules → Unlock).";
// A server with an approved schedule saved, and someone of each role signed in. The Chair is Information Technology's, whose
// classes all of these are: what another department's would be, see 5d.
async function lockedServer() {
  const s = await startServer(), admin = await setUp(s), d = richData();
  d.result.approvalStatus = "Approved";
  d.faculty.forEach(f => { f.maxUnits = 40; });
  DB.saveSchoolData(s.db, d);
  await addAccount(s, "chair", { fields: { department: "it" } });
  const c = { admin, chair: await signIn(s, "zz-chair", PW.chair) };
  const copy = () => JSON.parse(JSON.stringify(DB.loadSchoolData(s.db).data));
  const put = (role, data, extra) => c[role].put("/api/data", Object.assign({ data, baseVersion: DB.dataVersion(s.db) }, extra));
  const move = (data, k) => { const g = data.result.genes[k]; data.result.genes[k] = Object.assign({}, g, { slotId: (g.slotId + 1) % 54 }); return data.sections[k].id; };
  const refused = async (what, r, message) => { assert.deepEqual([r.status, r.body.error, r.body.scheduleLocked], [403, message || LOCKED, true], what); };
  const notTheirs = async (what, r, message) => { assert.deepEqual([r.status, r.body.error, r.body.outsideDepartment], [403, message, true], what); };      // a Chair's: before the lock is asked
  return { s, c, d, copy, put, move, refused, notTheirs };
}

test("a locked schedule: everything that leaves its classes alone is saved as always, for every role that saves", async () => {
  const { s, copy, put } = await lockedServer();
  try {
    for (const [k, role] of ["admin", "chair"].entries()) {
      const x = copy();
      x.faculty[0].maxUnits += 1; if (role !== "chair") x.rooms.push({ id: 900 + k, name: "Lab " + role, type: "laboratory", capacity: 30 });      // rooms are read-only for a Chair
      x.notifications.unshift(Object.assign({ id: "n-" + role, message: "Hello", timestamp: new Date(0).toISOString(), readBy: [] }, role === "chair" ? { audience: "all" } : {}));
      x.faculty.push(Object.assign({}, x.faculty[0], { id: 7000 + k, name: "New " + role, idNumber: "N-" + role }));
      x.result.needsRegeneration = { reason: "x", triggers: [], at: new Date(0).toISOString() }; x.scheduleHistory = x.scheduleHistory.slice(0, 1);
      const r = await put(role, x);
      assert.equal(r.status, 200, role + " " + JSON.stringify(r.body));
    }
    assert.equal(copy().result.approvalStatus, "Approved");
  } finally { await s.close(); }
});

test("a locked schedule: a save that changes only codes is let through, and the schedule stays approved", async () => {
  const { s, copy, put } = await lockedServer();
  try {
    for (const role of ["admin", "chair"]) {
      const x = copy(), genes = JSON.stringify(x.result.genes);
      x.sections = x.sections.map(c => E.withCodes(c, { orangeAppsCode: "", classInCode: role + c.id }));
      const r = await put(role, x);
      assert.equal(r.status, 200, role + " " + JSON.stringify(r.body));
      const back = copy();
      assert.deepEqual([back.result.approvalStatus, JSON.stringify(back.result.genes) === genes, back.sections[5].classInCode, "orangeAppsCode" in back.sections[5]], ["Approved", true, role + back.sections[5].id, false]);
    }
    assert.ok(!logOf(s).some(x => x.kind === "Schedule"), "no line about the lock");
  } finally { await s.close(); }
});

test("a locked schedule: a class that is not part of a declared change is refused, whatever changes about it", async () => {
  const { s, copy, put, refused, notTheirs } = await lockedServer();
  try {
    const was = JSON.stringify(copy());
    for (const role of ["admin", "chair"]) {
      const chair = role === "chair";
      for (const change of [g => { g.slotId = (g.slotId + 5) % 54; }, g => { g.facultyId += 1; }, g => { g.roomId = 1; }, g => { g.facultyId = -1; g.roomId = -1; g.slotId = -1; }]) {
        const x = copy(); change(x.result.genes[3]); await refused(role, await put(role, x));
      }
      const gone = copy(); gone.result = null; gone.scheduleHistory = []; await (chair ? notTheirs : refused)(role + ": cleared", await put(role, gone), chair ? "Only a Super Admin can clear the schedule." : LOCKED);
      const swapped = copy(), other = richData(); swapped.faculty = other.faculty.slice(0, 5); swapped.result = null; const r = await put(role, swapped);
      if (chair) assert.equal(r.status, 409, "teachers of theirs are missing: an incomplete copy"); else await refused(role + ": replaced", r);
      const opened = copy(); opened.result.approvalStatus = "Pending Review"; await (chair ? notTheirs : refused)(role + ": opened without unlocking", await put(role, opened), chair ? "Only a Super Admin can unlock an approved schedule." : LOCKED);
      const reordered = copy(); reordered.sections.reverse(); await refused(role + ": other subjects for the same classes", await put(role, reordered));
    }
    assert.equal(JSON.stringify(copy()), was, "nothing was saved");
    // reordered together with their classes, nothing changes for any class
    const both = copy(); both.sections.reverse(); both.result.genes.reverse(); both.scheduleHistory = [];
    both.result.updateSummary = null; assert.equal((await put("admin", both)).status, 200);
  } finally { await s.close(); }
});

test("a locked schedule: a declared change by an Administrator or Chair changes exactly the declared classes", async () => {
  const { s, copy, put, move, refused, notTheirs } = await lockedServer();
  try {
    for (const role of ["admin", "chair"]) {
      const x = copy(), id = move(x, 4), id2 = move(x, 6);
      await refused(role + ": one of two declared", await put(role, x, { lock: { kind: "change", subjects: [id] } }));
      await refused(role + ": not a list", await put(role, x, { lock: { kind: "change", subjects: "all" } }));
      await refused(role + ": unknown kind", await put(role, x, { lock: { kind: "anything", subjects: [id, id2] } }));
      const r = await put(role, x, { lock: { kind: "change", subjects: [id, id2] } });
      assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(copy().result.approvalStatus, "Approved");
      const opened = copy(), id3 = move(opened, 8); opened.result.approvalStatus = "Pending Review";
      const r2 = await put(role, opened, { lock: { kind: "change", subjects: [id3] } });
      await (role === "chair" ? notTheirs : refused)(role + ": a declared change may not open it", r2, role === "chair" ? "Only a Super Admin can unlock an approved schedule." : LOCKED);
    }
  } finally { await s.close(); }
});

test("a locked schedule: the lock itself knows that a Chair neither unlocks nor approves, but may declare a change", () => {
  const { checkLock } = require("../server/lock.js"), d = richData(), open = clone(d), moved = clone(d); d.result.approvalStatus = moved.result.approvalStatus = "Approved"; moved.result.genes[4] = Object.assign({}, moved.result.genes[4], { slotId: (moved.result.genes[4].slotId + 1) % 54 });
  const lock = { kind: "change", subjects: [d.sections[4].id] };
  assert.deepEqual(["admin", "chair", "faculty"].map(role => checkLock(d, open, { kind: "unlock" }, role) === null), [true, false, false]);
  assert.deepEqual(["admin", "chair", "faculty"].map(role => checkLock(open, d, null, role) === null), [true, false, false]);
  assert.deepEqual(["admin", "chair", "faculty"].map(role => checkLock(d, moved, lock, role) === null), [true, true, false]);
  assert.deepEqual(["admin", "chair", "faculty"].map(role => checkLock(d, moved, null, role) === null), [false, false, false]);
});

test("class lengths: moving only a class's lecture is a change the lock sees", () => {
  const { changedSubjects } = require("../server/lock.js"), d = richData(); d.result.genes[4].lectureSlotId = 6;
  const moved = clone(d); moved.result.genes[4].lectureSlotId = 7;
  assert.deepEqual(changedSubjects(d, moved), [d.sections[4].id]);
  d.result.approvalStatus = moved.result.approvalStatus = "Approved";
  assert.match(require("../server/lock.js").checkLock(d, moved, null, "admin"), /locked/);
});

// keptClass(data) -> the position of a class with a teacher who can keep it (no rule broken), and another teacher's id.
function keptClass(data) {
  const broken = new Set(E.listConflicts(data.faculty, data.rooms, data.sections, E.buildTimeSlots(), data.result.genes).flatMap(c => c.indices));
  const k = data.result.genes.findIndex((g, i) => g.facultyId !== -1 && g.slotId !== -1 && !broken.has(i));
  return { k, other: data.faculty.find(f => f.id !== data.result.genes[k].facultyId).id };
}

test("a locked schedule: a class keeps its teacher, unless it has none, its teacher has left, or its teacher can no longer teach it then", () => {
  const { checkLock, NEW_TEACHER } = require("../server/lock.js"), d = richData(); d.result.approvalStatus = "Approved";
  const { k, other } = keptClass(d), g = d.result.genes[k], id = d.sections[k].id, lock = { kind: "change", subjects: [id] };
  const given = c => { c.result.genes[k] = Object.assign({}, g, { facultyId: other }); return c; };
  for (const role of ["admin", "chair"]) {
    assert.equal(checkLock(d, given(clone(d)), lock, role), NEW_TEACHER, role + ": taken from a teacher who can keep it");
    const left = given(clone(d)); left.faculty = left.faculty.filter(f => f.id !== g.facultyId);
    assert.equal(checkLock(d, left, lock, role), null, role + ": its teacher left the list");
    const busy = given(clone(d)), t = busy.faculty.find(f => f.id === g.facultyId); t.unavailableSlotIds = (t.unavailableSlotIds || []).concat(E.periodOfStart(g.slotId));
    assert.equal(checkLock(d, busy, lock, role), null, role + ": its teacher can no longer teach then");
    const added = clone(d); added.sections.push(Object.assign({}, added.sections[k], { id: 99999, sectionName: "New" })); added.result.genes.push(Object.assign({}, g, { facultyId: other }));
    assert.equal(checkLock(d, added, { kind: "change", subjects: [99999] }, role), null, role + ": a new class gets its first teacher");
    const moved = clone(d); moved.result.genes[k] = Object.assign({}, g, { slotId: (g.slotId + 1) % 54 });
    assert.equal(checkLock(d, moved, lock, role), null, role + ": the same teacher at another time (a leave that ends)");
  }
  assert.equal(checkLock(d, given(clone(d)), { kind: "unlock" }, "admin"), null, "unlocking first is still the way to change it");
});

test("a locked schedule: a declared change that gives a class to another teacher while its own can keep it is refused, for every role", async () => {
  const { s, copy, put, refused } = await lockedServer();
  try {
    const { NEW_TEACHER } = require("../server/lock.js"), was = JSON.stringify(copy());
    for (const role of ["admin", "chair"]) {
      const x = copy(), { k, other } = keptClass(x);
      x.result.genes[k] = Object.assign({}, x.result.genes[k], { facultyId: other });
      await refused(role, await put(role, x, { lock: { kind: "change", subjects: [x.sections[k].id] } }), NEW_TEACHER);
    }
    assert.equal(JSON.stringify(copy()), was, "nothing was saved");
  } finally { await s.close(); }
});

test("a locked schedule: unlocking and approving are for an Administrator, and unlocking can carry an edit made right after it", async () => {
  for (const role of ["admin"]) {
    const { s, copy, put, move, refused, notTheirs } = await lockedServer();
    try {
      const x = copy(); x.result.approvalStatus = "Pending Review"; move(x, 2);
      await notTheirs("Chair", await put("chair", x, { lock: { kind: "unlock" } }), "Only a Super Admin can unlock an approved schedule.");
      const r = await put(role, x, { lock: { kind: "unlock" } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const y = copy(); move(y, 9); assert.equal((await put(role, y)).status, 200, "unlocked: as always");
      const z = copy(); z.result.approvalStatus = "Approved";
      await notTheirs("Chair approving", await put("chair", z), "Only a Super Admin can approve or reject a schedule.");
      assert.equal((await put(role, z)).status, 200);
    } finally { await s.close(); }
  }
});

test("a locked schedule: unlocking, changing and approving it are always in the security log, also when the save brings no line of its own", async () => {
  const { s, copy, put, move } = await lockedServer();
  try {
    const last = () => logOf(s).filter(x => ["Schedule", "Backup"].includes(x.kind))[0] || null, n = () => logOf(s).length;
    const said = () => { const x = last(); return x && x.kind + ": " + x.detail + " (" + x.who + ")"; };
    let before = n(); const x = copy(), ids = [move(x, 1), move(x, 2)];
    assert.equal((await put("chair", x, { lock: { kind: "change", subjects: ids } })).status, 200);
    assert.deepEqual([said(), n() - before], ["Schedule: Changed the locked schedule: 2 classes (zz-chair)", 1]);
    before = n(); const y = copy(); y.result.approvalStatus = "Pending Review";
    assert.equal((await put("admin", y, { lock: { kind: "unlock" }, audit: { kind: "Data", detail: "Something else" } })).status, 200);
    assert.deepEqual([said(), n() - before], ["Schedule: Unlocked the approved schedule (zz-admin)", 2], "a line about something else does not stand in for it");
    before = n(); const z = copy(); z.result.approvalStatus = "Approved";
    assert.equal((await put("admin", z)).status, 200);
    assert.deepEqual([said(), n() - before], ["Schedule: Approved the schedule (zz-admin)", 1]);
    // the page's own line, with more detail, is enough; and nothing is logged when the lock has no part in it
    before = n(); const w = copy(), id = move(w, 3);
    assert.equal((await put("admin", w, { lock: { kind: "change", subjects: [id] }, audit: { kind: "Schedule", detail: "Changed the locked schedule: 1 class (IT101 · BSIT-1A)" } })).status, 200);
    assert.deepEqual([said(), n() - before], ["Schedule: Changed the locked schedule: 1 class (IT101 · BSIT-1A) (zz-admin)", 1]);
    before = n(); const same = copy(); same.faculty[0].maxUnits += 1;
    assert.equal((await put("admin", same)).status, 200); assert.equal(n() - before, 0);
    before = n(); const backup = richData();
    assert.equal((await put("admin", backup, { lock: { kind: "restore" }, audit: { kind: "Backup", detail: "Replaced all data with the backup" } })).status, 200);
    assert.deepEqual([said(), n() - before], ["Backup: Replaced all data with the backup (zz-admin)", 1]);
    before = n(); const open = copy(); open.result.approvalStatus = "Rejected"; assert.equal((await put("admin", open)).status, 200); assert.equal(n() - before, 0);
  } finally { await s.close(); }
});

test("a locked schedule: restoring a backup works for those who may, with an approved schedule in it too", async () => {
  const { s, copy, put, refused } = await lockedServer();
  try {
    const backup = richData(); backup.result.approvalStatus = "Approved"; backup.faculty[0].name = "From The Backup";
    await refused("Chair", await put("chair", backup, { lock: { kind: "restore" } }));
    await refused("without saying so", await put("admin", backup));
    assert.equal((await put("admin", backup, { lock: { kind: "restore" } })).status, 200);
    assert.deepEqual([copy().faculty[0].name, copy().result.approvalStatus], ["From The Backup", "Approved"]);
    // on an unlocked one as well
    const open = copy(); open.result.approvalStatus = "Pending Review"; assert.equal((await put("admin", open, { lock: { kind: "unlock" } })).status, 200);
    assert.equal((await put("admin", backup, { lock: { kind: "restore" } })).status, 200);
  } finally { await s.close(); }
});

test("a locked schedule: a subject is added and waits; placing it must be declared; deleting one takes only its own class", async () => {
  const { s, copy, put, refused } = await lockedServer();
  try {
    const x = copy(); x.sections.push(Object.assign({}, x.sections[0], { id: 99001, subjectCode: "LATE101", sectionName: "BSIT-9Z" }));
    assert.equal((await put("chair", x)).status, 200, "waiting, without a class");
    const marked = copy(); marked.result.genes.push({ facultyId: -1, roomId: -1, slotId: -1, isNew: true });
    assert.equal((await put("chair", marked)).status, 200, "waiting, with its mark");
    const placed = copy(); placed.result.genes[placed.sections.length - 1] = { facultyId: placed.faculty[0].id, roomId: E.ONLINE_ROOM_ID, slotId: 5 };
    await refused("placed", await put("chair", placed));
    assert.equal((await put("chair", placed, { lock: { kind: "change", subjects: [99001] } })).status, 200);
    const atOnce = copy(); atOnce.sections.push(Object.assign({}, atOnce.sections[0], { id: 99002, subjectCode: "LATE102", sectionName: "BSIT-9Y" }));
    atOnce.result.genes.push({ facultyId: atOnce.faculty[1].id, roomId: E.ONLINE_ROOM_ID, slotId: 6 });
    await refused("added and placed in one save", await put("chair", atOnce));
    assert.equal((await put("chair", atOnce, { lock: { kind: "change", subjects: [99002] } })).status, 200);
    const less = copy(), k = 7; less.sections.splice(k, 1); [less.result].concat(less.scheduleHistory).forEach(h => { h.genes.splice(k, 1); h.updateSummary = null; });
    assert.equal((await put("admin", less)).status, 200);
    const wrong = copy(); wrong.sections.splice(k, 1); wrong.result.updateSummary = null; wrong.result.genes.splice(k + 1, 1); wrong.scheduleHistory = [];
    await refused("a subject deleted with another one's class", await put("admin", wrong));
  } finally { await s.close(); }
});

test("a schedule approved before this version is locked from its first save", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData(); d.result.approvalStatus = "Approved";
    assert.equal((await admin.put("/api/data", { data: d, baseVersion: 0 })).status, 200);
    const x = JSON.parse(JSON.stringify(d)); x.result.genes[0].slotId = (x.result.genes[0].slotId + 1) % 54;
    assert.equal((await admin.put("/api/data", { data: x, baseVersion: 1 })).status, 403);
    // an upload with accounts is refused whole, before any account is made
    const up = JSON.parse(JSON.stringify(d)); up.result = null; up.scheduleHistory = [];
    const u = await admin.put("/api/data", { data: up, baseVersion: 1, makeAccounts: "all" });
    assert.deepEqual([u.status, u.body.error, DB.listAccounts(s.db).length], [403, LOCKED, 1]);
  } finally { await s.close(); }
});

test("read marks are per account, cover only what that person may see, and change no data version", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const { d, me } = sharedData();
    const version = DB.saveSchoolData(s.db, d);
    const teacher = await addAccount(s, "faculty", { facultyName: me.name });
    const c = await signIn(s, "zz-faculty", PW.faculty);
    const news = d.notifications.find(n => n.audience === "all").id;
    const adminId = DB.findAccountByUsername(s.db, "zz-admin").id;
    const readBy = async (who, id) => (await who.get("/api/data")).body.data.notifications.find(n => n.id === id).readBy;
    assert.equal((await admin.post("/api/notifications/read", { ids: [news] })).status, 200);
    assert.deepEqual(await readBy(admin, news), [adminId]);
    assert.deepEqual(await readBy(c, news), [], "the teacher has not read it");
    assert.equal((await c.post("/api/notifications/read", { ids: [17, 1764400000005.5] })).status, 200);
    assert.deepEqual(DB.readIdsOf(s.db, teacher.id), [], "notices the teacher cannot see are not marked");
    assert.equal((await c.post("/api/notifications/read", { all: true })).status, 200);
    const visible = d.notifications.filter(n => SA.canSeeNotification(n, "faculty", me.id)).map(n => n.id);
    assert.deepEqual(DB.readIdsOf(s.db, teacher.id).sort(), visible.slice().sort());
    assert.equal((await c.post("/api/notifications/read", {})).status, 400);
    assert.equal(DB.loadSchoolData(s.db).version, version, "read marks do not change the data's version");
  } finally { await s.close(); }
});

// ---------------- 5b. Accounts made for teachers (server/teacher-accounts.js) ----------------
const TEMP = /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/;
// Everything the database holds, as text: to show that no readable password is in it.
const everything = db => JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(t => db.prepare('SELECT * FROM "' + t.name + '"').all()));
const usernames = s => DB.listAccounts(s.db).map(a => a.username).sort();
// Runs `change` while the server is making the password hashes (the only moment other work can get in between).
async function whileHashing(change, work) {
  const real = SA.makeAccount; let once = true;
  SA.makeAccount = async (...args) => { if (once) { once = false; await change(); } return real(...args); };
  try { return await work(); } finally { SA.makeAccount = real; }
}

test("an upload makes an account for every teacher who has none, in the same step; each signs in once and must choose a password", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    d.faculty[3].idNumber = "";                                                    // one without an ID number
    await addAccount(s, "faculty", { facultyName: d.faculty[0].name.toUpperCase() });   // one has an account already
    await addAccount(s, "chair", { fields: { name: d.faculty[1].name } });              // one signs in as Chair
    const r = await admin.put("/api/data", { data: d, baseVersion: 0, makeAccounts: "all", audit: { kind: "Data", detail: "Uploaded college.xlsx" } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const made = r.body.newAccounts;
    assert.equal(made.length, d.faculty.length - 2);
    assert.ok(!made.some(m => m.name === d.faculty[0].name || m.name === d.faculty[1].name), "those two are left out");
    made.forEach(m => { assert.match(m.password, TEMP); assert.deepEqual(Object.keys(m).sort(), ["idNumber", "name", "password", "username"]); });
    assert.equal(new Set(made.map(m => m.password)).size, made.length); assert.equal(new Set(made.map(m => m.username)).size, made.length);
    const of = t => made.find(m => m.name === t.name);
    assert.deepEqual([of(d.faculty[2]).username, of(d.faculty[2]).idNumber], [d.faculty[2].idNumber, d.faculty[2].idNumber], "the ID number is the username");
    assert.match(of(d.faculty[3]).username, /^[a-z]+[0-9]*$/, "from the name"); assert.equal(of(d.faculty[3]).idNumber, "");
    // the account: Faculty Member, linked, must choose a password
    const a = DB.findAccountByUsername(s.db, of(d.faculty[2]).username);
    assert.deepEqual([a.role, a.facultyName, a.name, a.mustChangePassword, a.disabled], ["faculty", d.faculty[2].name, d.faculty[2].name, true, false]);
    const c = client(s.url);
    assert.equal((await c.post("/api/login", { username: a.username, password: of(d.faculty[2]).password })).status, 200);
    assert.equal((await c.get("/api/data")).status, 403, "first their own password");
    assert.equal((await c.post("/api/me/password", { next: "zz-my-own-pass-1" })).status, 200);
    assert.deepEqual((await c.get("/api/data")).body.data.faculty.map(f => f.name), [d.faculty[2].name], "and they see their own teacher");
    // no readable password anywhere, and the log says how many
    const dump = everything(s.db), list = JSON.stringify((await admin.get("/api/accounts")).body);
    made.forEach(m => { assert.ok(!dump.includes(m.password)); assert.ok(!list.includes(m.password)); });
    const lines = logOf(s).filter(e => e.kind === "Account" && !/first Super Admin/.test(e.detail));
    assert.deepEqual(lines.map(e => [e.who, e.detail]), [["zz-admin", "Made " + made.length + " Faculty Member accounts for teachers in the Faculty list"]]);
    // a second upload: nobody new, nothing changed
    const before = DB.listAccounts(s.db);
    const again = await admin.put("/api/data", { data: d, baseVersion: r.body.version, makeAccounts: "all" });
    assert.deepEqual([again.status, again.body.newAccounts], [200, []]);
    assert.deepEqual(DB.listAccounts(s.db), before);
  } finally { await s.close(); }
});

test("without makeAccounts a save makes none; with names only those teachers get one", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const plain = await admin.put("/api/data", { data: d, baseVersion: 0 });
    assert.deepEqual([plain.status, "newAccounts" in plain.body, usernames(s)], [200, false, ["zz-admin"]]);
    const r = await admin.put("/api/data", { data: d, baseVersion: 1, makeAccounts: [d.faculty[5].name.toLowerCase(), "Nobody"] });
    assert.deepEqual(r.body.newAccounts.map(m => m.name), [d.faculty[5].name]);
    assert.ok(logOf(s).some(e => e.kind === "Account" && e.detail === "Created the account “" + r.body.newAccounts[0].username + "” (Faculty Member)"), "one account is logged by its username");
    for (const bad of ["some", 5, {}, [5], Array(3000).fill("x")]) {
      const q = await admin.put("/api/data", { data: d, baseVersion: 2, makeAccounts: bad });
      assert.equal(q.status, 400, JSON.stringify(bad).slice(0, 40));
    }
    assert.equal(DB.dataVersion(s.db), 2);
  } finally { await s.close(); }
});

test("all or nothing: a refused upload makes no accounts, and accounts that cannot be made save nothing", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    await admin.put("/api/data", { data: d, baseVersion: 0 });
    const state = () => [DB.dataVersion(s.db), usernames(s).join()];
    const was = state();
    const next = JSON.parse(JSON.stringify(d)); next.faculty[0].maxUnits = 33;
    const put = extra => admin.put("/api/data", Object.assign({ data: next, baseVersion: 1, makeAccounts: "all", audit: { kind: "Data", detail: "Uploaded" } }, extra));
    assert.equal((await put({ baseVersion: 0 })).status, 409); assert.deepEqual(state(), was, "a stale version");
    assert.equal((await put({ data: Object.assign({}, next, { faculty: "x" }) })).status, 400); assert.deepEqual(state(), was, "damaged data");
    // someone saves while the passwords are being prepared
    let r = await whileHashing(() => { DB.saveSchoolData(s.db, d); }, () => put({}));
    assert.equal(r.status, 409); assert.equal(DB.dataVersion(s.db), 2); assert.deepEqual(usernames(s), ["zz-admin"], "no accounts"); assert.equal(DB.loadSchoolData(s.db).data.faculty[0].maxUnits, d.faculty[0].maxUnits);
    // someone makes one of the accounts meanwhile (the same username, then the same teacher)
    const rival = async (username, facultyName) => DB.insertAccount(s.db, SA.normalizeAccounts([(await SA.makeAccount({ name: "R", username, role: "faculty", facultyName, password: "zz-rival-pass-1" }, [])).account])[0]);
    const real = SA.makeAccount;
    r = await whileHashing(async () => { const patched = SA.makeAccount; SA.makeAccount = real; await rival(d.faculty[2].idNumber, "Someone Else"); SA.makeAccount = patched; }, () => put({ baseVersion: 2 }));
    assert.deepEqual([r.status, r.body.error], [409, "Accounts were changed meanwhile, so nothing was saved. Try again."]);
    assert.deepEqual([DB.dataVersion(s.db), usernames(s)], [2, [d.faculty[2].idNumber, "zz-admin"]]);
    r = await whileHashing(async () => { const patched = SA.makeAccount; SA.makeAccount = real; await rival("rival2", d.faculty[4].name); SA.makeAccount = patched; }, () => put({ baseVersion: 2 }));
    assert.equal(r.status, 409); assert.equal(DB.dataVersion(s.db), 2);
    // the database fails on one of the accounts: the data is not saved either
    const insert = DB.insertAccount; let n = 0;
    DB.insertAccount = (...a) => { if (++n === 3) throw new Error("disk"); return insert(...a); };
    const quiet = console.error; console.error = () => {};
    try { r = await put({ baseVersion: 2 }); } finally { DB.insertAccount = insert; console.error = quiet; }
    assert.equal(r.status, 500); assert.equal(DB.dataVersion(s.db), 2); assert.equal(usernames(s).length, 3, "the two made by hand and the administrator");
    assert.ok(!logOf(s).some(e => /^Made /.test(e.detail) || e.detail === "Uploaded"), "nothing is logged either");
    // and after all that it works
    r = await put({ baseVersion: 2 });
    assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.newAccounts.length, d.faculty.length - 1);
  } finally { await s.close(); }
});

test("an account follows a changed name on an upload, with the person's name; it must be in the new list", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    await admin.put("/api/data", { data: d, baseVersion: 0 });
    const t = d.faculty[0], a = await addAccount(s, "faculty", { facultyName: t.name, fields: { name: t.name } });
    const next = JSON.parse(JSON.stringify(d)); next.faculty[0].name = t.name + "-Uy";
    const r = await admin.put("/api/data", { data: next, baseVersion: 1, makeAccounts: "all", followNames: [{ from: t.name, to: t.name + "-Uy" }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const now = DB.findAccountById(s.db, a.id);
    assert.deepEqual([now.facultyName, now.name, now.hash], [t.name + "-Uy", t.name + "-Uy", a.hash]);
    assert.ok(!r.body.newAccounts.some(m => m.name === t.name + "-Uy"), "so no second account");
    assert.ok(logOf(s).some(e => e.who === "zz-admin" && e.detail === "Linked the account “zz-faculty” to the renamed teacher “" + t.name + "-Uy”"));
    const bad = await admin.put("/api/data", { data: next, baseVersion: 2, followNames: [{ from: t.name + "-Uy", to: "Nobody Here" }] });
    assert.deepEqual([bad.status, bad.body.error], [400, "A renamed teacher must be in the Faculty list."]);
  } finally { await s.close(); }
});

test("making accounts needs manageAccounts: a Chair's save with it is refused whole, and the routes refuse a Chair and a Faculty Member", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    await admin.put("/api/data", { data: d, baseVersion: 0 });
    await addAccount(s, "chair"); await addAccount(s, "faculty", { facultyName: d.faculty[0].name });
    const chair = await signIn(s, "zz-chair", PW.chair), fac = await signIn(s, "zz-faculty", PW.faculty), was = usernames(s);
    for (const extra of [{ makeAccounts: "all" }, { makeAccounts: [d.faculty[2].name] }, { followNames: [{ from: d.faculty[1].name, to: d.faculty[2].name }] }]) {
      const r = await chair.put("/api/data", Object.assign({ data: d, baseVersion: 1 }, extra));
      assert.deepEqual([r.status, r.body.error], [403, "Your role cannot do that."], JSON.stringify(extra));
    }
    for (const c of [chair, fac]) for (const path of ["/api/teacher-accounts", "/api/teacher-accounts/passwords", "/api/teacher-accounts/delete-unlinked"]) assert.equal((await c.post(path)).status, 403, path);
    assert.equal((await client(s.url).post("/api/teacher-accounts")).status, 401);
    assert.deepEqual([DB.dataVersion(s.db), usernames(s)], [1, was]);
  } finally { await s.close(); }
});

test("accounts for the teachers already in the list: all without one, or the named ones", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const none = await admin.post("/api/teacher-accounts");
    assert.deepEqual([none.status, none.body.error], [409, "There is no Faculty list yet."]);
    await admin.put("/api/data", { data: d, baseVersion: 0 });
    const one = await admin.post("/api/teacher-accounts", { names: [d.faculty[7].name] });
    assert.deepEqual([one.status, one.body.newAccounts.map(m => m.name)], [200, [d.faculty[7].name]]);
    assert.ok(one.body.accounts.some(a => a.username === one.body.newAccounts[0].username), "with the new account list");
    const rest = await admin.post("/api/teacher-accounts");
    assert.equal(rest.body.newAccounts.length, d.faculty.length - 1);
    assert.deepEqual((await admin.post("/api/teacher-accounts")).body.newAccounts, []);
    assert.equal(DB.dataVersion(s.db), 1, "the school's data is not touched");
  } finally { await s.close(); }
});

test("a new list for those who have not chosen their own password: only theirs change, and the old ones stop working", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const made = (await admin.put("/api/data", { data: d, baseVersion: 0, makeAccounts: "all" })).body.newAccounts;
    const pw = name => made.find(m => m.name === name);
    const chose = pw(d.faculty[0].name), off = pw(d.faculty[1].name), waiting = pw(d.faculty[2].name), gone = pw(d.faculty[3].name);
    await firstSignIn(s, chose.username, chose.password, "zz-my-own-pass-1");
    await admin.post("/api/accounts/" + DB.findAccountByUsername(s.db, off.username).id + "/disabled", { disabled: true });
    const without = JSON.parse(JSON.stringify(d)); without.faculty.splice(3, 1); without.result = null; without.scheduleHistory = [];
    await admin.put("/api/data", { data: without, baseVersion: 1 });                            // that teacher left
    const half = client(s.url); await half.post("/api/login", { username: waiting.username, password: waiting.password });   // at the "choose a password" screen
    const r = await admin.post("/api/teacher-accounts/passwords");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.newAccounts.length, d.faculty.length - 3, "not the one who chose, the one turned off, or the one who left");
    const fresh = r.body.newAccounts.find(m => m.username === waiting.username);
    assert.match(fresh.password, TEMP); assert.notEqual(fresh.password, waiting.password);
    assert.equal((await half.post("/api/me/password", { next: "zz-too-late-pass-1" })).status, 401, "signed out");
    assert.equal((await client(s.url).post("/api/login", { username: waiting.username, password: waiting.password })).status, 401);
    assert.equal((await client(s.url).post("/api/login", { username: waiting.username, password: fresh.password })).status, 200);
    assert.equal((await client(s.url).post("/api/login", { username: chose.username, password: "zz-my-own-pass-1" })).status, 200, "their own password still works");
    assert.ok(!r.body.newAccounts.some(m => [chose.username, off.username, gone.username].includes(m.username)));
    assert.ok(logOf(s).some(e => e.kind === "Password" && e.detail === "Made new temporary passwords for " + r.body.newAccounts.length + " accounts that had not chosen their own"));
    assert.ok(!everything(s.db).includes(fresh.password));
  } finally { await s.close(); }
});

test("someone who chooses their own password while the new list is being made keeps it", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const made = (await admin.put("/api/data", { data: d, baseVersion: 0, makeAccounts: [d.faculty[0].name, d.faculty[1].name] })).body.newAccounts;
    const real = SA.withNewPassword; let once = true;
    SA.withNewPassword = async (a, p, must) => { const out = await real(a, p, must); if (once && must) { once = false; const x = DB.findAccountByUsername(s.db, made[0].username); DB.updateAccount(s.db, await real(x, "zz-my-own-pass-1", false)); } return out; };
    let r; try { r = await admin.post("/api/teacher-accounts/passwords"); } finally { SA.withNewPassword = real; }
    assert.deepEqual(r.body.newAccounts.map(m => m.username), [made[1].username]);
    assert.equal((await client(s.url).post("/api/login", { username: made[0].username, password: "zz-my-own-pass-1" })).status, 200);
  } finally { await s.close(); }
});

test("accounts that belong to nobody in the list are deleted together, and only those", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    const none = await admin.post("/api/teacher-accounts/delete-unlinked");
    assert.deepEqual([none.status, none.body.error], [409, "There is no Faculty list yet."], "no list yet: nobody is deleted");
    await admin.put("/api/data", { data: d, baseVersion: 0 });
    await addAccount(s, "chair"); await addAccount(s, "faculty", { facultyName: d.faculty[0].name });
    await addAccount(s, "faculty", { suffix: "-left", facultyName: "Someone Who Left" }); await addAccount(s, "faculty", { suffix: "-left2", facultyName: "Another", fields: { disabled: true } });
    const c = await signIn(s, "zz-faculty-left", PW.faculty);
    const r = await admin.post("/api/teacher-accounts/delete-unlinked");
    assert.deepEqual([r.status, r.body.deleted], [200, 2]);
    assert.deepEqual(DB.listAccounts(s.db).map(a => a.username).sort(), ["zz-admin", "zz-chair", "zz-faculty"], "turned off or not; nobody else");
    assert.deepEqual(r.body.accounts.map(a => a.username).sort(), ["zz-admin", "zz-chair", "zz-faculty"]);
    assert.equal((await c.get("/api/data")).status, 401, "signed out");
    assert.ok(logOf(s).some(e => e.kind === "Account" && e.detail === "Deleted 2 accounts not linked to a teacher (zz-faculty-left, zz-faculty-left2)"));
    assert.equal((await admin.post("/api/teacher-accounts/delete-unlinked")).body.deleted, 0);
  } finally { await s.close(); }
});

// The accounts an upload deletes: what "Replace your data?" showed (SA.uploadAccountsPlan(...).old), sent as deleteAccounts.
async function uploadSchool(s) {
  const admin = await setUp(s), d = richData();
  await admin.put("/api/data", { data: d, baseVersion: 0 });
  await addAccount(s, "faculty", { facultyName: d.faculty[0].name });                                  // renamed in the file, same ID number
  await addAccount(s, "faculty", { suffix: "-left", facultyName: d.faculty[1].name });                 // another person in the file
  await addAccount(s, "faculty", { suffix: "-off", facultyName: "Long Gone", fields: { disabled: true } });
  await addAccount(s, "admin", { suffix: "2" }); await addAccount(s, "chair", { fields: { department: "it" } });
  const next = clone(d); next.faculty[0].name = d.faculty[0].name + " Cruz"; next.faculty[1].name = "Somebody New"; next.faculty[1].idNumber = "9999-0001";
  const me = DB.findAccountByUsername(s.db, "zz-admin").id, version = () => DB.dataVersion(s.db);
  const plan = deans => SA.uploadAccountsPlan(d.faculty, next.faculty, DB.listAccounts(s.db), deans, me);
  return { admin, d, next, me, version, plan };
}

test("an upload deletes the old accounts it was shown, in the same step; everyone in the file keeps theirs", async () => {
  const s = await startServer();
  try {
    const { admin, next, version, plan } = await uploadSchool(s);
    const gone = await signIn(s, "zz-faculty-left", PW.faculty);
    const p = plan([]);
    assert.deepEqual(p.old.map(a => a.username).sort(), ["zz-faculty-left", "zz-faculty-off"], "the window's list");
    const r = await admin.put("/api/data", { data: next, baseVersion: version(), followNames: p.follow, deleteAccounts: { ids: p.old.map(a => a.id), deans: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(DB.listAccounts(s.db).map(a => a.username).sort(), ["zz-admin", "zz-admin2", "zz-chair", "zz-faculty"]);
    assert.equal(DB.findAccountByUsername(s.db, "zz-faculty").facultyName, next.faculty[0].name, "the renamed teacher's account followed");
    assert.equal((await gone.get("/api/data")).status, 401, "signed out at once");
    assert.ok(logOf(s).some(e => e.kind === "Account" && e.who === "zz-admin" && e.detail === "Deleted the accounts of 2 people not in the new file (zz-faculty-left, zz-faculty-off)"));
    // without deleteAccounts nothing goes; a sheet of Deans and Program Chairs that lists others: theirs go too
    assert.equal((await admin.put("/api/data", { data: next, baseVersion: version() })).status, 200);
    assert.equal(DB.listAccounts(s.db).length, 4, "without deleteAccounts nothing is deleted");
    const q = SA.uploadAccountsPlan(next.faculty, next.faculty, DB.listAccounts(s.db), ["9999-D1"], DB.findAccountByUsername(s.db, "zz-admin").id);
    assert.deepEqual(q.old.map(a => a.username), ["zz-chair"]);
    assert.equal((await admin.put("/api/data", { data: next, baseVersion: version(), deleteAccounts: { ids: q.old.map(a => a.id), deans: ["9999-D1"] } })).status, 200);
    assert.deepEqual(DB.listAccounts(s.db).map(a => a.username).sort(), ["zz-admin", "zz-admin2", "zz-faculty"]);
  } finally { await s.close(); }
});

test("if the accounts changed after the window opened, nothing is saved or deleted", async () => {
  const s = await startServer();
  try {
    const { admin, next, version, plan } = await uploadSchool(s);
    const p = plan([]), before = version();
    await addAccount(s, "faculty", { suffix: "-late", facultyName: "Late Comer" });        // meanwhile, somebody adds an account
    const r = await admin.put("/api/data", { data: next, baseVersion: before, followNames: p.follow, deleteAccounts: { ids: p.old.map(a => a.id), deans: [] } });
    assert.deepEqual([r.status, r.body.error], [409, "Accounts were changed meanwhile, so nothing was saved. Try again."]);
    assert.equal(version(), before, "the data was not saved");
    assert.equal(DB.listAccounts(s.db).length, 7, "nobody was deleted");
  } finally { await s.close(); }
});

test("an upload never deletes a Super Admin's account, nor the uploader's, and a Dean or Program Chair cannot ask for it", async () => {
  const s = await startServer();
  try {
    const { admin, next, version, me } = await uploadSchool(s);
    const otherId = DB.findAccountByUsername(s.db, "zz-admin2").id;
    for (const ids of [[me], [otherId]]) {
      const r = await admin.put("/api/data", { data: next, baseVersion: version(), deleteAccounts: { ids, deans: [] } });
      assert.deepEqual([r.status, r.body.error], [400, "These accounts cannot be deleted by an upload."], JSON.stringify(ids));
    }
    for (const bad of ["x", { ids: "x", deans: [] }, { ids: [], deans: "x" }, { ids: [1], deans: [] }]) {
      const r = await admin.put("/api/data", { data: next, baseVersion: version(), deleteAccounts: bad });
      assert.deepEqual([r.status, r.body.error], [400, "Say which accounts the upload deletes."], JSON.stringify(bad));
    }
    const dean = await signIn(s, "zz-chair", PW.chair), copy = (await dean.get("/api/data")).body.data;
    assert.equal((await dean.put("/api/data", { data: copy, baseVersion: version(), deleteAccounts: { ids: [], deans: [] } })).status, 403);
    assert.equal(DB.listAccounts(s.db).length, 6, "nobody was deleted");
  } finally { await s.close(); }
});

test("no message of the shared rules or the server names the old roles (Super Admin since 2026-12-03; Dean and Program Chair since 2026-12-04)", () => {
  const fs = require("node:fs"), path = require("node:path"), { POSITIONS } = require("../server/shared.js").DEP;
  const root = path.join(__dirname, ".."), files = ["accounts.js", "departments.js", "importer.js", "datacheck.js"]
    .concat(fs.readdirSync(path.join(root, "server")).filter(f => f.endsWith(".js")).map(f => "server/" + f));
  // What a person may still write in a file is no message: the older names of the Deans and Program Chairs sheet ("Chairs"
  // is also its key inside), and the words its Position column reads.
  const inputs = new Set(["Chairs", "Deans and Program Heads"].concat(Object.keys(POSITIONS), Object.values(POSITIONS)));
  // Comments and string literals in one pass, so a quote in a comment or a // in a string is not misread.
  const re = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, found = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8"); let m;
    while ((m = re.exec(src))) {
      const t = m[0]; if (!/^["'`]/.test(t)) continue;                   // comments may keep the old names
      const text = t.slice(1, -1); if (inputs.has(text)) continue;
      const rest = text.replace(/\bProgram Chairs?\b/g, "");             // today's name
      if (/Administrator|Chair|Program Head|Deans?\/Program/.test(rest) || (/\s/.test(rest) && /\b(chairs?|administrators?)\b/.test(rest))) found.push(f + ": " + text.slice(0, 80));
    }
  }
  assert.deepEqual(found, []);
  assert.ok(inputs.has("program head") && inputs.has("dean"), "the Position words are known");
});

test("a school-sized dataset round-trips: 153 teachers, 624 subjects and 20 versions, in order", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const g = E.generateSyntheticData(153, 624, 40, 7);
    const r = E.runGA(g.faculty, g.rooms, g.sections, g.timeSlots, { generations: 1, popSize: 2 });
    const versions = Array.from({ length: 20 }, (_, i) => Object.assign({}, r, { id: 1764400000000 + i, kind: "full",
      generatedAt: new Date(1764400000000 + i).toISOString(), approvalStatus: "Pending Review", approvalComment: "" }));
    const d = JSON.parse(JSON.stringify({ faculty: g.faculty, rooms: g.rooms, sections: g.sections, result: versions[0], scheduleHistory: versions,
      notifications: [], activityLog: [] }));
    const t0 = Date.now();
    const put = await admin.put("/api/data", { data: d, baseVersion: 0 });
    const t1 = Date.now();
    assert.equal(put.status, 200, JSON.stringify(put.body));
    const got = await admin.get("/api/data");
    const t2 = Date.now();
    assert.deepEqual(canon(got.body.data), canon(d));
    assert.deepEqual(got.body.data.scheduleHistory.map(h => h.id), versions.map(v => v.id), "versions keep their order");
    assert.deepEqual(got.body.data.sections.map(x => x.id), d.sections.map(x => x.id), "subjects keep their order");
    assert.ok(t1 - t0 < 5000 && t2 - t1 < 5000, "saved in " + (t1 - t0) + " ms, loaded in " + (t2 - t1) + " ms");
    console.log("         (school-sized: saved in " + (t1 - t0) + " ms, loaded in " + (t2 - t1) + " ms)");
  } finally { await s.close(); }
});

// ---------------- 5c. Departments and the accounts of their chairs (server/api-departments.js) ----------------
const DEP = require("../server/shared.js").DEP;
// The ten departments; those without a program code get one here, so every one of them can have classes.
const TEN = () => DEP.DEFAULT_DEPARTMENTS.map(d => ({ id: d.id, name: d.name, programs: d.programs.length ? d.programs.slice() : ["P-" + d.id.toUpperCase()] }));
const chairRows = () => TEN().map((d, k) => ({ employeeNo: "2026/C" + k, name: "Zz Dean " + d.name, department: d.name }));

test("a database from before departments gets the column and keeps its accounts; every department round-trips", async () => {
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, faculty_name TEXT,
    password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, password_iterations INTEGER NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT, password_changed_at TEXT, totp_secret TEXT, totp_last_step INTEGER, two_step_since TEXT);
    INSERT INTO accounts (id, username, name, role, password_salt, password_hash, password_iterations) VALUES ('acc-1', 'zz-old-chair', 'Zz Old Chair', 'chair', 'aa', 'bb', 100000);`);
  DB.prepareDatabase(db);
  const old = DB.findAccountById(db, "acc-1");
  assert.deepEqual([old.username, old.role, old.department], ["zz-old-chair", "chair", null], "kept, without a department yet");
  for (const d of TEN()) {
    DB.updateAccount(db, Object.assign({}, old, { department: d.id }));
    assert.equal(DB.findAccountByUsername(db, "zz-old-chair").department, d.id);
    DB.insertAccount(db, Object.assign({}, old, { id: "acc-" + d.id, username: "zz-" + d.id, department: d.id }));
    assert.deepEqual([DB.findAccountById(db, "acc-" + d.id).department, DB.findAccountById(db, "acc-" + d.id).username], [d.id, "zz-" + d.id]);
  }
  DB.prepareDatabase(db);                                          // opened once more
  assert.equal(DB.listAccounts(db).length, 11);
});

test("EVERY DEPARTMENT: its chair's account has exactly that one, and the employee number is the username", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    for (const [k, d] of TEN().entries()) {
      const a = await newAccount(admin, { role: "chair", username: " 2026/01" + k + " ", department: d.id });
      assert.deepEqual([a.username, a.role, a.department, a.mustChangePassword], ["2026-01" + k, "chair", d.id, true]);
      assert.equal(DB.findAccountByUsername(s.db, "2026-01" + k).department, d.id);
      const c = await firstSignIn(s, "2026-01" + k);
      assert.equal((await c.get("/api/session")).body.account.department, d.id);
      assert.ok(logOf(s).some(e => e.kind === "Account" && e.detail === "Created the account “2026-01" + k + "” (Program Chair, " + d.name + ")"));
      // without exactly one that is in the list: none
      for (const bad of [undefined, null, "", "nothing", d.name, [d.id], [d.id, "it"], { id: d.id }, d.id + "," + d.id, "__proto__"]) {
        const r = await admin.post("/api/accounts", { name: "Zz X", username: "zz-x-" + k, role: "chair", department: bad, password: "zz-temp-pass-1" });
        assert.deepEqual([r.status, r.body.error], [400, "Choose the one department this Dean or Program Chair belongs to."], String(JSON.stringify(bad)));
      }
      for (const [no, why] of [["", /Enter the employee number/], ["12", /Enter the employee number/], ["??", /Enter the employee number/], ["2026 01" + k, /“2026-01\d” is already the username of Zz chair/], ["ZZ-ADMIN", /already the username of Zz Admin/]]) {
        const r = await admin.post("/api/accounts", { name: "Zz X", username: no, role: "chair", department: d.id, password: "zz-temp-pass-1" });
        assert.equal(r.status, 400, no); assert.match(r.body.error, why);
      }
    }
    assert.equal(DB.listAccounts(s.db).filter(a => a.role === "chair").length, 10);
    // no other role has one, whatever is sent
    const t = await newAccount(admin, { role: "faculty", facultyName: "Ana Cruz", username: "zz-ana", department: "it" });
    assert.equal(t.department, null); assert.equal(DB.findAccountByUsername(s.db, "zz-ana").department, null);
  } finally { await s.close(); }
});

test("EVERY DEPARTMENT: a chair's department is changed by those who manage accounts only, and that signs the chair out", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), ten = TEN();
    const a = await newAccount(admin, { role: "chair", username: "EMP-1", department: "it" }), other = await newAccount(admin, { role: "chair", username: "EMP-2", department: "nursing" });
    let c = await firstSignIn(s, "emp-1"), temp = "zz-own-pass-1";
    for (const d of ten.slice(1).concat(ten[0])) {
      let r = await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: d.id });
      assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.account.department, d.id);
      assert.equal((await c.get("/api/session")).body.signedIn, false, "signed out: what is on the screen is another department's");
      assert.equal(logOf(s)[0].detail, "Updated the account “emp-1” (department: " + d.name + ")");
      c = await signIn(s, "emp-1", temp);
      r = await admin.put("/api/accounts/" + a.id, { name: "Zz chair renamed", role: "chair", department: d.id });
      assert.deepEqual([r.status, (await c.get("/api/session")).body.signedIn], [200, true], "a new name alone does not");
      for (const bad of [null, "", "nothing", [d.id]]) assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: bad })).status, 400);
      assert.equal((await c.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: "pt" })).status, 403, "not by the chair");
      assert.equal((await c.put("/api/accounts/" + other.id, { name: "Zz chair", role: "chair", department: "pt" })).status, 403);
    }
    // left out: it stays as it is
    assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair" })).status, 200);
    assert.equal(DB.findAccountById(s.db, a.id).department, "it");
    // the employee number (an older account's username may not be one); their own, sent along again, is no change
    assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: "it", username: "EMP-1" })).body.account.username, "emp-1");
    let r = await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: "it", username: "Emp 77" });
    assert.deepEqual([r.status, r.body.account.username], [200, "emp-77"]);
    assert.equal(logOf(s)[0].detail, "Updated the account “emp-1” (username: emp-77)");
    c = await signIn(s, "emp-77", temp);
    for (const no of ["EMP-2", "1", ""]) assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: "it", username: no })).status, 400, no);
    assert.equal(DB.findAccountById(s.db, a.id).username, "emp-77");
    // another role: no department, and what that role may see is another thing, so they are signed out
    r = await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "faculty", facultyName: "Zz Teacher", username: "other", department: "it" });
    assert.deepEqual([r.status, r.body.account.department, r.body.account.username, (await c.get("/api/session")).body.signedIn], [200, null, "emp-77", false]);
    assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair" })).status, 400, "and back: a department must be chosen");
    c = await signIn(s, "emp-77", temp);
    assert.equal((await admin.put("/api/accounts/" + a.id, { name: "Zz chair", role: "chair", department: "pt" })).status, 200);
    assert.equal((await c.get("/api/session")).body.signedIn, false);
  } finally { await s.close(); }
});

test("EVERY DEPARTMENT: a Dean's account is made as a Program Chair's is: one department, the employee number as its username; the log says Dean", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    for (const [k, d] of TEN().entries()) {
      const a = await newAccount(admin, { role: "dean", name: "Zz Dean " + k, username: " 2026/02" + k + " ", department: d.id });
      assert.deepEqual([a.username, a.role, a.department, a.mustChangePassword], ["2026-02" + k, "dean", d.id, true]);
      assert.equal(logOf(s)[0].detail, "Created the account “2026-02" + k + "” (Dean, " + d.name + ")");
      const c = await firstSignIn(s, "2026-02" + k), me = (await c.get("/api/session")).body.account;
      assert.deepEqual([me.role, me.department], ["dean", d.id]);
      for (const bad of [undefined, "", "nothing", d.name]) {
        const r = await admin.post("/api/accounts", { name: "Zz X", username: "zz-x-" + k, role: "dean", department: bad, password: "zz-temp-pass-1" });
        assert.deepEqual([r.status, r.body.error], [400, "Choose the one department this Dean or Program Chair belongs to."], String(bad));
      }
      const r = await admin.post("/api/accounts", { name: "Zz X", username: "2026 02" + k, role: "dean", department: d.id, password: "zz-temp-pass-1" });
      assert.deepEqual([r.status, r.body.error], [400, "The employee number “2026-02" + k + "” is already the username of Zz Dean " + k + "."]);
    }
    assert.equal(DB.listAccounts(s.db).filter(a => a.role === "dean").length, 10);
  } finally { await s.close(); }
});

test("a Dean made a Program Chair, or back, in the same department stays signed in (the same access); another department signs them out", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), a = await newAccount(admin, { role: "dean", username: "EMP-9", department: "nursing" });
    let c = await firstSignIn(s, "emp-9");
    let r = await admin.put("/api/accounts/" + a.id, { name: "Zz dean", role: "chair" });
    assert.deepEqual([r.status, r.body.account.role, r.body.account.department], [200, "chair", "nursing"], "the department stays when none is sent");
    const me = await c.get("/api/session");
    assert.deepEqual([me.body.signedIn, me.body.account.role], [true, "chair"], "still signed in, and the next look says Program Chair");
    assert.equal(logOf(s)[0].detail, "Updated the account “emp-9” (role: Program Chair)");
    r = await admin.put("/api/accounts/" + a.id, { name: "Zz dean", role: "dean", department: "nursing" });
    assert.deepEqual([r.status, (await c.get("/api/session")).body.signedIn, logOf(s)[0].detail], [200, true, "Updated the account “emp-9” (role: Dean)"]);
    r = await admin.put("/api/accounts/" + a.id, { name: "Zz dean", role: "chair", department: "pharmacy" });
    assert.deepEqual([r.status, (await c.get("/api/session")).body.signedIn, logOf(s)[0].detail], [200, false, "Updated the account “emp-9” (role: Program Chair; department: Pharmacy)"]);
    c = await signIn(s, "emp-9", "zz-own-pass-1");
    r = await admin.put("/api/accounts/" + a.id, { name: "Zz dean", role: "dean", department: "it" });
    assert.deepEqual([r.status, (await c.get("/api/session")).body.signedIn], [200, false], "a Dean of another department: signed out");
    // like a Program Chair, a Dean manages no accounts and no departments
    c = await signIn(s, "emp-9", "zz-own-pass-1");
    for (const [method, url, body] of [["get", "/api/accounts"], ["post", "/api/accounts", { name: "Zz Y", username: "zz-y", role: "faculty", facultyName: "Y", password: "zz-temp-pass-1" }],
      ["put", "/api/accounts/" + a.id, { name: "Zz dean", role: "admin" }], ["post", "/api/chair-accounts", { rows: chairRows() }], ["put", "/api/departments", { departments: TEN() }]])
      assert.equal((await c[method](url, body)).status, 403, method + " " + url);
  } finally { await s.close(); }
});

test("a department with a Dean cannot be removed either; the reason names each kind of account", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    await addAccount(s, "dean", { fields: { department: "nursing" } }); await addAccount(s, "chair", { suffix: "-a", fields: { department: "nursing" } }); await addAccount(s, "chair", { suffix: "-b", fields: { department: "nursing" } });
    await addAccount(s, "dean", { suffix: "-p", fields: { department: "pharmacy" } });
    let r = await admin.put("/api/departments", { departments: TEN().filter(x => x.id !== "nursing") });
    assert.deepEqual([r.status, r.body.error], [400, "Nursing cannot be removed: it has 1 Dean and 2 Program Chairs (zz-dean, zz-chair-a, zz-chair-b). Give those accounts another department first."]);
    r = await admin.put("/api/departments", { departments: TEN().filter(x => x.id !== "pharmacy") });
    assert.deepEqual([r.status, r.body.error], [400, "Pharmacy cannot be removed: it has a Dean (zz-dean-p). Give that account another department first."]);
    assert.equal(DB.getSetting(s.db, "departments", null), null, "nothing saved");
  } finally { await s.close(); }
});

test("EVERY DEPARTMENT: a list with a Position column makes Deans and Program Chairs; the list to hand out and the log say which", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), rows = chairRows().map((x, k) => Object.assign(x, { position: k % 3 === 0 ? "Dean" : k % 3 === 1 ? "Program Chair" : "" }));
    const r = await admin.post("/api/chair-accounts", { rows });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const want = rows.map(x => (x.position === "Dean" ? "dean" : "chair"));
    assert.deepEqual(r.body.newAccounts.map(m => m.position), want.map(SA.roleLabel), "the list to hand out says which");
    assert.deepEqual(r.body.newAccounts.map(m => DB.findAccountByUsername(s.db, m.username).role), want);
    assert.equal(logOf(s)[0].detail, "Made accounts for 4 Deans and 6 Program Chairs");
    // again, all as Deans: kept as they are, and whose position differs is pointed out
    const again = await admin.post("/api/chair-accounts", { rows: rows.map(x => Object.assign({}, x, { position: "Dean" })) });
    assert.deepEqual([again.status, again.body.newAccounts.length], [200, 0]);
    assert.deepEqual(again.body.kept.map(x => x.positionDiffers), want.map(role => role !== "dean"));
    assert.equal(DB.listAccounts(s.db).filter(a => a.role === "dean").length, 4, "nobody was changed");
    // a position that is neither: one error, nobody made
    const bad = await admin.post("/api/chair-accounts", { rows: [{ employeeNo: "E-77", name: "Zz Reg", department: "Nursing", position: "Registrar" }] });
    assert.deepEqual([bad.status, bad.body.errors], [400, [{ row: 1, message: "The Position “Registrar” is not Dean or Program Chair. Write one of these, or leave it empty for a Program Chair." }]]);
    // one Dean alone: the log names the role
    const one = await admin.post("/api/chair-accounts", { rows: [{ employeeNo: "E-78", name: "Zz One Dean", department: "Pharmacy", position: "dean" }] });
    assert.deepEqual([one.status, logOf(s)[0].detail], [200, "Created the account “e-78” (Dean, Pharmacy)"]);
  } finally { await s.close(); }
});

test("an upload's sheet of Deans and Program Chairs makes Deans from its Position column, in the same step as the data", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData(), rows = chairRows().map((x, k) => Object.assign(x, { position: k < 2 ? "Dean" : "Program Chair" }));
    const r = await admin.put("/api/data", { data: d, baseVersion: 0, makeChairs: rows });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.newAccounts.map(m => m.position), rows.map((x, k) => (k < 2 ? "Dean" : "Program Chair")));
    assert.deepEqual(DB.listAccounts(s.db).filter(a => SA.isScoped(a.role)).map(a => a.role), ["dean", "dean"].concat(Array(8).fill("chair")));
    assert.equal(logOf(s).find(e => /^Made accounts for/.test(e.detail)).detail, "Made accounts for 2 Deans and 8 Program Chairs");
    const bad = await admin.put("/api/data", { data: d, baseVersion: 1, makeChairs: [{ employeeNo: "E-5", name: "Zz", department: "Nursing", position: "Head" }] });
    assert.deepEqual([bad.status, bad.body.error], [400, "Deans and Program Chairs, row 1: The Position “Head” is not Dean or Program Chair. Write one of these, or leave it empty for a Program Chair."]);
    assert.equal(DB.dataVersion(s.db), 1, "nothing saved");
  } finally { await s.close(); }
});

test("the list of departments: the Administrator reads and changes it, nobody else; it is checked, logged and kept", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData();
    assert.equal((await client(s.url).get("/api/departments")).status, 401);
    assert.deepEqual((await admin.get("/api/departments")).body, { departments: JSON.parse(JSON.stringify(DEP.DEFAULT_DEPARTMENTS)), programs: [] });
    d.sections[0].program = "BSA"; d.sections[5].program = " bsit ";
    const version = DB.saveSchoolData(s.db, d);
    await addAccount(s, "faculty"); await addAccount(s, "chair", { fields: { department: "it" } });
    const chair = await signIn(s, "zz-chair", PW.chair), fac = await signIn(s, "zz-faculty", PW.faculty);
    for (const c of [chair, fac]) { assert.equal((await c.get("/api/departments")).status, 403); assert.equal((await c.put("/api/departments", { departments: TEN() })).status, 403); }
    assert.deepEqual((await admin.get("/api/departments")).body.programs, [{ program: "BSA", classes: 1, department: null }, { program: "BSCS", classes: 16, department: "it" }, { program: "BSIS", classes: 16, department: "it" }, { program: "BSIT", classes: 15, department: "it" }]);
    assert.deepEqual([DB.dataVersion(s.db), DB.getSetting(s.db, "departments", null)], [version, null]);
    // refused, with the reason
    const put = list => admin.put("/api/departments", { departments: list });
    const twice = TEN(); twice[1].programs.push("bsit"); assert.deepEqual([(await put(twice)).status, (await put(twice)).body.error], [400, "The program BSIT is in two departments (Information Technology and Nursing)."]);
    for (const bad of [null, [], "x", [{ name: "" }], [{ id: "a b", name: "A", programs: [] }], [{ id: "it", name: "A" }], [{ id: "it", name: "A", programs: [5] }], TEN().concat([null])]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
    let r = await put(TEN().filter(x => x.id !== "it"));
    assert.deepEqual([r.status, r.body.error], [400, "Information Technology cannot be removed: it has a Program Chair (zz-chair). Give that account another department first."]);
    assert.deepEqual([DB.dataVersion(s.db), DB.getSetting(s.db, "departments", null)], [version, null], "nothing saved");
    // a new one gets an id; a rename and new programs; one without a chair may go
    const list = TEN().filter(x => x.id !== "pt"); list[0].name = "  Computing  Studies"; list[7].programs = ["BSPharm ", "bspharm", ""]; list.push({ name: "Physical Education", programs: ["BPEd"] }, { name: "Nursing Science", programs: [] });
    r = await put(list);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.baseVersion, r.body.version], [version, version + 1], "with it the Administrator's own browser goes on: nobody else has saved");
    assert.deepEqual(r.body.departments.slice(-2), [{ id: "physical-education", name: "Physical Education", programs: ["BPEd"] }, { id: "nursing-science", name: "Nursing Science", programs: [] }]);
    assert.deepEqual([r.body.departments[0], r.body.departments[7].programs], [{ id: "it", name: "Computing Studies", programs: ["BSIT", "BSCS", "BSIS"] }, ["BSPharm"]]);
    assert.deepEqual((await admin.get("/api/departments")).body.departments, r.body.departments, "kept");
    assert.equal(DB.dataVersion(s.db), version + 1, "what a chair has on the screen is out of date");
    const line = logOf(s)[0]; assert.deepEqual([line.kind, line.who], ["Account", "zz-admin"]);
    assert.equal(line.detail, "Changed the departments: added Physical Education (BPEd), Nursing Science (no program); removed Physical Therapy; renamed Information Technology to Computing Studies; programs of Medical Technology: P-MEDTECH; Tourism Management: P-TOURISM; Nutrition and Dietetics: P-NUTRITION; Pharmacy: BSPharm; Radiologic Technology: P-RADTECH");
    r = await put(r.body.departments); assert.deepEqual([r.status, DB.dataVersion(s.db), logOf(s)[0].detail === line.detail], [200, version + 1, true], "the same list again changes nothing");
    assert.deepEqual([r.body.baseVersion, r.body.version], [version + 1, version + 1]);
    // somebody else changed it meanwhile
    r = await admin.put("/api/departments", { departments: TEN(), was: TEN() }); assert.deepEqual([r.status, r.body.error], [409, "The list of departments was changed meanwhile. The newest one is shown now: make the change again if it is still needed."]);
    assert.equal(r.body.departments.length, 11);
    // before anything is saved there is no copy to be out of date, and still no data
    const s2 = await startServer(); try { const a2 = await setUp(s2); const p = await a2.put("/api/departments", { departments: TEN() }); assert.deepEqual([p.status, p.body.baseVersion, p.body.version], [200, 0, 0]); assert.deepEqual((await a2.get("/api/data")).body, { data: null, version: 0 }); } finally { await s2.close(); }
    // a turned-off account of a chair counts as well: it may be turned on again
    DB.updateAccount(s.db, Object.assign({}, DB.findAccountByUsername(s.db, "zz-chair"), { disabled: true, department: "nursing-science" }));
    assert.equal((await put(list.slice(0, -1))).status, 400);
  } finally { await s.close(); }
});

test("EVERY DEPARTMENT: the chairs' accounts are made several at a time; each signs in once and must choose a password", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s);
    const r = await admin.post("/api/chair-accounts", { rows: chairRows() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const made = r.body.newAccounts; assert.equal(made.length, 10); assert.deepEqual(r.body.kept, []);
    for (const [k, d] of TEN().entries()) {
      const m = made[k];
      assert.deepEqual(Object.keys(m).sort(), ["department", "idNumber", "name", "password", "position", "username"]); assert.match(m.password, TEMP);
      assert.deepEqual([m.name, m.username, m.idNumber, m.department, m.position], ["Zz Dean " + d.name, "2026-c" + k, "2026/C" + k, d.name, "Program Chair"], "no Position: a Program Chair");
      const a = DB.findAccountByUsername(s.db, m.username); assert.deepEqual([a.role, a.department, a.facultyName, a.mustChangePassword, a.disabled], ["chair", d.id, null, true, false]);
      const c = await signIn(s, m.username, m.password); assert.equal((await c.get("/api/data")).status, 403, "first their own password");
      assert.equal((await c.post("/api/me/password", { next: "zz-own-pass-" + k })).status, 200);
      assert.equal((await c.get("/api/session")).body.account.department, d.id);
      assert.ok(!everything(s.db).includes(m.password), "no readable password is kept");
    }
    assert.deepEqual([logOf(s).filter(e => /^Made accounts for 10 Program Chairs$/.test(e.detail)).map(e => [e.kind, e.who])], [[["Account", "zz-admin"]]]);
    assert.ok(r.body.accounts.filter(a => a.role === "chair").length === 10, "with the new account list");
    // again: nobody twice, and whoever is there stays as they are
    const was = JSON.stringify(DB.listAccounts(s.db)), again = await admin.post("/api/chair-accounts", { rows: chairRows().map((x, k) => (k === 3 ? Object.assign(x, { department: "Pharmacy" }) : x)) });
    assert.deepEqual([again.status, again.body.newAccounts, JSON.stringify(DB.listAccounts(s.db)) === was], [200, [], true]);
    assert.deepEqual(again.body.kept.map(x => [x.username, x.differs]), TEN().map((d, k) => ["2026-c" + k, k === 3]), "and it is said whose department is another one in the file");
    // one more only
    const one = await admin.post("/api/chair-accounts", { rows: chairRows().concat([{ employeeNo: "2026/C99", name: "Zz Second Dean", department: " nursing " }]) });
    assert.deepEqual([one.status, one.body.newAccounts.map(m => m.username), one.body.kept.length, DB.findAccountByUsername(s.db, "2026-c99").department], [200, ["2026-c99"], 10, "nursing"], "a department may have two");
    assert.equal(logOf(s)[0].detail, "Created the account “2026-c99” (Program Chair, Nursing)");
  } finally { await s.close(); }
});

test("a Dean's or Program Chair's name in parts (panel item 1): stored, edited, listed, and from the sheet; a Super Admin keeps one name", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), parts = a => [a.name, a.lastName, a.firstName, a.middleName].join("|");
    let r = await admin.post("/api/accounts", { lastName: "Zz Dela Cruz", firstName: "Ana", middleName: "Lopez", username: "2026-0101", role: "dean", department: "it", password: "zz-temp-pass-1" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(parts(r.body.account), "Ana Lopez Zz Dela Cruz|Zz Dela Cruz|Ana|Lopez", "built First Middle Last, the parts sent to the browser");
    const id = r.body.account.id;
    assert.equal(parts(DB.findAccountById(s.db, id)), "Ana Lopez Zz Dela Cruz|Zz Dela Cruz|Ana|Lopez", "stored in the database");
    assert.equal(parts((await admin.get("/api/accounts")).body.accounts.find(a => a.id === id)), "Ana Lopez Zz Dela Cruz|Zz Dela Cruz|Ana|Lopez");
    r = await admin.put("/api/accounts/" + id, { lastName: "Zz Ramos", firstName: "Ana", role: "dean", department: "it" });
    assert.equal(parts(r.body.account), "Ana Zz Ramos|Zz Ramos|Ana|", "edited; the middle name removed");
    assert.equal((await admin.put("/api/accounts/" + id, { lastName: "", firstName: "Ana", role: "dean" })).body.error, "Enter the person's last name.");
    r = await admin.put("/api/accounts/" + id, { name: "Ana Zz Ramos", role: "admin" });
    assert.equal(parts(DB.findAccountById(s.db, id)), "Ana Zz Ramos|||", "made a Super Admin: the name stays, in one piece");
    r = await admin.post("/api/accounts", { name: "Zz Whole Name", username: "2026-0102", role: "chair", department: "it", password: "zz-temp-pass-1" });
    assert.equal(parts(r.body.account), "Zz Whole Name|||", "one whole name is still taken, as before");
    r = await admin.post("/api/chair-accounts", { rows: [{ employeeNo: "2026-0103", lastName: "Zz Reyes", firstName: "Jun", department: "Information Technology", position: "Program Chair" }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(parts(DB.findAccountByUsername(s.db, "2026-0103")), "Jun Zz Reyes|Zz Reyes|Jun|", "from the Deans and Program Chairs sheet");
    assert.equal(r.body.newAccounts[0].name, "Jun Zz Reyes");
    r = await admin.post("/api/chair-accounts", { rows: [{ employeeNo: "2026-0104", lastName: "Zz Lim", firstName: "", department: "Information Technology" }] });
    assert.equal(r.body.errors[0].message, "The First name is missing.");
  } finally { await s.close(); }
});

test("chairs' accounts several at a time: one clear error per bad row, and one bad row stops all of them", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), was = () => JSON.stringify(DB.listAccounts(s.db));
    await addAccount(s, "faculty", { facultyName: "Ana Cruz", suffix: "-ana" }); await addAccount(s, "chair", { fields: { department: "it" } });
    const before = was(), good = chairRows();
    const bad = [
      [{ employeeNo: "", name: "Zz A", department: "Nursing" }, "The Employee No. is missing."],
      [{ employeeNo: "12", name: "Zz B", department: "Nursing" }, "The Employee No. “12” cannot be a username: it needs 3 to 32 letters or numbers."],
      [{ employeeNo: "E-100", name: " ", department: "Nursing" }, "The Name is missing."],
      [{ employeeNo: "E-101", name: "x".repeat(81), department: "Nursing" }, "The name can have at most 80 characters."],
      [{ employeeNo: "E-102", name: "Zz C", department: "" }, "The Department is missing."],
      [{ employeeNo: "E-103", name: "Zz D", department: "Nursng" }, "The Department “Nursng” is not in the list of departments."],
      [{ employeeNo: "2026/C0", name: "Zz E", department: "Nursing" }, "The Employee No. “2026/C0” is also in another row."],
      [{ employeeNo: "ZZ-FACULTY-ANA", name: "Ana Cruz", department: "Nursing" }, "The Employee No. “ZZ-FACULTY-ANA” is already the username of Zz faculty (Faculty Member). Change that account's role on the Accounts page instead."],
      [{ employeeNo: "zz-admin", name: "Zz F", department: "Nursing" }, "The Employee No. “zz-admin” is already the username of Zz Admin (Super Admin). Change that account's role on the Accounts page instead."],
      [{ employeeNo: "", name: "", department: "" }, "The Employee No. is missing."],                                       // three things wrong: one error
      [{ employeeNo: 7, name: ["x"], department: {} }, "The row is damaged."], [null, "The row is damaged."], ["x", "The row is damaged."],
    ];
    for (const [row, message] of bad) {
      const r = await admin.post("/api/chair-accounts", { rows: good.concat([row]) });
      assert.deepEqual([r.status, r.body.errors], [400, [{ row: 11, message }]], JSON.stringify(row)); assert.equal(was(), before, "nobody was made");
    }
    const all = await admin.post("/api/chair-accounts", { rows: good.concat(bad.map(x => x[0])) });
    assert.deepEqual([all.status, all.body.error, all.body.errors], [400, "13 rows have an error, so no account was made.", bad.map((x, k) => ({ row: 11 + k, message: x[1] }))], "exactly one for each");
    assert.equal(was(), before); assert.ok(!logOf(s).some(e => /Department Chair/.test(e.detail)));
    for (const rows of [undefined, "x", {}, []]) assert.equal((await admin.post("/api/chair-accounts", { rows })).status, 400, typeof rows);
    const many = await admin.post("/api/chair-accounts", { rows: Array.from({ length: 501 }, () => good[0]) }); assert.deepEqual([many.status, many.body.error, many.body.errors], [400, "Say which Deans and Program Chairs need an account (at most 500).", undefined]);
    // not for a chair or a teacher, and not without signing in
    for (const c of [await signIn(s, "zz-chair", PW.chair), await signIn(s, "zz-faculty-ana", PW.faculty)]) assert.equal((await c.post("/api/chair-accounts", { rows: good })).status, 403);
    assert.equal((await client(s.url).post("/api/chair-accounts", { rows: good })).status, 401); assert.equal(was(), before);
    // an account made meanwhile (while the passwords were made) stops it as well
    let r = await whileHashing(() => addAccount(s, "admin", { suffix: "x", fields: { username: "2026-c4" } }), () => admin.post("/api/chair-accounts", { rows: good }));
    assert.equal(r.status, 409); assert.ok(!DB.findAccountByUsername(s.db, "2026-c0"));
    // a list without one of the departments
    assert.equal((await admin.put("/api/departments", { departments: TEN().filter(d => d.id !== "pt") })).status, 200);
    r = await admin.post("/api/chair-accounts", { rows: good.filter((x, k) => k !== 4) }); assert.deepEqual(r.body.errors, [{ row: 8, message: "The Department “Physical Therapy” is not in the list of departments." }]);
  } finally { await s.close(); }
});

test("the rules of departments.js are served to the browser", async () => {
  const s = await startServer();
  try { const r = await raw(s.url, "GET", "/departments.js"); assert.equal(r.status, 200); assert.match(r.text, /SchedDepartments/); } finally { await s.close(); }
});

test("EVERY DEPARTMENT: an upload makes the chairs of the workbook in the same step as the data; one bad row stops both", async () => {
  const s = await startServer();
  try {
    const admin = await setUp(s), d = richData(); await addAccount(s, "chair", { fields: { department: "it" } });
    const chair = await signIn(s, "zz-chair", PW.chair), was = usernames(s);
    let r = await admin.put("/api/data", { data: d, baseVersion: 0, makeChairs: chairRows().concat([{ employeeNo: "E-1", name: "Zz", department: "x" }]) });
    assert.deepEqual([r.status, r.body.error], [400, "Deans and Program Chairs, row 11: The Department “x” is not in the list of departments."]);
    assert.deepEqual([DB.dataVersion(s.db), usernames(s)], [0, was], "nothing was saved");
    r = await admin.put("/api/data", { data: d, baseVersion: 0, makeChairs: chairRows(), makeAccounts: "all" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const chairs = r.body.newAccounts.filter(m => m.department);
    assert.deepEqual(chairs.map(m => [m.username, m.department]), TEN().map((x, k) => ["2026-c" + k, x.name])); assert.equal(r.body.newAccounts.length, 10 + d.faculty.length);
    for (const [k, x] of TEN().entries()) assert.equal(DB.findAccountByUsername(s.db, "2026-c" + k).department, x.id);
    assert.equal((await signIn(s, "2026-c5", chairs[5].password)).cookie.length > 0, true);
    // an employee number that is a teacher's ID number: the teacher's account comes first, so the row is refused
    const taken = DB.listAccounts(s.db).length;
    r = await admin.put("/api/data", { data: d, baseVersion: 1, makeChairs: [{ employeeNo: d.faculty[3].idNumber, name: d.faculty[3].name, department: "Nursing" }] });
    assert.equal(r.status, 400); assert.match(r.body.error, /^Deans and Program Chairs, row 1: The Employee No\. “2026-0004” is already the username of /);
    // a dean who also teaches, both in one upload: one account, the Chair's. The number of somebody else is refused.
    const s2 = await startServer();
    try {
      const a2 = await setUp(s2), dean = d.faculty[3];
      r = await a2.put("/api/data", { data: d, baseVersion: 0, makeAccounts: "all", makeChairs: [{ employeeNo: dean.idNumber, name: "Zz Dean", department: "Nursing" }] });
      assert.deepEqual([r.status, r.body.error], [400, "Deans and Program Chairs, row 1: The Employee No. “2026-0004” is the ID number of the teacher " + dean.name + "."]); assert.deepEqual([DB.dataVersion(s2.db), usernames(s2)], [0, ["zz-admin"]]);
      r = await a2.put("/api/data", { data: d, baseVersion: 0, makeAccounts: "all", makeChairs: [{ employeeNo: dean.idNumber, name: " " + dean.name.toUpperCase(), department: "Nursing" }] });
      assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.newAccounts.length, d.faculty.length);
      assert.deepEqual([DB.findAccountByUsername(s2.db, "2026-0004").role, DB.listAccounts(s2.db).filter(a => SA.canonicalName(a.name) === SA.canonicalName(dean.name)).length], ["chair", 1]);
    } finally { await s2.close(); }
    // not by a chair
    r = await chair.put("/api/data", { data: d, baseVersion: 1, makeChairs: chairRows() }); assert.equal(r.status, 403);
    assert.equal(DB.listAccounts(s.db).length, taken);
  } finally { await s.close(); }
});

// ---------------- 5d. What a Department Chair gets and may change (server/api-data.js) ----------------
// A server with the school of ten departments saved, the Administrator and the chair of every department signed in.
async function schoolServer(change) {
  const s = await startServer(), admin = await setUp(s), school = TD.school(), chairs = {};
  if (change) change(school);
  assert.equal(SD.checkData(school.data), null);
  assert.equal((await admin.put("/api/departments", { departments: school.depts })).status, 200);
  DB.saveSchoolData(s.db, school.data);
  for (const d of school.depts) { await addAccount(s, "chair", { suffix: "-" + d.id, fields: { department: d.id } }); chairs[d.id] = await signIn(s, "zz-chair-" + d.id, PW.chair); }
  const stored = () => DB.loadSchoolData(s.db).data, version = () => DB.dataVersion(s.db);
  const put = (id, data, extra) => chairs[id].put("/api/data", Object.assign({ data, baseVersion: version() }, extra));
  const copyOf = async id => (await chairs[id].get("/api/data")).body.data;
  const refusals = () => logOf(s).filter(e => e.kind === "Refused");
  return Object.assign(school, { s, admin, chairs, stored, version, put, copyOf, refusals });
}
// Whatever names another department's class, teacher, section, request or notice.
const tokensOf = id => ["Own_" + id + "_", "C_" + id + "_", "G_" + id + "_", "N_" + id + "_", "Sec_" + id + "_", "Subject_" + id + "_", "\"Notice_" + id + "\"", "\"Area_" + id + "\""];

test("EVERY DEPARTMENT: the workbook roster is not in a chair's copy, and a chair's save keeps the school's roster (2026-12-15)", async () => {
  const roster = [
    { name: "Roster One", lastName: "One", firstName: "Roster", idNumber: "ID_ROSTER_ONE", specializations: ["Programming"],
      employmentStatus: "Full-time", preferredDays: ["Mon"], unavailableSlotIds: [0], preferredTimeSlotIds: [1], teachingTimes: ["Morning"] },
    { name: "Roster Whole Two", specializations: ["Accounting"], preferredDays: E.DAYS, unavailableSlotIds: [], preferredTimeSlotIds: [], teachingTimes: [] },
  ];
  const w = await schoolServer(school => { school.data.facultyRoster = roster; });
  try {
    for (const d of w.depts) {
      const r = await w.chairs[d.id].get("/api/data");
      assert.equal(r.status, 200);
      assert.ok(!("facultyRoster" in r.body.data), d.id + ": no roster in the chair's copy");
      const text = JSON.stringify(r.body);
      assert.ok(!text.includes("Roster One") && !text.includes("ID_ROSTER_ONE") && !text.includes("Roster Whole Two"), d.id + ": no roster names or IDs sent");
      const p = await w.put(d.id, r.body.data);
      assert.equal(p.status, 200, d.id + ": " + JSON.stringify(p.body));
    }
    assert.deepEqual(w.stored().facultyRoster, roster, "every chair's save keeps the school's roster");
    assert.ok(!("facultyRoster" in DEP.forChair(w.stored(), w.depts, w.depts[0].id)), "forChair builds no roster");
    assert.deepEqual((await w.admin.get("/api/data")).body.data.facultyRoster, roster, "the Super Admin still reads it");
    assert.deepEqual(w.refusals(), [], "nothing refused");
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: a teacher stored as Contractual is read as Part-time, and every Program Chair can still save", async () => {
  const w = await schoolServer(school => school.data.faculty.forEach(f => { f.employmentStatus = "Contractual"; }));
  try {
    assert.ok(w.data.faculty.length > 0 && DB.loadSchoolData(w.s.db).data.faculty.every(f => f.employmentStatus === "Part-time"), "read as Part-time");
    assert.ok((await w.admin.get("/api/data")).body.data.faculty.every(f => f.employmentStatus === "Part-time"), "the Super Admin's data");
    for (const d of w.depts) {
      const copy = await w.copyOf(d.id);
      assert.ok(copy.faculty.some(f => f.shared), d.id + ": has shared teachers");
      copy.faculty.forEach(f => { f.employmentStatus = SD.employmentStatusOf(f.employmentStatus); });   // as the browser does when it opens data
      const r = await w.put(d.id, copy);
      assert.equal(r.status, 200, d.id + ": " + JSON.stringify(r.body));
    }
    assert.deepEqual(w.refusals(), [], "nothing refused");
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: GET /api/data gives its chair only that department, and the Administrator everything", async () => {
  const w = await schoolServer();
  try {
    const seen = [];
    for (const d of w.depts) {
      const r = await w.chairs[d.id].get("/api/data"), text = JSON.stringify(r.body), c = r.body.data;
      assert.deepEqual([r.status, r.body.version], [200, w.version()]);
      assert.deepEqual(c.sections.map(x => x.id), w.of(d.id).classes.map(x => x.id), "exactly its classes"); assert.equal(c.result.genes.length, 6);
      assert.deepEqual(canon(c), canon(DEP.forChair(w.stored(), w.depts, d.id)));
      for (const o of w.depts.map(x => x.id).filter(x => x !== d.id).concat("none", "noprogram", "nobody")) for (const t of tokensOf(o)) assert.ok(!text.includes(t), d.id + " must not receive " + t);
      for (const t of ["ID_Shared", "Rank_Shared", "Notice_shared", "Activity_x", "System_notice", "school.xlsx", "\"NONE\""]) assert.ok(!text.includes(t), d.id + " must not receive " + t);
      for (const t of ["C_" + d.id + "_1", "Own_" + d.id + "_2", "Notice_" + d.id, "News_all", "Shared GE A", "Lab 3"]) assert.ok(text.includes(t), d.id + " must receive " + t);
      assert.ok(c.busy.length > 20 && c.busy.every(b => Object.keys(b).sort().join() === "facultyId,halves,roomId,slotId,units"));
      assert.deepEqual(c.department, { id: d.id, name: d.name, programs: d.programs });
      seen.push(...c.sections.map(x => x.id));
    }
    assert.equal(new Set(seen).size, 60); assert.equal(seen.length, 60, "no class is in two departments");
    assert.deepEqual(canon((await w.admin.get("/api/data")).body.data), canon(w.stored()), "everything");
    assert.equal((await w.admin.get("/api/data")).body.data.sections.length, 62);
    assert.equal(w.refusals().length, 0);
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: a Dean gets and may change exactly what its Program Chair does, and nothing of another department", async () => {
  const w = await schoolServer();
  try {
    for (const [k, d] of w.depts.entries()) {
      await addAccount(w.s, "dean", { suffix: "-" + d.id, fields: { department: d.id } });
      const dean = await signIn(w.s, "zz-dean-" + d.id, PW.dean), mine = await dean.get("/api/data");
      assert.equal(mine.status, 200);
      assert.deepEqual(canon(mine.body.data), canon((await w.chairs[d.id].get("/api/data")).body.data), d.id + ": the same copy as the Program Chair's");
      const x = mine.body.data; x.sections[0].subjectName = "Named by the Dean of " + d.id;
      const r = await dean.put("/api/data", { data: x, baseVersion: w.version() });
      assert.equal(r.status, 200, d.id + " " + JSON.stringify(r.body));
      assert.equal(w.stored().sections.find(y => y.id === x.sections[0].id).subjectName, "Named by the Dean of " + d.id);
      // another department's class or teacher: refused and logged, as for a Program Chair
      const o = w.depts[(k + 1) % w.depts.length], [t1] = w.of(o.id).teachers, open = (await dean.get("/api/data")).body.data;
      for (const change of [y => { y.sections[0].program = o.programs[0]; }, y => { y.result.genes[0].facultyId = t1.id; }]) {
        const y = clone(open); change(y); const p = await dean.put("/api/data", { data: y, baseVersion: w.version() });
        assert.deepEqual([p.status, p.body.outsideDepartment], [403, true], d.id + " reached " + o.id);
        assert.deepEqual([logOf(w.s)[0].kind, logOf(w.s)[0].who], ["Refused", "zz-dean-" + d.id]);
      }
    }
    // without a department: an empty copy, and no save
    await addAccount(w.s, "dean", { suffix: "-none", fields: { department: null } });
    const lost = await signIn(w.s, "zz-dean-none", PW.dean), r = await lost.get("/api/data");
    assert.deepEqual([r.status, r.body.data.department, r.body.data.sections.length, r.body.data.faculty.length, r.body.data.result], [200, null, 0, 0, null]);
    const p = await lost.put("/api/data", { data: w.stored(), baseVersion: w.version() });
    assert.deepEqual([p.status, p.body.error], [403, "Your account has no department yet. Ask a Super Admin to set it on the Accounts page."]);
  } finally { await w.s.close(); }
});

test("a chair without a department, or with one that is not in the list, gets no data and saves nothing", async () => {
  const w = await schoolServer();
  try {
    const was = JSON.stringify(w.stored()), full = w.stored();
    for (const [k, department] of [null, "nothing", "IT", "__proto__", ""].entries()) {
      await addAccount(w.s, "chair", { suffix: "-x" + k, fields: { department } });
      const c = await signIn(w.s, "zz-chair-x" + k, PW.chair), r = await c.get("/api/data");
      assert.equal(r.status, 200);
      assert.deepEqual([r.body.data.department, ["faculty", "rooms", "sections", "notifications", "scheduleHistory", "activityLog", "busy"].map(x => r.body.data[x].length), r.body.data.result], [null, [0, 0, 0, 0, 0, 0, 0], null]);
      for (const data of [r.body.data, full, DEP.forChair(full, w.depts, "it")]) {
        const p = await c.put("/api/data", { data, baseVersion: w.version() });
        assert.deepEqual([p.status, p.body.error], [403, "Your account has no department yet. Ask a Super Admin to set it on the Accounts page."]);
      }
      assert.equal((await c.post("/api/notifications/read", { all: true })).status, 200);
      assert.deepEqual(DB.readIdsOf(w.s.db, DB.findAccountByUsername(w.s.db, "zz-chair-x" + k).id), []);
    }
    assert.equal(JSON.stringify(w.stored()), was);
    assert.equal(w.refusals().length, 5 * 3, "each is in the security log");
    // nothing saved yet: no sample either
    const s2 = await startServer();
    try { await setUp(s2); await addAccount(s2, "chair", { fields: { department: "it" } }); const r = await (await signIn(s2, "zz-chair", PW.chair)).get("/api/data"); assert.deepEqual([r.body.version, r.body.data.sections.length, r.body.data.department.id], [0, 0, "it"]);
      assert.equal((await (await signIn(s2, "zz-chair", PW.chair)).put("/api/data", { data: DEP.forChair(full, w.depts, "it"), baseVersion: 0 })).status, 403); assert.equal(DB.dataVersion(s2.db), 0); } finally { await s2.close(); }
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: PUT /api/data merges what its chair changes into the full data, and a partial copy never wipes the rest", async () => {
  const w = await schoolServer();
  try {
    for (const d of w.depts) {
      const before = w.stored(), x = await w.copyOf(d.id), [t1, t2] = w.of(d.id).teachers, first = x.sections[0].id, at = before.sections.findIndex(y => y.id === first);
      x.sections[0].subjectName = "New name of " + d.id; Object.assign(x.faculty.find(f => f.id === t1.id), { employmentStatus: "Part-time", maxUnits: E.MAX_HOURS["Part-time"] });
      x.sections.push(Object.assign({}, x.sections[0], { id: 90000 + at, subjectCode: "NEW_" + d.id })); x.faculty.push(Object.assign({}, x.faculty.find(f => f.id === t2.id), { id: 91000 + at, name: "New teacher of " + d.id, idNumber: "NEW_" + d.id }));
      x.notifications.unshift({ id: "note-" + d.id, message: "News of " + d.id, timestamp: new Date(0).toISOString(), readBy: [], audience: "all" }); x.activityLog.unshift({ id: "act-" + d.id, kind: "Export", detail: "x", timestamp: new Date(0).toISOString() });
      const free = E.buildTimeSlots().find(t => !before.result.genes.some((g, i) => g.slotId === t.id && (g.facultyId === x.result.genes[0].facultyId || before.sections[i].sectionName === x.sections[0].sectionName))).id; x.result.genes[0] = Object.assign({}, x.result.genes[0], { slotId: free });
      const r = await w.put(d.id, x, { audit: { kind: "Schedule", detail: "Moved a class" } });
      assert.equal(r.status, 200, d.id + " " + JSON.stringify(r.body)); assert.equal(r.body.version, w.version()); assert.deepEqual(Object.keys(r.body), ["version"]);
      const want = clone(before), after = w.stored();
      Object.assign(want.sections[at], { subjectName: "New name of " + d.id }); Object.assign(want.faculty.find(f => f.id === t1.id), { employmentStatus: "Part-time", maxUnits: E.MAX_HOURS["Part-time"] });
      want.sections.push(x.sections[6]); want.faculty.push(x.faculty[x.faculty.length - 1]); want.notifications.unshift(x.notifications[0]); want.activityLog.unshift(x.activityLog[0]); want.result.genes[at] = x.result.genes[0];
      Object.assign(want.result, { approvalStatus: "Pending Review", violations: E.countViolations(want.faculty, want.rooms, want.sections, E.buildTimeSlots(), want.result.genes), fitness: E.fitness(want.faculty, want.rooms, want.sections, E.buildTimeSlots(), want.result.genes) });
      want.result.feasible = want.result.violations.total === 0; want.scheduleHistory[0] = want.result;
      assert.deepEqual(canon(after), canon(want), d.id + ": exactly that, and nothing else");
      assert.deepEqual([logOf(w.s)[0].kind, logOf(w.s)[0].who, logOf(w.s)[0].detail], ["Schedule", "zz-chair-" + d.id, "Moved a class"]);
      // a deletion is declared, and takes only its own
      const y = await w.copyOf(d.id); y.sections.splice(1, 1); y.result.genes.splice(1, 1); y.faculty = y.faculty.filter(f => f.id !== 91000 + at);
      const gone = x.sections[1].id, k = after.sections.findIndex(q => q.id === gone), del = await w.put(d.id, y, { removed: { sections: [gone], faculty: [91000 + at] } });
      assert.equal(del.status, 200, JSON.stringify(del.body)); const left = w.stored();
      assert.deepEqual([left.sections.length, left.faculty.length, left.scheduleHistory.map(h => h.genes.length)], [after.sections.length - 1, after.faculty.length - 1, after.scheduleHistory.map(h => h.genes.length - 1)]);
      assert.deepEqual(canon(left.result.genes), canon(after.result.genes.filter((g, i) => i !== k)));
    }
    assert.equal((await w.admin.get("/api/data")).body.data.sections.length, 62); assert.equal(w.refusals().length, 0);
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: an incomplete copy is out of date (409), never a deletion, and no refusal is logged; an older version is refused", async () => {
  const w = await schoolServer();
  try {
    const was = JSON.stringify(w.stored());
    for (const d of w.depts) {
      for (const cut of [x => { x.sections.pop(); x.result.genes.pop(); }, x => { x.faculty = []; }, x => { x.sections = []; x.result.genes = []; x.faculty = []; }, x => { x.faculty = x.faculty.filter(f => !f.shared); }]) {
        const x = await w.copyOf(d.id); cut(x); const r = await w.put(d.id, x);
        assert.equal(r.status, 409, d.id); assert.match(r.body.error, /Someone else saved changes/); assert.equal(r.body.version, w.version());
      }
      const x = await w.copyOf(d.id), r = await w.chairs[d.id].put("/api/data", { data: x, baseVersion: w.version() - 1 }); assert.equal(r.status, 409);
      assert.equal((await w.put(d.id, Object.assign({}, x, { sections: "x" }))).status, 400); assert.equal((await w.put(d.id, undefined)).status, 400);
    }
    assert.equal(JSON.stringify(w.stored()), was); assert.equal(w.refusals().length, 0);
    // two chairs: the second loads the newest and does it again; both changes are there
    const a = await w.copyOf("it"), b = await w.copyOf("nursing"), v = w.version(); a.sections[0].subjectName = "From IT"; b.sections[0].subjectName = "From Nursing";
    assert.equal((await w.chairs.it.put("/api/data", { data: a, baseVersion: v })).status, 200); assert.equal((await w.chairs.nursing.put("/api/data", { data: b, baseVersion: v })).status, 409);
    const b2 = await w.copyOf("nursing"); b2.sections[0].subjectName = "From Nursing"; assert.equal((await w.put("nursing", b2)).status, 200);
    assert.deepEqual(["it", "nursing"].map(id => w.stored().sections.find(x => x.id === w.of(id).classes[0].id).subjectName), ["From IT", "From Nursing"]);
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT, every other one: its chair cannot reach it through the API; each refusal is logged, and nothing is saved", async () => {
  const w = await schoolServer();
  try {
    const was = JSON.stringify(w.stored()), full = w.stored(), v = w.version(); let n = 0;
    for (const d of w.depts) {
      const open = await w.copyOf(d.id), own = open.faculty.find(f => !f.shared);
      for (const o of w.depts.filter(x => x.id !== d.id)) {
        const other = w.of(o.id), theirs = DEP.forChair(full, w.depts, o.id), [t1] = other.teachers, c1 = full.sections.find(x => x.id === other.classes[0].id);
        const tries = [x => Object.assign(x, theirs), x => { x.sections.push(clone(c1)); x.result.genes.push({ facultyId: -1, roomId: -1, slotId: -1 }); }, x => { x.sections[0].program = o.programs[0]; }, x => { x.result.genes[0].facultyId = t1.id; },
          x => { x.faculty.push(Object.assign(clone(full.faculty.find(f => f.id === t1.id)), { maxUnits: 1 })); }, x => { x.faculty.find(f => f.id === own.id).name = t1.name; },
          x => { x.notifications.unshift({ id: "x", message: "x", readBy: [], facultyId: t1.id }); }];
        for (const [k, change] of tries.entries()) {
          const x = clone(open); change(x); const r = await w.put(d.id, x, { audit: { kind: "Schedule", detail: "Not to be logged" } }); n++;
          assert.ok(k ? r.status === 403 : [403, 409].includes(r.status), d.id + " reached " + o.id + " by way " + k + ": " + r.status);
          if (r.status === 403) { assert.equal(r.body.outsideDepartment, true); const line = logOf(w.s)[0]; assert.deepEqual([line.kind, line.who, line.detail], ["Refused", "zz-chair-" + d.id, "A save outside the department (" + d.name + "): " + r.body.error]); }
        }
        for (const extra of [{ removed: { sections: [c1.id] } }, { removed: { faculty: [t1.id] } }, { renamed: [{ from: t1.name, to: own.name }] }]) { const r = await w.put(d.id, clone(open), extra); n++; assert.equal(r.status, 403, JSON.stringify(extra)); }
        assert.deepEqual([logOf(w.s)[0].kind, logOf(w.s)[0].who], ["Refused", "zz-chair-" + d.id]);
      }
    }
    assert.equal(JSON.stringify(w.stored()), was); assert.equal(w.version(), v); assert.ok(!logOf(w.s).some(e => e.detail === "Not to be logged"));
    assert.equal(n, 90 * 10);
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: the whole school's data, the rooms, the approval and a new schedule are not its chair's to save", async () => {
  const w = await schoolServer();
  try {
    const was = JSON.stringify(w.stored()), full = w.stored();
    for (const d of w.depts) {
      const open = await w.copyOf(d.id), refused = async (what, data, extra) => { const before = w.refusals().length, r = await w.put(d.id, data, extra); assert.equal(r.status, 403, d.id + ": " + what + " " + JSON.stringify(r.body)); assert.equal(w.refusals().length - before, 1, what + ": logged"); };
      await refused("all of the data, as if restoring a backup", full, { lock: { kind: "restore" } }); await refused("all of it, without a schedule", Object.assign({}, full, { result: null, scheduleHistory: [] }));
      const change = f => { const x = clone(open); f(x); return x; };
      await refused("a room", change(x => { x.rooms[0].capacity = 1; })); await refused("approving", change(x => { x.result.approvalStatus = "Approved"; })); await refused("rejecting", change(x => { x.result.approvalStatus = "Rejected"; }));
      await refused("clearing", change(x => { x.result = null; })); await refused("a shared teacher", change(x => { x.faculty.find(f => f.shared).maxUnits = 3; }));
      const b = open.busy.find(y => y.facultyId >= 0); await refused("a shared teacher at a time they teach elsewhere", change(x => { x.result.genes[2] = { facultyId: b.facultyId, roomId: -2, slotId: b.slotId }; }));
      const lab = open.busy.find(y => y.roomId >= 0); await refused("a laboratory in use", change(x => { x.result.genes[1] = Object.assign({}, x.result.genes[1], { roomId: lab.roomId, slotId: lab.slotId }); }));
      await refused("an older version", change(x => { x.result.id = 0; }));
      // what is not the department's is taken from the school's data, whatever the copy says
      const r = await w.put(d.id, Object.assign({}, open, { scheduleHistory: [], activityLog: [], chairDept: "x", datasetKind: "standard", datasetInfo: null, sampleChosen: true, busy: [], department: null })); assert.equal(r.status, 200);
      assert.equal(JSON.stringify(w.stored()), was, "nothing changed");
      for (const p of ["/api/accounts", "/api/departments", "/api/security-log"]) assert.equal((await w.chairs[d.id].get(p)).status, 403, p);
      for (const p of ["/api/chair-accounts", "/api/teacher-accounts", "/api/accounts"]) assert.equal((await w.chairs[d.id].post(p, { rows: [] })).status, 403, p);
    }
    // generating: there is no schedule yet
    DB.saveSchoolData(w.s.db, Object.assign({}, full, { result: null, scheduleHistory: [] }));
    for (const d of w.depts) { const x = await w.copyOf(d.id); x.result = DEP.forChair(full, w.depts, d.id).result; const r = await w.put(d.id, x); assert.deepEqual([r.status, r.body.error], [403, "Only a Super Admin can generate a schedule."]); }
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: its chair marks only the notices they see", async () => {
  const w = await schoolServer();
  try {
    for (const d of w.depts) {
      const c = w.chairs[d.id], id = DB.findAccountByUsername(w.s.db, "zz-chair-" + d.id).id, seen = (await w.copyOf(d.id)).notifications.map(n => n.id);
      assert.equal((await c.post("/api/notifications/read", { ids: w.stored().notifications.map(n => n.id) })).status, 200); assert.deepEqual(DB.readIdsOf(w.s.db, id).sort(), seen.sort());
      assert.ok((await w.copyOf(d.id)).notifications.every(n => n.readBy.join() === id), "read by them");
    }
    assert.equal(w.refusals().length, 0);
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: on a locked schedule its chair changes their own classes when they say which; it stays approved by the Administrator", async () => {
  const w = await schoolServer(x => Object.assign(x.data.result, { approvalStatus: "Approved", approvedBy: "The Administrator", approvedAt: "2026-12-01T00:00:00.000Z" }));
  try {
    for (const d of w.depts) {
      const x = await w.copyOf(d.id), g = x.result.genes[0], all = w.stored(), free = E.buildTimeSlots().find(t => !all.result.genes.some((q, i) => q.slotId === t.id && (q.facultyId === g.facultyId || all.sections[i].sectionName === x.sections[0].sectionName))).id;
      x.result.genes[0] = Object.assign({}, g, { slotId: free }); Object.assign(x.result, { id: 5000 + x.sections[0].id, kind: "update", generatedAt: "2026-12-02T00:00:00.000Z" });
      let r = await w.put(d.id, x); assert.deepEqual([r.status, r.body.scheduleLocked], [403, true], "not declared");
      r = await w.put(d.id, x, { lock: { kind: "change", subjects: [x.sections[1].id] } }); assert.equal(r.status, 403, "another one declared");
      const open = await w.copyOf(d.id); open.result.approvalStatus = "Pending Review"; r = await w.put(d.id, open, { lock: { kind: "unlock" } }); assert.deepEqual([r.status, r.body.error], [403, "Only a Super Admin can unlock an approved schedule."]);
      r = await w.put(d.id, x, { lock: { kind: "change", subjects: [x.sections[0].id] } }); assert.equal(r.status, 200, JSON.stringify(r.body));
      const now = w.stored(); assert.deepEqual([now.result.approvalStatus, now.result.approvedBy, now.result.id, now.scheduleHistory[0].id], ["Approved", "The Administrator", x.result.id, x.result.id]); assert.equal(now.result.genes[now.sections.findIndex(y => y.id === x.sections[0].id)].slotId, free);
      assert.deepEqual([logOf(w.s)[0].kind, logOf(w.s)[0].detail, logOf(w.s)[0].who], ["Schedule", "Changed the locked schedule: 1 class", "zz-chair-" + d.id]);
      const o = w.depts.find(y => y.id !== d.id), away = await w.copyOf(d.id); away.result.genes[2] = Object.assign({}, away.result.genes[2], { facultyId: w.of(o.id).teachers[0].id }); r = await w.put(d.id, away, { lock: { kind: "change", subjects: [away.sections[2].id, w.of(o.id).classes[0].id] } }); assert.deepEqual([r.status, r.body.outsideDepartment], [403, true]);
    }
  } finally { await w.s.close(); }
});

test("EVERY DEPARTMENT: a renamed teacher's account follows, worked out by the server; nobody else's account can be taken along", async () => {
  const w = await schoolServer();
  try {
    for (const d of w.depts) {
      const [t1] = w.of(d.id).teachers, a = await addAccount(w.s, "faculty", { suffix: "-" + d.id, facultyName: t1.name }), o = w.depts.find(y => y.id !== d.id), [x1] = w.of(o.id).teachers;
      const b = await addAccount(w.s, "faculty", { suffix: "-" + d.id + "-o", facultyName: x1.name.replace("_1", "_2") });
      const x = await w.copyOf(d.id); x.faculty.find(f => f.id === t1.id).name = "Renamed of " + d.id;
      assert.equal((await w.put(d.id, x, { renamed: [{ from: t1.name, to: x1.name.replace("_1", "_2") }, { from: x1.name.replace("_1", "_2"), to: "Renamed of " + d.id }] })).status, 403, "by way of another one's name");
      assert.equal((await w.put(d.id, x)).status, 200, "the browser need not say so");
      assert.deepEqual([DB.findAccountById(w.s.db, a.id).facultyName, DB.findAccountById(w.s.db, b.id).facultyName], ["Renamed of " + d.id, x1.name.replace("_1", "_2")]);
      assert.ok(logOf(w.s).some(e => e.who === "zz-chair-" + d.id && e.detail === "Linked the account “zz-faculty-" + d.id + "” to the renamed teacher “Renamed of " + d.id + "”"));
    }
  } finally { await w.s.close(); }
});

test("when the departments change, a chair's save from before is refused and they get what is theirs now; a save that changes what they see says so", async () => {
  const w = await schoolServer();
  try {
    const x = await w.copyOf("it"), v = w.version(), list = clone(w.depts); list[0].programs = ["BSIT"]; list[1].programs = ["BSN", "BSCS"];      // BSCS goes to Nursing
    assert.equal((await w.admin.put("/api/departments", { departments: list })).status, 200);
    x.sections[0].subjectName = "Too late"; assert.equal((await w.chairs.it.put("/api/data", { data: x, baseVersion: v })).status, 409);
    const now = await w.copyOf("it"), nursing = await w.copyOf("nursing"); assert.deepEqual([now.sections.length, nursing.sections.length], [3, 9]); assert.ok(now.sections.every(y => y.program === "BSIT"));
    assert.equal(w.stored().sections.length, 62);
    // their own save deletes the classes that the shared teachers are theirs for
    const p = await w.copyOf("pharmacy"), ge = p.sections.filter(y => y.requiredSpecialization === "General Education").map(y => y.id); p.result.genes = p.result.genes.filter((g, k) => !ge.includes(p.sections[k].id)); p.sections = p.sections.filter(y => !ge.includes(y.id));
    let r = await w.put("pharmacy", p, { removed: { sections: ge } }); assert.deepEqual([r.status, r.body.refresh], [200, true], "load your copy again"); assert.equal((await w.copyOf("pharmacy")).faculty.some(f => f.shared), false);
    p.sections[0].subjectName = "From the older copy"; r = await w.put("pharmacy", p); assert.deepEqual([r.status, r.body.refresh], [200, true], "until then it can go on"); assert.equal(w.refusals().length, 0);
    const fresh = await w.copyOf("pharmacy"); fresh.sections[0].subjectName = "From the new one"; r = await w.put("pharmacy", fresh); assert.deepEqual([r.status, r.body.refresh], [200, undefined]);
    assert.equal((await w.admin.put("/api/data", { data: w.stored(), baseVersion: w.version() })).body.refresh, undefined, "not for the Administrator");
  } finally { await w.s.close(); }
});

// ---------------- 6. The locked database file (server/locked-file.js) ----------------
// The file on disk is only ever encrypted; the password is typed when the server starts.
const DBPW = "zz-db-pass-123";

test("a locked database file opens only with its password, and nothing in it is readable", () => {
  const LF = require("../server/locked-file.js");
  const plain = Buffer.from("SQLite format 3\0" + "Maria Santos teaches IT101 · BSIT-2B ".repeat(50), "utf8");
  const salt = LF.newSalt(), key = LF.deriveKey(DBPW, salt);
  const file = LF.lock(plain, key, salt);
  assert.equal(LF.kindOf(file), "locked");
  assert.ok(!file.includes("Maria Santos") && !file.includes("SQLite format 3"), "nothing readable in the file");
  const back = LF.unlock(file, DBPW);
  assert.ok(Buffer.from(back.bytes).equals(plain), "the same bytes come back");
  assert.deepEqual([Buffer.from(back.salt).toString("hex"), Buffer.from(back.key).toString("hex")], [salt.toString("hex"), key.toString("hex")]);
  assert.throws(() => LF.unlock(file, "zz-db-pass-124"), e => e.code === "WRONG_PASSWORD");
});

test("a changed locked file is refused, whether its data or its header was changed", () => {
  const LF = require("../server/locked-file.js");
  const salt = LF.newSalt(), key = LF.deriveKey(DBPW, salt);
  const file = LF.lock(Buffer.from("SQLite format 3\0hello"), key, salt);
  const flipped = Buffer.from(file); flipped[flipped.length - 1] ^= 1;
  assert.throws(() => LF.unlock(flipped, DBPW), e => e.code === "WRONG_PASSWORD", "one changed byte of data");
  const otherIv = Buffer.from(file.toString("latin1").replace(/"iv":"([0-9a-f])/, (m, c) => '"iv":"' + (c === "0" ? "1" : "0")), "latin1");
  assert.throws(() => LF.unlock(otherIv, DBPW), e => e.code === "WRONG_PASSWORD", "a changed header");
  const slow = Buffer.from(file.toString("latin1").replace('"iterations":600000', '"iterations":900000000'), "latin1");
  assert.throws(() => LF.unlock(slow, DBPW), e => e.code === "DAMAGED", "an absurd round count is refused before any work");
  assert.throws(() => LF.unlock(Buffer.from("SCHEDWISEAI-LOCKED-DB 1\n{not json\n"), DBPW), e => e.code === "DAMAGED");
});

test("every write of the locked file uses a new random IV", () => {
  const LF = require("../server/locked-file.js");
  const salt = LF.newSalt(), key = LF.deriveKey(DBPW, salt);
  const a = LF.lock(Buffer.from("SQLite format 3\0same"), key, salt), b = LF.lock(Buffer.from("SQLite format 3\0same"), key, salt);
  assert.ok(!a.equals(b));
  assert.ok(Buffer.from(LF.unlock(b, DBPW).bytes).equals(Buffer.from("SQLite format 3\0same")));
});

test("files are told apart (locked, unlocked SQLite, other), and a new password needs 12 characters", () => {
  const LF = require("../server/locked-file.js");
  assert.equal(LF.kindOf(Buffer.from("SQLite format 3\0rest", "latin1")), "plain");
  assert.equal(LF.kindOf(Buffer.from("hello")), "unknown");
  assert.equal(LF.kindOf(Buffer.alloc(0)), "unknown");
  assert.equal(LF.MIN_PASSWORD, 12);
  assert.equal(LF.checkNewPassword(DBPW), null);
  assert.match(LF.checkNewPassword("short-pass1"), /at least 12 characters/);
  assert.match(LF.checkNewPassword(" ".repeat(12)), /only spaces/);
  assert.match(LF.checkNewPassword("x".repeat(1025)), /at most 1024/);
});

// ---------------- 7. The database in memory, locked on disk (server/store.js) ----------------
const lockFs = require("node:fs"), lockOs = require("node:os"), lockPath = require("node:path");
const tempDir = () => lockFs.mkdtempSync(lockPath.join(lockOs.tmpdir(), "schedwise-lock-"));
const removeDir = dir => { try { lockFs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* Windows may still hold a file */ } };
const waitMs = ms => new Promise(r => setTimeout(r, ms));

test("a new locked store keeps its rows across a restart, and the file holds none of them readably", () => {
  const ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const d = richData();
    let s = ST.createStore(file, DBPW);
    DB.saveSchoolData(s.db, d);
    s.close();
    const bytes = lockFs.readFileSync(file);
    assert.equal(LF.kindOf(bytes), "locked");
    assert.ok(!bytes.includes(d.faculty[0].name) && !bytes.includes(d.sections[0].subjectCode), "no name or subject code in the file");
    s = ST.openStore(file, DBPW);
    assert.deepEqual(canon(DB.loadSchoolData(s.db).data), canon(d));
    assert.equal(count(s.db, "SELECT count(*) AS n FROM time_slots"), E.buildTimeSlots().length);
    s.close();
  } finally { removeDir(dir); }
});

test("an unlocked database is converted: its rows are kept, the file is locked, and its side files are gone", () => {
  const ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const plain = DB.openDatabase(file), d = richData();
    DB.saveSchoolData(plain, d);
    plain.close();
    lockFs.writeFileSync(file + "-wal", "leftover"); lockFs.writeFileSync(file + "-shm", "leftover");
    assert.equal(LF.kindOf(lockFs.readFileSync(file)), "plain");
    assert.throws(() => ST.openStore(file, DBPW), e => e.code === "NOT_LOCKED");
    const s = ST.createStore(file, DBPW);
    assert.deepEqual(canon(DB.loadSchoolData(s.db).data), canon(d));
    s.close();
    assert.equal(LF.kindOf(lockFs.readFileSync(file)), "locked");
    assert.deepEqual(lockFs.readdirSync(dir), ["t.db"], "no side files or temporary files left");
  } finally { removeDir(dir); }
});

// The data of a locked (or copied) database file, read without opening it as a store (which would convert it).
function dataIn(file) {
  const db = new (require("node:sqlite").DatabaseSync)(":memory:");
  db.deserialize(require("../server/locked-file.js").unlock(lockFs.readFileSync(file), DBPW).bytes);
  try { return DB.loadSchoolData(db).data; } finally { db.close(); }
}
const asBefore = db => db.prepare("DELETE FROM settings WHERE key = 'timeGrid'").run();   // as the old SchedWiseAI left it

test("class lengths: a locked database from before loses its timetable once, and keeps a locked copy of itself", () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), copy = file + ".before-class-lengths";
  try {
    const d = richData();
    let s = ST.createStore(file, DBPW);
    DB.saveSchoolData(s.db, d);
    asBefore(s.db);
    const version = DB.dataVersion(s.db);
    s.close();
    s = ST.openStore(file, DBPW);
    const back = DB.loadSchoolData(s.db);
    assert.equal(s.keptCopy, copy);
    assert.deepEqual([back.data.result, back.data.scheduleHistory], [null, []]);
    assert.match(back.data.notifications[0].message, /Generate the schedule again/);
    assert.ok(back.version > version);
    assert.deepEqual(canon(Object.assign({}, back.data, { result: d.result, scheduleHistory: d.scheduleHistory, notifications: back.data.notifications.slice(1) })), canon(d), "the rest as it was");
    s.close();
    assert.deepEqual(canon(dataIn(copy)), canon(d));
    const written = lockFs.readFileSync(file);
    s = ST.openStore(file, DBPW);
    assert.deepEqual([s.keptCopy, DB.dataVersion(s.db)], [undefined, back.version]);
    s.close();
    assert.ok(written.equals(lockFs.readFileSync(file)), "nothing written again");
    assert.deepEqual(lockFs.readdirSync(dir).sort(), ["t.db", "t.db.before-class-lengths"]);
  } finally { removeDir(dir); }
});

test("class lengths: an unlocked database from before is locked, and so is the copy kept of it; a copy is never overwritten", () => {
  const ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), copy = file + ".before-class-lengths";
  try {
    lockFs.writeFileSync(copy, "an earlier copy");
    const plain = DB.openDatabase(file), d = richData();
    DB.saveSchoolData(plain, d);
    asBefore(plain);
    plain.close();
    const s = ST.createStore(file, DBPW);
    assert.equal(DB.loadSchoolData(s.db).data.result, null);
    s.close();
    assert.equal(s.keptCopy, copy + "-2");
    assert.equal(lockFs.readFileSync(copy, "utf8"), "an earlier copy");
    assert.equal(LF.kindOf(lockFs.readFileSync(s.keptCopy)), "locked");
    assert.deepEqual(canon(dataIn(s.keptCopy)), canon(d));
  } finally { removeDir(dir); }
});

test("every change reaches the locked file soon after, nothing is written without one, and flush writes at once", async () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const s = ST.createStore(file, DBPW);
    const first = lockFs.readFileSync(file);
    s.noteChanges();
    await waitMs(500);
    assert.ok(lockFs.readFileSync(file).equals(first), "no change, no write");
    DB.setSetting(s.db, "zz.test", 1);
    s.noteChanges();
    await waitMs(500);
    assert.ok(!lockFs.readFileSync(file).equals(first), "written after a change");
    const reread = () => { const r = ST.openStore(file, DBPW); const v = DB.getSetting(r.db, "zz.test"); r.db.close(); return v; };
    assert.equal(reread(), 1);
    DB.setSetting(s.db, "zz.test", 2);
    s.flush();
    assert.equal(reread(), 2, "flush writes at once");
    DB.setSetting(s.db, "zz.test", 3);
    s.close();
    assert.equal(reread(), 3, "close writes the last change");
  } finally { removeDir(dir); }
});

test("a write that fails is reported and tried again, and the server keeps running", async () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), problems = [];
  try {
    const s = ST.createStore(file, DBPW, { onWriteError: e => problems.push(e.message), retryMs: 300 });
    lockFs.mkdirSync(file + ".writing");                           // the temporary file cannot be written for now
    DB.setSetting(s.db, "zz.test", 1);
    s.noteChanges();
    await waitMs(500);
    assert.ok(problems.length >= 1, "the failure was reported");
    lockFs.rmdirSync(file + ".writing");
    await waitMs(800);
    const r = ST.openStore(file, DBPW);
    assert.equal(DB.getSetting(r.db, "zz.test"), 1, "written by a later try");
    r.db.close();
    s.close();
  } finally { removeDir(dir); }
});

test("a write is forced onto the disk before it replaces the old file, so a power cut cannot leave an empty database", () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), calls = [];
  const { fsyncSync, renameSync } = lockFs;
  lockFs.fsyncSync = (...a) => { calls.push("fsync"); return fsyncSync(...a); };
  lockFs.renameSync = (...a) => { calls.push("rename"); return renameSync(...a); };
  try { ST.writeAtomically(file, Buffer.from("new")); }
  finally { lockFs.fsyncSync = fsyncSync; lockFs.renameSync = renameSync; removeDir(dir); }
  assert.deepEqual(calls, ["fsync", "rename"]);
});

test("the database password can be changed: the new one opens it, the old one no longer does", () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const s = ST.createStore(file, DBPW);
    assert.throws(() => s.changePassword("too-short"), e => e.code === "WEAK_PASSWORD");
    s.changePassword("zz-new-db-pass-456");
    s.close();
    assert.throws(() => ST.openStore(file, DBPW), e => e.code === "WRONG_PASSWORD");
    ST.openStore(file, "zz-new-db-pass-456").db.close();
  } finally { removeDir(dir); }
});

test("a wrong password, or creating over a locked file, leaves the file exactly as it was", () => {
  const ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    ST.createStore(file, DBPW).close();
    const before = lockFs.readFileSync(file);
    assert.throws(() => ST.openStore(file, "zz-wrong-pass-999"), e => e.code === "WRONG_PASSWORD");
    assert.throws(() => ST.createStore(file, "zz-other-pass-999"), e => e.code === "ALREADY_LOCKED");
    lockFs.writeFileSync(lockPath.join(dir, "other.db"), "not a database");
    assert.throws(() => ST.openStore(lockPath.join(dir, "other.db"), DBPW), e => e.code === "UNKNOWN");
    assert.throws(() => ST.createStore(lockPath.join(dir, "other.db"), DBPW), e => e.code === "UNKNOWN");
    assert.ok(lockFs.readFileSync(file).equals(before));
    assert.deepEqual(lockFs.readdirSync(dir).sort(), ["other.db", "t.db"], "nothing else written");
  } finally { removeDir(dir); }
});

// ---------------- 8. Starting with the database password (server/start.js) ----------------
// askWith(answers, asked): stands in for the window's password question, answering in turn.
const askWith = (answers, asked) => async question => {
  if (asked) asked.push(question);
  if (!answers.length) throw new Error("asked once too often: " + question);
  return answers.shift();
};
const quiet = () => {};

test("starting on a new database asks for a new password twice (again after a mismatch), locks the file and serves", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), said = [], asked = [];
  try {
    const run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW, "zz-mismatch-pass", "short", DBPW, DBPW], asked), say: t => said.push(t) });
    assert.equal(asked.length, 5, "asked again after a mismatch and after a short one");
    assert.match(said.join("\n"), /do not match/);
    assert.match(said.join("\n"), /at least 12 characters/);
    assert.equal((await (await fetch(run.url + "/api/session")).json()).setupNeeded, true);
    assert.equal(LF.kindOf(lockFs.readFileSync(file)), "locked");
    await run.stop();
    assert.ok(!said.join("\n").includes(DBPW), "the password is never shown");
    const st = ST.openStore(file, DBPW);
    assert.ok(DB.listLog(st.db).some(e => e.kind === "Data" && e.detail === "Locked the database file with a password"));
    st.db.close();
  } finally { removeDir(dir); }
});

test("a locked database starts with the right password; five wrong ones stop it and change nothing", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    ST.createStore(file, DBPW).close();
    const before = lockFs.readFileSync(file), said = [];
    await assert.rejects(START.start({ port: 0, dbFile: file, ask: askWith(Array(5).fill("zz-wrong-pass-999")), say: t => said.push(t) }),
      e => e.code === "TOO_MANY_TRIES");
    assert.equal(said.filter(t => /not right/.test(t)).length, 5);
    assert.ok(lockFs.readFileSync(file).equals(before), "the file is untouched");
    const run = await START.start({ port: 0, dbFile: file, ask: askWith(["zz-wrong-pass-999", DBPW]), say: quiet });
    assert.equal((await fetch(run.url + "/api/health")).status, 200);
    await run.stop();
    const st = ST.openStore(file, DBPW);
    assert.ok(DB.listLog(st.db).some(e => e.kind === "Data" && e.detail === "The server started; the database was unlocked with its password (after 1 wrong password)"));
    st.db.close();
  } finally { removeDir(dir); }
});

test("a change made just before the server stops is on disk", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW, DBPW]), say: quiet });
    const r = await fetch(run.url + "/api/setup", { method: "POST", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Zz Admin", username: "zz-admin", password: PW.admin, acceptPrivacy: true }) });
    assert.equal(r.status, 200);
    await run.stop();                                             // at once, before the delayed write
    const st = ST.openStore(file, DBPW);
    assert.deepEqual(DB.listAccounts(st.db).map(a => a.username), ["zz-admin"]);
    st.db.close();
  } finally { removeDir(dir); }
});

test("if the last write fails while stopping, stopping says so instead of hiding it", async () => {
  const START = require("../server/start.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW, DBPW]), say: quiet });
    DB.setSetting(run.store.db, "zz.test", 1);                     // a change not written yet
    lockFs.mkdirSync(file + ".writing");
    await assert.rejects(run.stop(), e => e.code === "EISDIR");
    lockFs.rmdirSync(file + ".writing");
  } finally { removeDir(dir); }
});

test("HOSTED (Railway): the settings come from Railway's variables; without a volume or the database password it will not start", () => {
  const { hostedSettings } = require("../server/start.js");
  const env = { PORT: "3000", RAILWAY_VOLUME_MOUNT_PATH: "/data", SCHEDWISE_DB_PASSWORD: DBPW };
  assert.deepEqual(hostedSettings(env), { host: "0.0.0.0", port: 3000, dbFile: lockPath.join("/data", "schedwiseai.db"), password: DBPW });
  assert.equal(hostedSettings(Object.assign({}, env, { PORT: "" })).port, 8080);
  assert.throws(() => hostedSettings(Object.assign({}, env, { RAILWAY_VOLUME_MOUNT_PATH: "" })), e => e.code === "NO_VOLUME" && /volume/i.test(e.message));
  assert.throws(() => hostedSettings(Object.assign({}, env, { SCHEDWISE_DB_PASSWORD: "" })), e => e.code === "NO_PASSWORD" && /SCHEDWISE_DB_PASSWORD/.test(e.message));
});

test("HOSTED (Railway): the one password from the variable creates the locked database and opens it again; the web name is answered and the cookie is Secure", async () => {
  const START = require("../server/start.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), said = [];
  const ask = async () => DBPW;                                  // what server.js --hosted answers to every password question
  try {
    for (const round of ["new", "again"]) {
      // host 127.0.0.1 here: Railway's 0.0.0.0 (hostedSettings) would make Windows ask about its firewall during the tests
      const run = await START.start({ port: 0, dbFile: file, hosted: true, host: "127.0.0.1", ask, say: t => said.push(t) });
      const url = "http://127.0.0.1:" + run.port;
      try {
        const r = await raw(url, "GET", "/api/session", { Host: "schedwiseai.up.railway.app" });
        assert.equal(r.status, 200, round + ": the school's web name is answered");
        if (round === "new") {
          const set = (await client(url).post("/api/setup", { name: "Zz Admin", username: "zz-admin", password: PW.admin, acceptPrivacy: true })).setCookie;
          assert.match(set, /; HttpOnly; SameSite=Strict; Path=\/; Secure$/);
        } else assert.equal(JSON.parse(r.text).setupNeeded, false, "the second start opened the same data");
      } finally { await run.stop(); }
    }
    assert.ok(!said.join("\n").includes(DBPW), "the password is never shown");
  } finally { removeDir(dir); }
});

test("--change-password asks for the current password, then a new one twice, and only the new one works", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), NEW = "zz-new-db-pass-456";
  try {
    ST.createStore(file, DBPW).close();
    const done = await START.start({ dbFile: file, changePassword: true, ask: askWith([DBPW, NEW, NEW]), say: quiet });
    assert.equal(done.changed, true);
    assert.throws(() => ST.openStore(file, DBPW), e => e.code === "WRONG_PASSWORD");
    const st = ST.openStore(file, NEW);
    assert.ok(DB.listLog(st.db).some(e => e.kind === "Data" && e.detail === "Changed the database password"));
    st.db.close();
    await assert.rejects(START.start({ dbFile: lockPath.join(dir, "none.db"), changePassword: true, ask: askWith([]), say: quiet }), e => e.code === "MISSING");
  } finally { removeDir(dir); }
});

test("a file that is not a SchedWiseAI database is refused and left alone", async () => {
  const START = require("../server/start.js");
  const dir = tempDir(), file = lockPath.join(dir, "other.db");
  try {
    lockFs.writeFileSync(file, "not a database");
    await assert.rejects(START.start({ port: 0, dbFile: file, ask: askWith([]), say: quiet }), e => e.code === "UNKNOWN");
    assert.equal(lockFs.readFileSync(file, "utf8"), "not a database");
  } finally { removeDir(dir); }
});

// ---------------- 9. An unlocked copy for DB Browser (server/unlocked-copy.js, start.js) ----------------
test("an unlocked copy opens as a plain SQLite database with the same data, without two-step keys or sessions, and the locked file is unchanged", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const { DatabaseSync } = require("node:sqlite");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), copy = lockPath.join(dir, "t-unlocked-copy.db"), said = [];
  const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", PENDING = "KRSXG5CTMVRXEZLUKRSXG5CTMVRXEZLU";
  try {
    const d = richData(), a = await account("zz-copy", "admin");
    const s = ST.createStore(file, DBPW);
    DB.saveSchoolData(s.db, d);
    DB.insertAccount(s.db, Object.assign({}, a, { totpSecret: SECRET, totpLastStep: 1, twoStepSince: "2026-11-30T00:00:00.000Z" }));
    const token = DB.createSession(s.db, a.id, "code", 1000);
    DB.updateSession(s.db, token, { stage: "code", pendingTotpSecret: PENDING });
    s.close();
    const before = lockFs.readFileSync(file);
    for (let round = 1; round <= 2; round++) {                    // a second copy replaces the first
      const done = await START.start({ dbFile: file, unlockedCopy: true, ask: askWith([DBPW]), say: t => said.push(t) });
      assert.equal(done.copied, copy);
      const bytes = lockFs.readFileSync(copy);
      assert.equal(LF.kindOf(bytes), "plain", "an ordinary SQLite file");
      assert.ok(!bytes.includes(SECRET) && !bytes.includes(PENDING), "no two-step key anywhere in the file, its free space included");
      const plain = new DatabaseSync(copy, { readOnly: true });
      try {
        assert.deepEqual(canon(DB.loadSchoolData(plain).data), canon(d));
        const row = plain.prepare("SELECT username, password_hash, totp_secret, two_step_since FROM accounts").get();
        assert.deepEqual([row.username, row.password_hash, row.totp_secret, row.two_step_since],
          ["zz-copy", a.hash, "removed from this copy", "2026-11-30T00:00:00.000Z"], "the hash stays; the two-step key does not");
        assert.equal(count(plain, "SELECT count(*) AS n FROM sessions"), 0, "no sign-in sessions");
      } finally { plain.close(); }
    }
    assert.ok(lockFs.readFileSync(file).equals(before), "the locked database is only read");
    assert.deepEqual(lockFs.readdirSync(dir).sort(), ["t-unlocked-copy.db", "t.db"], "no temporary files left");
    const text = said.join("\n");
    assert.ok(text.includes(copy), "the window says where the copy is");
    assert.match(text, /not locked/i);
    assert.match(text, /[Dd]elete it/);
    assert.ok(!text.includes(DBPW), "the password is never shown");
  } finally { removeDir(dir); }
});

test("five wrong passwords make no unlocked copy; a database not locked yet, or none, gets none", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    ST.createStore(file, DBPW).close();
    const before = lockFs.readFileSync(file);
    await assert.rejects(START.start({ dbFile: file, unlockedCopy: true, ask: askWith(Array(5).fill("zz-wrong-pass-999")), say: quiet }),
      e => e.code === "TOO_MANY_TRIES");
    assert.ok(lockFs.readFileSync(file).equals(before));
    assert.deepEqual(lockFs.readdirSync(dir), ["t.db"], "no copy");
    const plainFile = lockPath.join(dir, "plain.db");
    DB.openDatabase(plainFile).close();
    await assert.rejects(START.start({ dbFile: plainFile, unlockedCopy: true, ask: askWith([]), say: quiet }),
      e => e.code === "NOT_LOCKED" && e.message.includes(plainFile), "not locked yet: DB Browser opens it as it is");
    await assert.rejects(START.start({ dbFile: lockPath.join(dir, "none.db"), unlockedCopy: true, ask: askWith([]), say: quiet }), e => e.code === "MISSING");
    assert.deepEqual(lockFs.readdirSync(dir).filter(f => /unlocked-copy/.test(f)), []);
  } finally { removeDir(dir); }
});

test("while an unlocked copy exists, every start warns and records it in the security log", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), copy = lockPath.join(dir, "t-unlocked-copy.db");
  const notice = "An unlocked copy of the database is on this computer: t-unlocked-copy.db (made 2026-11-30 09:05)";
  const notices = () => { const st = ST.openStore(file, DBPW); const n = DB.listLog(st.db).filter(e => e.kind === "Data" && e.detail === notice).length; st.db.close(); return n; };
  try {
    ST.createStore(file, DBPW).close();
    await START.start({ dbFile: file, unlockedCopy: true, ask: askWith([DBPW]), say: quiet });
    const made = new Date(2026, 10, 30, 9, 5);                     // 09:05 on this computer's clock
    lockFs.utimesSync(copy, made, made);
    const said = [];
    let run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW]), say: t => said.push(t) });
    await run.stop();
    assert.ok(said.join("\n").includes(copy), "the window names the copy");
    assert.match(said.join("\n"), /[Dd]elete it/);
    assert.equal(notices(), 1, "the security log records it");
    run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW]), say: quiet });
    await run.stop();
    assert.equal(notices(), 2, "at every start");
    lockFs.unlinkSync(copy);
    const later = [];
    run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW]), say: t => later.push(t) });
    await run.stop();
    assert.ok(!/unlocked copy/i.test(later.join("\n")), "no warning once it is deleted");
    assert.equal(notices(), 2, "and no new log line");
  } finally { removeDir(dir); }
});

test("server.js --unlocked-copy makes the copy from the command line, and does not start the server", () => {
  const { spawnSync } = require("node:child_process");
  const ST = require("../server/store.js"), LF = require("../server/locked-file.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    ST.createStore(file, DBPW).close();
    const r = spawnSync(process.execPath, [lockPath.join(ROOT, "server", "server.js"), "--unlocked-copy", "--db", file],
      { input: DBPW + "\n", encoding: "utf8", timeout: 30000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(LF.kindOf(lockFs.readFileSync(lockPath.join(dir, "t-unlocked-copy.db"))), "plain");
    assert.match(r.stdout, /t-unlocked-copy\.db/);
    assert.ok(!/running at/.test(r.stdout), "it does not start the server");
    assert.ok(!(r.stdout + r.stderr).includes(DBPW), "the password is never shown");
  } finally { removeDir(dir); }
});

// ---------------- 10. One SchedWiseAI per database (server/running.js, start.js) ----------------
test("--change-password is refused while SchedWiseAI runs with that database: nothing is asked or changed, and it works after the stop", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), NEW = "zz-new-db-pass-456";
  try {
    const run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW, DBPW]), say: quiet });
    let stopped = false;
    try {
      assert.ok(lockFs.existsSync(file + ".running"), "the running server leaves a marker beside the database");
      const before = lockFs.readFileSync(file);
      await assert.rejects(START.start({ dbFile: file, changePassword: true, ask: askWith([]), say: quiet }),
        e => e.code === "RUNNING" && e.message.includes(run.url), "refused before any password is asked");
      assert.ok(lockFs.readFileSync(file).equals(before), "nothing changed");
      assert.equal((await fetch(run.url + "/api/health")).status, 200, "the running server is left alone");
      await run.stop(); stopped = true;
    } finally { if (!stopped) await run.stop(); }
    assert.ok(!lockFs.existsSync(file + ".running"), "the marker goes when the server stops");
    const done = await START.start({ dbFile: file, changePassword: true, ask: askWith([DBPW, NEW, NEW]), say: quiet });
    assert.equal(done.changed, true);
    ST.openStore(file, NEW).db.close();
  } finally { removeDir(dir); }
});

test("a second start on a database that is already running is refused before the password, and writes nothing", async () => {
  const START = require("../server/start.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db");
  try {
    const run = await START.start({ port: 0, dbFile: file, ask: askWith([DBPW, DBPW]), say: quiet });
    try {
      const before = lockFs.readFileSync(file);
      await assert.rejects(START.start({ port: 0, dbFile: file, ask: askWith([]), say: quiet }),
        e => e.code === "ALREADY_RUNNING" && e.message.includes(run.url));
      assert.ok(lockFs.readFileSync(file).equals(before), "the second start wrote nothing");
      assert.equal((await fetch(run.url + "/api/health")).status, 200);
    } finally { await run.stop(); }
  } finally { removeDir(dir); }
});

test("a marker left by a stopped server, or answered by another server, does not block", async () => {
  const START = require("../server/start.js"), ST = require("../server/store.js");
  const dir = tempDir(), file = lockPath.join(dir, "t.db"), NEW = "zz-new-db-pass-456";
  try {
    ST.createStore(file, DBPW).close();
    const other = await START.start({ port: 0, dbFile: lockPath.join(dir, "other.db"), ask: askWith([DBPW, DBPW]), say: quiet });
    try {
      // The marker's port now serves another database: a different id answers.
      lockFs.writeFileSync(file + ".running", JSON.stringify({ port: other.port, instance: "zz-not-this-one", pid: 1, startedAt: "" }));
      assert.equal((await START.start({ dbFile: file, changePassword: true, ask: askWith([DBPW, NEW, NEW]), say: quiet })).changed, true);
      assert.ok(!lockFs.existsSync(file + ".running"), "the left-over marker is removed");
    } finally { await other.stop(); }
    // Nothing answers on the marker's port any more (the window was killed).
    lockFs.writeFileSync(file + ".running", JSON.stringify({ port: other.port, instance: "zz-gone", pid: 1, startedAt: "" }));
    await (await START.start({ port: 0, dbFile: file, ask: askWith([NEW]), say: quiet })).stop();
    // A marker that cannot even be read.
    lockFs.writeFileSync(file + ".running", "not json");
    await (await START.start({ port: 0, dbFile: file, ask: askWith([NEW]), say: quiet })).stop();
    assert.ok(!lockFs.existsSync(file + ".running"));
  } finally { removeDir(dir); }
});

// ---------------- department approval ----------------
const DEPT_LOCKED = "Some of these classes are approved by their department and locked. Reopen that department first (Class Schedules).";
const answer = (w, client, department, a, comment) => client.post("/api/signoff", { department, answer: a, comment, version: w.version() });
const storedCopy = w => JSON.parse(JSON.stringify(w.stored()));
const classAt = (data, w, id) => data.sections.findIndex(s => s.id === w.of(id).classes[0].id);
// A slot where class k's teacher, room and section are all free, so that only the department's lock can refuse a move.
function freeSlot(data, k) {
  const g = data.result.genes[k], section = data.sections[k].sectionName;
  for (let slot = 0; slot < 54; slot++) {
    if (!data.result.genes.some((x, j) => x.slotId === slot && (x.facultyId === g.facultyId || (g.roomId >= 0 && x.roomId === g.roomId) || data.sections[j].sectionName === section))) return slot;
  }
  throw new Error("no free slot");
}

test("department approval: a chair answers its own, the Super Admin only a part without a head", async () => {
  const w = await schoolServer();
  try {
    const status = async (client, id) => { const r = await answer(w, client, id, "approved"); return [r.status, r.body.error]; };
    assert.deepEqual(await status(w.chairs.it, "it"), [200, undefined]);
    const mine = w.stored().result.signoffs.it;
    assert.deepEqual([mine.status, mine.by, typeof mine.at], ["approved", "Zz chair", "string"]);
    assert.deepEqual(await status(w.chairs.it, "nursing"), [403, "You can answer only for your own department."]);
    assert.deepEqual(await status(w.admin, "nursing"), [403, "A Dean or Program Chair answers for that department."]);
    assert.deepEqual(await status(w.admin, DEP.OTHER), [200, undefined]);
    assert.deepEqual(await status(w.admin, "zzz"), [400, "That department has no classes in this schedule."]);
    await addAccount(w.s, "faculty", { facultyName: "Own_it_1" });
    assert.equal((await status(await signIn(w.s, "zz-faculty", PW.faculty), "it"))[0], 403);
    assert.equal(w.stored().result.approvalStatus, "Pending Review");
  } finally { await w.s.close(); }
});

test("department approval: a reason for Not yet, at most 200; an old version is refused", async () => {
  const w = await schoolServer();
  try {
    const ask = async comment => { const r = await answer(w, w.chairs.nursing, "nursing", "notyet", comment); return [r.status, r.body.error]; };
    assert.deepEqual(await ask("   "), [400, "Say why it is not okay yet."]);
    assert.deepEqual(await ask("x".repeat(201)), [400, "The reason can have at most 200 characters."]);
    const old = w.version();
    assert.deepEqual(await ask("  Two labs overlap  "), [200, undefined]);
    assert.equal(w.stored().result.signoffs.nursing.comment, "Two labs overlap");
    const r = await w.chairs.nursing.post("/api/signoff", { department: "nursing", answer: "approved", version: old });
    assert.deepEqual([r.status, r.body.changed], [409, true]);
    assert.equal(w.stored().result.signoffs.nursing.status, "notyet");
  } finally { await w.s.close(); }
});

test("department approval: Approved and locked only when every part has approved; Reopen brings one back", async () => {
  const w = await schoolServer();
  try {
    for (const d of w.depts) assert.equal((await answer(w, w.chairs[d.id], d.id, "approved")).status, 200, d.id);
    assert.equal(w.stored().result.approvalStatus, "Pending Review", "Other classes has not answered");
    assert.equal((await answer(w, w.admin, DEP.OTHER, "approved")).status, 200);
    let r = w.stored().result;
    assert.deepEqual([r.approvalStatus, r.approvedBy, typeof r.approvedAt], ["Approved", "All departments", "string"]);
    const news = w.stored().notifications[0];
    assert.deepEqual([news.message, news.audience], ["Schedule approved: every department agreed.", "all"]);
    assert.ok(logOf(w.s).some(e => e.kind === "Schedule" && /approved the schedule$/.test(e.detail)));
    let x = await answer(w, w.chairs.it, "it", "notyet", "changed my mind");
    assert.deepEqual([x.status, x.body.error], [403, "Your department's classes are approved and final. Ask a Super Admin to reopen them."]);
    x = await answer(w, w.chairs.it, "it", "reopen");
    assert.deepEqual([x.status, x.body.error], [403, "Only a Super Admin can reopen a department."]);
    assert.equal((await answer(w, w.admin, "it", "reopen")).status, 200);
    r = w.stored().result;
    assert.deepEqual([r.approvalStatus, r.signoffs.it, r.signoffs.nursing.status, r.approvedBy], ["Pending Review", undefined, "approved", undefined]);
  } finally { await w.s.close(); }
});

test("department approval: an approved department's classes cannot be moved by a save, another's can", async () => {
  const w = await schoolServer();
  try {
    assert.equal((await answer(w, w.chairs.it, "it", "approved")).status, 200);
    const moved = id => { const d = storedCopy(w), k = classAt(d, w, id); d.result.genes[k].slotId = freeSlot(d, k); return { d, k, id: d.sections[k].id }; };
    const refused = r => assert.deepEqual([r.status, r.body.error, r.body.scheduleLocked], [403, DEPT_LOCKED, true]);
    const it = moved("it");
    refused(await w.admin.put("/api/data", { data: it.d, baseVersion: w.version() }));
    const copy = await w.copyOf("it");
    copy.result.genes[copy.sections.findIndex(s => s.id === it.id)] = it.d.result.genes[it.k];
    refused(await w.put("it", copy));
    assert.equal((await w.admin.put("/api/data", { data: moved("nursing").d, baseVersion: w.version() })).status, 200);
    const declared = moved("it");
    const r = await w.admin.put("/api/data", { data: declared.d, baseVersion: w.version(), lock: { kind: "change", subjects: [declared.id] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(w.stored().result.signoffs.it.status, "approved");
  } finally { await w.s.close(); }
});

test("department approval: the schedule cannot be removed while a department has approved; deleting one subject can", async () => {
  const w = await schoolServer();
  try {
    assert.equal((await answer(w, w.chairs.it, "it", "approved")).status, 200);
    let r = await w.admin.put("/api/data", { data: Object.assign(storedCopy(w), { result: null, scheduleHistory: [] }), baseVersion: w.version() });
    assert.deepEqual([r.status, r.body.error], [403, DEPT_LOCKED]);
    const less = storedCopy(w), k = classAt(less, w, "it");
    less.sections.splice(k, 1); less.result.genes.splice(k, 1); less.scheduleHistory.forEach(v => v.genes.splice(k, 1));
    r = await w.admin.put("/api/data", { data: less, baseVersion: w.version() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(w.stored().result.signoffs.it.status, "approved");
  } finally { await w.s.close(); }
});

test("department approval: a save cannot make answers, and a chair's unlock does not clear them", async () => {
  const w = await schoolServer();
  try {
    const forged = storedCopy(w);
    forged.result.signoffs = { nursing: { status: "approved", by: "x", at: "2026-12-14T00:00:00.000Z" } };
    assert.equal((await w.admin.put("/api/data", { data: forged, baseVersion: w.version() })).status, 200);
    assert.equal(w.stored().result.signoffs, undefined);
    assert.equal((await answer(w, w.chairs.it, "it", "approved")).status, 200);
    assert.equal((await w.put("nursing", await w.copyOf("nursing"), { lock: { kind: "unlock" } })).status, 200);
    assert.equal(w.stored().result.signoffs.it.status, "approved");
  } finally { await w.s.close(); }
});

test("department approval: Not yet goes when its department's classes change", async () => {
  const w = await schoolServer();
  try {
    assert.equal((await answer(w, w.chairs.nursing, "nursing", "notyet", "Two labs overlap")).status, 200);
    const d = storedCopy(w), k = classAt(d, w, "nursing");
    d.result.genes[k].slotId = freeSlot(d, k);
    assert.equal((await w.admin.put("/api/data", { data: d, baseVersion: w.version() })).status, 200);
    assert.equal((w.stored().result.signoffs || {}).nursing, undefined);
  } finally { await w.s.close(); }
});

test("department approval: another department's reason and name are not sent; a teacher gets no list", async () => {
  const w = await schoolServer();
  try {
    assert.equal((await answer(w, w.chairs.nursing, "nursing", "notyet", "SECRET reason")).status, 200);
    const got = (await w.chairs.it.get("/api/data")).body, entry = got.approvals.find(a => a.id === "nursing");
    assert.deepEqual([entry.status, entry.comment, entry.by, entry.canAnswer], ["notyet", undefined, undefined, false]);
    assert.ok(got.approvals.find(a => a.id === "it").canAnswer);
    assert.equal(got.data.result.signoffs, undefined);
    assert.ok(!JSON.stringify(got).includes("SECRET"));
    await addAccount(w.s, "faculty", { facultyName: "Own_it_1" });
    const mine = (await (await signIn(w.s, "zz-faculty", PW.faculty)).get("/api/data")).body;
    assert.equal(mine.approvals, undefined);
    assert.equal(mine.data.result.signoffs, undefined);
    assert.ok(!JSON.stringify(mine).includes("SECRET"));
    assert.equal((await w.admin.get("/api/data")).body.approvals.find(a => a.id === "nursing").comment, "SECRET reason");
  } finally { await w.s.close(); }
});

test("department approval: a department whose head account is deleted is answered by the Super Admin", async () => {
  const w = await schoolServer();
  try {
    DB.deleteAccount(w.s.db, DB.listAccounts(w.s.db).find(a => a.username === "zz-chair-nursing").id);
    const r = await answer(w, w.admin, "nursing", "approved");
    assert.deepEqual([r.status, r.body.error], [200, undefined]);
  } finally { await w.s.close(); }
});

// ---------------- run ----------------
(async () => {
  console.log("\nServer and database tests");
  let passed = 0, failed = 0; const t0 = Date.now();
  for (const t of tests) {
    const t1 = Date.now();
    try { await t.fn(); passed++; console.log("  ok   " + t.name + "  (" + (Date.now() - t1) + " ms)"); }
    catch (e) { failed++; console.log("  FAIL " + t.name + "\n         " + String(e.message).split("\n").slice(0, 12).join("\n         ")); }
  }
  console.log("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  process.exit(failed ? 1 : 0);
})();
