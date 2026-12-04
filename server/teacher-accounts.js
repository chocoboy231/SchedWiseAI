/* =====================================================================
   SchedWiseAI — accounts for teachers, several at a time  (server/teacher-accounts.js)
   ---------------------------------------------------------------------
   For the Administrator and IT staff (permission manageAccounts):
     POST /api/teacher-accounts                    an account for every teacher in the list without one
                                                   (or { names }: for those teachers)
     POST /api/teacher-accounts/passwords          new temporary passwords for those who have not chosen theirs
     POST /api/teacher-accounts/delete-unlinked    delete the accounts that belong to nobody in the list
   A save of the data can ask for accounts too (PUT /api/data in api-data.js,
   with makeAccounts): then the data and the accounts are one step.

   Each new account gets a random temporary password, which its person must
   change at the first sign-in. The answer holds the list of them, once: the
   database only ever gets the salted hashes, and the log only the count.
   The rules (who needs an account, the usernames, the password's letters)
   are accounts.js's. Hashing takes a moment, so it is done first; what may
   have changed meanwhile is checked again before anything is written.
   ===================================================================== */
"use strict";
const crypto = require("node:crypto");
const { SA } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");

const NAMES_MAX = 2000;                                // as many as a workbook may have teachers
const CHANGED = "Accounts were changed meanwhile, so nothing was saved. Try again.";
const NO_LIST = "There is no Faculty list yet.";
const randomInt = n => crypto.randomInt(n);
const countOf = (n, word) => n + " " + word + (n === 1 ? "" : "s");

// Which teachers are asked for: null (none), "all", or a Set of their names (compared as everywhere else).
function teachersAsked(x, HttpError) {
  if (x == null) return null;
  if (x === "all") return "all";
  if (!Array.isArray(x) || x.length > NAMES_MAX || !x.every(n => typeof n === "string")) throw new HttpError(400, "Say which teachers need an account.");
  return new Set(x.map(SA.canonicalName));
}
// The asked-for teachers who need an account.
function teachersToMake(asked, faculty, accounts) {
  if (!asked) return [];
  const need = SA.teacherAccountPlan(faculty, accounts).need;
  return asked === "all" ? need : need.filter(t => asked.has(SA.canonicalName(t.name)));
}
// prepare(teachers, accounts) -> [{ teacher, account, password }]: usernames that nobody has, a random password each,
// and the accounts with their hashes. Nothing is written.
async function prepare(teachers, accounts) {
  const taken = new Set(accounts.map(a => a.username));
  const jobs = teachers.map(teacher => {
    const username = SA.teacherUsername(teacher, taken);
    taken.add(username);
    return { teacher, username, password: SA.newTempPassword(randomInt) };
  });
  return Promise.all(jobs.map(async ({ teacher, username, password }) => {
    const r = await SA.makeAccount({ name: teacher.name.trim().slice(0, 80), username, role: "faculty", facultyName: teacher.name, password, mustChangePassword: true }, []);
    if (r.error) throw new Error("The account of " + teacher.name + " could not be made: " + r.error);
    return { teacher, account: SA.normalizeAccounts([r.account])[0], password };
  }));
}
// insert(db, prepared): writes them, inside the caller's transaction. Refused when one of the usernames was taken or
// one of the teachers got an account while the passwords were prepared.
function insert(db, prepared, HttpError) {
  const accounts = DB.listAccounts(db);
  const taken = new Set(accounts.map(a => a.username)), linked = new Set(accounts.filter(a => a.role === "faculty").map(a => SA.canonicalName(a.facultyName)));
  if (prepared.some(p => taken.has(p.account.username) || linked.has(SA.canonicalName(p.teacher.name)))) throw new HttpError(409, CHANGED);
  prepared.forEach(p => DB.insertAccount(db, p.account));
}
// The security-log line about new accounts: how many, or which one. Never a password.
function logMade(db, now, who, prepared) {
  if (!prepared.length) return;
  A.logEvent(db, now, "Account", who, prepared.length === 1 ? "Created the account “" + prepared[0].account.username + "” (Faculty Member)"
    : "Made " + prepared.length + " Faculty Member accounts for teachers in the Faculty list");
}
// What the person who asked gets to hand out, once.
const listOf = prepared => prepared.map(p => ({ name: p.teacher.name, idNumber: p.teacher.idNumber || "", username: p.account.username, password: p.password }));

