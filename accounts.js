/* =====================================================================
   SchedWiseAI — SIGN-IN AND ACCOUNTS (accounts.js)
   ---------------------------------------------------------------------
   Exposed as window.SchedAccounts. Plain JavaScript, no libraries.

   Every person signs in with their own username and password. The account
   decides the role (Super Admin, Dean, Program Chair or Faculty Member); a
   Faculty Member account is linked to one teacher by name, and a Dean's or
   Program Chair's account has exactly one department (departments.js).

   WHERE ACCOUNTS ARE KEPT: by the server (server/db.js), apart from the
   school's data. Reset Data, uploading a school's workbook and
   restoring a backup never touch them, and backups do not contain them.
   Who is signed in is a session of the server's. The functions here that
   save in the browser (loadAccounts, saveAccounts, loadSession and the
   like) are from the browser-only version; nothing uses them now.

   PASSWORDS are never stored. Each account keeps a random salt and a
   PBKDF2-HMAC-SHA256 hash (100,000 rounds). The browser's own crypto.subtle
   is used when it exists; a page served over plain http on a school
   network has none, so the same calculation is also written out below in
   plain JavaScript (it gives exactly the same result, only slower).

   LIMIT: the server checks every call, and the database file is locked
   with a password on disk. That is not protection against someone with
   full access to this computer while the server runs.
   ===================================================================== */
