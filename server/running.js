/* =====================================================================
   SchedWiseAI — one server per database  (server/running.js)
   ---------------------------------------------------------------------
   While a server runs, a small marker file sits beside its database, for
   example data\schedwiseai.db.running: { port, instance, pid, startedAt }.
   The instance is a random id that the server's /api/health also returns.
     writeMarker(dbFile, { port, instance }) -> { remove() }
         written by start.js once the server listens; removed after the
         server's last write when it stops
     findRunning(dbFile) -> Promise<{ url } | null>
         asks the port in the marker whether the same server (the same
         instance) still answers. A marker without that answer within 2
         seconds was left behind (the window was killed, a power cut) and
         is removed.
   start.js asks before --change-password, which would otherwise be undone
   by the running server (it still holds the old key and writes the file
   again at its next change), and before a second start on the same
   database. --unlocked-copy only reads, so it does not ask.
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const PROBE_MS = 2000;
const markerFor = dbFile => path.resolve(dbFile) + ".running";

function writeMarker(dbFile, { port, instance }) {
  const file = markerFor(dbFile);
  try { fs.writeFileSync(file, JSON.stringify({ port, instance, pid: process.pid, startedAt: new Date().toISOString() })); }
  catch (e) { return { remove() {} }; }        // no marker: this server still runs, but the check cannot see it
  return {
    remove() {
      try { if (JSON.parse(fs.readFileSync(file, "utf8")).instance === instance) fs.rmSync(file, { force: true }); }
      catch (e) { /* already gone */ }
    }
  };
}

async function findRunning(dbFile) {
  const file = markerFor(dbFile);
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { return null; }   // no marker: no server
  try {
    const mark = JSON.parse(text);
    if (Number.isInteger(mark.port) && mark.port > 0 && mark.port < 65536 && typeof mark.instance === "string") {
      const answer = await fetch("http://127.0.0.1:" + mark.port + "/api/health", { signal: AbortSignal.timeout(PROBE_MS) });
      const body = await answer.json();
      if (body && body.instance === mark.instance) return { url: "http://localhost:" + mark.port };
    }
  } catch (e) { /* unreadable, or no answer */ }
  try { fs.rmSync(file, { force: true }); } catch (e) { /* leave it */ }
  return null;
}

module.exports = { markerFor, writeMarker, findRunning, PROBE_MS };
