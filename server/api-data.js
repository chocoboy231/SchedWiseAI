/* =====================================================================
   SchedWiseAI — the school's data  (server/api-data.js)
   ---------------------------------------------------------------------
     GET  /api/data                  the data and its version: only what the role may see
     PUT  /api/data                  replace it, with the version it was based on
     POST /api/requests              file a leave or availability request
     POST /api/notifications/read    mark notifications read, for this account only
   The Administrator, Chair and IT staff replace the whole data when they
   save (they edit, upload, reset or restore it), so they receive all of it.
   A Faculty Member receives their own part (forFaculty) and never sends the
   whole data: they file requests and read marks here, and the server fills
   in which teacher a request is for.
   ===================================================================== */
"use strict";
const { E, SA, SD } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");
const TA = require("./teacher-accounts.js");
const { checkLock, lockEvent } = require("./lock.js");

const SAVE_ACTIONS = ["editSchedule", "uploadData", "resetData", "backup"];   // roles that replace the data
const REQUEST_TYPES = ["Availability Change", "Leave Request"];
const NOTIFICATIONS_KEPT = 100;                       // as in the app: newest first, the oldest dropped after 100
const AUDIT_MAX = 20, RENAMES_MAX = 50, FOLLOW_MAX = 2000;   // log lines, renamed teachers and names an upload changes, in one save
const SLOT_BY_ID = Object.fromEntries(E.buildTimeSlots().map(t => [t.id, t]));
const STALE = "Someone else saved changes after you loaded the data, so this change was not saved.";
const NOT_LINKED = "Your account is not linked to a teacher in the Faculty list. Ask an Administrator or IT staff member to check your account on the Accounts page.";

const canReplace = role => SAVE_ACTIONS.some(action => SA.can(role, action));

// The current schedule as a Faculty Member receives it. Every class stays (the timetable must line up
// with the subjects), with other teachers by number only. The update notices keep only what is about
// this teacher: the flag that their own approved request moves classes, their own line in "What
// changed" (without the notes, which name other teachers) and their own moved classes. The reasons
// are left out: they name the teacher or room concerned. So are the names of who approved it and of
// the teacher who was given classes (`given` says that somebody was).
function scheduleFor(schedule, mine) {
  const out = Object.assign({}, schedule);
  delete out.approvedBy;
  const own = c => mine(c.from) || mine(c.to);
  const flag = schedule.needsRegeneration;
  if (flag) out.needsRegeneration = { at: flag.at, triggers: (flag.triggers || []).filter(t => t && t.kind === "blocked" && mine(t))
    .map(t => ({ kind: t.kind, facultyId: t.facultyId, slotIds: t.slotIds, preferredSlotIds: t.preferredSlotIds })) };
  const u = schedule.updateSummary;
  if (u) out.updateSummary = { changes: (u.changes || []).filter(own), moved: u.moved, unchanged: u.unchanged, shifted: u.shifted,
    honoured: (u.honoured || []).filter(mine).map(h => Object.assign({}, h, { notes: [] })), given: !!u.gaveTo };
  if (Array.isArray(schedule.changes)) out.changes = schedule.changes.filter(own);
  return out;
}

// forFaculty(data, account): their own teacher record and requests, the notifications meant for them,
// all subjects and rooms, and the current schedule; no history and no activity log. The platform codes
// (OrangeApps, ClassIn) are those of the classes they teach in the current schedule, and no others.
// averageUnits is the school's average load, which their own load status is compared with ("Light load").
const NO_CODES = Object.fromEntries(E.PLATFORMS.map(p => [p.key, ""]));
function forFaculty(data, account) {
  const me = SA.linkedFaculty(account, data.faculty);
  const myId = me ? me.id : null;
  const mine = x => myId != null && !!x && x.facultyId === myId;
  return Object.assign({}, data, {
    faculty: me ? [me] : [],
    sections: data.sections.map((s, i) => (mine(data.result && data.result.genes[i]) ? s : E.withCodes(s, NO_CODES))),
    leaveRequests: data.leaveRequests.filter(mine),
    notifications: data.notifications.filter(n => SA.canSeeNotification(n, account.role, myId)),
    scheduleHistory: [], activityLog: [],
    result: data.result ? scheduleFor(data.result, mine) : null,
    averageUnits: data.result ? E.averageUnits(data.faculty, data.sections, data.result.genes) : 0,
  });
}

// The teacher a Faculty Member account belongs to, or null (also for the other roles).
const myTeacher = (account, data) => (data && account.role === "faculty" ? SA.linkedFaculty(account, data.faculty) : null);

