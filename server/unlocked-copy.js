/* =====================================================================
   SchedWiseAI — an unlocked copy for DB Browser  (server/unlocked-copy.js)
   ---------------------------------------------------------------------
   The database file is locked (server/locked-file.js), so DB Browser for
   SQLite cannot open it. After the database password is typed,
       start-server.cmd --unlocked-copy      (or unlocked-copy.cmd)
   writes an ordinary SQLite copy beside it for looking inside
   (server/start.js). The locked file is only read, never written.
     copyFileFor(dbFile)          where the copy goes:
                                  data\schedwiseai.db -> data\schedwiseai-unlocked-copy.db
     writeUnlockedCopy(db, dbFile) writes the copy of the unlocked database
                                  `db` there (replacing an older one) and
                                  returns its path
   The copy leaves out what would let someone sign in as somebody else:
   each two-step sign-in key reads "removed from this copy", and there are
   no sign-in sessions. The salted password hashes stay: they cannot be
   turned back into passwords. Removed values are wiped from the file, not
   just unlinked (secure_delete, then VACUUM).
   The copy itself is NOT locked: anyone who can open the computer's files
   can read it until it is deleted. While it exists, every start of
   SchedWiseAI warns about it and records it in the security log.
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { writeAtomically } = require("./store.js");

const REMOVED = "removed from this copy";
const failure = (code, message) => Object.assign(new Error(message), { code });

function copyFileFor(dbFile) {
  const p = path.parse(path.resolve(dbFile));
  return path.join(p.dir, p.name + "-unlocked-copy" + (p.ext || ".db"));
}

function writeUnlockedCopy(db, dbFile) {
  const file = copyFileFor(dbFile);
  const copy = new DatabaseSync(":memory:");
  let bytes;
  try {
    copy.deserialize(db.serialize());                              // the open database itself is not changed
    copy.exec("PRAGMA secure_delete = ON");                        // overwrite what is removed ...
    copy.prepare("UPDATE accounts SET totp_secret = ? WHERE totp_secret IS NOT NULL").run(REMOVED);
    copy.exec("DELETE FROM sessions");
    copy.exec("VACUUM");                                           // ... and keep no free space behind
    bytes = copy.serialize();
  } finally { copy.close(); }
  try { writeAtomically(file, bytes); }
  catch (e) {
    try { fs.unlinkSync(file + ".writing"); } catch (e2) { /* not there */ }
    if (["EPERM", "EBUSY", "EACCES"].includes(e.code)) {
      throw failure("COPY_IN_USE", "The old unlocked copy is open in another program (DB Browser?). Close it, then try again: " + file);
    }
    throw e;
  }
  return file;
}

module.exports = { copyFileFor, writeUnlockedCopy, REMOVED };
