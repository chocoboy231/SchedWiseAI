/* =====================================================================
   SchedWiseAI — sessions, permissions and the security log  (server/auth.js)
   ---------------------------------------------------------------------
   Shared by the API parts (api-*.js):
     • Sessions: the browser holds a random token in the cookie "sid"
       (HttpOnly: page scripts cannot read it; SameSite=Strict: other
       websites cannot send it). A session ends after 15 minutes without a
       request, and after 12 hours in any case.
     • Permissions: the permission table in accounts.js decides (SA.can).
     • The sign-in lockout: accounts.js's rules, with the record kept in
       the database, so it cannot be cleared from the browser.
     • The security log: every entry is written here, on the server, with
       who did it taken from the session (never from what the browser says).
   ===================================================================== */
"use strict";
const { SA } = require("./shared.js");
const DB = require("./db.js");

const IDLE_MS = 15 * 60 * 1000;
const MAX_SESSION_MS = 12 * 60 * 60 * 1000;
const COOKIE = "sid";

const sessionCookie = token => COOKIE + "=" + token + "; HttpOnly; SameSite=Strict; Path=/";
const clearCookie = () => COOKIE + "=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0";

function logEvent(db, now, kind, who, detail) {
  const entry = SA.addSecurityEvent([], { kind, who, detail }, now)[0];
  DB.addLogEntry(db, entry);
  return entry;
}

const countOf = (n, word) => n + " " + (n === 1 ? word : word + "s");
const lockedText = waitMs => "Too many wrong attempts for this username. Try again in " + countOf(Math.max(1, Math.ceil(waitMs / 60000)), "minute") + ".";

// What the browser may know about an account: never the password's hash or salt, never the two-step key.
function publicAccount(a) {
  return a ? {
    id: a.id, username: a.username, name: a.name, role: a.role, facultyName: a.facultyName || null, department: a.department || null,
    mustChangePassword: !!a.mustChangePassword, disabled: !!a.disabled, twoStep: !!a.totpSecret, twoStepSince: a.twoStepSince || null,
    createdAt: a.createdAt || null, passwordChangedAt: a.passwordChangedAt || null,
  } : null;
}

function privacyOf(db) {
  return { dpoName: DB.getSetting(db, "privacy.dpoName", ""), dpoContact: DB.getSetting(db, "privacy.dpoContact", ""),
    acceptedBy: DB.getSetting(db, "privacy.acceptedBy", ""), acceptedAt: DB.getSetting(db, "privacy.acceptedAt", "") };
}

// sessionPayload: what GET /api/session (and sign-in) answers.
function sessionPayload(db, account, stage, extra) {
  return Object.assign({
    setupNeeded: DB.listAccounts(db).length === 0,
    signedIn: !!account && stage === "signed-in",
    needsCode: !!account && stage === "code",
    codeFor: account && stage === "code" ? account.username : null,
    account: account && stage === "signed-in" ? publicAccount(account) : null,
    privacy: privacyOf(db), idleMs: IDLE_MS,
  }, extra || {});
}

// readSession(db, cookies, now) -> null (no cookie), { token, ended } (the session is gone: `ended` says why,
// or is null for an unknown cookie), or { token, session, account }. An idle or too-old session is ended here,
// and logged once; so is one whose account has signed in again elsewhere (one signed-in browser per account).
function readSession(db, cookies, now) {
  const token = cookies[COOKIE];
  if (!token) return null;
  const session = DB.findSession(db, token);
  if (!session) return { token, ended: null };
  const account = DB.findAccountById(db, session.accountId);
  if (!account || account.disabled || !SA.ROLE_KEYS.includes(account.role)) { DB.deleteSession(db, token); return { token, ended: null }; }   // a removed role too
  if (now - session.lastSeenAt > IDLE_MS) {
    DB.deleteSession(db, token);
    if (session.stage === "signed-in") logEvent(db, now, "Sign-out", account.username, "After 15 minutes without activity");
    return { token, ended: "You were signed out after 15 minutes without activity. Sign in again to continue." };
  }
  if (now - session.createdAt > MAX_SESSION_MS) {
    DB.deleteSession(db, token);
    logEvent(db, now, "Sign-out", account.username, "After 12 hours (every session ends after 12 hours)");
    return { token, ended: "Your session ended after 12 hours. Sign in again to continue." };
  }
  if (session.stage === "signed-in" && DB.hasNewerSignIn(db, session)) {
    DB.deleteSession(db, token);
    logEvent(db, now, "Sign-out", account.username, "Signed in on another device or browser");
    return { token, ended: "You were signed out because your account was signed in on another device or browser. If that was not you, sign in and change your password." };
  }
  return { token, session, account };
}

