/* =====================================================================
   SchedWiseAI — encryption tests  (tests/cipher.test.js)
   ---------------------------------------------------------------------
   Tests for cipher.js, which protects backup files with a password:
   AES-256 and CTR mode against the published FIPS-197 and NIST SP 800-38A
   values, HMAC-SHA256 against RFC 4231, both against the browser's own
   crypto.subtle where it exists, base64, and the protected-file format
   (right password, wrong password, any change to the file).

   RUN WITH NODE (from the repository folder, Node 19 or newer):
       node tests/cipher.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../accounts.js"); require("../cipher.js"); }
  const C = window.SchedCipher;

  // ---------------- tiny test runner (awaits async tests) ----------------
  const tests = [];
  function test(name, fn) { tests.push({ name, fn }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg || "values differ") + " — expected " + expected + ", got " + actual);
  }
  function show(line) {
    if (inNode) console.log(line);
    else { const el = document.getElementById("out"); if (el) el.textContent += line + "\n"; else console.log(line); }
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  const unhex = h => Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16));
  const text = s => new TextEncoder().encode(s);
  const random = n => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(b.subarray(i, Math.min(n, i + 65536))); return b; };
  const subtle = typeof crypto !== "undefined" && crypto.subtle ? crypto.subtle : null;

  // ---------------- 1. AES-256 and CTR mode ----------------
  test("AES-256 encrypts the FIPS-197 example block", () => {
    eq(hex(C.aesEncryptBlock(unhex("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"), unhex("00112233445566778899aabbccddeeff"))),
      "8ea2b7ca516745bfeafc49904b496089");
  });

  test("AES-256-CTR matches the NIST SP 800-38A example (F.5.5)", () => {
    const key = unhex("603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4");
    const iv = unhex("f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff");
    const plain = unhex("6bc1bee22e409f96e93d7e117393172a" + "ae2d8a571e03ac9c9eb76fac45af8e51" + "30c81c46a35ce411e5fbc1191a0a52ef" + "f69f2445df4f9b17ad2b417be66c3710");
    const cipher = C.aesCtr(key, iv, plain);
    eq(hex(cipher), "601ec313775789a5b7a7f504bbf3d228" + "f443e3ca4d62b59aca84e990cacaf5c5" + "2b0930daa23de94ce87017ba2d84988d" + "dfc9c58db67aada613c2dd08457941a6");
    eq(hex(C.aesCtr(key, iv, cipher)), hex(plain), "the same call decrypts");
    eq(hex(iv), "f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff", "the IV passed in is not changed");
  });

  test("AES-256-CTR gives the same bytes as the browser's own AES-CTR", async () => {
    if (!subtle) { show("         (skipped: no crypto.subtle here)"); return; }
    for (const [size, ivHex] of [[1, null], [16, null], [1000, null], [70001, "ffffffffffffffffffffffffffffff00"]]) {
      const key = random(32), iv = ivHex ? unhex(ivHex) : random(16), data = random(size);   // the last IV makes the counter wrap around
      const k = await subtle.importKey("raw", key, "AES-CTR", false, ["encrypt"]);
      const theirs = new Uint8Array(await subtle.encrypt({ name: "AES-CTR", counter: iv, length: 128 }, k, data));
      eq(hex(C.aesCtr(key, iv, data)), hex(theirs), size + " bytes");
    }
  });

  // ---------------- 2. HMAC-SHA256 ----------------
  test("HMAC-SHA256 matches the RFC 4231 test values", () => {
    eq(hex(C.hmacSha256(new Uint8Array(20).fill(0x0b), text("Hi There"))), "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7", "case 1");
    eq(hex(C.hmacSha256(text("Jefe"), text("what do ya want for nothing?"))), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", "case 2");
    eq(hex(C.hmacSha256(new Uint8Array(131).fill(0xaa), text("Test Using Larger Than Block-Size Key - Hash Key First"))),
      "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54", "case 6 (a key longer than a block)");
  });

  test("HMAC-SHA256 gives the same bytes as the browser's own HMAC", async () => {
    if (!subtle) { show("         (skipped: no crypto.subtle here)"); return; }
    for (const size of [0, 55, 64, 100000]) {
      const key = random(32), data = random(size);
      const k = await subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      eq(hex(C.hmacSha256(key, data)), hex(new Uint8Array(await subtle.sign("HMAC", k, data))), size + " bytes");
    }
  });

  // ---------------- 3. base64 ----------------
  test("base64 matches the standard example and gives back every byte", () => {
    eq(C.toBase64(text("Many hands make light work.")), "TWFueSBoYW5kcyBtYWtlIGxpZ2h0IHdvcmsu");
    eq(C.toBase64(text("light w")), "bGlnaHQgdw==", "with padding");
    for (const n of [0, 1, 2, 3, 1000, 100001]) { const b = random(n); eq(hex(C.fromBase64(C.toBase64(b))), hex(b), n + " bytes"); }
    eq(C.fromBase64("not*base64"), null, "a character that is not base64 is refused");
  });

  // ---------------- 4. Password-protected files ----------------
  const SAMPLE = JSON.stringify({ app: "SchedWiseAI", data: { faculty: [{ name: "Niño Peñaflor" }, { name: "Maria Santos" }] }, note: "ñ é 日本 ✓" });
  const FAST = { iterations: 1000 };              // a low count only to keep the tests quick

  test("a protected file opens with the right password, and nothing in it is readable", async () => {
    const file = await C.protectText(SAMPLE, "correct horse 1", FAST);
    assert(C.isProtected(file), "the file says it is protected");
    const raw = JSON.stringify(file);
    // Whole names only: random base64 contains short fragments such as "Pe" by chance (about 3% of files).
    assert(!raw.includes("Maria Santos") && !raw.includes("Peñaflor") && !raw.includes("faculty"), "no names or field names can be read in the file");
    const opened = await C.openProtected(file, "correct horse 1");
    eq(opened.text, SAMPLE, "the right password gives back the same text, accents included");
  });

  test("a wrong password, or any change to the file, is caught before decrypting", async () => {
    const file = await C.protectText(SAMPLE, "correct horse 1", FAST);
    eq((await C.openProtected(file, "correct horse 2")).error, "wrong-password", "wrong password");
    const flipBase64 = s => (s[0] === "A" ? "B" : "A") + s.slice(1);   // base64 letters are case-sensitive
    const flipHex = s => (s[0] === "0" ? "1" : "0") + s.slice(1);      // a different hex digit (not just another case)
    for (const [field, change] of [["ciphertext", flipBase64], ["iv", flipHex], ["salt", flipHex], ["mac", flipHex], ["iterations", n => n + 1]]) {
      const changed = Object.assign({}, file, { [field]: change(file[field]) });
      eq((await C.openProtected(changed, "correct horse 1")).error, "wrong-password", "a changed " + field);
    }
    eq((await C.openProtected(Object.assign({}, file, { iv: undefined }), "correct horse 1")).error, "damaged", "a missing part");
    eq((await C.openProtected(Object.assign({}, file, { formatVersion: 2 }), "correct horse 1")).error, "newer", "a file from a newer version");
  });

  test("the file says what it is, uses 600,000 rounds, and is different every time", async () => {
    eq(C.ITERATIONS, 600000);
    const a = await C.protectText("same text", "a long password"), b = await C.protectText("same text", "a long password");
    eq(a.app, "SchedWiseAI"); eq(a.kind, "password-protected backup"); eq(a.formatVersion, 1); eq(a.iterations, 600000);
    assert(/^[0-9a-f]{32}$/.test(a.salt) && /^[0-9a-f]{32}$/.test(a.iv) && /^[0-9a-f]{64}$/.test(a.mac), "salt, IV and MAC are hex of the right length");
    assert(a.salt !== b.salt && a.iv !== b.iv && a.ciphertext !== b.ciphertext, "a new salt and IV each time");
    eq((await C.openProtected(b, "a long password")).text, "same text");
  });

  test("isProtected tells protected files from plain backups", () => {
    assert(!C.isProtected({ app: "SchedWiseAI", backupVersion: 1, data: {} }), "a plain backup");
    assert(!C.isProtected(null) && !C.isProtected("text") && !C.isProtected({}), "anything else");
    assert(C.isProtected({ app: "SchedWiseAI", kind: "password-protected backup" }), "the protected kind");
  });

  // ---------------- run ----------------
  (async () => {
    // In the browser the accounts tests run first; wait for them so the two outputs do not mix.
    if (!inNode) for (let i = 0; i < 600 && !window.__accountsTestResult; i++) await new Promise(r => setTimeout(r, 50));
    show("\nEncryption tests");
    let passed = 0, failed = 0; const t0 = Date.now();
    for (const t of tests) {
      const t1 = Date.now();
      try { await t.fn(); passed++; show("  ok   " + t.name + "  (" + (Date.now() - t1) + " ms)"); }
      catch (e) { failed++; show("  FAIL " + t.name + "\n         " + e.message); }
    }
    show("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
    window.__cipherTestResult = { passed, failed };
    if (inNode) process.exit(failed ? 1 : 0);
  })();
})();
