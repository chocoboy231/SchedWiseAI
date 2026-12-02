/* =====================================================================
   SchedWiseAI — the parts of the API  (server/apis.js)
   ---------------------------------------------------------------------
   Each part adds its routes to the server (server/app.js createApp calls
   register(context) on each, in this order). server/server.js and the
   automated tests both use this list, so the tests check exactly what runs.
   ===================================================================== */
"use strict";
module.exports = [
  require("./api-auth.js"),       // signing in, sessions, your own account, privacy details, the security log
  require("./api-accounts.js"),   // managing accounts (Administrator and IT)
  require("./teacher-accounts.js"),   // accounts for teachers, several at a time (Administrator and IT)
  require("./api-departments.js"),    // the list of departments (Administrator; IT staff read it)
  require("./chair-accounts.js"),     // accounts for Department Chairs, several at a time (Administrator and IT)
  require("./api-data.js"),       // the school's data, requests and read marks
];
