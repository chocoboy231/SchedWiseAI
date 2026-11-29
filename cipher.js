/* =====================================================================
   SchedWiseAI — encryption for password-protected backups  (cipher.js)
   ---------------------------------------------------------------------
   Exposed as window.SchedCipher. Plain JavaScript, no libraries. Needs
   accounts.js first (its SHA-256 and PBKDF2).

   A backup file holds every teacher's details, requests and schedules, and it
   leaves the computer (USB drives, cloud folders), so it is saved encrypted
   with a password the person chooses:

     password --PBKDF2-SHA256, 600,000 rounds, random salt--> master key
     master key --HMAC-SHA256 ("expand", as in HKDF)--> encryption key + check key
     data --AES-256 in CTR mode, random IV--> ciphertext
     settings + salt + IV + ciphertext --HMAC-SHA256 with the check key--> MAC

   Opening a file checks the MAC first, so a wrong password or any change to
   the file is caught before anything is decrypted ("encrypt-then-MAC").

   AES and HMAC are written out here because a page served over plain http on
   a school network has no crypto.subtle; the tests check them against the
   published FIPS-197, NIST SP 800-38A and RFC 4231 values, and against the
   browser's own crypto.subtle where it exists.
   ===================================================================== */
(function () {
  const SA = window.SchedAccounts;
  const utf8 = s => new TextEncoder().encode(String(s));

  // ---------------------------------------------------------------------
  // AES-256 (FIPS-197), the encryption direction only (CTR mode needs no other)
  // ---------------------------------------------------------------------
  // The S-box is built from its definition (the inverse in GF(2^8), then the affine
  // transform), and the four round tables T0..T3 combine SubBytes, ShiftRows and
  // MixColumns for one byte of a column, as in the reference implementation.
  const SBOX = new Uint8Array(256);
  const T0 = new Uint32Array(256), T1 = new Uint32Array(256), T2 = new Uint32Array(256), T3 = new Uint32Array(256);
  const xtime = b => ((b << 1) ^ (b & 0x80 ? 0x11b : 0)) & 0xff;     // multiply by 2 in GF(2^8)
  (function buildTables() {
    const exp = new Uint8Array(256), log = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x ^= xtime(x); }   // powers of 3
    for (let i = 0; i < 256; i++) {
      const inv = i === 0 ? 0 : exp[(255 - log[i]) % 255];
      let s = inv;
      for (let r = 1; r <= 4; r++) s ^= ((inv << r) | (inv >>> (8 - r))) & 0xff;
      SBOX[i] = s ^ 0x63;
    }
    for (let i = 0; i < 256; i++) {
      const s = SBOX[i], s2 = xtime(s), s3 = s2 ^ s;
      const t = ((s2 << 24) | (s << 16) | (s << 8) | s3) >>> 0;   // the column (2s, s, s, 3s)
      T0[i] = t;
      T1[i] = ((t >>> 8) | (t << 24)) >>> 0;
      T2[i] = ((t >>> 16) | (t << 16)) >>> 0;
      T3[i] = ((t >>> 24) | (t << 8)) >>> 0;
    }
  })();

  const subWord = t => ((SBOX[t >>> 24] << 24) | (SBOX[(t >>> 16) & 255] << 16) | (SBOX[(t >>> 8) & 255] << 8) | SBOX[t & 255]) >>> 0;
  // expandKey(key): the 60 round-key words of AES-256 (14 rounds) from a 32-byte key.
  function expandKey(key) {
    if (!key || key.length !== 32) throw new Error("AES-256 needs a 32-byte key.");
    const w = new Uint32Array(60);
    for (let i = 0; i < 8; i++) w[i] = ((key[4 * i] << 24) | (key[4 * i + 1] << 16) | (key[4 * i + 2] << 8) | key[4 * i + 3]) >>> 0;
    for (let i = 8, rcon = 1; i < 60; i++) {
      let t = w[i - 1];
      if (i % 8 === 0) { t = subWord(((t << 8) | (t >>> 24)) >>> 0) ^ (rcon << 24); rcon = xtime(rcon); }
      else if (i % 8 === 4) t = subWord(t);
      w[i] = (w[i - 8] ^ t) >>> 0;
    }
    return w;
  }
  // encryptWords(rk, s0..s3, out): one 16-byte block as four big-endian column words.
  function encryptWords(rk, s0, s1, s2, s3, out) {
    s0 ^= rk[0]; s1 ^= rk[1]; s2 ^= rk[2]; s3 ^= rk[3];
    for (let k = 4; k < 56; k += 4) {
      const t0 = T0[s0 >>> 24] ^ T1[(s1 >>> 16) & 255] ^ T2[(s2 >>> 8) & 255] ^ T3[s3 & 255] ^ rk[k];
      const t1 = T0[s1 >>> 24] ^ T1[(s2 >>> 16) & 255] ^ T2[(s3 >>> 8) & 255] ^ T3[s0 & 255] ^ rk[k + 1];
      const t2 = T0[s2 >>> 24] ^ T1[(s3 >>> 16) & 255] ^ T2[(s0 >>> 8) & 255] ^ T3[s1 & 255] ^ rk[k + 2];
      const t3 = T0[s3 >>> 24] ^ T1[(s0 >>> 16) & 255] ^ T2[(s1 >>> 8) & 255] ^ T3[s2 & 255] ^ rk[k + 3];
      s0 = t0; s1 = t1; s2 = t2; s3 = t3;
    }
    const last = (a, b, c, d, k) => (((SBOX[a >>> 24] << 24) | (SBOX[(b >>> 16) & 255] << 16) | (SBOX[(c >>> 8) & 255] << 8) | SBOX[d & 255]) ^ rk[k]) >>> 0;
    out[0] = last(s0, s1, s2, s3, 56); out[1] = last(s1, s2, s3, s0, 57);
    out[2] = last(s2, s3, s0, s1, 58); out[3] = last(s3, s0, s1, s2, 59);
  }
  const word = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  function aesEncryptBlock(key, block) {
    const out = new Uint32Array(4);
    encryptWords(expandKey(key), word(block, 0), word(block, 4), word(block, 8), word(block, 12), out);
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) bytes[i] = out[i >> 2] >>> (24 - 8 * (i & 3));
    return bytes;
  }
  // aesCtr(key, iv, data): AES-256 in counter mode (NIST SP 800-38A). The 16-byte IV is the
  // first counter block and goes up by one (as a 128-bit number) per block. The same call
  // encrypts and decrypts. The IV passed in is not changed.
  function aesCtr(key, iv, data) {
    if (!iv || iv.length !== 16) throw new Error("AES-CTR needs a 16-byte IV.");
    const rk = expandKey(key), out = new Uint8Array(data.length), ctr = Uint8Array.from(iv), ks = new Uint32Array(4);
    for (let off = 0; off < data.length; off += 16) {
      encryptWords(rk, word(ctr, 0), word(ctr, 4), word(ctr, 8), word(ctr, 12), ks);
      const n = Math.min(16, data.length - off);
      for (let i = 0; i < n; i++) out[off + i] = data[off + i] ^ ((ks[i >> 2] >>> (24 - 8 * (i & 3))) & 255);
      for (let j = 15; j >= 0; j--) { ctr[j] = (ctr[j] + 1) & 255; if (ctr[j] !== 0) break; }
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // HMAC-SHA256 (RFC 2104), using accounts.js's SHA-256
  // ---------------------------------------------------------------------
  function hmacSha256(key, message) {
    if (key.length > 64) key = SA.sha256(key);
    const inner = new Uint8Array(64 + message.length), outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { const b = i < key.length ? key[i] : 0; inner[i] = b ^ 0x36; outer[i] = b ^ 0x5c; }
    inner.set(message, 64);
    outer.set(SA.sha256(inner), 64);
    return SA.sha256(outer);
  }

  // ---------------------------------------------------------------------
  // base64 (RFC 4648), for the ciphertext inside the JSON file
  // ---------------------------------------------------------------------
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function toBase64(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const left = bytes.length - i, n = (bytes[i] << 16) | ((left > 1 ? bytes[i + 1] : 0) << 8) | (left > 2 ? bytes[i + 2] : 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (left > 1 ? B64[(n >> 6) & 63] : "=") + (left > 2 ? B64[n & 63] : "=");
    }
    return out;
  }
  // fromBase64(text): the bytes, or null if the text is not base64.
  function fromBase64(text) {
    const s = String(text == null ? "" : text).replace(/\s/g, "");
    if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) return null;
    const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0, out = new Uint8Array(s.length / 4 * 3 - pad);
    const v = c => (c === "=" ? 0 : B64.indexOf(c));
    for (let i = 0, o = 0; i < s.length; i += 4) {
      const n = (v(s[i]) << 18) | (v(s[i + 1]) << 12) | (v(s[i + 2]) << 6) | v(s[i + 3]);
      if (o < out.length) out[o++] = (n >> 16) & 255;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // Password-protected files
  // ---------------------------------------------------------------------
  const APP = "SchedWiseAI", KIND = "password-protected backup", FORMAT_VERSION = 1;
  const ITERATIONS = 600000;                     // PBKDF2 rounds (OWASP's figure for PBKDF2-SHA256), stored in each file
  const randomBytes = n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return b; };
  const concat = (a, b) => { const out = new Uint8Array(a.length + b.length); out.set(a); out.set(b, a.length); return out; };
  // Every setting goes into the MAC too, so none of them can be changed unnoticed.
  const header = (iterations, salt, iv) => utf8([APP, KIND, FORMAT_VERSION, "AES-256-CTR", "HMAC-SHA256", "PBKDF2-SHA256", iterations, salt, iv].join("|") + "|");
  function sameBytes(a, b) {                     // compares every byte, so the time taken says nothing
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
  }
  async function deriveKeys(password, saltHex, iterations) {
    const master = SA.fromHex(await SA.hashPassword(password, saltHex, iterations));   // PBKDF2-SHA256, 32 bytes
    const expand = info => { const b = utf8(info), m = new Uint8Array(b.length + 1); m.set(b); m[b.length] = 1; return hmacSha256(master, m); };
    return { enc: expand("SchedWiseAI backup encryption key"), mac: expand("SchedWiseAI backup check key") };
  }

  // protectText(text, password, { iterations }) -> Promise of the object to save as the file.
  async function protectText(text, password, options) {
    const iterations = (options && options.iterations) || ITERATIONS;
    const saltHex = SA.toHex(randomBytes(16)), iv = randomBytes(16), ivHex = SA.toHex(iv);
    const keys = await deriveKeys(password, saltHex, iterations);
    const ciphertext = aesCtr(keys.enc, iv, utf8(text));
    const mac = hmacSha256(keys.mac, concat(header(iterations, saltHex, ivHex), ciphertext));
    return { app: APP, kind: KIND, formatVersion: FORMAT_VERSION, cipher: "AES-256-CTR", integrity: "HMAC-SHA256", kdf: "PBKDF2-SHA256",
      iterations, salt: saltHex, iv: ivHex, ciphertext: toBase64(ciphertext), mac: SA.toHex(mac) };
  }
  function isProtected(file) {
    return !!file && typeof file === "object" && file.app === APP && file.kind === KIND;
  }
  // openProtected(file, password) -> Promise of { text }, or { error } with
  // "wrong-password" (also a changed file: the two cannot be told apart), "damaged" or "newer".
  async function openProtected(file, password) {
    if (!isProtected(file)) return { error: "damaged" };
    if (file.formatVersion !== FORMAT_VERSION) return { error: typeof file.formatVersion === "number" && file.formatVersion > FORMAT_VERSION ? "newer" : "damaged" };
    const hexOf = (h, n) => typeof h === "string" && h.length === n && /^[0-9a-f]+$/.test(h);
    if (!Number.isInteger(file.iterations) || file.iterations < 1000 || file.iterations > 10000000
      || !hexOf(file.salt, 32) || !hexOf(file.iv, 32) || !hexOf(file.mac, 64)) return { error: "damaged" };
    const ciphertext = fromBase64(file.ciphertext);
    if (!ciphertext) return { error: "damaged" };
    const keys = await deriveKeys(password, file.salt, file.iterations);
    const expected = hmacSha256(keys.mac, concat(header(file.iterations, file.salt, file.iv), ciphertext));
    if (!sameBytes(expected, SA.fromHex(file.mac))) return { error: "wrong-password" };
    try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(aesCtr(keys.enc, SA.fromHex(file.iv), ciphertext)) }; }
    catch (e) { return { error: "damaged" }; }
  }

  window.SchedCipher = {
    aesEncryptBlock, aesCtr, hmacSha256, toBase64, fromBase64,
    KIND, FORMAT_VERSION, ITERATIONS, protectText, openProtected, isProtected,
  };
})();
