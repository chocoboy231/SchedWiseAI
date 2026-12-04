/* =====================================================================
   SchedWiseAI — the list of departments  (server/api-departments.js)
   ---------------------------------------------------------------------
     GET  /api/departments    the list, and the programs the classes have
                              (Administrator and IT staff: manageAccounts)
     PUT  /api/departments    change it (Administrator: editDepartments)
   The list says which programs (BSIT, BSN, ...) are a department's, and so
   what its Dean and Program Chairs see (departments.js). It is kept with the
   accounts, not with the school's data: an upload, a sample or a restored
   backup never changes who sees what. Until the Administrator changes it, it
   is the list in departments.js. A department that has a Dean or Program
   Chair cannot be removed. After a change the version of the data goes up by
   one, so that their save from before it is refused and their browser loads
   what is theirs now.
   ===================================================================== */
"use strict";
const { SA, DEP } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");

const KEY = "departments";
const CHANGED = "The list of departments was changed meanwhile. The newest one is shown now: make the change again if it is still needed.";
const departmentsOf = db => DB.getSetting(db, KEY, null) || JSON.parse(JSON.stringify(DEP.DEFAULT_DEPARTMENTS));

// New departments come without an id.
function withIds(list) {
  if (!Array.isArray(list)) return list;
  const out = [];
  list.forEach(d => out.push(d && typeof d === "object" && d.id === undefined ? Object.assign({ id: DEP.newDepartmentId(d.name, list.filter(x => x && x.id).concat(out)) }, d) : d));
  return out;
}
// What a change does, in the security log's words.
function describe(before, after) {
  const was = new Map(before.map(d => [d.id, d])), now = new Map(after.map(d => [d.id, d])), parts = [];
  const programs = d => d.programs.join(", ") || "no program", say = (what, list, text, between) => { if (list.length) parts.push(what + " " + list.map(text).join(between)); };
  say("added", after.filter(d => !was.has(d.id)), d => d.name + " (" + programs(d) + ")", ", ");
  say("removed", before.filter(d => !now.has(d.id)), d => d.name, ", ");
  say("renamed", after.filter(d => was.has(d.id) && was.get(d.id).name !== d.name), d => was.get(d.id).name + " to " + d.name, ", ");
  say("programs of", after.filter(d => was.has(d.id) && programs(was.get(d.id)) !== programs(d)), d => d.name + ": " + programs(d), "; ");
  return "Changed the departments: " + (parts.join("; ") || "their order");
}

function register({ db, route, HttpError }) {
  route("GET", "/api/departments", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "manageAccounts", HttpError);
    const departments = departmentsOf(db);
    return { body: { departments, programs: DEP.programsOf(DB.subjectPrograms(db), departments) } };
  });

  // was: the list the change was made from; refused (409) when it is another one by now. The answer has the version of the
  // data before and after: a browser with the one before goes on with the one after, for the data is the same.
  route("PUT", "/api/departments", ctx => {
    const s = A.requireAccount(db, ctx, HttpError), b = ctx.body, before = departmentsOf(db);
    A.requirePermission(s.account, "editDepartments", HttpError);
    if (b.was !== undefined && JSON.stringify(b.was) !== JSON.stringify(before)) throw new HttpError(409, CHANGED, { departments: before });
    const list = withIds(b.departments), problem = DEP.checkDepartments(list);
    if (problem) throw new HttpError(400, problem);
    const after = DEP.cleanDepartments(list), accounts = DB.listAccounts(db);
    before.filter(d => !DEP.findDepartment(after, d.id)).forEach(d => {
      const chairs = accounts.filter(a => SA.isScoped(a.role) && a.department === d.id);          // its Deans and Program Chairs
      if (chairs.length) throw new HttpError(400, d.name + " cannot be removed: it has " + (chairs.length === 1 ? "a " + SA.roleLabel(chairs[0].role) : SA.roleCount(chairs.map(a => a.role)))
        + " (" + chairs.map(a => a.username).join(", ") + "). Give " + (chairs.length === 1 ? "that account" : "those accounts") + " another department first.");
    });
    const baseVersion = DB.dataVersion(db);
    if (JSON.stringify(after) !== JSON.stringify(before)) {
      DB.transaction(db, () => {
        DB.setSetting(db, KEY, after);
        DB.outdateCopies(db);
        A.logEvent(db, ctx.now, "Account", s.account.username, describe(before, after));
      });
    }
    return { body: { departments: after, programs: DEP.programsOf(DB.subjectPrograms(db), after), baseVersion, version: DB.dataVersion(db) } };
  });
}

module.exports = { register, departmentsOf };
