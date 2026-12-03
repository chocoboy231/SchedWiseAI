/* =====================================================================
   SchedWiseAI — can this Node.js run SchedWiseAI?  (server/node-check.js)
   ---------------------------------------------------------------------
   The database file is locked: the server keeps the database in memory
   and writes it locked (server/store.js), with the serialize() and
   deserialize() of node:sqlite. Node.js has them from 24.16 (and 26.1);
   Node.js 22 has node:sqlite but not these two, and older versions have
   no node:sqlite at all. On those, the server would ask for the
   database password and then fail.

   So start-server.cmd runs this file before the server, and server.js
   checks first of all: on an older Node.js, SchedWiseAI says which
   Node.js to install, before any password is asked.
       node server/node-check.js     (prints the reason and exits 1 on an older Node.js)
   Plain old JavaScript on purpose, so that even a very old Node.js can
   run it and say so.
   ===================================================================== */
"use strict";

// nodeProblem(sqlite, version): why this Node.js cannot run SchedWiseAI, or null when it can.
//   sqlite: the node:sqlite module (null when this Node.js has none); version: such as "v22.13.0".
function nodeProblem(sqlite, version) {
  var proto = sqlite && sqlite.DatabaseSync && sqlite.DatabaseSync.prototype;
  if (proto && typeof proto.serialize === "function" && typeof proto.deserialize === "function") return null;
  return "SchedWiseAI needs a newer Node.js. This computer has Node.js " + version + ", which is too old for SchedWiseAI's locked database.\n"
    + "Download the LTS version from https://nodejs.org (24.16 or newer; 26 recommended) and install it, then start SchedWiseAI again.";
}

// thisNodeProblem(): the same for the Node.js that runs now.
function thisNodeProblem() {
  var sqlite = null;
  try { sqlite = require("node:sqlite"); } catch (e) { /* no node:sqlite: older than 22.13 */ }
  return nodeProblem(sqlite, process.version);
}

module.exports = { nodeProblem: nodeProblem, thisNodeProblem: thisNodeProblem };

if (require.main === module) {
  var problem = thisNodeProblem();
  if (problem) { console.error(problem); process.exit(1); }
}
