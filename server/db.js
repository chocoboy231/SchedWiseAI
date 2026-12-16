/* =====================================================================
   SchedWiseAI — the database  (server/db.js)
   ---------------------------------------------------------------------
   One SQLite file (node:sqlite, built into Node.js; nothing to install).
   Every kind of information has its own table, and the lists inside a
   record (a teacher's subject areas, a schedule's classes) have their
   own small tables, so every column holds one value. The diagram is in
   docs/superpowers/specs/2026-11-29-server-database-design.md.

   The app works with plain lists in memory, as it always has. This file
   turns those lists into rows (saveSchoolData, one transaction) and back
   (loadSchoolData). Positions keep every list in its order, and ids keep
   their type. A field the tables do not name (one a later version adds)
   is kept in the record's `extra` column, so nothing is ever dropped.

   Foreign keys are enforced for the parts of a record (removing a teacher
   removes their subject areas). They are not enforced between kinds of
   records: a saved schedule version may point at a subject that was later
   removed, which the app allows.

   Also here: accounts, sessions (only a SHA-256 of each session token is
   stored), the sign-in lockout record, the security log (newest 500),
   notification read marks (per account) and settings.
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { E, SA, SD } = require("./shared.js");

const LOG_MAX = 500;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS time_slots (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, period INTEGER NOT NULL,
  start_minutes INTEGER NOT NULL, end_minutes INTEGER NOT NULL, label TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS faculty (
  id INTEGER PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, max_units REAL NOT NULL,
  employment_status TEXT, academic_rank TEXT, extra TEXT, id_number TEXT, last_name TEXT, first_name TEXT, middle_name TEXT);
  -- max_units: the most hours a week; academic_rank: always empty; name: First Middle Last, made of the three parts when
  -- they are there (a teacher named before 2026-12-12 has only the whole name)
CREATE TABLE IF NOT EXISTS faculty_subject_areas (
  faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE, position INTEGER NOT NULL, area TEXT NOT NULL,
  PRIMARY KEY (faculty_id, position));
CREATE TABLE IF NOT EXISTS faculty_days (
  faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE, position INTEGER NOT NULL, day TEXT NOT NULL,
  PRIMARY KEY (faculty_id, position));
CREATE TABLE IF NOT EXISTS faculty_teaching_times (
  faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE, position INTEGER NOT NULL, time TEXT NOT NULL,
  PRIMARY KEY (faculty_id, position));
CREATE TABLE IF NOT EXISTS faculty_slots (
  faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('unavailable', 'preferred')), position INTEGER NOT NULL, slot_id INTEGER NOT NULL,
  PRIMARY KEY (faculty_id, kind, position));

-- The Faculty sheet of the last workbook uploaded (data.facultyRoster, 2026-12-15): the teachers Add Faculty can choose
-- from, with their ID numbers. Not the Faculty list: only an upload writes it, and editing a teacher never changes it.
CREATE TABLE IF NOT EXISTS faculty_roster (
  position INTEGER PRIMARY KEY, name TEXT NOT NULL, employment_status TEXT, id_number TEXT,
  last_name TEXT, first_name TEXT, middle_name TEXT);
CREATE TABLE IF NOT EXISTS faculty_roster_subject_areas (
  roster_position INTEGER NOT NULL REFERENCES faculty_roster(position) ON DELETE CASCADE,
  position INTEGER NOT NULL, area TEXT NOT NULL, PRIMARY KEY (roster_position, position));
CREATE TABLE IF NOT EXISTS faculty_roster_days (
  roster_position INTEGER NOT NULL REFERENCES faculty_roster(position) ON DELETE CASCADE,
  position INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (roster_position, position));
CREATE TABLE IF NOT EXISTS faculty_roster_teaching_times (
  roster_position INTEGER NOT NULL REFERENCES faculty_roster(position) ON DELETE CASCADE,
  position INTEGER NOT NULL, time TEXT NOT NULL, PRIMARY KEY (roster_position, position));
CREATE TABLE IF NOT EXISTS faculty_roster_slots (
  roster_position INTEGER NOT NULL REFERENCES faculty_roster(position) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('unavailable', 'preferred')), position INTEGER NOT NULL, slot_id INTEGER NOT NULL,
  PRIMARY KEY (roster_position, kind, position));

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY, position INTEGER NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, capacity INTEGER NOT NULL, extra TEXT);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY, position INTEGER NOT NULL, subject_code TEXT NOT NULL, subject_name TEXT, section_name TEXT NOT NULL,
  program TEXT, required_specialization TEXT NOT NULL, room_type TEXT NOT NULL, units REAL NOT NULL, enrolled_students INTEGER NOT NULL,
  year_level INTEGER, semester TEXT, school_year TEXT, category TEXT, fixed_slot_id INTEGER, prerequisite_code TEXT, extra TEXT,
  orangeapps_code TEXT, classin_code TEXT, lab_units INTEGER);

CREATE TABLE IF NOT EXISTS schedules (
  row_id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL CHECK (role IN ('current', 'version')), position INTEGER NOT NULL,
  version_id TEXT, kind TEXT, generated_at TEXT, approval_status TEXT, approval_comment TEXT, fitness REAL, feasible INTEGER,
  elapsed_ms REAL, settings TEXT, violations TEXT, convergence TEXT, needs_regeneration TEXT, update_summary TEXT, extra TEXT);
CREATE TABLE IF NOT EXISTS schedule_classes (
  schedule_row_id INTEGER NOT NULL REFERENCES schedules(row_id) ON DELETE CASCADE, position INTEGER NOT NULL,
  subject_id INTEGER, faculty_id INTEGER NOT NULL, room_id INTEGER NOT NULL, slot_id INTEGER NOT NULL, is_new INTEGER, lecture_slot_id INTEGER,
  PRIMARY KEY (schedule_row_id, position));
-- One row per class in a schedule, so a class can never have a second teacher.
CREATE UNIQUE INDEX IF NOT EXISTS one_teacher_per_class ON schedule_classes (schedule_row_id, subject_id);

-- Leave and availability requests were removed on 2026-12-14. A file made before keeps its requests and request_slots
-- tables as they are: nothing reads or writes them, and nothing refers to them.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, faculty_name TEXT,
  password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, password_iterations INTEGER NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT, password_changed_at TEXT, totp_secret TEXT, totp_last_step INTEGER, two_step_since TEXT, department TEXT);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('code', 'signed-in')), created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
  pending_totp_secret TEXT);
CREATE TABLE IF NOT EXISTS signin_attempts (
  key TEXT PRIMARY KEY, failures INTEGER NOT NULL, locked_until INTEGER NOT NULL, last_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS security_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL, detail TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY, position INTEGER NOT NULL, message TEXT NOT NULL, created_at TEXT, audience TEXT, faculty_id INTEGER,
  about_request INTEGER, legacy_read INTEGER, extra TEXT);
CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  PRIMARY KEY (notification_id, account_id));

CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY, position INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, at TEXT, extra TEXT);
`;

// Columns that came after the first version of the database. A new database has them from SCHEMA; a file made
// before gets them when it is opened (its rows have no value there), and keeps everything it holds.
const ADDED_COLUMNS = [["faculty", "id_number", "TEXT"],
  ["schedule_classes", "is_new", "INTEGER"], ["subjects", "orangeapps_code", "TEXT"], ["subjects", "classin_code", "TEXT"],
  ["accounts", "department", "TEXT"], ["faculty", "last_name", "TEXT"], ["faculty", "first_name", "TEXT"], ["faculty", "middle_name", "TEXT"],
  ["subjects", "lab_units", "INTEGER"], ["schedule_classes", "lecture_slot_id", "INTEGER"],
  ["accounts", "last_name", "TEXT"], ["accounts", "first_name", "TEXT"], ["accounts", "middle_name", "TEXT"]];

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------
const toJson = v => (v === undefined || v === null ? null : JSON.stringify(v));
const fromJson = t => (t === null || t === undefined ? null : JSON.parse(t));
const toBit = v => (v === undefined || v === null ? null : (v ? 1 : 0));
const fromBit = n => (n === null || n === undefined ? null : n === 1);
const idText = id => JSON.stringify(id);                       // a number or a text id, kept with its type
const idValue = t => JSON.parse(t);
const sha256 = text => crypto.createHash("sha256").update(text).digest("hex");
// put(obj, key, value): sets the property only when there is a value (the app's records leave missing fields out).
function put(obj, key, value) { if (value !== null && value !== undefined) obj[key] = value; return obj; }
// The fields a table names; anything else in a record goes into its `extra` column.
function extraOf(record, known) {
  const rest = {};
  for (const k of Object.keys(record)) if (!known.includes(k) && record[k] !== undefined) rest[k] = record[k];
  return Object.keys(rest).length ? JSON.stringify(rest) : null;
}
function withExtra(obj, text) { return text ? Object.assign(obj, JSON.parse(text)) : obj; }
// Runs `work` in one transaction: everything or nothing. Inside another one it is part of that one.
const inTransaction = new WeakSet();
function transaction(db, work) {
  if (inTransaction.has(db)) return work();
  db.exec("BEGIN");
  inTransaction.add(db);
  try { const out = work(); db.exec("COMMIT"); return out; }
  catch (e) { db.exec("ROLLBACK"); throw e; }
  finally { inTransaction.delete(db); }
}
// groupRows(rows, key): { [key]: [row, ...] } keeping the rows' order.
function groupRows(rows, key) {
  const out = new Map();
  for (const r of rows) { const k = r[key]; if (!out.has(k)) out.set(k, []); out.get(k).push(r); }
  return out;
}

// A teacher's maximum hours a week come from their employment status (E.maxHoursOf), whatever a save or an older database says.
const maxHours = status => E.maxHoursOf(SD.employmentStatusOf(status));
const FACULTY_FIELDS = ["id", "name", "lastName", "firstName", "middleName", "idNumber", "specializations", "maxUnits", "preferredDays", "teachingTimes", "unavailableSlotIds", "preferredSlotIds", "employmentStatus",
  "academicRank"];   // no longer kept (panel revision, 2026-12-12), but named here so it never goes into `extra`
const ROOM_FIELDS = ["id", "name", "type", "capacity"];
const SUBJECT_FIELDS = ["id", "subjectCode", "subjectName", "sectionName", "program", "requiredSpecialization", "roomTypeRequired", "units", "labUnits", "enrolledStudents",
  "yearLevel", "semester", "schoolYear", "category", "fixedSlotId", "prerequisiteCode", "orangeAppsCode", "classInCode"];
const SCHEDULE_FIELDS = ["id", "kind", "generatedAt", "approvalStatus", "approvalComment", "fitness", "feasible", "elapsedMs", "settings", "violations",
  "convergence", "needsRegeneration", "updateSummary", "genes"];
const NOTIFICATION_FIELDS = ["id", "message", "timestamp", "audience", "facultyId", "request", "read", "readBy"];
const ACTIVITY_FIELDS = ["id", "kind", "detail", "timestamp"];
const SETTING_KEYS = ["chairDept", "datasetKind", "datasetInfo", "sampleChosen", "periodsPerDay"];

// ---------------------------------------------------------------------
// Opening the database
// ---------------------------------------------------------------------
// prepareDatabase(db): the tables (made if missing), foreign keys and the time slots, for a database
// opened from a file or held in memory (server/store.js keeps the server's database in memory and
// only ever writes it to disk locked with a password).
function prepareDatabase(db) {
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  ADDED_COLUMNS.forEach(([table, column, type]) => {
    const there = db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = ?").get(table, column);
    if (!there) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  });
  if (db.prepare("SELECT count(*) AS n FROM time_slots").get().n === 0) {
    const add = db.prepare("INSERT INTO time_slots (id, day, period, start_minutes, end_minutes, label) VALUES (?, ?, ?, ?, ?, ?)");
    transaction(db, () => E.buildTimeSlots().forEach(t => add.run(t.id, t.day, t.period, t.start, t.end, t.label)));
  }
  return db;
}
function openDatabase(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  return prepareDatabase(new DatabaseSync(file));
}

// ---------------------------------------------------------------------
// Settings (one value per key, stored as JSON)
// ---------------------------------------------------------------------
function getSetting(db, key, fallback) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? JSON.parse(row.value) : (fallback === undefined ? null : fallback);
}
function setSetting(db, key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
}

// ---------------------------------------------------------------------
// The school's data
// ---------------------------------------------------------------------
function insertSchedule(db, schedule, role, position, subjects) {
  const s = schedule;
  const row = db.prepare(`INSERT INTO schedules (role, position, version_id, kind, generated_at, approval_status, approval_comment, fitness, feasible,
    elapsed_ms, settings, violations, convergence, needs_regeneration, update_summary, extra) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(role, position, s.id === undefined || s.id === null ? null : idText(s.id), s.kind ?? null, s.generatedAt ?? null, s.approvalStatus ?? null,
      s.approvalComment ?? null, s.fitness ?? null, toBit(s.feasible), s.elapsedMs ?? null, toJson(s.settings), toJson(s.violations),
      toJson(s.convergence), toJson(s.needsRegeneration), toJson(s.updateSummary), extraOf(s, SCHEDULE_FIELDS));
  // is_new: a class that still waits to be placed, unlike one that somebody removed by hand (both have no place).
  const add = db.prepare("INSERT INTO schedule_classes (schedule_row_id, position, subject_id, faculty_id, room_id, slot_id, is_new, lecture_slot_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  (s.genes || []).forEach((g, i) => add.run(row.lastInsertRowid, i, subjects[i] ? subjects[i].id : null, g.facultyId, g.roomId, g.slotId, g.isNew ? 1 : null, g.lectureSlotId ?? null));
}

// saveSchoolData(db, data) -> the new version number. Replaces everything in one transaction.
// Read marks are kept by the server per account (markRead): `readBy` in the data is ignored, and
// the read marks of a notification that stays are kept.
function saveSchoolData(db, d) {
  for (const [list, what] of [[d.faculty, "Teacher"], [d.rooms, "Room"], [d.sections, "Subject"]]) {
    // badData: the data itself is wrong (the server answers 400 with this message), not the database.
    if ((list || []).some(x => !Number.isInteger(x.id))) throw Object.assign(new Error(what + " ids must be whole numbers."), { badData: true });
  }
  return transaction(db, () => {
    db.exec("DELETE FROM faculty; DELETE FROM faculty_roster; DELETE FROM rooms; DELETE FROM subjects; DELETE FROM schedules; DELETE FROM activity_log;");
    const addF = db.prepare("INSERT INTO faculty (id, position, name, max_units, employment_status, academic_rank, extra, id_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    const addArea = db.prepare("INSERT INTO faculty_subject_areas (faculty_id, position, area) VALUES (?, ?, ?)");
    const addDay = db.prepare("INSERT INTO faculty_days (faculty_id, position, day) VALUES (?, ?, ?)");
    const addTime = db.prepare("INSERT INTO faculty_teaching_times (faculty_id, position, time) VALUES (?, ?, ?)");
    const addSlot = db.prepare("INSERT INTO faculty_slots (faculty_id, kind, position, slot_id) VALUES (?, ?, ?, ?)");
    (d.faculty || []).forEach((f, i) => {
      addF.run(f.id, i, f.name, maxHours(f.employmentStatus), f.employmentStatus ?? null, null, extraOf(f, FACULTY_FIELDS), f.idNumber || null,   // academic_rank: always empty
        f.lastName || null, f.firstName || null, f.middleName || null);
      (f.specializations || []).forEach((a, k) => addArea.run(f.id, k, a));
      (f.preferredDays || []).forEach((x, k) => addDay.run(f.id, k, x));
      (f.teachingTimes || []).forEach((x, k) => addTime.run(f.id, k, x));
      (f.unavailableSlotIds || []).forEach((x, k) => addSlot.run(f.id, "unavailable", k, x));
      (f.preferredSlotIds || []).forEach((x, k) => addSlot.run(f.id, "preferred", k, x));
    });
    // The workbook roster (data.facultyRoster): the Faculty sheet of the last upload, for choosing a teacher later.
    const addFR = db.prepare("INSERT INTO faculty_roster (position, name, employment_status, id_number, last_name, first_name, middle_name) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const addFRParts = [
      [db.prepare("INSERT INTO faculty_roster_subject_areas (roster_position, position, area) VALUES (?, ?, ?)"), "specializations", "area"],
      [db.prepare("INSERT INTO faculty_roster_days (roster_position, position, day) VALUES (?, ?, ?)"), "preferredDays", "day"],
      [db.prepare("INSERT INTO faculty_roster_teaching_times (roster_position, position, time) VALUES (?, ?, ?)"), "teachingTimes", "time"],
    ];
    const addFRSlot = db.prepare("INSERT INTO faculty_roster_slots (roster_position, kind, position, slot_id) VALUES (?, ?, ?, ?)");
    (d.facultyRoster || []).forEach((r, i) => {
      addFR.run(i, r.name, r.employmentStatus ?? null, r.idNumber || null, r.lastName || null, r.firstName || null, r.middleName || null);
      addFRParts.forEach(([stmt, key]) => (r[key] || []).forEach((x, k) => stmt.run(i, k, x)));
      (r.unavailableSlotIds || []).forEach((x, k) => addFRSlot.run(i, "unavailable", k, x));
      (r.preferredTimeSlotIds || []).forEach((x, k) => addFRSlot.run(i, "preferred", k, x));
    });
    const addR = db.prepare("INSERT INTO rooms (id, position, name, type, capacity, extra) VALUES (?, ?, ?, ?, ?, ?)");
    (d.rooms || []).forEach((r, i) => addR.run(r.id, i, r.name, r.type, r.capacity, extraOf(r, ROOM_FIELDS)));
    const addS = db.prepare(`INSERT INTO subjects (id, position, subject_code, subject_name, section_name, program, required_specialization, room_type, units,
      enrolled_students, year_level, semester, school_year, category, fixed_slot_id, prerequisite_code, extra, orangeapps_code, classin_code, lab_units)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const subjects = d.sections || [];
    subjects.forEach((s, i) => addS.run(s.id, i, s.subjectCode, s.subjectName ?? null, s.sectionName, s.program ?? null, s.requiredSpecialization,
      s.roomTypeRequired, s.units, s.enrolledStudents, s.yearLevel ?? null, s.semester ?? null, s.schoolYear ?? null, s.category ?? null,
      s.fixedSlotId ?? null, s.prerequisiteCode ?? null, extraOf(s, SUBJECT_FIELDS), s.orangeAppsCode || null, s.classInCode || null, s.labUnits ?? null));
    if (d.result) insertSchedule(db, d.result, "current", 0, subjects);
    (d.scheduleHistory || []).forEach((h, i) => insertSchedule(db, h, "version", i, subjects));
    // Notifications are updated in place, so the read marks of those that stay are kept.
    const notes = d.notifications || [];
    const upsert = db.prepare(`INSERT INTO notifications (id, position, message, created_at, audience, faculty_id, about_request, legacy_read, extra)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET position = excluded.position, message = excluded.message,
      created_at = excluded.created_at, audience = excluded.audience, faculty_id = excluded.faculty_id, about_request = excluded.about_request,
      legacy_read = excluded.legacy_read, extra = excluded.extra`);
    notes.forEach((n, i) => upsert.run(idText(n.id), i, n.message, n.timestamp ?? null, n.audience ?? null, n.facultyId ?? null,
      toBit(n.request), toBit(n.read), extraOf(n, NOTIFICATION_FIELDS)));
    const keep = new Set(notes.map(n => idText(n.id)));
    const drop = db.prepare("DELETE FROM notifications WHERE id = ?");
    db.prepare("SELECT id FROM notifications").all().forEach(row => { if (!keep.has(row.id)) drop.run(row.id); });
    const addA = db.prepare("INSERT INTO activity_log (id, position, kind, detail, at, extra) VALUES (?, ?, ?, ?, ?, ?)");
    (d.activityLog || []).forEach((a, i) => addA.run(idText(a.id), i, a.kind, a.detail, a.timestamp ?? null, extraOf(a, ACTIVITY_FIELDS)));
    SETTING_KEYS.forEach(k => setSetting(db, "data." + k, d[k] === undefined ? null : d[k]));
    setSetting(db, "timeGrid", 30);                                  // its timetables are in half hours (useHalfHourTimes)
    const version = getSetting(db, "data.version", 0) + 1;
    setSetting(db, "data.version", version);
    return version;
  });
}

function loadSchedules(db) {
  const rows = db.prepare("SELECT * FROM schedules ORDER BY role, position").all();
  const classes = groupRows(db.prepare("SELECT * FROM schedule_classes ORDER BY schedule_row_id, position").all(), "schedule_row_id");
  const one = r => withExtra(put(put(put(put(put(put(put(put(put(put(put({}, "id", r.version_id === null ? null : idValue(r.version_id)),
    "kind", r.kind), "generatedAt", r.generated_at), "approvalStatus", r.approval_status), "approvalComment", r.approval_comment),
    "fitness", r.fitness), "feasible", fromBit(r.feasible)), "elapsedMs", r.elapsed_ms), "settings", fromJson(r.settings)),
    "violations", fromJson(r.violations)), "convergence", fromJson(r.convergence)), r.extra);
  const build = r => {
    const s = one(r);
    put(s, "needsRegeneration", fromJson(r.needs_regeneration));
    put(s, "updateSummary", fromJson(r.update_summary));
    s.genes = (classes.get(r.row_id) || []).map(c => Object.assign(put({ facultyId: c.faculty_id, roomId: c.room_id, slotId: c.slot_id }, "lectureSlotId", c.lecture_slot_id),
      c.is_new ? { isNew: true } : {}));
    return s;
  };
  const current = rows.find(r => r.role === "current");
  return { result: current ? build(current) : null, scheduleHistory: rows.filter(r => r.role === "version").map(build) };
}

// The version of the school's data: 0 before the first save, then one more per save.
const dataVersion = db => getSetting(db, "data.version", 0);
// Everybody's copy is out of date from now on, although the data itself is the same (what a chair receives depends on the
// list of departments): a save based on an older copy is refused, and the newest one is loaded.
function outdateCopies(db) { if (dataVersion(db)) setSetting(db, "data.version", dataVersion(db) + 1); }
// The program of every subject, in order: [{ program }].
const subjectPrograms = db => db.prepare("SELECT program FROM subjects ORDER BY position").all().map(r => ({ program: r.program }));

// useHalfHourTimes(db) -> true when a saved timetable was removed. One saved before 2026-12-14 (no "timeGrid" setting of 30)
// gave every class one 1.5-hour period and numbered times by period: it cannot be shown with real class lengths.
function useHalfHourTimes(db) {
  if (getSetting(db, "timeGrid") === 30) return false;
  return transaction(db, () => {
    const had = db.prepare("SELECT 1 FROM schedules LIMIT 1").get() !== undefined;
    if (had) {
      db.exec("DELETE FROM schedules");
      const first = db.prepare("SELECT coalesce(min(position), 0) - 1 AS n FROM notifications").get().n;
      db.prepare("INSERT INTO notifications (id, position, message, created_at, audience) VALUES (?, ?, ?, ?, 'all')")
        .run(idText(Date.now() + Math.random()), first, "Classes now have their real lengths, so the old timetable was removed. Generate the schedule again.", new Date().toISOString());
      outdateCopies(db);
    }
    setSetting(db, "timeGrid", 30);
    return had;
  });
}

// loadSchoolData(db, { readerId }) -> { data, version }; data is null when nothing has been saved yet.
// Each notification's readBy is [readerId] when that account has read it, otherwise []. A notification
// from before read lists (it has the old shared "read" flag) gets a list only when this account has
// read it: SA.canSeeNotification keeps such a notification for the Administrator and Chair, as before.
function loadSchoolData(db, options) {
  const version = dataVersion(db);
  if (!version) return { data: null, version: 0 };
  const readerId = options && options.readerId;
  const lists = (sql, key) => groupRows(db.prepare(sql).all(), key);
  const areas = lists("SELECT * FROM faculty_subject_areas ORDER BY faculty_id, position", "faculty_id");
  const days = lists("SELECT * FROM faculty_days ORDER BY faculty_id, position", "faculty_id");
  const times = lists("SELECT * FROM faculty_teaching_times ORDER BY faculty_id, position", "faculty_id");
  const slots = lists("SELECT * FROM faculty_slots ORDER BY faculty_id, kind, position", "faculty_id");
  const slotsOf = (id, kind) => (slots.get(id) || []).filter(r => r.kind === kind).map(r => r.slot_id);
  const faculty = db.prepare("SELECT * FROM faculty ORDER BY position").all().map(f => withExtra(put(put(put(put(put({
    id: f.id, name: f.name,
    specializations: (areas.get(f.id) || []).map(r => r.area),
    maxUnits: maxHours(f.employment_status),
    preferredDays: (days.get(f.id) || []).map(r => r.day),
    teachingTimes: (times.get(f.id) || []).map(r => r.time),
    unavailableSlotIds: slotsOf(f.id, "unavailable"),
    preferredSlotIds: slotsOf(f.id, "preferred"),
  }, "employmentStatus", SD.employmentStatusOf(f.employment_status)), "idNumber", f.id_number),
    "lastName", f.last_name), "firstName", f.first_name), "middleName", f.middle_name), f.extra));
  const rooms = db.prepare("SELECT * FROM rooms ORDER BY position").all()
    .map(r => withExtra({ id: r.id, name: r.name, type: r.type, capacity: r.capacity }, r.extra));
  const sections = db.prepare("SELECT * FROM subjects ORDER BY position").all().map(s => {
    const o = { id: s.id, subjectCode: s.subject_code };
    put(o, "subjectName", s.subject_name);
    Object.assign(o, { sectionName: s.section_name });
    put(o, "program", s.program);
    Object.assign(o, { requiredSpecialization: s.required_specialization, roomTypeRequired: s.room_type, units: s.units, enrolledStudents: s.enrolled_students });
    put(o, "labUnits", s.lab_units);                       // none for a subject saved before 2026-12-13 (E.labUnitsOf)
    put(o, "yearLevel", s.year_level); put(o, "semester", s.semester); put(o, "schoolYear", s.school_year); put(o, "category", s.category);
    o.fixedSlotId = s.fixed_slot_id;                       // null when the subject has no fixed time
    put(o, "prerequisiteCode", s.prerequisite_code);
    put(o, "orangeAppsCode", s.orangeapps_code); put(o, "classInCode", s.classin_code);
    return withExtra(o, s.extra);
  });
  const read = new Set(readerId ? db.prepare("SELECT notification_id FROM notification_reads WHERE account_id = ?").all(readerId).map(r => r.notification_id) : []);
  const notifications = db.prepare("SELECT * FROM notifications ORDER BY position").all().map(n => {
    const o = { id: idValue(n.id), message: n.message };
    put(o, "timestamp", n.created_at); put(o, "audience", n.audience); put(o, "facultyId", n.faculty_id);
    put(o, "request", fromBit(n.about_request)); put(o, "read", fromBit(n.legacy_read));
    if (read.has(n.id)) o.readBy = [readerId];
    else if (n.legacy_read === null) o.readBy = [];
    return withExtra(o, n.extra);
  });
  const activityLog = db.prepare("SELECT * FROM activity_log ORDER BY position").all()
    .map(a => withExtra(put({ id: idValue(a.id), kind: a.kind, detail: a.detail }, "timestamp", a.at), a.extra));
  // The workbook roster (data.facultyRoster): left out when empty, so data saved before it keeps the same shape.
  const rAreas = lists("SELECT * FROM faculty_roster_subject_areas ORDER BY roster_position, position", "roster_position");
  const rDays = lists("SELECT * FROM faculty_roster_days ORDER BY roster_position, position", "roster_position");
  const rTimes = lists("SELECT * FROM faculty_roster_teaching_times ORDER BY roster_position, position", "roster_position");
  const rSlots = lists("SELECT * FROM faculty_roster_slots ORDER BY roster_position, kind, position", "roster_position");
  const rSlotsOf = (pos, kind) => (rSlots.get(pos) || []).filter(r => r.kind === kind).map(r => r.slot_id);
  const facultyRoster = db.prepare("SELECT * FROM faculty_roster ORDER BY position").all().map(r => {
    const o = { name: r.name, specializations: (rAreas.get(r.position) || []).map(x => x.area) };
    put(o, "lastName", r.last_name); put(o, "firstName", r.first_name); put(o, "middleName", r.middle_name);
    put(o, "idNumber", r.id_number); put(o, "employmentStatus", SD.employmentStatusOf(r.employment_status));
    o.preferredDays = (rDays.get(r.position) || []).map(x => x.day);
    o.unavailableSlotIds = rSlotsOf(r.position, "unavailable");
    o.preferredTimeSlotIds = rSlotsOf(r.position, "preferred");
    o.teachingTimes = (rTimes.get(r.position) || []).map(x => x.time);
    return o;
  });
  const data = Object.assign({ faculty, rooms, sections }, loadSchedules(db), { notifications, activityLog });
  if (facultyRoster.length) data.facultyRoster = facultyRoster;
  SETTING_KEYS.forEach(k => { data[k] = getSetting(db, "data." + k, null); });
  return { data, version };
}

// ---------------------------------------------------------------------
// Accounts (in the same shape as accounts.js uses)
// ---------------------------------------------------------------------
const accountFromRow = r => (r ? {
  id: r.id, username: r.username, name: r.name, ...SA.nameParts({ lastName: r.last_name, firstName: r.first_name, middleName: r.middle_name }),
  role: r.role, facultyName: r.faculty_name, department: r.department,
  salt: r.password_salt, hash: r.password_hash, iterations: r.password_iterations,
  mustChangePassword: r.must_change_password === 1, disabled: r.disabled === 1,
  createdAt: r.created_at, passwordChangedAt: r.password_changed_at,
  totpSecret: r.totp_secret, totpLastStep: r.totp_last_step, twoStepSince: r.two_step_since,
} : null);
const accountValues = a => [a.username, a.name, a.role, a.facultyName ?? null, a.salt, a.hash, a.iterations, a.mustChangePassword ? 1 : 0,
  a.disabled ? 1 : 0, a.createdAt ?? null, a.passwordChangedAt ?? null, a.totpSecret ?? null, a.totpLastStep ?? null, a.twoStepSince ?? null, a.department ?? null,
  a.lastName || null, a.firstName || null, a.middleName || null];
function insertAccount(db, a) {
  db.prepare(`INSERT INTO accounts (id, username, name, role, faculty_name, password_salt, password_hash, password_iterations, must_change_password,
    disabled, created_at, password_changed_at, totp_secret, totp_last_step, two_step_since, department, last_name, first_name, middle_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(a.id, ...accountValues(a));
}
function updateAccount(db, a) {
  db.prepare(`UPDATE accounts SET username = ?, name = ?, role = ?, faculty_name = ?, password_salt = ?, password_hash = ?, password_iterations = ?,
    must_change_password = ?, disabled = ?, created_at = ?, password_changed_at = ?, totp_secret = ?, totp_last_step = ?, two_step_since = ?, department = ?,
    last_name = ?, first_name = ?, middle_name = ? WHERE id = ?`)
    .run(...accountValues(a), a.id);
}
const findAccountById = (db, id) => accountFromRow(db.prepare("SELECT * FROM accounts WHERE id = ?").get(id));
const findAccountByUsername = (db, username) => accountFromRow(db.prepare("SELECT * FROM accounts WHERE username = ?").get(SA.normalizeUsername(username)));
const listAccounts = db => db.prepare("SELECT * FROM accounts ORDER BY rowid").all().map(accountFromRow);
function deleteAccount(db, id) { db.prepare("DELETE FROM accounts WHERE id = ?").run(id); }

// ---------------------------------------------------------------------
// Sessions: a random 32-byte token in the browser's cookie; only its SHA-256 here
// ---------------------------------------------------------------------
function createSession(db, accountId, stage, now) {
  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token_hash, account_id, stage, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)").run(sha256(token), accountId, stage, now, now);
  return token;
}
function findSession(db, token) {
  if (typeof token !== "string" || !token) return null;
  const r = db.prepare("SELECT rowid, * FROM sessions WHERE token_hash = ?").get(sha256(token));
  return r ? { rowid: r.rowid, accountId: r.account_id, stage: r.stage, createdAt: r.created_at, lastSeenAt: r.last_seen_at, pendingTotpSecret: r.pending_totp_secret } : null;
}
// Has the same account fully signed in again since this session began? A new row's rowid is bigger than every row already there.
function hasNewerSignIn(db, session) {
  return !!db.prepare("SELECT 1 FROM sessions WHERE account_id = ? AND stage = 'signed-in' AND rowid > ?").get(session.accountId, session.rowid);
}
function touchSession(db, token, now) { db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(now, sha256(token)); }
function updateSession(db, token, fields) {
  const s = findSession(db, token);
  if (!s) return;
  db.prepare("UPDATE sessions SET stage = ?, pending_totp_secret = ?, last_seen_at = ? WHERE token_hash = ?").run(
    fields.stage ?? s.stage, fields.pendingTotpSecret === undefined ? s.pendingTotpSecret : fields.pendingTotpSecret,
    fields.lastSeenAt ?? s.lastSeenAt, sha256(token));
}
function deleteSession(db, token) { db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token)); }
function deleteSessionsOf(db, accountId) { db.prepare("DELETE FROM sessions WHERE account_id = ?").run(accountId); }
// Sessions without activity since `before` (a browser that never came back); each sign-in clears them.
function deleteStaleSessions(db, before) { db.prepare("DELETE FROM sessions WHERE last_seen_at < ?").run(before); }

// ---------------------------------------------------------------------
// The sign-in lockout record (the object accounts.js works with)
// ---------------------------------------------------------------------
function loadGuard(db) {
  const g = {};
  db.prepare("SELECT * FROM signin_attempts").all().forEach(r => { g[r.key] = { failures: r.failures, lockedUntil: r.locked_until, lastAt: r.last_at }; });
  return g;
}
function saveGuard(db, guard) {
  transaction(db, () => {
    db.exec("DELETE FROM signin_attempts");
    const add = db.prepare("INSERT INTO signin_attempts (key, failures, locked_until, last_at) VALUES (?, ?, ?, ?)");
    Object.keys(guard || {}).forEach(k => { const g = guard[k]; add.run(k, g.failures || 0, g.lockedUntil || 0, g.lastAt || 0); });
  });
}

// ---------------------------------------------------------------------
// The security log (newest LOG_MAX entries)
// ---------------------------------------------------------------------
function addLogEntry(db, e) {
  db.prepare("INSERT INTO security_log (id, at, kind, who, detail) VALUES (?, ?, ?, ?, ?)").run(e.id, e.at, e.kind, e.who || "", e.detail || "");
  db.prepare("DELETE FROM security_log WHERE seq <= (SELECT seq FROM security_log ORDER BY seq DESC LIMIT 1 OFFSET ?)").run(LOG_MAX);
}
const listLog = db => db.prepare("SELECT id, at, kind, who, detail FROM security_log ORDER BY seq DESC LIMIT ?").all(LOG_MAX).map(r => ({ ...r }));

// ---------------------------------------------------------------------
// Notification read marks (per account)
// ---------------------------------------------------------------------
function markRead(db, accountId, ids) {
  const add = db.prepare("INSERT OR IGNORE INTO notification_reads (notification_id, account_id) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM notifications WHERE id = ?)");
  transaction(db, () => (ids || []).forEach(id => { const t = idText(id); add.run(t, accountId, t); }));
}
const readIdsOf = (db, accountId) => db.prepare("SELECT notification_id FROM notification_reads WHERE account_id = ?").all(accountId).map(r => idValue(r.notification_id));

module.exports = {
  LOG_MAX, prepareDatabase, openDatabase, transaction, getSetting, setSetting, saveSchoolData, dataVersion, outdateCopies, useHalfHourTimes, subjectPrograms, loadSchoolData,
  insertAccount, updateAccount, findAccountById, findAccountByUsername, listAccounts, deleteAccount,
  createSession, findSession, hasNewerSignIn, touchSession, updateSession, deleteSession, deleteSessionsOf, deleteStaleSessions,
  loadGuard, saveGuard, addLogEntry, listLog, markRead, readIdsOf,
};
