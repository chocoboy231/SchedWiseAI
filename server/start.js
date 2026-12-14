/* =====================================================================
   SchedWiseAI — starting the server  (server/start.js)
   ---------------------------------------------------------------------
   start({ port, dbFile, changePassword, ask, say, now })
     ask(question) -> Promise<string|null>: a password (server/ask.js);
     say(text): a line in the window.
   It unlocks the database before anything listens:
     • a locked database: "Database password:" (5 tries, then it stops);
     • no database yet, or an unlocked one: a new password, typed twice;
       the file is then locked (server/store.js);
     • any other file: refused, and left as it is.
   Then it serves the app on this computer only (127.0.0.1, and ::1 when
   the computer has it) and returns { url, port, stop, store }. After
   every request, the store writes a new locked copy if anything changed;
   stop() closes the servers and writes the last change.
   With changePassword it asks for the current password, then a new one
   twice, re-locks the file and returns { changed: true } without serving.
   With unlockedCopy it asks for the password, writes an unlocked copy for
   DB Browser beside the database (server/unlocked-copy.js) and returns
   { copied: file } without serving; the locked file is only read. While
   such a copy exists, every start warns about it in the window and
   records it in the security log.
   One server per database (server/running.js): while a server runs, a
   start or a password change on the same database is refused before any
   password is asked, and nothing is written.
   Hosted on the school's server (Railway, server.js --hosted):
   hostedSettings(process.env) gives { host, port, dbFile, password } from
   Railway's variables, and refuses without a volume (the database would
   be lost at the next deploy) or without SCHEDWISE_DB_PASSWORD. Then
   start({ hosted: true, host, ... }) listens on that address only, and
   the app answers the school's web name (server/app.js).
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const ST = require("./store.js");
const LF = require("./locked-file.js");
const UC = require("./unlocked-copy.js");
const RUN = require("./running.js");
const A = require("./auth.js");
const { ROOT } = require("./shared.js");
const { createApp } = require("./app.js");
const APIS = require("./apis.js");

const TRIES = 5;
const failure = (code, message) => Object.assign(new Error(message), { code });
// localTime(date) -> "2026-11-30 09:05" on this computer's clock.
const two = n => String(n).padStart(2, "0");
const localTime = d => d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + " " + two(d.getHours()) + ":" + two(d.getMinutes());
const noInput = () => failure("NO_INPUT", "No password was typed, so SchedWiseAI did not start.");

// hostedSettings(env): Railway gives PORT, and RAILWAY_VOLUME_MOUNT_PATH when the service has a volume;
// SCHEDWISE_DB_PASSWORD is the variable the school sets in Railway.
function hostedSettings(env) {
  if (!env.RAILWAY_VOLUME_MOUNT_PATH) throw failure("NO_VOLUME", "SchedWiseAI needs a Railway volume for its database, or the data would be lost at the next deploy. "
    + "Add a volume to this service (mount path /data), then deploy again.");
  if (!env.SCHEDWISE_DB_PASSWORD) throw failure("NO_PASSWORD", "Set the variable SCHEDWISE_DB_PASSWORD (the database password, at least " + LF.MIN_PASSWORD
    + " characters) in this service's Variables on Railway, then deploy again.");
  return { host: "0.0.0.0", port: Number(env.PORT || 8080), dbFile: path.join(env.RAILWAY_VOLUME_MOUNT_PATH, "schedwiseai.db"), password: env.SCHEDWISE_DB_PASSWORD };
}

// What the database file is now: "missing" (or empty), "locked", "plain" (not locked yet) or "unknown".
function stateOf(dbFile) {
  if (!fs.existsSync(dbFile) || fs.statSync(dbFile).size === 0) return "missing";
  const fd = fs.openSync(dbFile, "r"), head = Buffer.alloc(64);
  try { fs.readSync(fd, head, 0, 64, 0); } finally { fs.closeSync(fd); }
  return LF.kindOf(head);
}

async function askNewPassword(ask, say) {
  for (let i = 0; i < TRIES; i++) {
    const password = await ask("Choose a database password (at least " + LF.MIN_PASSWORD + " characters): ");
    if (password == null) throw noInput();
    const problem = LF.checkNewPassword(password);
    if (problem) { say(problem); continue; }
    const again = await ask("Type it again: ");
    if (again == null) throw noInput();
    if (again !== password) { say("The two passwords do not match. Try again."); continue; }
    return password;
  }
  throw failure("TOO_MANY_TRIES", "No database password was set, so SchedWiseAI did not start.");
}

// Says where the database from before is, when opening it removed an old timetable (server/store.js).
const tellKept = (store, say) => { if (store.keptCopy) say("The saved timetable had the old 1.5-hour classes, so it was removed. A copy of the database from before is at " + store.keptCopy); };

async function unlock(dbFile, ask, say) {
  for (let wrong = 0; wrong < TRIES; wrong++) {
    const password = await ask("Database password: ");
    if (password == null) throw noInput();
    try { const store = ST.openStore(dbFile, password); tellKept(store, say); return { store, wrong }; }
    catch (e) {
      if (e.code !== "WRONG_PASSWORD") throw e;
      say("That password is not right" + (wrong < TRIES - 1 ? ". Try again." : "."));
    }
  }
  throw failure("TOO_MANY_TRIES", "The password was wrong " + TRIES + " times, so SchedWiseAI did not start. Nothing was changed.");
}

async function start(options) {
  const { dbFile, ask, say } = options;
  const now = options.now || Date.now;
  const state = stateOf(dbFile);
  if (state === "unknown") throw failure("UNKNOWN", dbFile + " is not a SchedWiseAI database. Nothing was changed.");

  if (options.changePassword) {
    if (state === "missing") throw failure("MISSING", "There is no database yet. Start SchedWiseAI to create one, with its password.");
    if (state === "plain") throw failure("NOT_LOCKED", "The database has no password yet. Start SchedWiseAI to choose one.");
    const running = await RUN.findRunning(dbFile);   // it would write the file again with the old password
    if (running) throw failure("RUNNING", "SchedWiseAI is running with this database (" + running.url + "). Close its window first, then change the password. Nothing was changed.");
    say("To change the database password, type the current one first.");
    const { store } = await unlock(dbFile, ask, say);
    try {
      store.changePassword(await askNewPassword(ask, say));
      A.logEvent(store.db, now(), "Data", "", "Changed the database password");
    } finally { store.close(); }
    say("The database password was changed. Start SchedWiseAI with the new one.");
    return { changed: true };
  }

  if (options.unlockedCopy) {
    if (state === "missing") throw failure("MISSING", "There is no database yet, so there is nothing to copy.");
    if (state === "plain") throw failure("NOT_LOCKED", "The database is not locked with a password yet, so DB Browser can open it as it is: " + dbFile);
    say("To make an unlocked copy of the database for DB Browser, type the database password.");
    const { store } = await unlock(dbFile, ask, say);
    let copy;
    try { copy = UC.writeUnlockedCopy(store.db, dbFile); } finally { store.close(); }   // nothing changed, so nothing is written
    say("Made an unlocked copy of the database: " + copy);
    say("Open it in DB Browser for SQLite to look inside. It is NOT locked: anyone who can open this computer's files can read it.");
    say("Two-step sign-in keys and sign-in sessions are left out. Delete it when you are done, and empty the Recycle Bin;");
    say("until then, SchedWiseAI warns about it every time it starts.");
    return { copied: copy };
  }

  const running = await RUN.findRunning(dbFile);
  if (running) throw failure("ALREADY_RUNNING", "SchedWiseAI is already running with this database: open " + running.url
    + " in your browser. To start it again, close its window first.");

  let store, detail;
  if (state === "locked") {
    const opened = await unlock(dbFile, ask, say);
    store = opened.store;
    detail = "The server started; the database was unlocked with its password"
      + (opened.wrong ? " (after " + opened.wrong + " wrong password" + (opened.wrong === 1 ? "" : "s") + ")" : "");
  } else {
    say(state === "plain"
      ? "The database is not locked with a password yet. Choose one now; SchedWiseAI will ask for it every time it starts."
      : "This is a new SchedWiseAI database. Choose a password for it; SchedWiseAI will ask for it every time it starts.");
    say("If this password is forgotten, the data cannot be recovered. Write it down and keep it away from this computer.");
    store = ST.createStore(dbFile, await askNewPassword(ask, say));
    tellKept(store, say);
    detail = "Locked the database file with a password";
  }
  A.logEvent(store.db, now(), "Data", "", detail);
  const copy = UC.copyFileFor(dbFile);
  if (fs.existsSync(copy)) {
    const made = localTime(fs.statSync(copy).mtime);
    say("Warning: an unlocked copy of the database is on this computer: " + copy + " (made " + made + ").");
    say("Anyone who can open this computer's files can read it. Delete it when you no longer need it, and empty the Recycle Bin.");
    A.logEvent(store.db, now(), "Data", "", "An unlocked copy of the database is on this computer: " + path.basename(copy) + " (made " + made + ")");
  }
  store.flush();

  // Serve, writing a new locked copy after any request that changed something.
  const instance = crypto.randomBytes(16).toString("hex");      // named in the marker, answered by /api/health
  const handler = createApp({ db: store.db, root: ROOT, now, apis: APIS, instance, hosted: !!options.hosted });
  const serve = (req, res) => { res.on("finish", () => store.noteChanges()); return handler(req, res); };
  const main = http.createServer(serve), v6 = http.createServer(serve);
  const port = options.port == null ? 8080 : options.port;
  try {
    await new Promise((resolve, reject) => { main.once("error", reject); main.listen(port, options.host || "127.0.0.1", resolve); });
  } catch (e) {
    store.close();
    if (e.code === "EADDRINUSE") throw failure("PORT_IN_USE", "Port " + port + " is already in use. SchedWiseAI may already be running: open http://localhost:"
      + port + " in your browser. Otherwise close the other program that uses this port, or start with --port 8081.");
    throw e;
  }
  const actual = main.address().port;
  const marker = RUN.writeMarker(dbFile, { port: actual, instance });
  let stopping = null;
  v6.on("error", () => { /* no IPv6 loopback on this computer: 127.0.0.1 is enough */ });
  if (!options.hosted) v6.listen(actual, "::1", () => { if (stopping) v6.close(); });

  // stop(): no new requests, then the last change is written. It rejects if that write fails, so the
  // window can say so instead of the change being lost without a word. The marker goes only after
  // that last write, so a password change can never slip in before it.
  function stop() {
    if (!stopping) {
      stopping = new Promise((resolve, reject) => {
        const open = [main, v6].filter(s => s.listening);
        open.forEach(s => s.closeAllConnections());
        let left = open.length;
        const done = () => {
          if (--left > 0) return;
          try { store.close(); marker.remove(); resolve(); } catch (e) { marker.remove(); reject(e); }
        };
        if (!left) { left = 1; done(); return; }
        open.forEach(s => s.close(done));
      });
    }
    return stopping;
  }
  return { url: "http://localhost:" + actual, port: actual, stop, store };
}

module.exports = { start, hostedSettings, TRIES };
