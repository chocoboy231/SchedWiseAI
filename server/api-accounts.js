/* =====================================================================
   SchedWiseAI — managing accounts  (server/api-accounts.js)
   ---------------------------------------------------------------------
   For the Administrator (permission manageAccounts):
     GET    /api/accounts                     everyone who can sign in (never a hash, salt or two-step key)
     POST   /api/accounts                     add one, with a temporary password
     PUT    /api/accounts/:id                 name, role, teacher; a Dean's or Program Chair's department, employee number
                                              and name in parts (lastName, firstName, middleName)
     POST   /api/accounts/:id/password        reset to a temporary password
     POST   /api/accounts/:id/disabled        turn off or on
     DELETE /api/accounts/:id                 delete
     POST   /api/accounts/:id/two-step-off    for someone who lost their phone
   The rules are accounts.js's own (checkChange, canGiveRole): only an
   Administrator gives the Administrator role or changes an Administrator's
   account; nobody turns off, deletes or demotes their own account; there is
   always an active Administrator. A Dean's or Program Chair's account has
   exactly one department of the list (api-departments.js), and its username
   is the employee number. A reset, turning an account off, deleting it and
   another department (or another kind of access) end that person's sessions
   at once; a Dean made a Program Chair, or back, keeps the same access and
   stays signed in. Your own password and two-step are changed in Settings,
   which asks for your password.
   ===================================================================== */
"use strict";
const { SA } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");
const { departmentsOf } = require("./api-departments.js");

const ROLE_LABELS = SA.ROLE_LABELS;                    // Super Admin, Dean, Program Chair, Faculty Member

