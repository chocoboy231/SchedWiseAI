/* =====================================================================
   SchedWiseAI — the school's data  (server/api-data.js)
   ---------------------------------------------------------------------
     GET  /api/data                  the data and its version: only what the role may see
     GET  /api/live/<version>        asked every few seconds: { version } while it is still <version>, else what
                                     GET /api/data answers (live notifications); asking is not activity
     PUT  /api/data                  replace it, with the version it was based on
     POST /api/notifications/read    mark notifications read, for this account only
     POST /api/signoff               a department's answer for the current schedule, or a Super Admin reopening one
   The Administrator replaces the whole data when they save
   (they edit, upload, reset or restore it), so they receive all of it.
   A Dean or Program Chair receives and sends only their department's copy
   (departments.js; both are SA.isScoped): their changes are merged into the
   whole data here, and a save that reaches outside the department is
   refused and logged.
   A Faculty Member receives their own part (forFaculty) and never sends the
   whole data: they only send read marks here.
   ===================================================================== */
"use strict";
const { E, SA, SD, DEP } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");
const TA = require("./teacher-accounts.js");
const CA = require("./chair-accounts.js");
const { departmentsOf } = require("./api-departments.js");
const { checkLock, lockEvent, overMaximum } = require("./lock.js");

const SAVE_ACTIONS = ["editSchedule", "uploadData", "resetData", "backup"];   // roles that replace the data
const AUDIT_MAX = 20, RENAMES_MAX = 50, FOLLOW_MAX = 2000;   // log lines, renamed teachers and names an upload changes, in one save
const STALE = "Someone else saved changes after you loaded the data, so this change was not saved.";
const NOTICES_MAX = 100, REASON_MAX = 200;   // as in the app: the newest notices are kept; a Not yet's reason

const canReplace = role => SAVE_ACTIONS.some(action => SA.can(role, action));      // a chair too, for their own department's part

// A Department Chair reached outside their department: one line in the security log, and nothing of it is done.
function refuseOutside(db, ctx, account, what, why, HttpError) {
  const department = DEP.findDepartment(departmentsOf(db), account.department);
  A.logEvent(db, ctx.now, "Refused", account.username, what + " outside the department (" + (department ? department.name : "none") + "): " + why);
  throw new HttpError(403, why, { outsideDepartment: true });
}

