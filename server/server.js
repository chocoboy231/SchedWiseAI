/* =====================================================================
   SchedWiseAI — start the server  (server/server.js)
   ---------------------------------------------------------------------
   Usually started by double-clicking start-server.cmd. By hand:
       node server/server.js [--port 8080] [--db data/schedwiseai.db] [--open]
       node server/server.js --change-password [--db ...]
       node server/server.js --unlocked-copy [--db ...]    (a copy for DB Browser)
       node server/server.js --hosted    (only on the school's server: Railway, see the Dockerfile)

   First it checks that this Node.js can keep the locked database
   (server/node-check.js: 24.16 or newer); an older one is refused,
   with which Node.js to install, before anything is asked.
   Then it asks, in this window, for the database password: the
   database file is locked with it (server/start.js, server/store.js).
   The first time, or for a database that is not locked yet, it asks for
   a new password, typed twice. Then it listens on this computer only
   (the loopback addresses 127.0.0.1 and ::1), so no other device can
   reach it and nothing travels over a network. --open opens the app in
   the default browser. Closing the window, Ctrl+C or Ctrl+Break writes
   the last change before SchedWiseAI stops.
   --hosted asks nothing: the port, the database file (on the Railway
   volume) and its password come from Railway's variables
   (server/start.js hostedSettings), and it listens for Railway's visitors.
   ===================================================================== */
"use strict";
// Before anything else (the modules below load node:sqlite): an older Node.js is refused here.
const nodeProblem = require("./node-check.js").thisNodeProblem();
if (nodeProblem) { console.error(nodeProblem); process.exit(1); }

const path = require("node:path");
const { exec } = require("node:child_process");
const { ROOT } = require("./shared.js");
const { start, hostedSettings } = require("./start.js");
const { askHidden } = require("./ask.js");

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
let hosted = null;
if (process.argv.includes("--hosted")) {
  try { hosted = hostedSettings(process.env); } catch (e) { console.error(e.message); process.exit(1); }
}
const port = hosted ? hosted.port : Number(argValue("--port", "8080"));
const dbFile = hosted ? hosted.dbFile : path.resolve(argValue("--db", path.join(ROOT, "data", "schedwiseai.db")));
const openBrowser = process.argv.includes("--open");
const changePassword = process.argv.includes("--change-password");
const unlockedCopy = process.argv.includes("--unlocked-copy");

if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error("The port must be a number from 0 to 65535."); process.exit(1); }

const say = text => console.log(text);
const ask = hosted ? async () => hosted.password : askHidden;      // hosted: the same password answers every question
start({ port, dbFile, changePassword, unlockedCopy, ask, say, hosted: !!hosted, host: hosted ? hosted.host : undefined }).then(run => {
  if (run.changed || run.copied) process.exit(0);
  say(hosted ? "SchedWiseAI is running on the school's server (port " + run.port + ")." : "SchedWiseAI is running at " + run.url);
  say("Data: " + dbFile + " (locked with its password)");
  if (!hosted) say("Only this computer can open it. Keep this window open while you use SchedWiseAI; close it to stop.");
  // Closing the window (SIGHUP on Windows), Ctrl+C, Ctrl+Break or a stop request: write the last change first.
  const quit = () => run.stop().then(() => process.exit(0), e => {
    console.error("SchedWiseAI could not save its last changes to the database file (" + e.message + ").");
    process.exit(1);
  });
  ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"].forEach(signal => process.on(signal, quit));
  if (openBrowser) {
    const cmd = process.platform === "win32" ? 'start "" "' + run.url + '"' : process.platform === "darwin" ? 'open "' + run.url + '"' : 'xdg-open "' + run.url + '"';
    exec(cmd, () => { /* if no browser opens, the address above still works */ });
  }
}, e => {
  console.error(e.code ? e.message : "SchedWiseAI could not start: " + e.message);
  process.exit(1);
});
