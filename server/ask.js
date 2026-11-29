/* =====================================================================
   SchedWiseAI — asking for a password in the server's window  (server/ask.js)
   ---------------------------------------------------------------------
   askHidden(question) -> Promise<string>, or null when nothing more can
   be typed. In a window (the one start-server.cmd opens), nothing is
   shown while the password is typed; Backspace works, and Ctrl+C stops
   SchedWiseAI. Without a window, when the input is piped (the automated
   tests, a script), the next line of the input is the answer.
   ===================================================================== */
"use strict";
const readline = require("node:readline");

// Piped input: one line per question, kept until it is asked for.
let lines = null, waiting = [], ended = false;
function nextLine() {
  if (!lines) {
    lines = [];
    const rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.on("line", line => { const w = waiting.shift(); if (w) w(line); else lines.push(line); });
    rl.on("close", () => { ended = true; while (waiting.length) waiting.shift()(null); });
  }
  if (lines.length) return Promise.resolve(lines.shift());
  if (ended) return Promise.resolve(null);
  return new Promise(resolve => waiting.push(resolve));
}

function askHidden(question) {
  const out = process.stdout, input = process.stdin;
  out.write(question);
  if (!input.isTTY) return nextLine().then(line => { out.write("\n"); return line; });
  return new Promise(resolve => {
    let typed = "";
    input.setRawMode(true);
    input.setEncoding("utf8");
    input.resume();
    function finish() {
      input.removeListener("data", onKeys);
      input.setRawMode(false);
      input.pause();
      out.write("\n");
      resolve(typed);
    }
    function onKeys(keys) {
      for (const key of keys) {
        if (key === "\r" || key === "\n") return finish();
        if (key === "\u0003") { input.setRawMode(false); out.write("\n"); process.exit(130); }   // Ctrl+C
        if (key === "\u0008" || key === "\u007f") { typed = typed.slice(0, -1); continue; }    // Backspace
        if (key >= " ") typed += key;
      }
    }
    input.on("data", onKeys);
  });
}

module.exports = { askHidden };
