/* =====================================================================
   SchedWiseAI — accounts for Department Chairs, several at a time  (server/chair-accounts.js)
   ---------------------------------------------------------------------
   For the Administrator and IT staff (permission manageAccounts):
     POST /api/chair-accounts   { rows: [{ employeeNo, name, department }] }, from an Excel list
   A save of the data can bring the same rows (PUT /api/data in api-data.js,
   with makeChairs): then the data and the accounts are one step.

   The username is the employee number, the department is one of the list
   (by its name). Each row is a new account, a chair who has one (kept as it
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
  if (!Array.isArray(x) || x.length > ROWS_MAX) throw new HttpError(400, "Say which Deans/Program Heads need an account (at most " + ROWS_MAX + ").");
  return x;
}
// prepare(make, departments) -> [{ chair, department (its name), account, password }]: the accounts with their hashes. Nothing is written.
async function prepare(make, departments) {
  return Promise.all(make.map(async chair => {
    const password = SA.newTempPassword(randomInt);
    const r = await SA.makeAccount({ name: chair.name, username: chair.username, role: "chair", department: chair.department, password, mustChangePassword: true }, []);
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
  A.logEvent(db, now, "Account", who, prepared.length === 1 ? "Created the account “" + prepared[0].account.username + "” (" + SA.ROLE_LABELS.chair + ", " + prepared[0].department + ")"
    : "Made " + prepared.length + " " + SA.ROLE_LABELS.chair + " accounts");
}
// What the person who asked gets to hand out, once.
const listOf = prepared => prepared.map(p => ({ name: p.chair.name, idNumber: p.chair.employeeNo, username: p.account.username, password: p.password, department: p.department }));

function register({ db, route, HttpError }) {
  function manager(ctx) {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "manageAccounts", HttpError);
    return s;
  }
  route("POST", "/api/chair-accounts", async ctx => {
    const s = manager(ctx), rows = rowsAsked(ctx.body.rows, HttpError), departments = departmentsOf(db);
    if (!rows || !rows.length) throw new HttpError(400, "Say which Deans/Program Heads need an account.");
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