// A list of time slots from the request form: whole numbers on the grid, no repeats, in order; null when it is not one.
function slotList(x) {
  if (x == null) return [];
  if (!Array.isArray(x) || !x.every(id => Number.isInteger(id) && SLOT_BY_ID[id])) return null;
  return Array.from(new Set(x)).sort((a, b) => a - b);
}
// A date from the form: "" or 2026-12-01; null when it is neither.
const dateOf = x => (x == null || x === "" ? "" : typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
// The class a request is about: { subjectId, subjectText } ("IT302 · BSIT-3A", written here from the school's own data),
// {} for all of the teacher's subjects, or null when it is not one of that teacher's classes in the current schedule.
function requestClass(subjectId, teacher, data) {
  if (subjectId == null || subjectId === "") return {};
  const k = Number.isInteger(subjectId) ? data.sections.findIndex(s => s.id === subjectId) : -1;
  const gene = k >= 0 && data.result ? data.result.genes[k] : null;
  if (!gene || gene.facultyId !== teacher.id) return null;
  return { subjectId, subjectText: data.sections[k].subjectCode + " · " + data.sections[k].sectionName };
}
// An id no other record in the list has (the app uses the time; two in one millisecond get the next number).
function freeId(start, list) {
  const taken = new Set(list.map(x => x.id));
  let id = start;
  while (taken.has(id)) id += 1;
  return id;
}

function register({ db, route, HttpError, LIMITS }) {
  route("GET", "/api/data", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    const { data, version } = DB.loadSchoolData(db, { readerId: s.account.id });
    return { body: { data: data && !canReplace(s.account.role) ? forFaculty(data, s.account) : data, version } };
  });

  // Replaces everything in one transaction. Refused when someone saved since this browser loaded the
  // data (409), or when the data is damaged (400, the same checks as restoring a backup).
  //   audit: one security-log line, or a list of them (two quick decisions can share one save), for
  //          the actions this save carries; all are checked before anything is saved.
  //   renamed: [{ from, to }] teachers renamed on the Faculty page: the Faculty Member accounts linked
  //          to the old name follow the new one (accounts are linked to a teacher by name).
  //   followNames: the same for names an upload changes (and the person's own name, when it was the teacher's).
  //   makeAccounts: "all" or a list of names: an account for each of those teachers who has none. The answer
  //          then has newAccounts, the list to hand out (see teacher-accounts.js). Both need manageAccounts.
  //   lock: what a save does to an approved, and so locked, schedule (see lock.js); refused (403) when it
  //          changes more than it says, or when the role may not. What happens to the lock is always in the
  //          security log: the server writes the line itself when the save brings none.
  // Everything a save carries is one transaction: the data, the log lines, the links and the accounts.
  route("PUT", "/api/data", async ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body;
    if (!canReplace(s.account.role)) throw new HttpError(403, "Your role cannot do that.");
    const lines = (Array.isArray(b.audit) ? b.audit.slice(0, AUDIT_MAX) : [b.audit]).map(a => A.checkAudit(s.account, a, HttpError)).filter(Boolean);
    if (b.renamed != null && !SA.can(s.account.role, "editSchedule")) throw new HttpError(403, "Your role cannot do that.");
    if (b.makeAccounts != null || b.followNames != null) A.requirePermission(s.account, "manageAccounts", HttpError);
    const asked = TA.teachersAsked(b.makeAccounts, HttpError);
    const current = DB.dataVersion(db);
    if (b.baseVersion !== current) throw new HttpError(409, STALE, { changed: true, version: current });
    const problem = SD.checkData(b.data, { where: "the data" });
    if (problem) throw new HttpError(400, problem);
    if (E.isLocked(b.data.result) || E.isLocked({ approvalStatus: DB.scheduleStatus(db) })) {
      const before = DB.loadSchoolData(db).data, refused = checkLock(before, b.data, b.lock, s.account.role);
      if (refused) throw new HttpError(403, refused, { scheduleLocked: true });
      const event = lockEvent(before, b.data, b.lock);
      if (event && !lines.some(l => l.kind === "Schedule" || l.kind === "Backup")) lines.push({ kind: "Schedule", detail: event });
    }
    const names = new Set(b.data.faculty.map(f => SA.canonicalName(f.name)));
    const pairs = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []).filter(y => y && typeof y.from === "string" && typeof y.to === "string");
    const renames = pairs(b.renamed, RENAMES_MAX).map(x => ({ from: x.from, to: x.to, options: {} }))
      .concat(pairs(b.followNames, FOLLOW_MAX).map(x => ({ from: x.from, to: x.to, options: { personToo: true } })));
    if (renames.some(x => !names.has(SA.canonicalName(x.to)))) throw new HttpError(400, "A renamed teacher must be in the Faculty list.");
    const relinked = accounts => renames.reduce((list, x) => SA.relinkAfterRename(list, x.from, x.to, x.options), accounts);
    // New accounts first need their passwords hashed, which takes a moment: then the version is checked again.
    const accountsNow = relinked(DB.listAccounts(db));
    const teachers = TA.teachersToMake(asked, b.data.faculty, accountsNow);
    const prepared = teachers.length ? await TA.prepare(teachers, accountsNow) : [];
    if (prepared.length) {
      A.requireAccount(db, ctx, HttpError);
      if (DB.dataVersion(db) !== current) throw new HttpError(409, STALE, { changed: true, version: DB.dataVersion(db) });
    }
    let version;
    try {
      version = DB.transaction(db, () => {
        const saved = DB.saveSchoolData(db, b.data);
        lines.forEach(line => A.logEvent(db, ctx.now, line.kind, s.account.username, line.detail));
        const accounts = DB.listAccounts(db);
        relinked(accounts).forEach((a, i) => {
          if (a === accounts[i]) return;
          DB.updateAccount(db, a);
          A.logEvent(db, ctx.now, "Account", s.account.username, "Linked the account “" + a.username + "” to the renamed teacher “" + a.facultyName + "”");
        });
        TA.insert(db, prepared, HttpError);
        TA.logMade(db, ctx.now, s.account.username, prepared);
        return saved;
      });
    } catch (e) { if (e.badData) throw new HttpError(400, e.message); throw e; }
    return { body: Object.assign({ version }, asked ? { newAccounts: TA.listOf(prepared) } : {}) };
  }, { limit: LIMITS.data });

  // A Faculty Member files for their own teacher, whatever the browser says; the Administrator and the
  // Chair (who decide requests) file for the teacher they choose. The checks are the request form's.
  route("POST", "/api/requests", ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body, role = s.account.role;
    if (role !== "faculty" && !SA.can(role, "decideRequests")) throw new HttpError(403, "Your role cannot do that.");
    const { data } = DB.loadSchoolData(db);
    let teacher;
    if (role === "faculty") {
      teacher = myTeacher(s.account, data);
      if (!teacher) throw new HttpError(403, NOT_LINKED);
    } else {
      if (b.facultyId == null) throw new HttpError(400, "Choose a faculty member.");
      teacher = data && data.faculty.find(f => f.id === b.facultyId);
      if (!teacher) throw new HttpError(400, "That teacher is no longer in the Faculty list.");
    }
    if (!REQUEST_TYPES.includes(b.type)) throw new HttpError(400, "Choose Availability Change or Leave Request.");
    const isLeave = b.type === "Leave Request";
    const slotIds = slotList(b.slotIds), preferredSlotIds = isLeave ? [] : slotList(b.preferredSlotIds);
    if (!slotIds || !preferredSlotIds) throw new HttpError(400, "Pick the times from the grid.");
    if (!slotIds.length && !preferredSlotIds.length) throw new HttpError(400, "Pick at least one time slot on the grid.");
    if (slotIds.some(id => preferredSlotIds.includes(id))) throw new HttpError(400, "A time cannot be both “Can't teach” and “Prefer instead”.");
    const description = typeof b.description === "string" ? b.description.trim() : "";
    if (!description) throw new HttpError(400, "Please give a reason.");
    const dateFrom = isLeave ? dateOf(b.dateFrom) : "", dateTo = isLeave ? dateOf(b.dateTo) : "";
    if (dateFrom === null || dateTo === null) throw new HttpError(400, "Use dates like 2026-12-01.");
    const about = requestClass(b.subjectId, teacher, data);
    if (!about) throw new HttpError(400, "Choose one of the teacher's own classes, or all subjects.");
    const at = new Date(ctx.now).toISOString();
    const request = Object.assign({ id: freeId(ctx.now, data.leaveRequests), facultyId: teacher.id, type: b.type, description, slotIds, preferredSlotIds,
      dateFrom, dateTo, status: "Pending", createdAt: at }, about);
    const notification = { id: freeId(ctx.now + Math.random(), data.notifications), timestamp: at, readBy: [], facultyId: teacher.id,
      message: E.newRequestText(request, teacher.name, SLOT_BY_ID) };
    const version = DB.saveSchoolData(db, Object.assign({}, data, {
      leaveRequests: [request].concat(data.leaveRequests),
      notifications: [notification].concat(data.notifications).slice(0, NOTIFICATIONS_KEPT),
    }));
    return { body: { request, notification, version } };
  });

  // Read marks belong to the account; they are not part of the data, so its version does not change.
  // Only notifications this person may see are marked.
  route("POST", "/api/notifications/read", ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body;
    const { data } = DB.loadSchoolData(db, { readerId: s.account.id });
    const teacher = myTeacher(s.account, data);
    const visible = (data ? data.notifications : []).filter(n => SA.canSeeNotification(n, s.account.role, teacher ? teacher.id : null)).map(n => n.id);
    let ids;
    if (b.all === true) ids = visible;
    else if (Array.isArray(b.ids)) ids = b.ids.filter(id => visible.includes(id));
    else throw new HttpError(400, "Say which notifications to mark read.");
    DB.markRead(db, s.account.id, ids);
    return { body: { ok: true } };
  });
}

module.exports = { register, forFaculty };