function register({ db, route, HttpError }) {
  function manager(ctx) {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "manageAccounts", HttpError);
    return s;
  }
  function facultyList() {
    const { data } = DB.loadSchoolData(db);
    if (!data) throw new HttpError(409, NO_LIST);
    return data.faculty;
  }
  const answer = more => ({ body: Object.assign({ accounts: DB.listAccounts(db).map(A.publicAccount) }, more) });

  route("POST", "/api/teacher-accounts", async ctx => {
    const s = manager(ctx), faculty = facultyList(), accounts = DB.listAccounts(db);
    const asked = teachersAsked(ctx.body.names == null ? "all" : ctx.body.names, HttpError);
    const prepared = await prepare(teachersToMake(asked, faculty, accounts), accounts);
    manager(ctx);                                                  // still signed in, after the hashing
    DB.transaction(db, () => { insert(db, prepared, HttpError); logMade(db, ctx.now, s.account.username, prepared); });
    return answer({ newAccounts: listOf(prepared) });
  });

  // Someone who has not chosen their own password yet: their temporary one was lost, or the list was.
  route("POST", "/api/teacher-accounts/passwords", async ctx => {
    const s = manager(ctx), faculty = facultyList();
    const waiting = DB.listAccounts(db).filter(a => a.role === "faculty" && a.mustChangePassword && !a.disabled && SA.linkedFaculty(a, faculty));
    const prepared = await Promise.all(waiting.map(async before => {
      const password = SA.newTempPassword(randomInt);
      return { before, teacher: SA.linkedFaculty(before, faculty), account: await SA.withNewPassword(before, password, true), password };
    }));
    manager(ctx);
    const changed = DB.transaction(db, () => {
      // Whoever chose their own password meanwhile keeps it.
      const still = prepared.filter(p => { const now = DB.findAccountById(db, p.before.id); return now && now.mustChangePassword && !now.disabled && now.hash === p.before.hash; });
      still.forEach(p => {
        const { salt, hash, iterations, mustChangePassword, passwordChangedAt } = p.account;
        DB.updateAccount(db, Object.assign({}, DB.findAccountById(db, p.before.id), { salt, hash, iterations, mustChangePassword, passwordChangedAt }));
        DB.deleteSessionsOf(db, p.before.id);
      });
      if (still.length) A.logEvent(db, ctx.now, "Password", s.account.username, "Made new temporary passwords for " + countOf(still.length, "account") + " that had not chosen their own");
      return still;
    });
    return answer({ newAccounts: listOf(changed) });
  });

  // Faculty Member accounts only (turned off or not): Super Admin, Dean, Program Chair and IT accounts never belong to a teacher.
  route("POST", "/api/teacher-accounts/delete-unlinked", ctx => {
    const s = manager(ctx), faculty = facultyList();
    const gone = DB.listAccounts(db).filter(a => a.role === "faculty" && !SA.linkedFaculty(a, faculty));
    DB.transaction(db, () => {
      gone.forEach(a => DB.deleteAccount(db, a.id));                 // their sessions and read marks go with them
      const names = gone.map(a => a.username).sort(), shown = names.slice(0, 20).join(", ") + (names.length > 20 ? ", and " + (names.length - 20) + " more" : "");
      if (gone.length) A.logEvent(db, ctx.now, "Account", s.account.username, "Deleted " + countOf(gone.length, "account") + " not linked to a teacher (" + shown + ")");
    });
    return answer({ deleted: gone.length });
  });
}

module.exports = { register, teachersAsked, teachersToMake, prepare, insert, logMade, listOf };