// requireAccount(db, ctx, HttpError, { allowMustChange, passive }) -> { token, session, account } of a signed-in person.
// A request counts as activity, except a passive one (the browser asking on its own whether the data changed).
// An account that must still choose its own password may do only that.
function requireAccount(db, ctx, HttpError, opts) {
  const s = readSession(db, ctx.cookies, ctx.now);
  if (!s || !s.account || s.session.stage !== "signed-in") throw new HttpError(401, (s && s.ended) || "Sign in first.", { signedOut: true });
  if (s.account.mustChangePassword && !(opts && opts.allowMustChange)) throw new HttpError(403, "Choose your own password first.", { mustChangePassword: true });
  if (!(opts && opts.passive)) DB.touchSession(db, s.token, ctx.now);
  return s;
}
function requirePermission(account, action, HttpError) {
  if (!SA.can(account.role, action)) throw new HttpError(403, "Your role cannot do that.");
}

// Actions done in the browser that may add a security-log line (POST /api/audit, or with a save of
// the data), and the permissions that allow each. Every other kind is written by the server itself.
const AUDIT_KINDS = { Backup: ["backup"], Data: ["uploadData", "resetData", "backup"], Schedule: ["approveSchedule", "editSchedule"], Request: ["decideRequests"] };
// checkAudit(account, audit, HttpError) -> { kind, detail } to log, or null when there is none.
function checkAudit(account, audit, HttpError) {
  if (audit == null) return null;
  const kind = String(audit.kind || ""), detail = String(audit.detail || "").slice(0, 500);
  if (!Object.prototype.hasOwnProperty.call(AUDIT_KINDS, kind)) throw new HttpError(400, "That kind of entry is written by the server itself.");
  if (!AUDIT_KINDS[kind].some(action => SA.can(account.role, action))) throw new HttpError(403, "Your role cannot do that.");
  return { kind, detail };
}

// The lockout (accounts.js's rules; the record lives in the database).
const lockWait = (db, name, now) => SA.signInStatus(DB.loadGuard(db), name, now).waitMs;
function countFailure(db, now, typedName, who, kind, why) {
  const r = SA.afterFailedSignIn(DB.loadGuard(db), typedName, now);
  DB.saveGuard(db, r.guard);
  logEvent(db, now, kind, who, why);
  if (r.locked) logEvent(db, now, "Locked out", who, SA.SIGNIN_LIMIT.maxFailures + " wrong attempts in a row; locked for 5 minutes");
  return r;
}
function clearFailures(db, username) { DB.saveGuard(db, SA.afterSignIn(DB.loadGuard(db), username)); }

// checkOwnPassword: a signed-in person's password, asked again before a sensitive change. A wrong one counts
// toward the lockout like one at sign-in; the fifth in a row ends all of the account's sessions.
async function checkOwnPassword(db, ctx, s, password, where, wrongText, HttpError) {
  if (await SA.verifyPassword(s.account, String(password || ""))) { clearFailures(db, s.account.username); return; }
  const r = countFailure(db, ctx.now, s.account.username, s.account.username, "Password", "Wrong current password (" + where + ")");
  if (r.locked) {
    DB.deleteSessionsOf(db, s.account.id);
    logEvent(db, ctx.now, "Sign-out", s.account.username, "After too many wrong passwords");
    throw new HttpError(401, "You were signed out after " + SA.SIGNIN_LIMIT.maxFailures + " wrong passwords in a row. " + lockedText(SA.SIGNIN_LIMIT.lockMs),
      { signedOut: true, locked: true });
  }
  throw new HttpError(400, wrongText);
}

module.exports = {
  IDLE_MS, MAX_SESSION_MS, COOKIE, sessionCookie, clearCookie, logEvent, lockedText, publicAccount, privacyOf, sessionPayload,
  readSession, requireAccount, requirePermission, AUDIT_KINDS, checkAudit, lockWait, countFailure, clearFailures, checkOwnPassword,
};
