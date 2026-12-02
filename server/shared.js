/* =====================================================================
   SchedWiseAI — the app's own rules, loaded into Node  (server/shared.js)
   ---------------------------------------------------------------------
   The server uses exactly the code the browser uses, so the screens and
   the server can never disagree:
     engine.js     time slots, teaching times (window.SchedEngine)
     accounts.js   the permission table, password hashing, two-step codes,
                   the lockout rules, the account rules (window.SchedAccounts)
     departments.js  what a Department Chair sees and may change (window.SchedDepartments)
     datacheck.js  the checks that data is complete and well formed (window.SchedData)
   They are plain scripts that put their functions on `window`; in Node,
   `window` is made the global object (as the automated tests do).
   ===================================================================== */
"use strict";
const path = require("node:path");

if (typeof globalThis.window === "undefined") globalThis.window = globalThis;
const ROOT = path.join(__dirname, "..");
require(path.join(ROOT, "engine.js"));
require(path.join(ROOT, "accounts.js"));
require(path.join(ROOT, "departments.js"));
require(path.join(ROOT, "datacheck.js"));

module.exports = { E: globalThis.SchedEngine, SA: globalThis.SchedAccounts, DEP: globalThis.SchedDepartments, SD: globalThis.SchedData, ROOT };