function register({ db, route, HttpError }) {
  const list = () => DB.listAccounts(db).map(A.publicAccount);
  function manager(ctx) {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "manageAccounts", HttpError);
    return s;
  }
  function target(id) {
    const t = DB.findAccountById(db, id);
    if (!t) throw new HttpError(404, "That account no longer exists.");
    return t;
  }
  function rule(s, id, change) {
    const err = SA.checkChange(DB.listAccounts(db), s.account.id, id, change);
    if (err) throw new HttpError(403, err);
  }
  function notSelf(s, t, what) {
    if (t.id === s.account.id) throw new HttpError(403, "Change your own " + what + " in Settings (it asks for your password).");
  }
  // One account per teacher (names compared ignoring capitals and extra spaces).
  function teacherFree(facultyName, exceptId) {
    const other = DB.listAccounts(db).find(a => a.role === "faculty" && a.id !== exceptId && SA.canonicalName(a.facultyName) === SA.canonicalName(facultyName));
    if (other) throw new HttpError(400, facultyName.trim() + " already has an account (" + other.username + ").");
  }
  function chairDepartment(id) {
    const why = SA.checkDepartment(id, departmentsOf(db));
    if (why) throw new HttpError(400, why);
    return id;
  }
  function employeeNumber(number, exceptId) {
    const why = SA.checkEmployeeNumber(number, DB.listAccounts(db), exceptId);
    if (why) throw new HttpError(400, why);
    return SA.usernameFromId(number);
  }
  const departmentName = id => { const d = departmentsOf(db).find(x => x.id === id); return d ? d.name : id; };
  const log = (ctx, s, kind, detail) => A.logEvent(db, ctx.now, kind, s.account.username, detail);

  route("GET", "/api/accounts", ctx => { manager(ctx); return { body: { accounts: list() } }; });

  route("POST", "/api/accounts", async ctx => {
    const s = manager(ctx), b = ctx.body;
    if (!SA.ROLE_KEYS.includes(b.role)) throw new HttpError(400, "That role does not exist.");
    if (!SA.canGiveRole(s.account.role, b.role)) throw new HttpError(403, "Only a Super Admin can make someone a Super Admin.");
    const facultyName = b.role === "faculty" ? String(b.facultyName || "").trim() : "";
    if (b.role === "faculty") {
      if (!facultyName) throw new HttpError(400, "Choose the teacher this account belongs to.");
      teacherFree(facultyName);
    }
    const chair = SA.isScoped(b.role), department = chair ? chairDepartment(b.department) : null;     // a Dean or Program Chair
    const username = chair ? employeeNumber(b.username) : b.username;
    const r = await SA.makeAccount({ name: b.name, lastName: b.lastName, firstName: b.firstName, middleName: b.middleName, username, role: b.role, facultyName, department, password: b.password, mustChangePassword: true }, DB.listAccounts(db));
    if (r.error) throw new HttpError(400, r.error);
    if (DB.findAccountByUsername(db, r.account.username)) throw new HttpError(400, "That username is taken.");   // made meanwhile
    const account = SA.normalizeAccounts([r.account])[0];
    DB.insertAccount(db, account);
    log(ctx, s, "Account", "Created the account “" + account.username + "” (" + (ROLE_LABELS[account.role] || account.role) + (chair ? ", " + departmentName(department) : "") + ")");
    return { body: { account: A.publicAccount(account), accounts: list() } };
  });

  route("PUT", /^\/api\/accounts\/([^/]+)$/, ctx => {
    const s = manager(ctx), t = target(ctx.params[0]), b = ctx.body;
    rule(s, t.id, { kind: "edit" });
    const role = b.role || t.role;
    if (!SA.ROLE_KEYS.includes(role)) throw new HttpError(400, "That role does not exist.");
    if (role !== t.role) rule(s, t.id, { kind: "role", role });
    const parts = SA.isScoped(role) ? SA.nameParts(b) : null;      // a Dean's or Program Chair's name in parts, when given
    const nameErr = parts ? SA.checkNameParts(parts) : SA.checkName(b.name);
    if (nameErr) throw new HttpError(400, nameErr);
    let facultyName = null;
    if (role === "faculty") {
      facultyName = String(b.facultyName || "").trim();
      if (!facultyName) throw new HttpError(400, "Choose the teacher this account belongs to.");
      teacherFree(facultyName, t.id);
    }
    // A Dean's or Program Chair's department and employee number; what is left out stays as it is.
    const chair = SA.isScoped(role), wasChair = SA.isScoped(t.role);
    const department = chair ? chairDepartment(b.department === undefined && wasChair ? t.department : b.department) : null;
    const username = chair && b.username !== undefined ? employeeNumber(b.username, t.id) : t.username;
    const { lastName: _l, firstName: _f, middleName: _m, ...kept } = t;
    const updated = Object.assign(kept, parts, { name: parts ? SA.partsName(parts) : String(b.name).trim().replace(/\s+/g, " "), role, facultyName, department, username });
    DB.updateAccount(db, updated);
    // What is on their screen is another department's (or, as another kind of access, not for them): they sign in again.
    // A Dean and a Program Chair have the very same access (one row of SA.PERMISSIONS), so one made the other in the same
    // department stays signed in; the next look at their session shows the new name.
    const sameAccess = SA.PERMISSIONS[role] === SA.PERMISSIONS[t.role];
    const moved = (chair || wasChair) && (!sameAccess || department !== t.department);
    if (moved) DB.deleteSessionsOf(db, t.id);
    const what = [role !== t.role ? "role: " + (ROLE_LABELS[role] || role) : "", moved && chair && department !== t.department ? "department: " + departmentName(department) : "",
      username !== t.username ? "username: " + username : ""].filter(Boolean);
    log(ctx, s, "Account", "Updated the account “" + t.username + "”" + (what.length ? " (" + what.join("; ") + ")" : ""));
    return { body: { account: A.publicAccount(updated), accounts: list() } };
  });

  route("POST", /^\/api\/accounts\/([^/]+)\/password$/, async ctx => {
    const s = manager(ctx), t = target(ctx.params[0]);
    notSelf(s, t, "password");
    rule(s, t.id, { kind: "password" });
    const err = SA.checkPassword(ctx.body.password, t.username);
    if (err) throw new HttpError(400, err);
    const updated = await SA.withNewPassword(DB.findAccountById(db, t.id) || t, String(ctx.body.password), true);
    DB.updateAccount(db, updated);
    DB.deleteSessionsOf(db, t.id);
    log(ctx, s, "Password", "Reset the password of “" + t.username + "”");
    return { body: { accounts: list() } };
  });

  route("POST", /^\/api\/accounts\/([^/]+)\/disabled$/, ctx => {
    const s = manager(ctx), t = target(ctx.params[0]), off = ctx.body.disabled === true;
    rule(s, t.id, { kind: off ? "disable" : "edit" });
    DB.updateAccount(db, Object.assign({}, t, { disabled: off }));
    if (off) DB.deleteSessionsOf(db, t.id);
    log(ctx, s, "Account", (off ? "Turned off" : "Turned on") + " the account “" + t.username + "”");
    return { body: { accounts: list() } };
  });

  route("DELETE", /^\/api\/accounts\/([^/]+)$/, ctx => {
    const s = manager(ctx), t = target(ctx.params[0]);
    rule(s, t.id, { kind: "delete" });
    DB.deleteAccount(db, t.id);                            // its sessions and read marks go with it
    log(ctx, s, "Account", "Deleted the account “" + t.username + "”");
    return { body: { accounts: list() } };
  });

  route("POST", /^\/api\/accounts\/([^/]+)\/two-step-off$/, ctx => {
    const s = manager(ctx), t = target(ctx.params[0]);
    notSelf(s, t, "two-step sign-in");
    rule(s, t.id, { kind: "twoStep" });
    if (!t.totpSecret) throw new HttpError(409, "Two-step sign-in is already off for “" + t.username + "”.");
    DB.updateAccount(db, Object.assign({}, t, { totpSecret: null, totpLastStep: null, twoStepSince: null }));
    log(ctx, s, "Two-step", "Turned off two-step sign-in for “" + t.username + "”");
    return { body: { accounts: list() } };
  });
}

module.exports = { register, ROLE_LABELS };
