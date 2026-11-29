/* =====================================================================
   SchedWiseAI — the locked database file  (server/locked-file.js)
   ---------------------------------------------------------------------
   On disk, data\schedwiseai.db is only ever this: the SQLite database's
   bytes encrypted with a key made from a password, which is typed in the
   server's window when it starts (server/server.js). Nothing in the file
   is readable without the password, and any change to it is noticed.

     SCHEDWISEAI-LOCKED-DB 1\n
     {"kdf":"PBKDF2-SHA256","iterations":600000,"salt":…,"iv":…,"tag":…}\n
     <the encrypted bytes>

   The key: PBKDF2-SHA256, 600,000 rounds (as for backups), with a random
   16-byte salt per file. The encryption: AES-256-GCM with a new random
   12-byte IV for every write. GCM checks the data and the header (all of
   it but the tag), so a wrong password, or any changed byte, is refused,
   never misread. All of it is Node.js' own node:crypto.
   ===================================================================== */
"use strict";
const crypto = require("node:crypto");

const MAGIC = "SCHEDWISEAI-LOCKED-DB 1\n";
const PLAIN = Buffer.from("SQLite format 3\0", "latin1");      // the first bytes of every unlocked SQLite file
const ITERATIONS = 600000;
const MIN_PASSWORD = 12, MAX_PASSWORD = 1024;

// A new database password: long enough, because a copied file can be attacked away from the app.
function checkNewPassword(password) {
  const s = String(password == null ? "" : password);
  if (s.length < MIN_PASSWORD) return "Use at least " + MIN_PASSWORD + " characters.";
  if (s.length > MAX_PASSWORD) return "Use at most " + MAX_PASSWORD + " characters.";
  if (!s.trim()) return "The password cannot be only spaces.";
  return null;
}

// kindOf(buffer) -> "locked" (this format), "plain" (an unlocked SQLite database) or "unknown".
function kindOf(buffer) {
  if (!buffer || !buffer.length) return "unknown";
  const b = Buffer.from(buffer);                                 // a Buffer or a Uint8Array
  if (b.length >= MAGIC.length && b.subarray(0, MAGIC.length).toString("latin1") === MAGIC) return "locked";
  if (b.length >= PLAIN.length && b.subarray(0, PLAIN.length).equals(PLAIN)) return "plain";
  return "unknown";
}

const newSalt = () => crypto.randomBytes(16);
const deriveKey = (password, salt, iterations) =>
  crypto.pbkdf2Sync(Buffer.from(String(password), "utf8"), salt, iterations || ITERATIONS, 32, "sha256");
const failure = (code, message) => Object.assign(new Error(message), { code });
// The header the GCM check covers: everything but the tag, in a fixed order.
const covered = h => Buffer.from(MAGIC + JSON.stringify({ kdf: h.kdf, iterations: h.iterations, salt: h.salt, iv: h.iv }), "utf8");

// lock(bytes, key, salt, iterations) -> the file's contents.
function lock(bytes, key, salt, iterations) {
  const iv = crypto.randomBytes(12);
  const header = { kdf: "PBKDF2-SHA256", iterations: iterations || ITERATIONS, salt: Buffer.from(salt).toString("hex"), iv: iv.toString("hex") };
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(covered(header));
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  const line = JSON.stringify(Object.assign({}, header, { tag: cipher.getAuthTag().toString("hex") })) + "\n";
  return Buffer.concat([Buffer.from(MAGIC + line, "utf8"), body]);
}

// unlock(file, password) -> { bytes, key, salt, iterations }. Throws code WRONG_PASSWORD (also for a
// changed file: the two cannot be told apart) or DAMAGED (not this format, or an impossible header).
function unlock(file, password) {
  const b = Buffer.from(file);
  if (kindOf(b) !== "locked") throw failure("DAMAGED", "This is not a locked SchedWiseAI database.");
  const end = b.indexOf(0x0a, MAGIC.length);
  const damaged = () => failure("DAMAGED", "The locked database file is damaged.");
  if (end < 0) throw damaged();
  let h;
  try { h = JSON.parse(b.subarray(MAGIC.length, end).toString("utf8")); } catch (e) { throw damaged(); }
  const hex = (x, bytes) => typeof x === "string" && x.length === bytes * 2 && /^[0-9a-f]+$/.test(x);
  if (!h || h.kdf !== "PBKDF2-SHA256" || !Number.isInteger(h.iterations) || h.iterations < 100000 || h.iterations > 10000000
    || !hex(h.salt, 16) || !hex(h.iv, 12) || !hex(h.tag, 16)) throw damaged();   // checked before any slow work
  const salt = Buffer.from(h.salt, "hex");
  const key = deriveKey(password, salt, h.iterations);
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(h.iv, "hex"));
    decipher.setAAD(covered(h));
    decipher.setAuthTag(Buffer.from(h.tag, "hex"));
    const bytes = Buffer.concat([decipher.update(b.subarray(end + 1)), decipher.final()]);
    return { bytes, key, salt, iterations: h.iterations };
  } catch (e) {
    throw failure("WRONG_PASSWORD", "The password is not right, or the file has been changed.");
  }
}

module.exports = { MIN_PASSWORD, MAX_PASSWORD, ITERATIONS, checkNewPassword, kindOf, newSalt, deriveKey, lock, unlock };
