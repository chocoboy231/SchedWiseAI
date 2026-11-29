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
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const ST = require("./store.js");
const LF = require("./locked-file.js");
const A = require("./auth.js");
const { ROOT } = require("./shared.js");
const { createApp } = require("./app.js");
const APIS = require("./apis.js");

const TRIES = 5;
const failure = (code, message) => Object.assign(new Error(message), { code });
const noInput = () => failure("NO_INPUT", "No password was typed, so SchedWiseAI did not start.");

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

async function unlock(dbFile, ask, say) {
  for (let wrong = 0; wrong < TRIES; wrong++) {
    const password = await ask("Database password: ");
    if (password == null) throw noInput();
    try { return { store: ST.openStore(dbFile, password), wrong }; }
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
    say("To change the database password, type the current one first.");
    const { store } = await unlock(dbFile, ask, say);
    try {
      store.changePassword(await askNewPassword(ask, say));
      A.logEvent(store.db, now(), "Data", "", "Changed the database password");
    } finally { store.close(); }
    say("The database password was changed. Start SchedWiseAI with the new one.");
    return { changed: true };
  }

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
    detail = "Locked the database file with a password";
  }
  A.logEvent(store.db, now(), "Data", "", detail);
  store.flush();

  // Serve, writing a new locked copy after any request that changed something.
  const handler = createApp({ db: store.db, root: ROOT, now, apis: APIS });
  const serve = (req, res) => { res.on("finish", () => store.noteChanges()); return handler(req, res); };
  const main = http.createServer(serve), v6 = http.createServer(serve);
  const port = options.port == null ? 8080 : options.port;
  try {
    await new Promise((resolve, reject) => { main.once("error", reject); main.listen(port, "127.0.0.1", resolve); });
  } catch (e) {
    store.close();
    if (e.code === "EADDRINUSE") throw failure("PORT_IN_USE", "Port " + port + " is already in use. SchedWiseAI may already be running: open http://localhost:"
      + port + " in your browser. Otherwise close the other program that uses this port, or start with --port 8081.");
    throw e;
  }
  const actual = main.address().port;
  let stopping = null;
  v6.on("error", () => { /* no IPv6 loopback on this computer: 127.0.0.1 is enough */ });
  v6.listen(actual, "::1", () => { if (stopping) v6.close(); });

  // stop(): no new requests, then the last change is written. It rejects if that write fails, so the
  // window can say so instead of the change being lost without a word.
  function stop() {
    if (!stopping) {
      stopping = new Promise((resolve, reject) => {
        const open = [main, v6].filter(s => s.listening);
        open.forEach(s => s.closeAllConnections());
        let left = open.length;
        const done = () => {
          if (--left > 0) return;
          try { store.close(); resolve(); } catch (e) { reject(e); }
        };
        if (!left) { left = 1; done(); return; }
        open.forEach(s => s.close(done));
      });
    }
    return stopping;
  }
  return { url: "http://localhost:" + actual, port: actual, stop, store };
}

module.exports = { start, TRIES };
