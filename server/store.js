/* =====================================================================
   SchedWiseAI — the database in memory, locked on disk  (server/store.js)
   ---------------------------------------------------------------------
   While the server runs, its SQLite database is held in memory. On disk
   there is only the locked copy (server/locked-file.js), written again
   whenever something changed:
     openStore(file, password)    unlocks an existing locked file
     createStore(file, password)  locks a new database, or an unlocked
                                  one (it then replaces the unlocked file
                                  and deletes its -journal/-wal/-shm files)
   A store: { db, noteChanges(), flush(), changePassword(pw), close() }.
     noteChanges()  after a request: if anything changed, a new locked
                    copy is written within a quarter of a second
     flush()        writes it now (closing the window, Ctrl+C)
   Every write goes to a temporary file first and then replaces the old
   one, so a power cut never leaves half a file. Nothing is written until
   the file is unlocked or newly locked: a wrong password leaves it as it is.
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const DB = require("./db.js");
const LF = require("./locked-file.js");

const WRITE_DELAY_MS = 250;
const failure = (code, message) => Object.assign(new Error(message), { code });
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Writes the whole file under another name, then puts it in place. Windows can hold a file for a
// moment (a virus scanner, the search indexer), so a refused rename is tried again a few times.
function writeAtomically(file, contents) {
  const temp = file + ".writing";
  fs.writeFileSync(temp, contents, { flush: true });       // on the disk first: else a power cut can keep the rename but not the data
  for (let attempt = 1; ; attempt++) {
    try { fs.renameSync(temp, file); return; }
    catch (e) {
      if (attempt >= 10 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      pause(50);
    }
  }
}

function inMemory(bytes) {
  const db = new DatabaseSync(":memory:");
  if (bytes) db.deserialize(bytes);
  return DB.prepareDatabase(db);
}

// A timetable saved before classes had their real lengths is removed (db.useHalfHourTimes). The database as it was is
// kept beside the file, locked, under a name that is not taken: store.keptCopy. The file itself is not written before.
function convert(file, store, lockedBefore) {
  if (!DB.useHalfHourTimes(store.db)) return store;
  let copy = file + ".before-class-lengths";
  for (let n = 2; fs.existsSync(copy); n++) copy = file + ".before-class-lengths-" + n;
  writeAtomically(copy, lockedBefore());
  store.flush();
  return Object.assign(store, { keptCopy: copy });
}

// options: onWriteError(error), called when a delayed write fails (it is then tried again after
// retryMs, 2 seconds unless set); the server prints it in its window, and keeps running.
function makeStore(file, db, key, salt, iterations, options) {
  const opts = options || {};
  const onWriteError = opts.onWriteError || (e => console.error("SchedWiseAI could not save the database file (" + e.message + "). It will try again."));
  const retryMs = opts.retryMs || 2000;
  const changes = () => db.prepare("SELECT total_changes() AS n").get().n;
  let written = changes(), timer = null, closed = false;
  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    const n = changes();
    writeAtomically(file, LF.lock(db.serialize(), key, salt, iterations));
    written = n;
  }
  function later(ms) {
    timer = setTimeout(() => {
      timer = null;
      if (closed) return;
      try { flush(); } catch (e) { onWriteError(e); if (!closed && !timer) later(retryMs); }
    }, ms);
  }
  function noteChanges() {
    if (closed || timer || changes() === written) return;
    later(WRITE_DELAY_MS);
  }
  function changePassword(newPassword) {
    const problem = LF.checkNewPassword(newPassword);
    if (problem) throw failure("WEAK_PASSWORD", problem);
    salt = LF.newSalt(); iterations = LF.ITERATIONS; key = LF.deriveKey(newPassword, salt, iterations);
    flush();
  }
  function close() {
    if (closed) return;
    if (timer || changes() !== written) flush();
    closed = true;
    db.close();
  }
  return { db, noteChanges, flush, changePassword, close };
}

function openStore(file, password, options) {
  let bytes;
  try { bytes = fs.readFileSync(file); }
  catch (e) { if (e.code === "ENOENT") throw failure("MISSING", "There is no database yet."); throw e; }
  const kind = LF.kindOf(bytes);
  if (kind === "plain") throw failure("NOT_LOCKED", "The database is not locked with a password yet.");
  if (kind === "unknown") throw failure("UNKNOWN", "This file is not a SchedWiseAI database.");
  const opened = LF.unlock(bytes, password);                   // WRONG_PASSWORD or DAMAGED
  let db;
  try { db = inMemory(opened.bytes); } catch (e) { throw failure("DAMAGED", "The database inside the locked file is damaged."); }
  return convert(file, makeStore(file, db, opened.key, opened.salt, opened.iterations, options), () => bytes);
}

function createStore(file, password, options) {
  const problem = LF.checkNewPassword(password);
  if (problem) throw failure("WEAK_PASSWORD", problem);
  let bytes = null;
  if (fs.existsSync(file)) {
    const kind = LF.kindOf(fs.readFileSync(file));
    if (kind === "locked") throw failure("ALREADY_LOCKED", "The database is already locked with a password.");
    if (kind === "unknown" && fs.statSync(file).size > 0) throw failure("UNKNOWN", "This file is not a SchedWiseAI database.");
    if (kind === "plain") {
      // Read through SQLite itself, so an unfinished change left by a crash is settled first.
      const plain = new DatabaseSync(file);
      bytes = plain.serialize();
      plain.close();
    }
  } else {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const db = inMemory(bytes);
  const salt = LF.newSalt(), key = LF.deriveKey(password, salt);
  const store = makeStore(file, db, key, salt, LF.ITERATIONS, options);
  convert(file, store, () => LF.lock(bytes, key, salt, LF.ITERATIONS));   // bytes: a plain database's, as it was
  store.flush();                                                // the locked file replaces any unlocked one
  for (const side of ["-journal", "-wal", "-shm"]) {
    try { fs.unlinkSync(file + side); } catch (e) { /* not there */ }
  }
  return store;
}

module.exports = { openStore, createStore, writeAtomically, WRITE_DELAY_MS };
