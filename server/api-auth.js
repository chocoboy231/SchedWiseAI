/* =====================================================================
   SchedWiseAI — signing in, and each person's own account  (server/api-auth.js)
   ---------------------------------------------------------------------
     GET  /api/session                who is signed in (and set-up needed?)
     POST /api/setup                  the first Administrator (privacy notice accepted)
     POST /api/login                  username and password
     POST /api/login/code             the two-step code, when the account has it on
     POST /api/logout                 sign out (by hand, or { idle: true })
     POST /api/session/touch          "still active" while the person uses the app
     POST /api/me/password            choose or change your own password
     POST /api/me/two-step/start      turn two-step on: password first, then a new key
     POST /api/me/two-step/confirm    ...and a code from the app proves it was added
     POST /api/me/two-step/off        turn two-step off (password)
     GET  /api/privacy                the privacy notice's details (anyone)
     PUT  /api/privacy                the Data Protection Officer (Administrator)
     GET  /api/security-log           the newest 500 entries (Administrator)
     POST /api/audit                  one log line for an action done in the browser
   The messages are the ones the screens have always shown.
   ===================================================================== */
"use strict";
const { SA } = require("./shared.js");
const DB = require("./db.js");
const A = require("./auth.js");

function register({ db, route, HttpError }) {
  const signedIn = (account, ctx, stage) => {
    if (ctx.cookies[A.COOKIE]) DB.deleteSession(db, ctx.cookies[A.COOKIE]);          // this browser's old session, if any
    // Every session ends within 12 hours, so one idle that long has ended; younger ones stay, to tell their browser why.
    DB.deleteStaleSessions(db, ctx.now - A.MAX_SESSION_MS);
    const token = DB.createSession(db, account.id, stage, ctx.now);
    return { body: A.sessionPayload(db, account, stage), headers: { "Set-Cookie": A.sessionCookie(token) } };
  };

  route("GET", "/api/session", ctx => {
    const s = A.readSession(db, ctx.cookies, ctx.now);
    if (s && s.account) {
      DB.touchSession(db, s.token, ctx.now);
      return { body: A.sessionPayload(db, s.account, s.session.stage) };
    }
    return { body: A.sessionPayload(db, null, null, s && s.ended ? { notice: s.ended } : null), headers: s ? { "Set-Cookie": A.clearCookie() } : undefined };
  });

  route("POST", "/api/setup", async ctx => {
    if (DB.listAccounts(db).length) throw new HttpError(409, "SchedWiseAI is already set up. Sign in instead.");
    const b = ctx.body;
    const r = await SA.makeAccount({ name: b.name, username: b.username, role: "admin", password: b.password }, []);
    if (r.error) throw new HttpError(400, r.error);
    if (b.acceptPrivacy !== true) throw new HttpError(400, "Read the privacy notice, then tick the box to accept it.");
    if (DB.listAccounts(db).length) throw new HttpError(409, "SchedWiseAI is already set up. Sign in instead.");   // set up meanwhile
    const account = SA.normalizeAccounts([r.account])[0];
    DB.insertAccount(db, account);
    DB.setSetting(db, "privacy.acceptedBy", account.username);
    DB.setSetting(db, "privacy.acceptedAt", new Date(ctx.now).toISOString());
    A.logEvent(db, ctx.now, "Account", account.username, "Created the first Super Admin account “" + account.username + "”");
    A.logEvent(db, ctx.now, "Privacy", account.username, "Read and accepted the privacy notice when setting up SchedWiseAI");
    return signedIn(account, ctx, "signed-in");
  });

  route("POST", "/api/login", async ctx => {
    const name = String(ctx.body.username || "").trim(), password = String(ctx.body.password || "");
    if (!name || !password) throw new HttpError(400, "Enter your username and password.");     // nothing was tried: not counted
    let wait = A.lockWait(db, name, ctx.now);
    if (wait > 0) throw new HttpError(429, A.lockedText(wait), { locked: true });               // refused without being logged
    const account = DB.findAccountByUsername(db, name);
    const ok = !!account && await SA.verifyPassword(account, password);
    wait = A.lockWait(db, name, ctx.now);                                                       // locked by another attempt meanwhile
    if (wait > 0) throw new HttpError(429, A.lockedText(wait), { locked: true });
    if (!ok) {
      // A username that does not exist is not written down: it may be a password typed into the wrong box.
      const r = A.countFailure(db, ctx.now, name, account ? account.username : "", "Failed sign-in",
        account ? "Wrong password" : "Unknown username (what was typed is not recorded)");
      if (r.locked) throw new HttpError(429, A.lockedText(SA.SIGNIN_LIMIT.lockMs), { locked: true });
      throw new HttpError(401, "Wrong username or password.");
    }
    if (account.disabled) {
      A.logEvent(db, ctx.now, "Failed sign-in", account.username, "The account is turned off");
      throw new HttpError(403, "This account is turned off. Ask a Super Admin.");
    }
    if (!SA.ROLE_KEYS.includes(account.role)) {                                              // IT Professional/Staff, removed 2026-12-13
      A.logEvent(db, ctx.now, "Failed sign-in", account.username, "The account's role was removed");
      throw new HttpError(403, "This account's role was removed. Ask a Super Admin to give it another role.");
    }
    if (account.totpSecret) return signedIn(account, ctx, "code");
    A.clearFailures(db, account.username);
    A.logEvent(db, ctx.now, "Sign-in", account.username, "Password");
    return signedIn(account, ctx, "signed-in");
  });

  route("POST", "/api/login/code", ctx => {
    const s = A.readSession(db, ctx.cookies, ctx.now);
    if (!s || !s.account || s.session.stage !== "code") throw new HttpError(401, (s && s.ended) || "Sign in with your password first.", { signedOut: true });
    const account = s.account;
    const wait = A.lockWait(db, account.username, ctx.now);
    if (wait > 0) { DB.deleteSession(db, s.token); throw new HttpError(429, A.lockedText(wait), { locked: true, signedOut: true }); }
    const code = String(ctx.body.code || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Type the 6 digits the app shows.");
    const r = SA.checkTotp(account.totpSecret, code, ctx.now, account.totpLastStep);
    if (!r.ok) {
      const f = A.countFailure(db, ctx.now, account.username, account.username, "Failed sign-in", r.reused ? "Two-step code already used" : "Wrong two-step code");
      if (f.locked) { DB.deleteSession(db, s.token); throw new HttpError(429, A.lockedText(SA.SIGNIN_LIMIT.lockMs), { locked: true, signedOut: true }); }
      throw new HttpError(401, r.reused ? "That code was already used. Wait for the next one (the code changes every 30 seconds)."
        : "Wrong code. Type the code your authenticator app shows now.");
    }
    const updated = Object.assign({}, account, { totpLastStep: r.step });                     // the same code can never work again
    DB.updateAccount(db, updated);
    A.clearFailures(db, account.username);
    A.logEvent(db, ctx.now, "Sign-in", account.username, "Password and two-step code");
    return signedIn(updated, ctx, "signed-in");                                                  // a new token once fully signed in
  });

  route("POST", "/api/logout", ctx => {
    const s = A.readSession(db, ctx.cookies, ctx.now);
    if (s && s.account) {
      if (s.session.stage === "signed-in") A.logEvent(db, ctx.now, "Sign-out", s.account.username, ctx.body.idle ? "After 15 minutes without activity" : "Signed out");
      DB.deleteSession(db, s.token);
    }
    return { body: A.sessionPayload(db, null, null), headers: { "Set-Cookie": A.clearCookie() } };
  });

  route("POST", "/api/session/touch", ctx => {
    A.requireAccount(db, ctx, HttpError, { allowMustChange: true });
    return { body: { ok: true } };
  });

  route("POST", "/api/me/password", async ctx => {
    const s = A.requireAccount(db, ctx, HttpError, { allowMustChange: true });
    const a = s.account, next = String(ctx.body.next || ""), current = ctx.body.current == null ? "" : String(ctx.body.current);
    const err = SA.checkPassword(next, a.username);
    if (err) throw new HttpError(400, err);
    if (a.mustChangePassword) {
      // Just signed in with a password someone else set: no need to type it again, but it may not be reused.
      if (await SA.verifyPassword(a, next)) throw new HttpError(400, "Choose a password different from the one you were given.");
      const updated = await SA.withNewPassword(a, next, false);
      DB.updateAccount(db, updated);
      A.logEvent(db, ctx.now, "Password", a.username, "Chose their own password");
      return { body: A.sessionPayload(db, updated, "signed-in") };
    }
    if (!current) throw new HttpError(400, "Enter your current password.");
    if (next === current) throw new HttpError(400, "The new password must be different from the current one.");
    await A.checkOwnPassword(db, ctx, s, current, "Settings, change password", "Your current password is not right.", HttpError);
    const updated = await SA.withNewPassword(DB.findAccountById(db, a.id), next, false);
    DB.updateAccount(db, updated);
    A.logEvent(db, ctx.now, "Password", a.username, "Changed their password");
    return { body: A.sessionPayload(db, updated, "signed-in") };
  });

  route("POST", "/api/me/two-step/start", async ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    if (s.account.totpSecret) throw new HttpError(409, "Two-step sign-in is already on.");
    await A.checkOwnPassword(db, ctx, s, ctx.body.password, "Settings, turn on two-step", "Your password is not right.", HttpError);
    const secret = SA.newTotpSecret();                     // made only after the right password; saved only after a code
    DB.updateSession(db, s.token, { pendingTotpSecret: secret });
    return { body: { secret, otpauthUri: SA.otpauthUri(secret, s.account.username) } };
  });

  route("POST", "/api/me/two-step/confirm", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    const secret = s.session.pendingTotpSecret;
    if (!secret || s.account.totpSecret) throw new HttpError(400, "Start again: press Turn on two-step sign-in.");
    const code = String(ctx.body.code || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, "Type the 6 digits the app shows.");
    const r = SA.checkTotp(secret, code, ctx.now, null);
    if (!r.ok) throw new HttpError(400, "That code does not match. Check that the key was typed correctly and that the phone's time is right, then type the code the app shows now.");
    const updated = Object.assign({}, s.account, { totpSecret: secret, totpLastStep: r.step, twoStepSince: new Date(ctx.now).toISOString() });
    DB.updateAccount(db, updated);
    DB.updateSession(db, s.token, { pendingTotpSecret: null });
    A.logEvent(db, ctx.now, "Two-step", s.account.username, "Turned on two-step sign-in");
    return { body: A.sessionPayload(db, updated, "signed-in") };
  });

  route("POST", "/api/me/two-step/off", async ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    if (!s.account.totpSecret) throw new HttpError(409, "Two-step sign-in is already off.");
    await A.checkOwnPassword(db, ctx, s, ctx.body.password, "Settings, turn off two-step", "Your password is not right.", HttpError);
    const updated = Object.assign({}, DB.findAccountById(db, s.account.id), { totpSecret: null, totpLastStep: null, twoStepSince: null });
    DB.updateAccount(db, updated);
    A.logEvent(db, ctx.now, "Two-step", s.account.username, "Turned off two-step sign-in");
    return { body: A.sessionPayload(db, updated, "signed-in") };
  });

  route("GET", "/api/privacy", () => ({ body: A.privacyOf(db) }));
  route("PUT", "/api/privacy", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "editPrivacyNotice", HttpError);
    const clean = x => String(x == null ? "" : x).trim().replace(/\s+/g, " ");
    const name = clean(ctx.body.dpoName), contact = clean(ctx.body.dpoContact);
    if (name.length > 120 || contact.length > 200) throw new HttpError(400, "Use at most 120 characters for the name and 200 for the contact.");
    DB.setSetting(db, "privacy.dpoName", name);
    DB.setSetting(db, "privacy.dpoContact", contact);
    A.logEvent(db, ctx.now, "Privacy", s.account.username, "Changed the Data Protection Officer details" + (name ? " (" + name + ")" : " (none named)"));
    return { body: A.privacyOf(db) };
  });

  route("GET", "/api/security-log", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    A.requirePermission(s.account, "viewSecurityLog", HttpError);
    return { body: { log: DB.listLog(db) } };
  });

  route("POST", "/api/audit", ctx => {
    const s = A.requireAccount(db, ctx, HttpError);
    const line = A.checkAudit(s.account, ctx.body, HttpError);
    A.logEvent(db, ctx.now, line.kind, s.account.username, line.detail);
    return { body: { ok: true } };
  });
}

module.exports = { register };