// The current schedule as a Faculty Member receives it. Every class stays (the timetable must line up
// with the subjects), with other teachers by number only. The update notices keep only what is about
// this teacher: an old flag that their own times move classes, their own line in "What
// changed" (without the notes, which name other teachers) and their own moved classes. The reasons
// are left out: they name the teacher or room concerned. So are the names of who approved it and of
// the teacher who was given classes (`given` says that somebody was).
function scheduleFor(schedule, mine) {
  const out = Object.assign({}, schedule);
  delete out.approvedBy;
  delete out.signoffs;       // the departments' answers name who gave them and why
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

// forFaculty(data, account): their own teacher record, the notifications meant for them,
// all subjects and rooms, and the current schedule; no history and no activity log. The platform codes
// (OrangeApps, ClassIn) are those of the classes they teach in the current schedule, and no others.
// averageUnits is the school's average load, which their own load status is compared with ("Light load").
// The workbook roster (facultyRoster) is left out: it names every teacher in the school, and only the roles that add
// teachers use it.
const NO_CODES = Object.fromEntries(E.PLATFORMS.map(p => [p.key, ""]));
function forFaculty(data, account) {
  const me = SA.linkedFaculty(account, data.faculty);
  const myId = me ? me.id : null;
  const mine = x => myId != null && !!x && x.facultyId === myId;
  const { facultyRoster, ...rest } = data;
  return Object.assign({}, rest, {
    faculty: me ? [me] : [],
    sections: data.sections.map((s, i) => (mine(data.result && data.result.genes[i]) ? s : E.withCodes(s, NO_CODES))),
    notifications: data.notifications.filter(n => SA.canSeeNotification(n, account.role, myId)),
    scheduleHistory: [], activityLog: [],
    result: data.result ? scheduleFor(data.result, mine) : null,
    averageUnits: data.result ? E.averageUnits(data.faculty, data.sections, data.result.genes) : 0,
  });
}

// The teacher a Faculty Member account belongs to, or null (also for the other roles).
const myTeacher = (account, data) => (data && account.role === "faculty" ? SA.linkedFaculty(account, data.faculty) : null);

// deleteAccounts as sent: null (none), or { ids, deans }. Refused when it is not that, or when it names an account an upload
// never deletes: a Super Admin's, or the person's own.
const DELETE_MAX = 2500, ACCOUNTS_CHANGED = "Accounts were changed meanwhile, so nothing was saved. Try again.";
function deletionAsked(x, me, accounts, HttpError) {
  if (x == null) return null;
  const strings = (list, max) => Array.isArray(list) && list.length <= max && list.every(v => typeof v === "string");
  if (!x || typeof x !== "object" || !strings(x.ids, DELETE_MAX) || !strings(x.deans, DELETE_MAX)) throw new HttpError(400, "Say which accounts the upload deletes.");
  const roleOf = new Map(accounts.map(a => [a.id, a.role]));
  if (x.ids.some(id => id === me.id || roleOf.get(id) === "admin")) throw new HttpError(400, "These accounts cannot be deleted by an upload.");
  return { ids: Array.from(new Set(x.ids)), deans: x.deans };
}

function register({ db, route, HttpError, LIMITS }) {
  // Who answers for this data's schedule, and what each has answered.
  const approvalsOf = data => DEP.approvals(data, departmentsOf(db), DB.listAccounts(db));
  // The data, its version and who has answered (left out when nobody is asked), as this account may see them.
  function dataFor(account) {
    const { data, version } = DB.loadSchoolData(db, { readerId: account.id }), role = account.role;
    const approvals = DEP.approvalsFor(approvalsOf(data), account), asked = approvals.length ? { approvals } : {};
    if (SA.isScoped(role)) return Object.assign({ data: DEP.forChair(data, departmentsOf(db), account.department), version }, asked);   // without a department: an empty copy
    return Object.assign({ data: data && !canReplace(role) ? forFaculty(data, account) : data, version }, asked);
  }
  route("GET", "/api/data", ctx => ({ body: dataFor(A.requireAccount(db, ctx, HttpError).account) }));
  // Passive, so a page left open still signs out after 15 minutes without the person doing anything.
  route("GET", /^\/api\/live\/(\d+)$/, ctx => {
    const s = A.requireAccount(db, ctx, HttpError, { passive: true }), version = DB.dataVersion(db);
    return { body: String(version) === ctx.params[0] ? { version } : dataFor(s.account) };
  });

  // Replaces everything in one transaction. Refused when someone saved since this browser loaded the
  // data (409), or when the data is damaged (400, the same checks as restoring a backup).
  // A Department Chair sends their copy: what they changed is merged into the whole data (DEP.mergeChair), and the checks
  // below go by the result. Refused (403, and logged) when it reaches outside their department; out of date (409) when
  // something of theirs is missing from it without being declared in
  //   removed: { sections: [ids], faculty: [ids] }   classes and teachers they deleted.
  // refresh in the answer: what they may see is another list now (their own change did that); load the copy again.
  //   audit: one security-log line, or a list of them (two quick decisions can share one save), for
  //          the actions this save carries; all are checked before anything is saved.
  //   renamed: [{ from, to }] teachers renamed on the Faculty page: the Faculty Member accounts linked
  //          to the old name follow the new one (accounts are linked to a teacher by name).
  //   followNames: the same for names an upload changes (and the person's own name, when it was the teacher's).
  //   makeAccounts: "all" or a list of names: an account for each of those teachers who has none. The answer
  //          then has newAccounts, the list to hand out (see teacher-accounts.js). Both need manageAccounts.
  //   makeChairs: the rows of the workbook's Deans and Program Chairs sheet: an account for each Dean or Program Chair who
  //          has none (see chair-accounts.js); in newAccounts too. One bad row and nothing is saved. Needs manageAccounts.
  //   deleteAccounts: { ids, deans }: the accounts "Replace your data?" showed as not in the new file (SA.uploadAccountsPlan's
  //          old) and the employee numbers of the file's Deans and Program Chairs. The server works the list out again from the
  //          accounts and the data being saved (SA.oldAccounts) and deletes them in the same step; when it is another list by
  //          then, nothing is saved (409). Never a Super Admin's account, nor the person's own (400). Needs
  //          manageAccounts. The answer then has deletedAccounts, their usernames.
  //   lock: what a save does to an approved, and so locked, schedule (see lock.js); refused (403) when it
  //          changes more than it says, or when the role may not. What happens to the lock is always in the
  //          security log: the server writes the line itself when the save brings none.
    //          No class may go to a teacher with no room for it, a status change may not leave a teacher over their cap,
    //          and a backup may not restore an over-limit schedule (lock.js, overMaximum): refused (403, overMaximum).
  // Everything a save carries is one transaction: the data, the log lines, the links and the accounts.
  route("PUT", "/api/data", async ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body;
    if (!canReplace(s.account.role)) throw new HttpError(403, "Your role cannot do that.");
    const lines = (Array.isArray(b.audit) ? b.audit.slice(0, AUDIT_MAX) : [b.audit]).map(a => A.checkAudit(s.account, a, HttpError)).filter(Boolean);
    if (b.renamed != null && !SA.can(s.account.role, "editSchedule")) throw new HttpError(403, "Your role cannot do that.");
    if (b.makeAccounts != null || b.followNames != null || b.makeChairs != null || b.deleteAccounts != null) A.requirePermission(s.account, "manageAccounts", HttpError);
    // A page loaded before classes had their real lengths would save times numbered by period.
    if (b.data && (b.data.result || (b.data.scheduleHistory || []).length) && b.data.timeGrid !== 30) throw new HttpError(409, "SchedWiseAI was updated. Reload this page, then do it again.");
    const asked = TA.teachersAsked(b.makeAccounts, HttpError), chairRows = CA.rowsAsked(b.makeChairs, HttpError), deletion = deletionAsked(b.deleteAccounts, s.account, DB.listAccounts(db), HttpError);
    const current = DB.dataVersion(db);
    if (b.baseVersion !== current) throw new HttpError(409, STALE, { changed: true, version: current });
    const problem = SD.checkData(b.data, { where: "the data" });
    if (problem) throw new HttpError(400, problem);
    const pairs = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []).filter(y => y && typeof y.from === "string" && typeof y.to === "string");
    const departments = departmentsOf(db), chair = SA.isScoped(s.account.role), role = s.account.role;
    const before = DB.loadSchoolData(db).data;      // null before the first save
    let data = b.data, renamed = pairs(b.renamed, RENAMES_MAX);
    if (chair) {
      const merged = DEP.mergeChair(before, b.data, departments, s.account.department, { removed: b.removed, renamed });
      if (merged.refused) refuseOutside(db, ctx, s.account, "A save", merged.refused, HttpError);
      if (merged.stale) throw new HttpError(409, STALE, { changed: true, version: current });
      const damaged = SD.checkData(merged.data, { where: "the data" });
      if (damaged) throw new HttpError(400, damaged);
      data = merged.data; renamed = merged.renamed;
    }
    // An approved department's classes are locked like an approved schedule, whoever saves.
    const answered = approvalsOf(before), held = before ? DEP.lockedSubjects(answered, before.sections) : new Set();
    if (E.isLocked(data.result) || (before && E.isLocked(before.result)) || held.size) {
      const refused = checkLock(before, data, b.lock, role, held);
      if (refused) throw new HttpError(403, refused, { scheduleLocked: true });
      const event = lockEvent(before, data, b.lock);
      if (event && !lines.some(l => l.kind === "Schedule" || l.kind === "Backup")) lines.push({ kind: "Schedule", detail: event });
    }
    if (data.result) {
      const restoring = b.lock && b.lock.kind === "restore" && SA.can(s.account.role, "backup");
      const over = overMaximum(restoring ? null : before, data);
      if (over) throw new HttpError(403, over, { overMaximum: true });
      if (!restoring && before && before.result) {
        const oldHours = E.hoursByTeacher(before.faculty, before.sections, before.result.genes);
        const repairedDowngrade = data.faculty.some(f => {
          const old = before.faculty.find(x => x.id === f.id);
          return old && E.maxHoursOf(SD.employmentStatusOf(f.employmentStatus)) < E.maxHoursOf(SD.employmentStatusOf(old.employmentStatus))
            && (oldHours[f.id] || 0) > E.maxHoursOf(SD.employmentStatusOf(f.employmentStatus));
        });
        if (repairedDowngrade) {
          const conflicts = E.countViolations(data.faculty, data.rooms, data.sections, E.buildTimeSlots(), data.result.genes);
          if (conflicts.total > 0) throw new HttpError(403, "The workload repair must leave the schedule without unresolved conflicts. Nothing was saved.", { statusRepairInvalid: true });
        }
      }
    }
    // The answers are the server's: what a save brings is replaced, except a backup's own (departments.js keptSignoffs).
    const kind = b.lock && ((b.lock.kind === "unlock" && SA.can(role, "approveSchedule")) || (b.lock.kind === "restore" && SA.can(role, "backup"))) ? b.lock.kind : null;
    if (data.result) {
      const kept = DEP.keptSignoffs(before, data, departments, kind);
      data = Object.assign({}, data, { result: Object.assign({}, data.result, { signoffs: kept && Object.keys(kept).length ? kept : undefined }) });
    }
    const names = new Set(data.faculty.map(f => SA.canonicalName(f.name)));
    const renames = renamed.map(x => ({ from: x.from, to: x.to, options: {} }))
      .concat(pairs(b.followNames, FOLLOW_MAX).map(x => ({ from: x.from, to: x.to, options: { personToo: true } })));
    if (renames.some(x => !names.has(SA.canonicalName(x.to)))) throw new HttpError(400, "A renamed teacher must be in the Faculty list.");
    const relinked = accounts => renames.reduce((list, x) => SA.relinkAfterRename(list, x.from, x.to, x.options), accounts);
    // New accounts first need their passwords hashed, which takes a moment: then the version is checked again.
    const accountsNow = relinked(DB.listAccounts(db));
    const chairs = DEP.chairPlan(chairRows || [], accountsNow, departments, { teachers: data.faculty });
    if (chairs.errors.length) throw new HttpError(400, "Deans and Program Chairs, row " + chairs.errors[0].row + ": " + chairs.errors[0].message
      + (chairs.errors.length > 1 ? " (" + (chairs.errors.length - 1) + " more rows have an error.)" : ""));
    // The chairs first: a dean who also teaches gets the Chair's account, and is not given a second one.
    const preparedChairs = chairs.make.length ? await CA.prepare(chairs.make, departments) : [], withChairs = accountsNow.concat(preparedChairs.map(p => p.account));
    const teachers = TA.teachersToMake(asked, data.faculty, withChairs);
    const prepared = teachers.length ? await TA.prepare(teachers, withChairs) : [];
    if (prepared.length || preparedChairs.length) {
      A.requireAccount(db, ctx, HttpError);
      if (DB.dataVersion(db) !== current) throw new HttpError(409, STALE, { changed: true, version: DB.dataVersion(db) });
    }
    let version, deleted = [];
    try {
      version = DB.transaction(db, () => {
        const saved = DB.saveSchoolData(db, data);
        lines.forEach(line => A.logEvent(db, ctx.now, line.kind, s.account.username, line.detail));
        const accounts = DB.listAccounts(db);
        relinked(accounts).forEach((a, i) => {
          if (a === accounts[i]) return;
          DB.updateAccount(db, a);
          A.logEvent(db, ctx.now, "Account", s.account.username, "Linked the account “" + a.username + "” to the renamed teacher “" + a.facultyName + "”");
        });
        if (deletion) {
          const old = SA.oldAccounts(DB.listAccounts(db), data.faculty, deletion.deans, s.account.id).map(a => a.id);
          if (old.length !== deletion.ids.length || old.some(id => !deletion.ids.includes(id))) throw new HttpError(409, ACCOUNTS_CHANGED);
          deleted = DB.listAccounts(db).filter(a => old.includes(a.id)).map(a => a.username).sort();
          old.forEach(id => DB.deleteAccount(db, id));                   // their sessions and read marks go with them
          if (deleted.length) A.logEvent(db, ctx.now, "Account", s.account.username, "Deleted the " + (deleted.length === 1 ? "account of 1 person" : "accounts of " + deleted.length + " people")
            + " not in the new file (" + deleted.slice(0, 20).join(", ") + (deleted.length > 20 ? ", and " + (deleted.length - 20) + " more" : "") + ")");
        }
        CA.insert(db, preparedChairs, HttpError);
        TA.insert(db, prepared, HttpError);
        CA.logMade(db, ctx.now, s.account.username, preparedChairs);
        TA.logMade(db, ctx.now, s.account.username, prepared);
        return saved;
      });
    } catch (e) { if (e.badData) throw new HttpError(400, e.message); throw e; }
    // The browser shows who has answered, and a Super Admin's holds the answers: when a save changes either, it loads again.
    const answersChanged = JSON.stringify(answered) !== JSON.stringify(approvalsOf(data))
      || (!chair && JSON.stringify((data.result && data.result.signoffs) || null) !== JSON.stringify((b.data.result && b.data.result.signoffs) || null));
    const refresh = answersChanged || (chair && !DEP.sameTeachers(DEP.forChair(data, departments, s.account.department), b.data));
    return { body: Object.assign({ version }, refresh ? { refresh } : {}, asked || chairRows ? { newAccounts: CA.listOf(preparedChairs).concat(TA.listOf(prepared)) } : {},
      deletion ? { deletedAccounts: deleted } : {}) };
  }, { limit: LIMITS.data });

  // A department's answer for the current schedule: { department, answer: "approved" | "notyet" | "reopen", comment,
  // version }. When every part has approved, the schedule is Approved, and so locked; only a Super Admin reopens a part.
  // version: the data the person is looking at, so nobody answers what they have not seen.
  route("POST", "/api/signoff", ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body, account = s.account, approver = SA.can(account.role, "approveSchedule");
    if (!approver && !SA.isScoped(account.role)) throw new HttpError(403, "Your role cannot do that.");
    if (typeof b.department !== "string" || !["approved", "notyet", "reopen"].includes(b.answer)) throw new HttpError(400, "Say which department, and the answer.");
    if (b.version !== DB.dataVersion(db)) throw new HttpError(409, STALE, { changed: true, version: DB.dataVersion(db) });
    const { data } = DB.loadSchoolData(db);
    if (!data || !data.result) throw new HttpError(400, "There is no schedule to answer yet.");
    const reopen = b.answer === "reopen";
    if (reopen && !approver) throw new HttpError(403, "Only a Super Admin can reopen a department.");
    if (!approver && b.department !== account.department) refuseOutside(db, ctx, account, "An answer", "You can answer only for your own department.", HttpError);
    const list = approvalsOf(data), part = DEP.approvalsFor(list, account).find(d => d.id === b.department);
    if (!part) throw new HttpError(400, "That department has no classes in this schedule.");
    const result = Object.assign({}, data.result), signoffs = Object.assign({}, result.signoffs), at = new Date(ctx.now).toISOString();
    let comment = "";
    if (reopen) {
      if (part.status !== "approved") throw new HttpError(400, "That department has not approved.");
      delete signoffs[part.id];
    } else {
      if (!part.canAnswer) throw new HttpError(403, "A Dean or Program Chair answers for that department.");
      if (E.isLocked(result)) throw new HttpError(403, "Your department's classes are approved and final. Ask a Super Admin to reopen them.");
      comment = String(b.comment || "").trim();
      if (b.answer === "notyet" && !comment) throw new HttpError(400, "Say why it is not okay yet.");
      if (comment.length > REASON_MAX) throw new HttpError(400, "The reason can have at most " + REASON_MAX + " characters.");
      signoffs[part.id] = { status: b.answer, by: account.name, at, comment };
    }
    result.signoffs = Object.keys(signoffs).length ? signoffs : undefined;
    const final = !reopen && list.every(d => (d.id === part.id ? b.answer : d.status) === "approved");
    if (final) Object.assign(result, { approvalStatus: "Approved", approvedAt: at, approvedBy: "All departments" });
    if (reopen) { result.approvalStatus = "Pending Review"; delete result.approvedAt; delete result.approvedBy; }
    const news = final ? [{ id: ctx.now + Math.random(), message: "Schedule approved: every department agreed.", timestamp: at, audience: "all", readBy: [] }] : [];
    DB.transaction(db, () => {
      DB.saveSchoolData(db, Object.assign({}, data, { result, notifications: news.concat(data.notifications).slice(0, NOTICES_MAX),
        scheduleHistory: data.scheduleHistory.map(h => (h.id === result.id ? result : h)) }));
      A.logEvent(db, ctx.now, "Schedule", account.username, reopen ? "Reopened " + part.name : b.answer === "approved" ? part.name + " approved the schedule" : part.name + ": Not yet — " + comment);
    });
    return { body: { version: DB.dataVersion(db) } };
  });

  // Read marks belong to the account; they are not part of the data, so its version does not change.
  // Only notifications this person may see are marked.
  route("POST", "/api/notifications/read", ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body;
    const { data } = DB.loadSchoolData(db, { readerId: s.account.id });
    const teacher = myTeacher(s.account, data), role = s.account.role;
    const seen = SA.isScoped(role) ? DEP.forChair(data, departmentsOf(db), s.account.department).notifications : data ? data.notifications : [];
    const visible = seen.filter(n => SA.canSeeNotification(n, role, teacher ? teacher.id : null)).map(n => n.id);
    let ids;
    if (b.all === true) ids = visible;
    else if (Array.isArray(b.ids)) ids = b.ids.filter(id => visible.includes(id));
    else throw new HttpError(400, "Say which notifications to mark read.");
    DB.markRead(db, s.account.id, ids);
    return { body: { ok: true } };
  });
}

module.exports = { register, forFaculty };