(function () {
  "use strict";

  // The IT Professional/Staff role (stored name it) was removed on 2026-12-13: an account that still has it cannot sign in,
  // and the Super Admin gives it another role or deletes it. Its label stays so the Accounts page can say what it was.
  const ROLE_KEYS = ["admin", "dean", "chair", "faculty"];
  // What a person reads for each role. The stored names (admin, chair, ...) never change, so older databases and
  // sessions keep working; since 2026-12-03 the Administrator is the Super Admin. Since 2026-12-04 a Dean and a Program
  // Chair are two kinds of account with the same access (one row of the table below); the older "Dean/Program Head"
  // accounts have the stored name chair, so they are Program Chairs now (the Super Admin makes a Dean one a Dean).
  const ROLE_LABELS = Object.freeze({ admin: "Super Admin", dean: "Dean", chair: "Program Chair", faculty: "Faculty Member", it: "IT Professional/Staff (removed)" });
  const roleLabel = key => (Object.prototype.hasOwnProperty.call(ROLE_LABELS, key) ? ROLE_LABELS[key] : key);
  // How many people of each role, in words, in the table's order: ["chair", "dean", "chair"] -> "1 Dean and 2 Program
  // Chairs"; [] -> "". Unknown roles are left out.
  const ROLE_PLURALS = Object.freeze({ admin: "Super Admins", dean: "Deans", chair: "Program Chairs", faculty: "Faculty Members" });
  function roleCount(roles) {
    const list = Array.isArray(roles) ? roles : [];
    const parts = ROLE_KEYS.map(r => [r, list.filter(x => x === r).length]).filter(([, n]) => n > 0).map(([r, n]) => n + " " + (n === 1 ? ROLE_LABELS[r] : ROLE_PLURALS[r]));
    return parts.length < 2 ? parts.join("") : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
  }

  // ---------------------------------------------------------------------
  // What each role may see and do: THE permission table
  // ---------------------------------------------------------------------
  // Every page and button in the app asks this table (canSeePage, can) instead of
  // checking role names itself. Each role gets only what its work needs:
  //   Super Admin             everything; the only role that manages Super Admin accounts, generates, approves and
  //                           unlocks the schedule, changes rooms and the list of departments, and sees the saved
  //                           versions (the history window) and how the AI improved a schedule (GA Convergence).
  //   Dean, Program Chair     the academic work of their own department (scope; see departments.js): its classes and
  //                           teachers. The timetable is shared, and one approval locks all of it, so generating and
  //                           approving stay with the Super Admin. Both roles are given the very same row, so what a
  //                           Dean may do and what a Program Chair may do can never differ.
  //   Faculty Member          their own classes and details.
  const PAGES = Object.freeze(["dashboard", "faculty", "subjects", "schedules", "rooms",
    "departments", "conflicts", "reports", "accounts", "settings"]);
  const DEPARTMENT_ROW = {
    scope: "department",                          // only their own department's data
    pages: ["dashboard", "faculty", "subjects", "schedules", "rooms", "departments", "conflicts", "reports", "settings"],
    actions: ["editSchedule", "seeAllNotices", "seeWholeTimetable", "search"],
  };
  const PERMISSIONS = deepFreeze({
    admin: {
      pages: PAGES.slice(),
      actions: ["editSchedule", "generateSchedule", "approveSchedule", "editRooms", "seeAllNotices", "seeWholeTimetable", "search",
        "uploadData", "backup", "testingTools", "makeTestConflicts", "resetData", "manageAccounts", "manageAdmins", "editDepartments", "viewSecurityLog",
        "editPrivacyNotice", "viewHistory", "seeConvergence"],
    },
    dean: DEPARTMENT_ROW,
    chair: DEPARTMENT_ROW,
    faculty: {
      pages: ["dashboard", "settings"],           // their schedule is a window on the Overview (My Full Schedule)
      actions: ["search"],                        // their own classes only
    },
  });
  function deepFreeze(o) { Object.values(o).forEach(v => { if (v && typeof v === "object") deepFreeze(v); }); return Object.freeze(o); }
  // The table row for a role, or null (nobody signed in, or an unknown role).
  function permissionsOf(role) { return ROLE_KEYS.includes(role) ? PERMISSIONS[role] : null; }
  function canSeePage(role, page) { const p = permissionsOf(role); return !!p && p.pages.includes(page); }
  function can(role, action) { const p = permissionsOf(role); return !!p && p.actions.includes(action); }
  // Whether a role sees and changes one department's data only (a Dean or a Program Chair). Ask this, never the role's
  // name: an account of either has exactly one department, and its username is its employee number.
  function isScoped(role) { const p = permissionsOf(role); return !!p && p.scope === "department"; }
  const DEPARTMENT_ROLES = Object.freeze(ROLE_KEYS.filter(isScoped));      // ["dean", "chair"]
  const MANAGER_ROLES = ROLE_KEYS.filter(r => can(r, "manageAccounts"));   // may manage accounts

  const ITERATIONS = 100000;                      // PBKDF2 rounds for new passwords
  const ACCOUNTS_KEY = "schedwiseai_accounts_v1";
  const SESSION_KEY = "schedwiseai_session_v1";

  // ---------------------------------------------------------------------
  // Bytes, text and hex
  // ---------------------------------------------------------------------
  const utf8 = s => new TextEncoder().encode(String(s));
  function toHex(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return s;
  }
  function fromHex(hex) {
    const out = new Uint8Array(hex.length >> 1);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function randomHex(byteCount) {
    const b = new Uint8Array(byteCount);
    crypto.getRandomValues(b);                    // available on plain http too
    return toHex(b);
  }

  // ---------------------------------------------------------------------
  // SHA-256 (FIPS 180-4), working on 32-bit words
  // ---------------------------------------------------------------------
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H0 = Int32Array.from([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Int32Array(64);                   // message schedule; W[0..15] are filled before each call

  // compress(h): one SHA-256 block. W[0..15] hold the block as big-endian words; h is updated.
  function compress(h) {
    for (let t = 16; t < 64; t++) {
      const x = W[t - 15], y = W[t - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0;
  }

  // hashFrom(start, bytes, prefixLength): continues a hash whose first prefixLength bytes
  // (a whole number of blocks) are already in `start`, then pads and finishes it.
  function hashFrom(start, bytes, prefixLength) {
    const h = Int32Array.from(start);
    const n = bytes.length, total = ((n + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[n] = 0x80;
    const bits = (prefixLength + n) * 8, hi = Math.floor(bits / 0x100000000), lo = bits >>> 0;
    buf[total - 8] = hi >>> 24; buf[total - 7] = hi >>> 16; buf[total - 6] = hi >>> 8; buf[total - 5] = hi;
    buf[total - 4] = lo >>> 24; buf[total - 3] = lo >>> 16; buf[total - 2] = lo >>> 8; buf[total - 1] = lo;
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) {
        const p = off + i * 4;
        W[i] = (buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3];
      }
      compress(h);
    }
    return h;
  }
  function wordsToBytes(words) {
    const out = new Uint8Array(words.length * 4);
    for (let i = 0; i < words.length; i++) {
      out[i * 4] = words[i] >>> 24; out[i * 4 + 1] = words[i] >>> 16; out[i * 4 + 2] = words[i] >>> 8; out[i * 4 + 3] = words[i];
    }
    return out;
  }
  const sha256 = bytes => wordsToBytes(hashFrom(H0, bytes, 0));

  // ---------------------------------------------------------------------
  // PBKDF2-HMAC-SHA256 (RFC 8018 / RFC 2104), plain JavaScript
  // ---------------------------------------------------------------------
  // HMAC of a 32-byte message given as 8 words (the PBKDF2 inner loop), written into `out`.
  function hmacWords(innerStart, outerStart, message, scratch, out) {
    scratch.set(innerStart);
    for (let i = 0; i < 8; i++) W[i] = message[i];
    W[8] = 0x80000000 | 0; for (let i = 9; i < 15; i++) W[i] = 0; W[15] = 768;   // 64 + 32 bytes = 768 bits
    compress(scratch);
    out.set(outerStart);
    for (let i = 0; i < 8; i++) W[i] = scratch[i];
    W[8] = 0x80000000 | 0; for (let i = 9; i < 15; i++) W[i] = 0; W[15] = 768;
    compress(out);
  }
  function pbkdf2Sha256(password, salt, iterations, length) {
    const key = password.length > 64 ? sha256(password) : password;
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) { const b = i < key.length ? key[i] : 0; ipad[i] = b ^ 0x36; opad[i] = b ^ 0x5c; }
    const start = block => {                     // hash state after one 64-byte block
      const h = Int32Array.from(H0);
      for (let i = 0; i < 16; i++) W[i] = (block[i * 4] << 24) | (block[i * 4 + 1] << 16) | (block[i * 4 + 2] << 8) | block[i * 4 + 3];
      compress(h);
      return h;
    };
    const innerStart = start(ipad), outerStart = start(opad);
    const blocks = Math.ceil(length / 32), out = new Uint8Array(blocks * 32);
    const u = new Int32Array(8), acc = new Int32Array(8), scratch = new Int32Array(8);
    for (let b = 1; b <= blocks; b++) {
      const first = new Uint8Array(salt.length + 4);
      first.set(salt);
      first[salt.length] = b >>> 24; first[salt.length + 1] = b >>> 16; first[salt.length + 2] = b >>> 8; first[salt.length + 3] = b;
      u.set(hashFrom(outerStart, wordsToBytes(hashFrom(innerStart, first, 64)), 64));   // U1 = HMAC(password, salt || b)
      acc.set(u);
      for (let i = 1; i < iterations; i++) {
        hmacWords(innerStart, outerStart, u, scratch, u);
        for (let j = 0; j < 8; j++) acc[j] ^= u[j];
      }
      out.set(wordsToBytes(acc), (b - 1) * 32);
    }
    return out.slice(0, length);
  }

  // hashPassword(password, saltHex, iterations) -> Promise of the hash as hex.
  // Uses crypto.subtle when the page has it; { pureJs: true } forces the plain version (tests).
  async function hashPassword(password, saltHex, iterations, options) {
    const pw = utf8(password), salt = fromHex(saltHex);
    const subtle = !(options && options.pureJs) && typeof crypto !== "undefined" && crypto.subtle;
    if (subtle) {
      try {
        const key = await subtle.importKey("raw", pw, "PBKDF2", false, ["deriveBits"]);
        const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
        return toHex(new Uint8Array(bits));
      } catch (e) { /* fall through to the plain version */ }
    }
    return toHex(pbkdf2Sha256(pw, salt, iterations, 32));
  }

  // ---------------------------------------------------------------------
  // Two-step sign-in: the 6-digit codes of an authenticator app (TOTP, RFC 6238)
  // ---------------------------------------------------------------------
  // Google Authenticator and Microsoft Authenticator make a code from a shared secret key
  // and the time: HMAC-SHA1 of the 30-second step number, cut down to 6 digits. The same
  // calculation here checks the code, with no server and no internet. SHA-1 is written out
  // in plain JavaScript because a page served over plain http has no crypto.subtle.
  function sha1(bytes) {
    const len = bytes.length, total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(len / 0x20000000)); dv.setUint32(total - 4, (len * 8) >>> 0);   // length in bits
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Int32Array(80);
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4);
      for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (x << 1) | (x >>> 31); }
      let a = h0, b = h1, c = h2, d = h3, e = h4;
      for (let i = 0; i < 80; i++) {
        const f = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d;
        const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
        const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) | 0;
        e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
    }
    const out = new Uint8Array(20), odv = new DataView(out.buffer);
    [h0, h1, h2, h3, h4].forEach((h, i) => odv.setInt32(i * 4, h));
    return out;
  }
  function hmacSha1(key, message) {
    if (key.length > 64) key = sha1(key);
    const inner = new Uint8Array(64 + message.length), outer = new Uint8Array(64 + 20);
    for (let i = 0; i < 64; i++) { const b = i < key.length ? key[i] : 0; inner[i] = b ^ 0x36; outer[i] = b ^ 0x5c; }
    inner.set(message, 64);
    outer.set(sha1(inner), 64);
    return sha1(outer);
  }
  // Base32 (RFC 4648), the letters A–Z and 2–7 the apps use for setup keys. Spaces, small
  // letters and = padding are allowed when reading; anything else gives null.
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function base32Encode(bytes) {
    let out = "", bits = 0, value = 0;
    for (let i = 0; i < bytes.length; i++) {
      value = (value << 8) | bytes[i]; bits += 8;
      while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }
  function base32Decode(text) {
    const clean = String(text == null ? "" : text).replace(/[\s=]/g, "").toUpperCase();
    const out = [];
    let bits = 0, value = 0;
    for (const ch of clean) {
      const v = B32.indexOf(ch);
      if (v < 0) return null;
      value = ((value << 5) | v) & 0xffff; bits += 5;
      if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
    }
    return new Uint8Array(out);
  }
  const TOTP_STEP_SECONDS = 30, TOTP_DIGITS = 6;
  // hotp(keyBytes, counter, digits): the code for one step number (RFC 4226).
  function hotp(key, counter, digits) {
    const msg = new Uint8Array(8);
    let c = counter;
    for (let i = 7; i >= 0; i--) { msg[i] = c % 256; c = Math.floor(c / 256); }
    const h = hmacSha1(key, msg), off = h[19] & 15;
    const bin = ((h[off] & 0x7f) * 16777216) + (h[off + 1] << 16) + (h[off + 2] << 8) + h[off + 3];
    return String(bin % Math.pow(10, digits || TOTP_DIGITS)).padStart(digits || TOTP_DIGITS, "0");
  }
  const totpStep = timeMs => Math.floor(timeMs / 1000 / TOTP_STEP_SECONDS);
  function totpCode(secret, timeMs) { return hotp(base32Decode(secret), totpStep(timeMs), TOTP_DIGITS); }
  // checkTotp(secret, typed, timeMs, lastStep) -> { ok, step }. The codes of the steps just
  // before and after are accepted too (a phone clock may be off by a few seconds), but never
  // a step already used (lastStep): a code seen over someone's shoulder cannot be used again.
  function checkTotp(secret, typed, timeMs, lastStep) {
    const code = String(typed == null ? "" : typed).replace(/\s/g, "");
    const key = base32Decode(secret);
    if (!/^\d{6}$/.test(code) || !key || !key.length) return { ok: false, step: null };
    const now = totpStep(timeMs);
    for (const step of [now, now - 1, now + 1]) {
      if (hotp(key, step, TOTP_DIGITS) === code) {
        if (Number.isInteger(lastStep) && step <= lastStep) return { ok: false, step: null, reused: true };
        return { ok: true, step };
      }
    }
    return { ok: false, step: null };
  }
  // A new random 20-byte key, as the 32 letters a person types into the app.
  function newTotpSecret() { const b = new Uint8Array(20); crypto.getRandomValues(b); return base32Encode(b); }
  // The link a QR code holds; the apps read it to add "SchedWiseAI (username)".
  function otpauthUri(secret, username) {
    const issuer = "SchedWiseAI";
    return "otpauth://totp/" + encodeURIComponent(issuer) + ":" + encodeURIComponent(username) + "?secret=" + secret
      + "&issuer=" + encodeURIComponent(issuer) + "&algorithm=SHA1&digits=6&period=30";
  }

  // ---------------------------------------------------------------------
  // Rules for names, usernames and passwords
  // ---------------------------------------------------------------------
  const canonicalName = s => String(s == null ? "" : s).trim().replace(/\s+/g, " ").toLowerCase();
  const normalizeUsername = s => String(s == null ? "" : s).trim().toLowerCase();

  function checkName(name) {
    const n = String(name == null ? "" : name).trim();
    if (!n) return "Enter the person's full name.";
    if (n.length > 80) return "The name can have at most 80 characters.";
    return null;
  }
  // A Dean's or Program Chair's name in parts (panel item 1, 2026-12-17): nameParts(x) -> { lastName, firstName, middleName? }
  // tidied, or null when x gives none; partsName(p) -> "Ana Lopez Dela Cruz" (First Middle Last, as teachers' names);
  // checkNameParts(p) -> a message, or null. An account named before keeps its one whole name.
  function nameParts(x) {
    const t = v => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
    const p = { lastName: t(x && x.lastName), firstName: t(x && x.firstName) }, middle = t(x && x.middleName);
    if (middle) p.middleName = middle;
    return p.lastName || p.firstName || middle ? p : null;
  }
  const partsName = p => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ");
  function checkNameParts(p) {
    if (!p.lastName) return "Enter the person's last name.";
    if (!p.firstName) return "Enter the person's first name.";
    return checkName(partsName(p));
  }
  // exceptId: the account being edited, which may keep its own username.
  function checkUsername(username, accounts, exceptId) {
    const u = normalizeUsername(username);
    if (u.length < 3 || u.length > 32) return "A username needs 3 to 32 characters.";
    if (!/^[a-z0-9._-]+$/.test(u)) return "A username can use only letters, numbers, dots (.), dashes (-) and underscores (_), with no spaces.";
    if ((accounts || []).some(a => a.id !== exceptId && a.username === u)) return "The username “" + u + "” is already taken.";
    return null;
  }
  function checkPassword(password, username) {
    const p = String(password == null ? "" : password);
    if (p.length < 8) return "The password needs at least 8 characters.";
    if (p.length > 128) return "The password can have at most 128 characters.";
    if (!p.trim()) return "The password cannot be only spaces.";
    if (username && p.trim().toLowerCase() === normalizeUsername(username)) return "The password cannot be the same as the username.";
    return null;
  }

  // ---------------------------------------------------------------------
  // Accounts
  // ---------------------------------------------------------------------
  // makeAccount({ name, username, role, facultyName, department, password, mustChangePassword }, accounts)
  //   -> Promise of { account } or { error }. facultyName is kept only for Faculty Member accounts, department (an id, see
  //   checkDepartment) only for Deans and Program Chairs, whose username is their employee number.
  async function makeAccount(input, accounts) {
    const parts = isScoped(input.role) ? nameParts(input) : null;
    const nameErr = parts ? checkNameParts(parts) : checkName(input.name);
    if (nameErr) return { error: nameErr };
    if (!ROLE_KEYS.includes(input.role)) return { error: "Choose a role." };
    const scoped = isScoped(input.role);
    const username = (scoped && usernameFromId(input.username)) || normalizeUsername(input.username);
    const userErr = checkUsername(username, accounts);
    if (userErr) return { error: userErr };
    const department = scoped && typeof input.department === "string" && input.department ? input.department : null;
    const facultyName = input.role === "faculty" ? String(input.facultyName || "").trim() : null;
    if (input.role === "faculty" && !facultyName) return { error: "Choose the teacher this account belongs to." };
    const passErr = checkPassword(input.password, username);
    if (passErr) return { error: passErr };
    const salt = randomHex(16), now = new Date().toISOString();
    const hash = await hashPassword(input.password, salt, ITERATIONS);
    return { account: {
      id: "acc-" + randomHex(8), username, name: parts ? partsName(parts) : String(input.name).trim().replace(/\s+/g, " "), ...parts, role: input.role, facultyName, department,
      salt, hash, iterations: ITERATIONS, mustChangePassword: !!input.mustChangePassword, disabled: false,
      createdAt: now, passwordChangedAt: now,
    } };
  }
  async function verifyPassword(account, password) {
    if (!account || typeof password !== "string" || !password) return false;
    return (await hashPassword(password, account.salt, account.iterations)) === account.hash;
  }
  // A copy of the account with a new password (new salt). Check it with checkPassword first.
  async function withNewPassword(account, password, mustChangePassword) {
    const salt = randomHex(16);
    return Object.assign({}, account, {
      salt, hash: await hashPassword(password, salt, ITERATIONS), iterations: ITERATIONS,
      mustChangePassword: !!mustChangePassword, passwordChangedAt: new Date().toISOString(),
    });
  }
  function findByUsername(accounts, username) {
    const u = normalizeUsername(username);
    return (accounts || []).find(a => a.username === u) || null;
  }
  const activeAdmins = accounts => accounts.filter(a => a.role === "admin" && !a.disabled).length;
  const managerCount = accounts => accounts.filter(a => MANAGER_ROLES.includes(a.role) && !a.disabled).length;

  // Account managers (manageAccounts: the Super Admin) manage accounts, but only a role with manageAdmins may give the
  // Super Admin role or change a Super Admin's account.
  function canGiveRole(actorRole, role) {
    return can(actorRole, "manageAccounts") && ROLE_KEYS.includes(role) && (role !== "admin" || can(actorRole, "manageAdmins"));
  }
  function canManageAccount(actorRole, targetRole) {
    return can(actorRole, "manageAccounts") && (targetRole !== "admin" || can(actorRole, "manageAdmins"));
  }

  // checkChange(accounts, actorId, targetId, change) -> null when allowed, else the reason.
  // change: { kind: "edit" | "password" | "disable" | "delete" } | { kind: "role", role }.
  // Only account managers change accounts (see canManageAccount and canGiveRole). Nobody can
  // delete, turn off or change the role of their own account, and the last active
  // Administrator cannot be removed, turned off or given another role.
  function checkChange(accounts, actorId, targetId, change) {
    const target = accounts.find(a => a.id === targetId);
    if (!target) return "That account no longer exists.";
    const actor = accounts.find(a => a.id === actorId);
    const actorRole = actor ? actor.role : null;
    const askOther = target.role === "admin" ? "Ask another Super Admin." : "Ask a Super Admin.";
    if (actorId === targetId) {
      if (change.kind === "delete") return "You cannot delete your own account. " + askOther;
      if (change.kind === "disable") return "You cannot turn off your own account.";
      if (change.kind === "role" && change.role !== target.role) return "You cannot change your own role. " + askOther;
    }
    if (!can(actorRole, "manageAccounts")) return "Only a Super Admin can change accounts.";
    if (!canManageAccount(actorRole, target.role)) return "Only a Super Admin can change a Super Admin's account.";
    if (change.kind === "role" && change.role === "admin" && !can(actorRole, "manageAdmins")) return "Only a Super Admin can make someone a Super Admin.";
    const removesAdmin = target.role === "admin" && !target.disabled &&
      (change.kind === "delete" || change.kind === "disable" || (change.kind === "role" && change.role !== "admin"));
    if (removesAdmin && activeAdmins(accounts) <= 1) return "SchedWiseAI needs at least one active Super Admin account. Add or turn on another Super Admin first.";
    return null;
  }

  // The teacher a Faculty Member account belongs to (matched by name, ignoring
  // capitals and extra spaces), or null. Never falls back to another teacher.
  function linkedFaculty(account, faculty) {
    if (!account || account.role !== "faculty" || !account.facultyName) return null;
    const key = canonicalName(account.facultyName);
    return (faculty || []).find(f => canonicalName(f.name) === key) || null;
  }
  // The Accounts page's search and filters. filterAccounts(accounts, filter, { faculty, departments }) -> the accounts
  // that match, sorted by name (then username); the list itself is not changed. filter: { text, role, department,
  // status }, each "" (or left out) for any:
  //   text        part of the name, the username, the linked teacher's ID number, or a Dean's or Program Chair's
  //               department; capitals and spaces around it do not matter
  //   role        one of ROLE_KEYS
  //   department  a department's id: its Deans and Program Chairs; "none": those whose department is missing or no
  //               longer in the list (the page says "No department" for them)
  //   status      ACCOUNT_STATUSES: what the Status column says, two-step sign-in on, or a Faculty Member account
  //               linked to no teacher
  // A value it does not know matches nothing.
  const ACCOUNT_STATUSES = Object.freeze({
    active: a => !a.disabled && !a.mustChangePassword,
    password: a => !a.disabled && !!a.mustChangePassword,   // "Must choose a password"
    off: a => !!a.disabled,                                 // "Turned off"
    twoStep: a => !!a.twoStep,
    notLinked: (a, faculty) => a.role === "faculty" && !linkedFaculty(a, faculty),
  });
  function filterAccounts(accounts, filter, options) {
    const f = filter || {}, faculty = (options && options.faculty) || [], departments = (options && options.departments) || [];
    const any = x => x === undefined || x === null || x === "";
    const departmentOf = a => (isScoped(a.role) && typeof a.department === "string" && departments.find(d => d.id === a.department)) || null;
    const knownRole = any(f.role) || ROLE_KEYS.includes(f.role);
    const knownStatus = any(f.status) || (typeof f.status === "string" && Object.prototype.hasOwnProperty.call(ACCOUNT_STATUSES, f.status));
    const knownDepartment = any(f.department) || f.department === "none" || (typeof f.department === "string" && departments.some(d => d.id === f.department));
    if (!knownRole || !knownStatus || !knownDepartment) return [];
    const words = typeof f.text === "string" ? f.text.trim().toLowerCase() : "";
    return (accounts || []).filter(a => {
      if (!any(f.role) && a.role !== f.role) return false;
      if (!any(f.status) && !ACCOUNT_STATUSES[f.status](a, faculty)) return false;
      if (!any(f.department)) {
        if (!isScoped(a.role)) return false;
        const d = departmentOf(a);
        if (f.department === "none" ? d : !d || d.id !== f.department) return false;
      }
      if (!words) return true;
      const t = linkedFaculty(a, faculty), d = departmentOf(a);
      return [a.name, a.username, a.facultyName, t && t.idNumber, d && d.name].some(x => typeof x === "string" && x.toLowerCase().includes(words));
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)) || String(a.username).localeCompare(String(b.username)));
  }
  // After a teacher is renamed: accounts linked to the old name follow the new one. personToo: the
  // person's own name on the account changes as well, when it was the teacher's.
  function relinkAfterRename(accounts, oldName, newName, options) {
    const key = canonicalName(oldName), to = String(newName).trim();
    return accounts.map(a => a.role === "faculty" && key && canonicalName(a.facultyName) === key
      ? Object.assign({}, a, { facultyName: to }, options && options.personToo && canonicalName(a.name) === key ? { name: to.replace(/\s+/g, " ") } : {}) : a);
  }

  // ---------------------------------------------------------------------
  // Accounts made for teachers: with the workbook upload, for everyone without one, or for a new teacher
  // ---------------------------------------------------------------------
  // The username is the ID number when it can be one, otherwise the first letter of the first name and the
  // last name ("Dr. Maria Santos" -> msantos), with a number when that is taken (msantos2).
  const USERNAME = /^[a-z0-9._-]{3,32}$/;
  const plainText = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();   // ñ -> n
  const nameWords = s => plainText(s).split(/\s+/).map(w => w.replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const TITLE = /^(dr|dra|engr|prof|mr|mrs|ms|mx|atty|sir|madam|maam|arch|rev|fr|hon)$/;
  const AFTER_NAME = /^(jr|sr|ii|iii|iv|phd|lpt|cpa|mba)$/;                    // letters after a name, with or without a comma
  const AFTER_COMMA = /^(jr|sr|ii|iii|iv|phd|lpt|cpa|mba|ma|ms|msc|mit|msit|mscs|md|rn|edd|dba|dit|jd|llb|mpa|maed)$/;
  const withoutTitles = words => { const k = words.findIndex(w => !TITLE.test(w)); return k > 0 ? words.slice(k) : words; };   // all titles: as typed
  function usernameFromId(idNumber) {
    const u = plainText(idNumber).trim().replace(/[\s/]+/g, "-").replace(/[^a-z0-9._-]/g, "");
    return USERNAME.test(u) ? u : "";
  }
  // An employee number is a Dean's or Program Chair's username, as the ID number is a teacher's: it must give one, that
  // nobody has. exceptId: the account being edited. Returns what to say, or null when it can be used.
  function checkEmployeeNumber(number, accounts, exceptId) {
    const u = usernameFromId(number);
    if (!u || !/^[\p{L}\p{N}\s._\/-]+$/u.test(String(number))) return "Enter the employee number: 3 to 32 letters or numbers (also spaces and - . / _). It is also the username.";
    const other = (accounts || []).find(a => a.id !== exceptId && a.username === u);
    return other ? "The employee number “" + u + "” is already the username of " + other.name + "." : null;
  }
  // A Dean or Program Chair has exactly one department: the id of one in the list. Returns what to say, or null when it is one.
  function checkDepartment(id, departments) {
    return typeof id === "string" && (departments || []).some(d => d.id === id) ? null : "Choose the one department this Dean or Program Chair belongs to.";
  }
  function usernameFromName(name) {
    const [before, ...rest] = String(name == null ? "" : name).split(",");
    const after = nameWords(rest.join(" "));
    let first, last = "";
    if (after.length && !after.every(w => AFTER_COMMA.test(w))) {              // "Santos, Maria"
      first = withoutTitles(after)[0]; last = nameWords(before).join("");
    } else {                                                                   // "Maria Santos", "Juan Cruz, PhD"
      const words = withoutTitles(nameWords(before));
      while (words.length > 1 && AFTER_NAME.test(words[words.length - 1])) words.pop();
      first = words[0]; if (words.length > 1) last = words[words.length - 1];
    }
    if (!first) return "teacher";                                              // a name without Latin letters
    return (last ? first[0] + last : first).slice(0, 28);
  }
  // `taken`: a Set of the usernames in use; it is not changed.
  function teacherUsername(teacher, taken) {
    const byId = usernameFromId(teacher.idNumber);
    if (byId && !taken.has(byId)) return byId;
    const base = usernameFromName(teacher.name);
    for (let n = 1; ; n++) {
      const u = n === 1 ? base : base + n;
      if (USERNAME.test(u) && !taken.has(u)) return u;
    }
  }
  // teacherAccountPlan(faculty, accounts) -> { need, linked, otherRole }: the teachers without an account; those
  // who have a Faculty Member account (turned on or off); and those whose name is that of an account with
  // another role (a Chair who also teaches is not given a second account without being asked).
  function teacherAccountPlan(faculty, accounts) {
    const links = new Set(accounts.filter(a => a.role === "faculty").map(a => canonicalName(a.facultyName)));
    const others = new Map(accounts.filter(a => a.role !== "faculty").map(a => [canonicalName(a.name), a.role]));
    const plan = { need: [], linked: [], otherRole: [] };
    (faculty || []).forEach(t => {
      const key = canonicalName(t.name);
      if (links.has(key)) plan.linked.push(t);
      else if (others.has(key)) plan.otherRole.push({ teacher: t, role: others.get(key) });
      else plan.need.push(t);
    });
    return plan;
  }
  // renamesByIdNumber(before, after) -> { follow: [{ from, to }], differ: [{ idNumber, from, to }] }
  // Teachers whose ID number stays and whose name changes, when an upload replaces the list. Accounts are linked
  // by name, so the account follows the new name; but only when that is clearly the same person: the names share
  // a word, the old name is gone from the new list, and the new name was not in the old one. Anything else is
  // only reported: rows shifted by one in a workbook must never hand one teacher's account to another.
  function renamesByIdNumber(before, after) {
    const idKey = s => String(s == null ? "" : s).replace(/\s+/g, "").toLowerCase();
    const names = list => new Set((list || []).map(t => canonicalName(t.name)));
    const oldNames = names(before), newNames = names(after);
    const newById = new Map((after || []).filter(t => idKey(t.idNumber)).map(t => [idKey(t.idNumber), t]));
    const words = s => plainText(s).split(/[^a-z0-9]+/).filter(w => w.length > 1);
    const out = { follow: [], differ: [] };
    (before || []).forEach(t => {
      const key = idKey(t.idNumber), now = key ? newById.get(key) : null;
      if (!now || canonicalName(now.name) === canonicalName(t.name)) return;
      const mine = new Set(words(t.name));
      const samePerson = words(now.name).some(w => mine.has(w)) && !newNames.has(canonicalName(t.name)) && !oldNames.has(canonicalName(now.name));
      if (samePerson) out.follow.push({ from: t.name, to: now.name });
      else out.differ.push({ idNumber: String(now.idNumber).trim(), from: t.name, to: now.name });
    });
    return out;
  }
  // uploadAccountsPlan(before, after, accounts): what an upload means for the accounts: teacherAccountPlan for the new
  // list (with the followed names), the names whose accounts follow or do not, and the accounts (turned on) that
  // belong to nobody in the new list.
  // deans, meId (both may be left out): the employee numbers of the file's Deans and Program Chairs sheet, and the person
  // replacing the data; with them, old lists the accounts the upload deletes when its box is left ticked (oldAccounts).
  function uploadAccountsPlan(before, after, accounts, deans, meId) {
    const { follow, differ } = renamesByIdNumber(before, after);
    const has = name => accounts.some(a => a.role === "faculty" && canonicalName(a.facultyName) === canonicalName(name));
    const relinked = follow.reduce((list, x) => relinkAfterRename(list, x.from, x.to, { personToo: true }), accounts);
    return Object.assign(teacherAccountPlan(after, relinked), { follow: follow.filter(x => has(x.from)), differ: differ.filter(x => has(x.from)),
      gone: relinked.filter(a => a.role === "faculty" && !a.disabled && !linkedFaculty(a, after)), old: oldAccounts(relinked, after, deans, meId) });
  }
  // oldAccounts(accounts, after, deanNumbers, meId): the accounts a new school workbook deletes ("Delete the accounts of ...
  // who are not in this file", ticked): a Faculty Member's that belongs to no teacher of the new list (turned off or not)
  // and, when the file lists some Deans and Program Chairs, one of theirs whose employee number is not among them. Never a
  // Super Admin's, never the person's own. accounts: after the renames the upload makes (uploadAccountsPlan relinks them).
  function oldAccounts(accounts, after, deanNumbers, meId) {
    const listed = new Set((deanNumbers || []).map(usernameFromId).filter(Boolean));
    return (accounts || []).filter(a => a.id !== meId && ((a.role === "faculty" && !linkedFaculty(a, after))
      || (isScoped(a.role) && listed.size > 0 && !listed.has(a.username))));
  }
  // A temporary password: twelve letters and digits that are not easily confused, in groups of four (about 59
  // bits). randomInt(n) gives a whole number from 0 to n-1 (the server passes its secure one).
  const TEMP_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
  function newTempPassword(randomInt) {
    const group = () => Array.from({ length: 4 }, () => TEMP_LETTERS[randomInt(TEMP_LETTERS.length)]).join("");
    return group() + "-" + group() + "-" + group();
  }

  // ---------------------------------------------------------------------
  // Notifications: who may see them, and who has read them
  // ---------------------------------------------------------------------
  // The school's data has one list for everyone, so each notification says who it is for:
  //   audience: "all" -> schedule news (generated, updated, approved, restored): everyone;
  //   facultyId: N    -> about teacher N (their moved classes, their class codes): Administrator, Chair and that teacher;
  //   neither         -> data and system notices (uploads, imports, samples, test conflicts): Administrator, Chair.
  // Administrators and Chairs (seeAllNotices) see every notification. A Faculty Member
  // sees schedule news and their own notices.
  function canSeeNotification(n, role, facultyId) {
    if (!n || !ROLE_KEYS.includes(role)) return false;
    if (can(role, "seeAllNotices")) return true;
    return n.audience === "all" || (facultyId != null && n.facultyId === facultyId);   // a Faculty Member
  }
  // Each person has their own read marks: readBy lists the accounts that have read it.
  // (Older notifications had one "read" flag for everybody; read: true still counts.)
  function isUnreadFor(n, accountId) {
    return !(n.read === true || (Array.isArray(n.readBy) && n.readBy.includes(accountId)));
  }
  // A copy marked read for this account (the same object when it is read already).
  function markReadFor(n, accountId) {
    if (!isUnreadFor(n, accountId)) return n;
    return Object.assign({}, n, { readBy: (Array.isArray(n.readBy) ? n.readBy : []).concat(accountId) });
  }
  // A copy for the staff only. Used when the school's data is replaced (a sample or an
  // uploaded workbook): the new teachers can reuse the old teacher numbers, so a teacher
  // must not see notifications about whoever had their number before.
  function forStaffOnly(n) {
    const copy = Object.assign({}, n);
    delete copy.audience; delete copy.facultyId;
    return copy;
  }

  // ---------------------------------------------------------------------
  // Sign-in lockout: five wrong attempts lock a username for five minutes
  // ---------------------------------------------------------------------
  // guard = { key: { failures, lockedUntil, lastAt } }. Wrong passwords and wrong two-step codes
  // count. Usernames that do not exist are counted the same way, so the screen never reveals
  // which usernames exist. A successful sign-in clears the count.
  // The key is a scrambled form of the username (SHA-256), never the text itself: people
  // sometimes type their password into the username box. A record with no lock in force and
  // no wrong attempt for a day is dropped, so the record cannot grow without end.
  const SIGNIN_LIMIT = Object.freeze({ maxFailures: 5, lockMs: 5 * 60 * 1000, forgetMs: 24 * 3600 * 1000 });
  const GUARD_KEY = "schedwiseai_signin_guard_v1";
  const guardKey = username => toHex(sha256(utf8(normalizeUsername(username)))).slice(0, 32);
  function signInStatus(guard, username, now) {
    const g = (guard || {})[guardKey(username)];
    if (!g) return { waitMs: 0, failures: 0 };
    if (g.lockedUntil && g.lockedUntil > now) return { waitMs: g.lockedUntil - now, failures: g.failures };
    return { waitMs: 0, failures: g.lockedUntil ? 0 : g.failures };      // a lock that has run out starts the count again
  }
  function afterFailedSignIn(guard, username, now) {
    const failures = signInStatus(guard, username, now).failures + 1;
    const locked = failures >= SIGNIN_LIMIT.maxFailures;
    const next = {};
    Object.keys(guard || {}).forEach(k => {
      const g = guard[k];
      if (g && (g.lockedUntil > now || now - (g.lastAt || 0) <= SIGNIN_LIMIT.forgetMs)) next[k] = g;
    });
    next[guardKey(username)] = locked ? { failures: 0, lockedUntil: now + SIGNIN_LIMIT.lockMs, lastAt: now } : { failures, lockedUntil: 0, lastAt: now };
    return { guard: next, locked };
  }
  function afterSignIn(guard, username) {
    const next = Object.assign({}, guard || {});
    delete next[guardKey(username)];
    return next;
  }
  function loadSignInGuard() {
    try { const g = JSON.parse(localStorage.getItem(GUARD_KEY) || "{}"); return g && typeof g === "object" && !Array.isArray(g) ? g : {}; }
    catch (e) { return {}; }
  }
  function saveSignInGuard(guard) {
    try { localStorage.setItem(GUARD_KEY, JSON.stringify(guard)); } catch (e) { /* storage blocked: the count lasts until the page closes */ }
  }

  // ---------------------------------------------------------------------
  // Security log: who signed in, failed, was locked out, changed accounts or approved things
  // ---------------------------------------------------------------------
  // Kept apart from the school's data, like the accounts, so Reset Data, an upload or a
  // restored backup never erase it. The newest 500 entries are kept, newest first.
  const SECURITY_LOG_KEY = "schedwiseai_security_log_v1", SECURITY_LOG_MAX = 500;
  function addSecurityEvent(log, event, now) {
    const at = new Date(now).toISOString();
    const entry = { id: at + "-" + randomHex(4), at, kind: String(event.kind || ""), who: String(event.who || ""), detail: String(event.detail || "") };
    return [entry].concat(Array.isArray(log) ? log : []).slice(0, SECURITY_LOG_MAX);
  }
  function loadSecurityLog() {
    try {
      const log = JSON.parse(localStorage.getItem(SECURITY_LOG_KEY) || "[]");
      return Array.isArray(log) ? log.filter(e => e && typeof e.at === "string" && typeof e.kind === "string") : [];
    } catch (e) { return []; }
  }
  function logSecurity(kind, who, detail) {
    const log = addSecurityEvent(loadSecurityLog(), { kind, who, detail }, Date.now());
    try { localStorage.setItem(SECURITY_LOG_KEY, JSON.stringify(log)); } catch (e) { /* storage blocked */ }
    return log;
  }

  // normalizeAccounts(list): the saved accounts that are complete and well-formed
  // (anything damaged is dropped, a repeated id is kept once).
  function normalizeAccounts(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(), out = [];
    raw.forEach(a => {
      const ok = a && typeof a === "object" && typeof a.id === "string" && a.id && !seen.has(a.id)
        && typeof a.username === "string" && /^[a-z0-9._-]{3,32}$/.test(a.username)
        && typeof a.name === "string" && a.name.trim() && ROLE_KEYS.includes(a.role)
        && typeof a.salt === "string" && /^[0-9a-f]{32}$/.test(a.salt)
        && typeof a.hash === "string" && /^[0-9a-f]{64}$/.test(a.hash)
        && Number.isInteger(a.iterations) && a.iterations >= 1000 && a.iterations <= 10000000
        // Two-step sign-in: a damaged key drops the account rather than quietly turning two-step off.
        && (a.totpSecret == null || (typeof a.totpSecret === "string" && /^[A-Z2-7]{16,64}$/.test(a.totpSecret)));
      if (!ok) return;
      seen.add(a.id);
      out.push({
        id: a.id, username: a.username, name: a.name, ...(isScoped(a.role) ? nameParts(a) : null), role: a.role,
        facultyName: a.role === "faculty" && typeof a.facultyName === "string" && a.facultyName.trim() ? a.facultyName : null,
        department: isScoped(a.role) && typeof a.department === "string" && a.department ? a.department : null,
        salt: a.salt, hash: a.hash, iterations: a.iterations,
        mustChangePassword: a.mustChangePassword === true, disabled: a.disabled === true,
        createdAt: typeof a.createdAt === "string" ? a.createdAt : null,
        passwordChangedAt: typeof a.passwordChangedAt === "string" ? a.passwordChangedAt : null,
        totpSecret: a.totpSecret || null,
        totpLastStep: a.totpSecret && Number.isInteger(a.totpLastStep) ? a.totpLastStep : null,
        twoStepSince: a.totpSecret && typeof a.twoStepSince === "string" ? a.twoStepSince : null,
      });
    });
    return out;
  }

  // ---------------------------------------------------------------------
  // Saving (the app uses these; tests do not)
  // ---------------------------------------------------------------------
  function loadAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      return raw ? normalizeAccounts((JSON.parse(raw) || {}).accounts) : [];
    } catch (e) { return []; }
  }
  function saveAccounts(accounts) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify({ version: 1, accounts })); return true; }
    catch (e) { return false; }
  }
  function loadSession() {
    try { return sessionStorage.getItem(SESSION_KEY); } catch (e) { return null; }
  }
  function saveSession(accountId) {
    try { if (accountId) sessionStorage.setItem(SESSION_KEY, accountId); else sessionStorage.removeItem(SESSION_KEY); }
    catch (e) { /* storage blocked: the person stays signed in until the page is closed */ }
  }

  window.SchedAccounts = {
    ROLE_KEYS, ROLE_LABELS, roleLabel, roleCount, MANAGER_ROLES, ITERATIONS, ACCOUNTS_KEY,
    sha256, pbkdf2Sha256, hashPassword, toHex, fromHex,
    canonicalName, normalizeUsername, checkName, nameParts, partsName, checkNameParts, checkUsername, checkPassword,
    makeAccount, verifyPassword, withNewPassword, findByUsername,
    activeAdmins, managerCount, checkChange, linkedFaculty, ACCOUNT_STATUSES, filterAccounts, relinkAfterRename, normalizeAccounts,
    usernameFromId, checkEmployeeNumber, checkDepartment, usernameFromName, teacherUsername, teacherAccountPlan, renamesByIdNumber, uploadAccountsPlan, oldAccounts, newTempPassword,
    PAGES, PERMISSIONS, DEPARTMENT_ROLES, canSeePage, can, isScoped, canGiveRole, canManageAccount,
    canSeeNotification, isUnreadFor, markReadFor, forStaffOnly,
    loadAccounts, saveAccounts, loadSession, saveSession,
    sha1, hmacSha1, base32Encode, base32Decode, hotp, totpCode, checkTotp, newTotpSecret, otpauthUri,
    SIGNIN_LIMIT, signInStatus, afterFailedSignIn, afterSignIn, loadSignInGuard, saveSignInGuard,
    SECURITY_LOG_KEY, SECURITY_LOG_MAX, addSecurityEvent, loadSecurityLog, logSecurity,
  };
})();
