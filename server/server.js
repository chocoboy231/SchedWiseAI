/* =====================================================================
   SchedWiseAI — start the server  (server/server.js)
   ---------------------------------------------------------------------
   Usually started by double-clicking start-server.cmd. By hand:
       node server/server.js [--port 8080] [--db data/schedwiseai.db] [--open]

   It listens on this computer only (the loopback addresses 127.0.0.1 and
   ::1), so no other device can reach it and nothing travels over a
   network. --open opens the app in the default browser. The database file
   and its folder are created on first start.
   ===================================================================== */
"use strict";
const http = require("node:http");
const path = require("node:path");
const { exec } = require("node:child_process");
const { ROOT } = require("./shared.js");
const DB = require("./db.js");
const { createApp } = require("./app.js");
const APIS = require("./apis.js");

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const port = Number(argValue("--port", "8080"));
const dbFile = path.resolve(argValue("--db", path.join(ROOT, "data", "schedwiseai.db")));
const openBrowser = process.argv.includes("--open");

if (!Number.isInteger(port) || port < 0 || port > 65535) { console.error("The port must be a number from 0 to 65535."); process.exit(1); }

const db = DB.openDatabase(dbFile);
const handler = createApp({ db, root: ROOT, now: Date.now, apis: APIS });
const servers = [];

function stop() {
  servers.forEach(s => { try { s.closeAllConnections(); s.close(); } catch (e) { /* already closed */ } });
  try { db.close(); } catch (e) { /* already closed */ }
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

// The IPv4 loopback address is required; the IPv6 one is added when the computer has it, so
// "localhost" works whichever address the browser tries first.
const main = http.createServer(handler);
servers.push(main);
main.on("error", e => {
  if (e.code === "EADDRINUSE") {
    console.error("Port " + port + " is already in use. SchedWiseAI may already be running: open http://localhost:" + port +
      " in your browser. Otherwise close the other program that uses this port, or start with --port 8081.");
  } else console.error("SchedWiseAI could not start:", e.message);
  process.exit(1);
});
main.listen(port, "127.0.0.1", () => {
  const actual = main.address().port;
  const v6 = http.createServer(handler);
  v6.on("error", () => { /* no IPv6 loopback on this computer: 127.0.0.1 is enough */ });
  v6.listen(actual, "::1", () => servers.push(v6));
  const url = "http://localhost:" + actual;
  console.log("SchedWiseAI is running at " + url);
  console.log("Data: " + dbFile);
  console.log("Only this computer can open it. Keep this window open while you use SchedWiseAI; close it to stop.");
  if (openBrowser) {
    const cmd = process.platform === "win32" ? 'start "" "' + url + '"' : process.platform === "darwin" ? 'open "' + url + '"' : 'xdg-open "' + url + '"';
    exec(cmd, () => { /* if no browser opens, the address above still works */ });
  }
});
