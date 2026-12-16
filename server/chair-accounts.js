/* =====================================================================
   SchedWiseAI — accounts for Deans and Program Chairs, several at a time  (server/chair-accounts.js)
   ---------------------------------------------------------------------
   For the Administrator (permission manageAccounts):
     POST /api/chair-accounts   { rows: [{ employeeNo, name, department, position }] }, from an Excel list
   A save of the data can bring the same rows (PUT /api/data in api-data.js,
   with makeChairs): then the data and the accounts are one step.

   The username is the employee number, the department is one of the list
   (by its name), the position Dean or Program Chair (empty: Program Chair).
   Each row is a new account, a Dean or Program Chair who has one (kept as it
   is), or an error, exactly one for each bad row (DEP.chairPlan); one bad row
   and nobody is made. As for teachers: a random temporary password each,
   given out once, and only its salted hash is kept.
   ===================================================================== */
"use strict";
const crypto = require("node:crypto");
const { SA, DEP } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");
const { departmentsOf } = require("./api-departments.js");

const ROWS_MAX = 500;
const CHANGED = "Accounts were changed meanwhile, so nothing was saved. Try again.";
const randomInt = n => crypto.randomInt(n);

// The rows that were sent: null (none), or a list.
function rowsAsked(x, HttpError) {
  if (x == null) return null;
  if (!Array.isArray(x) || x.length > ROWS_MAX) throw new HttpError(400, "Say which Deans and Program Chairs need an account (at most " + ROWS_MAX + ").");
  return x;
}
// prepare(make, departments) -> [{ chair, department (its name), account, password }]: the accounts with their hashes. Nothing is written.
// make: DEP.chairPlan's; its role is dean or chair (anything else: a Program Chair, never another kind of access).
async function prepare(make, departments) {
  return Promise.all(make.map(async chair => {
    const password = SA.newTempPassword(randomInt), role = SA.isScoped(chair.role) ? chair.role : "chair";
    const r = await SA.makeAccount({ name: chair.name, lastName: chair.lastName, firstName: chair.firstName, middleName: chair.middleName, username: chair.username, role, department: chair.department, password, mustChangePassword: true }, []);
    if (r.error) throw new Error("The account of " + chair.name + " could not be made: " + r.error);
    return { chair, department: DEP.findDepartment(departments, chair.department).name, account: SA.normalizeAccounts([r.account])[0], password };
  }));
}
// insert(db, prepared): writes them, inside the caller's transaction; refused when a username was taken, or a department
// removed, while the passwords were prepared.
function insert(db, prepared, HttpError) {
  const taken = new Set(DB.listAccounts(db).map(a => a.username)), departments = departmentsOf(db);
  if (prepared.some(p => taken.has(p.account.username) || !DEP.findDepartment(departments, p.account.department))) throw new HttpError(409, CHANGED);
  prepared.forEach(p => DB.insertAccount(db, p.account));
}
function logMade(db, now, who, prepared) {
  if (!prepared.length) return;
  const one = prepared[0];
  A.logEvent(db, now, "Account", who, prepared.length === 1 ? "Created the account “" + one.account.username + "” (" + SA.roleLabel(one.account.role) + ", " + one.department + ")"
    : "Made accounts for " + SA.roleCount(prepared.map(p => p.account.role)));
}
// What the person who asked gets to hand out, once. position: Dean or Program Chair.
const listOf = prepared => prepared.map(p => ({ name: p.chair.name, idNumber: p.chair.employeeNo, username: p.account.username, password: p.password, department: p.department,
  position: SA.roleLabel(p.account.role) }));

function register({ db, route, HttpError }) {
  function manager(ctx) {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "manageAccounts", HttpError);
    return s;
  }
  route("POST", "/api/chair-accounts", async ctx => {
    const s = manager(ctx), rows = rowsAsked(ctx.body.rows, HttpError), departments = departmentsOf(db);
    if (!rows || !rows.length) throw new HttpError(400, "Say which Deans and Program Chairs need an account.");
    const { data } = DB.loadSchoolData(db);
    // The Faculty list's ID numbers are other people's; not those of the sample a first visit starts with.
    const teachers = data && (data.datasetKind === "school" || data.sampleChosen === true) ? data.faculty : [];
    const plan = DEP.chairPlan(rows, DB.listAccounts(db), departments, { teachers });
    if (plan.errors.length) {
      const n = plan.errors.length;
      throw new HttpError(400, (n === 1 ? "1 row has an error" : n + " rows have an error") + ", so no account was made.", { errors: plan.errors });
    }
    const prepared = await prepare(plan.make, departments);
    manager(ctx);                                                  // still signed in, after the hashing
    DB.transaction(db, () => { insert(db, prepared, HttpError); logMade(db, ctx.now, s.account.username, prepared); });
    return { body: { accounts: DB.listAccounts(db).map(A.publicAccount), newAccounts: listOf(prepared), kept: plan.kept } };
  }, { limit: 256 * 1024 });
}

module.exports = { register, rowsAsked, prepare, insert, logMade, listOf };
